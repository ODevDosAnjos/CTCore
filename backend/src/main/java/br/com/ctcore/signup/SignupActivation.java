package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.identity.AccountService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.Organizations;
import br.com.ctcore.organization.ShortName;
import br.com.ctcore.subscription.Discounts;
import br.com.ctcore.subscription.Scope;
import br.com.ctcore.subscription.Subscriptions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * RN-CAD-04, RN-ASS-25 (issue 148): the only place where an organization is born from a sign-up, after the payment is approved (or the invoice is zero).
 * One transaction with the sign-up row locked: running twice (screen query and daily job) returns the same organization and creates nothing more.
 */
@Component
class SignupActivation {
    /**
     * The approved payment of the attempt {@code chargeId}; {@code discounted}: it was paid with the discount of the coupon, so the subscription is born with it;
     * {@code paidAt}: the date the provider informs (RN-PAG-10).
     */
    record Paid(UUID chargeId, String method, String gatewayChargeId, LocalDate priceDay, boolean discounted, OffsetDateTime paidAt) {}

    /**
     * Por que o cadastro {@code s} não pode virar organização; nulo quando pode. Conta desativada e conta da equipe da plataforma dão a mesma recusa (RN-CAD-03,
     * RN-PNL-10); documento de academia que nasceu depois do formulário pede a confirmação (RN-CAD-02).
     */
    static final String REFUSAL = "case when exists (select 1 from account a where (a.id = s.account_id or (s.account_id is null and lower(a.email) = lower(s.email))) "
            + "and (a.status = 'DEACTIVATED' or exists (select 1 from platform_staff p where p.account_id = a.id and p.active))) then 'SIGNUP_ACCOUNT_UNAVAILABLE' "
            + "when s.activated_at is null and not s.duplicate_confirmed and (select l.organization_exists from signup_lookup(s.holder_document) l) then 'SIGNUP_DOCUMENT_EXISTS' end";

    private record Row(String name, String document, String responsible, String email, String phone, String hash, UUID accountId, String city, UUID couponId,
            boolean activated, UUID organizationId, boolean emailConfirmed, List<UUID> modalityIds) {}

    private static final Logger LOG = LoggerFactory.getLogger(SignupActivation.class);

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    /** Ponto de retorno dentro da transação da ativação, para uma modalidade sair sem levar o resto. */
    private final TransactionTemplate nested;
    private final Clock clock;
    private final Organizations organizations;
    private final AccountService accounts;
    private final Subscriptions subscriptions;
    private final ScopedAudit audit;
    private final Modalities modalities;
    private final OrganizationTransactions transactions;

