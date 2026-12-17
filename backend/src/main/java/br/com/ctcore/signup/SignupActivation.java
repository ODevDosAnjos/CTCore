package br.com.ctcore.signup;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.identity.AccountService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.organization.Organizations;
import br.com.ctcore.organization.ShortName;
import br.com.ctcore.subscription.Discounts;
import br.com.ctcore.subscription.Subscriptions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * RN-CAD-04, RN-ASS-25 (issue 148): the only place where an organization is born from a sign-up, after the payment is approved (or the invoice is zero).
 * One transaction with the sign-up row locked: running twice (screen query and daily job) returns the same organization and creates nothing more.
 */
@Component
class SignupActivation {
    /** The approved charge: {@code cardToken} and {@code renew} only exist in the request that charged the card (never stored). */
    record Paid(UUID chargeId, String method, String gatewayChargeId, LocalDate priceDay, String cardToken, boolean renew) {}

    private record Row(String name, String document, String responsible, String email, String phone, String hash, UUID accountId, String city, UUID couponId,
            boolean activated, UUID organizationId) {}

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final Organizations organizations;
    private final AccountService accounts;
    private final Subscriptions subscriptions;
    private final ScopedAudit audit;
    private final PaymentGateway gateway;

    SignupActivation(@org.springframework.context.annotation.Lazy JdbcClient jdbc, @org.springframework.context.annotation.Lazy PlatformTransactionManager manager, Clock clock, Organizations organizations,
            AccountService accounts, Subscriptions subscriptions, ScopedAudit audit, PaymentGateway gateway) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(manager);
        this.clock = clock;
        this.organizations = organizations;
        this.accounts = accounts;
        this.subscriptions = subscriptions;
        this.audit = audit;
        this.gateway = gateway;
    }

    /** {@code paid} nulo: fatura zerada. Devolve o id da organização. */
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
                + "organization_id from signup where id = :id for update").param("id", signupId)
                .query((rs, n) -> new Row(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getObject(7, UUID.class),
                        rs.getString(8), rs.getObject(9, UUID.class), rs.getBoolean(10), rs.getObject(11, UUID.class))).single();
        if (r.activated()) return r.organizationId();

        // RN-CAD-03: the account of the e-mail is reused untouched; a new one keeps the hash chosen at the sign-up (D13).
        UUID accountId = r.accountId() != null ? r.accountId() : accounts.find(r.email()).orElse(null);
        boolean newAccount = accountId == null;
        if (newAccount) {
            if (r.hash() == null) throw new IllegalStateException("sign-up without account and without password");
            accountId = accounts.provisionWithHash(r.email(), r.responsible(), r.phone(), r.hash());
        }
        UUID org = UUID.randomUUID();
        UUID unit = UUID.randomUUID();
        String shortName = ShortName.generate(r.name(), rejected::contains);
        candidate[0] = shortName;
        organizations.initialize(new Organizations.InitialOrganization(org, r.name(), unit, r.name(), shortName), Organizations.Defaults.standard());
        jdbc.sql("update organization set holder_document = :d, holder_name = :n, billing_email = :e where id = :o").param("d", r.document()).param("n", r.responsible())
                .param("e", r.email()).param("o", org).update();
        jdbc.sql("update unit set city = :c where id = :u and organization_id = :o").param("c", r.city()).param("u", unit).param("o", org).update();
        jdbc.sql("insert into unit_short_name_history (short_name, organization_id, unit_id) values (:n, :o, :u)").param("n", shortName).param("o", org).param("u", unit).update();
        UUID link = jdbc.sql("insert into account_link (account_id, organization_id, role, status, starts_on) values (:a, :o, 'COORDINATOR', 'ACTIVE', current_date) returning id")
                .param("a", accountId).param("o", org).query(UUID.class).single();
        jdbc.sql("insert into account_link_unit (link_id, organization_id, unit_id) values (:l, :o, :u)").param("l", link).param("o", org).param("u", unit).update();
        audit.record(org, new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, accountId, "COORDINATOR"), "organization.created", "organization", org.toString(), null, null,
                Map.of("name", r.name(), "unitId", unit.toString(), "newAccount", newAccount), null, ip));

        Discounts.Spec coupon = r.couponId() == null ? null : jdbc.sql("select kind, value, cycles_total from coupon where id = :c").param("c", r.couponId())
                .query((rs, n) -> new Discounts.Spec(Discounts.Kind.valueOf(rs.getString(1)), rs.getLong(2), (Integer) rs.getObject(3), "COUPON", r.couponId())).single();
        UUID invoice = subscriptions.open(org, coupon, paid == null ? null : paid.priceDay());
        if (paid != null) {
            subscriptions.payFirstInvoice(org, invoice, paid.method(), paid.gatewayChargeId());
            if (paid.renew() && "CREDIT_CARD".equals(paid.method()) && paid.cardToken() != null) {
                jdbc.sql("update subscription set card_reference = :c, renew_automatically = true where organization_id = :o").param("c", gateway.saveCard(paid.cardToken()))
                        .param("o", org).update();
            }
            jdbc.sql("update signup_charge set status = 'PAID' where id = :c").param("c", paid.chargeId()).update();
        }
        jdbc.sql("update signup set activated_at = :now, organization_id = :o, account_id = :a, password_hash = null where id = :id")
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("o", org).param("a", accountId).param("id", signupId).update();
        return org;
    }
}