    SignupActivation(@org.springframework.context.annotation.Lazy JdbcClient jdbc, @org.springframework.context.annotation.Lazy PlatformTransactionManager manager, Clock clock, Organizations organizations,
            AccountService accounts, Subscriptions subscriptions, ScopedAudit audit, Modalities modalities,
            @org.springframework.context.annotation.Lazy OrganizationTransactions transactions) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(manager);
        this.nested = new TransactionTemplate(manager);
        this.nested.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
        this.clock = clock;
        this.organizations = organizations;
        this.accounts = accounts;
        this.subscriptions = subscriptions;
        this.audit = audit;
        this.modalities = modalities;
        this.transactions = transactions;
    }

    /** O motivo de {@link #REFUSAL} agora; vazio quando o cadastro pode virar organização. */
    Optional<ErrorCode> refusal(UUID signupId) {
        return jdbc.sql("select " + REFUSAL + " from signup s where s.id = :id").param("id", signupId)
                .query((rs, n) -> Optional.ofNullable(rs.getString(1)).map(ErrorCode::valueOf)).single();
    }

    /** O cupom que não vale mais, com o motivo no campo, como no envio do cadastro. */
    static ApiStatusException couponRefused(String reason) {
        return new ApiStatusException(ErrorCode.COUPON_INVALID, List.of(new ApiError.Field("couponCode", reason)));
    }

    /** {@code paid} nulo: fatura zerada. Devolve o id da organização. Cadastro que não pode virar organização lança o motivo e nada é gravado. */
    UUID activate(UUID signupId, Paid paid, String ip) {
        Set<String> rejected = new HashSet<>();
        String[] candidate = new String[1];
        for (int attempt = 0;; attempt++) {
            try {
                return tx.execute(s -> run(signupId, paid, ip, rejected, candidate));
            } catch (DuplicateKeyException e) { // short name taken by another organization (the history is hidden by RLS): try the next one
                if (candidate[0] == null || attempt >= 5) throw e;
                rejected.add(candidate[0]);
                candidate[0] = null;
            }
        }
    }

    private UUID run(UUID signupId, Paid paid, String ip, Set<String> rejected, String[] candidate) {
        Row r = jdbc.sql("select academy_name, holder_document, responsible_name, email, phone, password_hash, account_id, city, coupon_id, activated_at is not null, "
                + "organization_id, email_confirmed_at is not null, modality_ids from signup where id = :id for update").param("id", signupId)
                .query((rs, n) -> new Row(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getObject(7, UUID.class),
                        rs.getString(8), rs.getObject(9, UUID.class), rs.getBoolean(10), rs.getObject(11, UUID.class), rs.getBoolean(12),
                        List.of((UUID[]) rs.getArray(13).getArray()))).single();
        if (r.activated()) return r.organizationId();
        // RN-CAD-02: uma ativação por documento de cada vez. A conferência é outro comando, depois da trava, para enxergar a organização que acabou de nascer.
        jdbc.sql("select pg_advisory_xact_lock(hashtext('signup.document:' || :d))").param("d", r.document()).query().singleRow();
        refusal(signupId).ifPresent(code -> {
            throw new ApiStatusException(code);
        });

        // RN-CAD-03: the account of the e-mail is reused, and only the one that never had a password gets the hash of the sign-up; a new one keeps it (D13).
        UUID accountId = r.accountId() != null ? r.accountId() : accounts.find(r.email()).orElse(null);
        boolean newAccount = accountId == null;
        if (newAccount) {
            if (r.hash() == null) throw new IllegalStateException("sign-up without account and without password");
            accountId = accounts.provisionWithHash(r.email(), r.responsible(), r.phone(), r.hash());
        }
        // Also for the new one: an invite may have created the account at the same moment. Only a confirmed e-mail proves who chose the password.
        boolean accountActivated = r.emailConfirmed() && accounts.firstPassword(accountId, r.email(), r.hash());
        UUID org = UUID.randomUUID();
        UUID unit = UUID.randomUUID();
        String shortName = ShortName.generate(r.name(), rejected::contains);
        candidate[0] = shortName;
        organizations.initialize(new Organizations.InitialOrganization(org, r.name(), unit, r.name(), shortName), Organizations.Defaults.standard());
        // RF-CAD-04 (issue 149, D1): only the organization born from a sign-up has the welcome assistant.
        jdbc.sql("insert into onboarding (organization_id, created_at) values (:o, :now)").param("o", org)
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).update();
        jdbc.sql("update organization set holder_document = :d, holder_name = :n, billing_email = :e where id = :o").param("d", r.document()).param("n", r.responsible())
                .param("e", r.email()).param("o", org).update();
        jdbc.sql("update unit set city = :c where id = :u and organization_id = :o").param("c", r.city()).param("u", unit).param("o", org).update();
        jdbc.sql("insert into unit_short_name_history (short_name, organization_id, unit_id) values (:n, :o, :u)").param("n", shortName).param("o", org).param("u", unit).update();
        UUID link = jdbc.sql("insert into account_link (account_id, organization_id, role, status, starts_on) values (:a, :o, 'COORDINATOR', 'ACTIVE', current_date) returning id")
                .param("a", accountId).param("o", org).query(UUID.class).single();
        jdbc.sql("insert into account_link_unit (link_id, organization_id, unit_id) values (:l, :o, :u)").param("l", link).param("o", org).param("u", unit).update();
        AuditActor actor = new AuditActor(AuditActor.Type.ACCOUNT, accountId, "COORDINATOR");
        audit.record(org, new AuditEntry(actor, "organization.created", "organization", org.toString(), null, null,
                Map.of("name", r.name(), "unitId", unit.toString(), "newAccount", newAccount, "accountActivated", accountActivated), null, ip));
        activateModalities(org, r.modalityIds(), actor, ip);

        // RN-CAD-08: a assinatura nasce como a fatura foi paga. O cupom fica travado até o fim, para duas ativações não contarem o mesmo uso.
        Discounts.Spec coupon = r.couponId() == null || paid != null && !paid.discounted() ? null
                : jdbc.sql("select kind, value, cycles_total from coupon where id = :c for no key update").param("c", r.couponId())
                        .query((rs, n) -> new Discounts.Spec(Discounts.Kind.valueOf(rs.getString(1)), rs.getLong(2), (Integer) rs.getObject(3), "COUPON", r.couponId())).single();
        if (coupon != null && paid == null) { // fatura zerada: não há dinheiro a honrar, então o limite vale até aqui, lido depois da trava
            String reason = jdbc.sql("select coupon_use_refusal(:c, :d)").param("c", r.couponId()).param("d", r.document())
                    .query((rs, n) -> Optional.ofNullable(rs.getString(1))).single().orElse(null);
            if (reason != null) throw couponRefused(reason);
        }
        UUID invoice = subscriptions.open(org, coupon, paid == null ? null : paid.priceDay());
        if (paid != null) {
            subscriptions.payFirstInvoice(org, invoice, paid.method(), paid.gatewayChargeId(), paid.paidAt());
            jdbc.sql("update signup_charge set status = 'PAID', method = :m, gateway_charge_id = :g where id = :c").param("m", paid.method()).param("g", paid.gatewayChargeId())
                    .param("c", paid.chargeId()).update();
        }
        jdbc.sql("update signup set activated_at = :now, organization_id = :o, account_id = :a, password_hash = null where id = :id")
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("o", org).param("a", accountId).param("id", signupId).update();
        return org;
    }

    /**
     * RN-CAD-10 (issue 1316): a academia nasce com as modalidades escolhidas no cadastro. Cada uma num ponto de retorno: a que falhar sai inteira, com a
     * auditoria dela, e a academia nasce assim mesmo, porque quem já pagou não pode ficar sem ela.
     */
    private void activateModalities(UUID org, List<UUID> chosen, AuditActor actor, String ip) {
        Scope.run(transactions, org, () -> {
            for (UUID modality : chosen) {
                try {
                    if (Boolean.FALSE.equals(nested.execute(s -> modalities.activate(org, modality, actor, ip)))) {
                        LOG.warn("sign-up modality no longer in the catalog organization={} modality={}", org, modality);
                    }
                } catch (RuntimeException e) {
                    LOG.error("sign-up modality not activated organization={} modality={}", org, modality, e);
                }
            }
            return null;
        });
    }
}
