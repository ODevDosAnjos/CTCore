package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.documents.PlatformDocuments;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.payment.PaymentAttempts;
import br.com.ctcore.payment.PaymentConfirmations;
import br.com.ctcore.payment.PaymentOwner;
import br.com.ctcore.payment.ProviderPayments;
import br.com.ctcore.student.PortalFinance;
import br.com.ctcore.subscription.Discounts;
import br.com.ctcore.subscription.Prices;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-CAD-03 (issue 148): the first invoice of the pending sign-up and its payment. The amount is always computed here (price of the day and the coupon of the
 * sign-up, no seats, RN-ASS-25); the organization is created only by {@link SignupActivation}, after the approval (RN-CAD-04). Unknown or expired sign-up: 404.
 */
@Component
class SignupFirstInvoice implements PaymentOwner {
    private static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");
    static final List<String> DOCUMENTS = List.of("TERMS", "DPA", "PRIVACY");
    private static final Logger LOG = LoggerFactory.getLogger(SignupFirstInvoice.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    record Doc(String kind, int version) {}
    record Discount(String kind, long value, Integer cyclesTotal, long cents) {}
    /**
     * {@code result}: o que a volta da página mostra (D5), nulo antes da primeira tentativa; {@code checkoutUrl}: o link que ainda vale; {@code couponReason}: por que o
     * cupom do cadastro não vale mais (RN-CAD-08), nulo quando vale ou não há.
     */
    record View(String state, long baseCents, Discount discount, long totalCents, List<Doc> documents, String result, String checkoutUrl, PortalFinance.Boleto boleto,
            String couponReason) {}
    /** {@code versions}: a versão de cada documento que a tela mostrou (RF-PNL-07); {@code confirmDuplicate}: é outra academia com o mesmo CPF ou CNPJ (RN-CAD-02). */
    record PayRequest(Map<String, Boolean> accepted, Map<String, Integer> versions, Boolean confirmDuplicate) {}
    record Result(String status, String checkoutUrl) {}

    /** {@code couponRefused}: o motivo do cupom que a tela já mostrou. */
    private record Row(boolean confirmed, UUID couponId, boolean activated, String couponRefused) {}
    private record Preview(long baseCents, Discount discount, long totalCents) {}
    /** A linha é a tentativa: o id é a referência do link (RN-PAG-06). */
    private record Charge(UUID id, UUID signupId, long amountCents, String status, LocalDate priceDay, String checkoutId, String checkoutUrl, OffsetDateTime expiresAt,
            OffsetDateTime createdAt) {}

    private static final String CHARGE = "select id, signup_id, amount_cents, status, price_day, checkout_id, checkout_url, expires_at, created_at from signup_charge";

    /** D9: boleto a vencer mantém o cadastro {@code s} vivo, na tela e na tarefa diária. Parâmetro {@code :today}. */
    static final String PENDING_BOLETO = "exists (select 1 from signup_charge c join provider_payment pp on pp.reference = c.id "
            + "where c.signup_id = s.id and pp.status = 'PENDING' and pp.boleto_due_on >= :today)";

    private final JdbcClient jdbc;
    private final Clock clock;
    private final SignupRateLimit limit;
    private final Prices prices;
    private final PaymentGateway gateway;
    private final SignupActivation activation;
    private final ProviderPayments provider;
    private final ScopedAudit audit;
    private final PlatformDocuments platformDocuments;

    SignupFirstInvoice(@org.springframework.context.annotation.Lazy JdbcClient jdbc, Clock clock, SignupRateLimit limit, Prices prices, PaymentGateway gateway,
            SignupActivation activation, ProviderPayments provider, ScopedAudit audit, PlatformDocuments platformDocuments) {
        this.platformDocuments = platformDocuments;
        this.jdbc = jdbc;
        this.clock = clock;
        this.limit = limit;
        this.prices = prices;
        this.gateway = gateway;
        this.activation = activation;
        this.provider = provider;
        this.audit = audit;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    LocalDate today() {
        return LocalDate.now(clock.withZone(BRASILIA));
    }

    /** R2: 404 for unknown or expired (the same answer), 409 when the e-mail is not confirmed. */
    private Row load(UUID id) {
        Row row = jdbc.sql("select email_confirmed_at is not null, coupon_id, activated_at is not null, coupon_refused from signup s where id = :id and (activated_at is not null or expires_at > :now or "
                + PENDING_BOLETO + ")").param("id", id).param("now", now()).param("today", today())
                .query((rs, n) -> new Row(rs.getBoolean(1), rs.getObject(2, UUID.class), rs.getBoolean(3), rs.getString(4))).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (!row.confirmed()) throw new ApiStatusException(ErrorCode.SIGNUP_EMAIL_PENDING);
        return row;
    }

    /**
     * RN-CAD-08: por que o cupom não vale mais para este cadastro (limite de usos ou uso anterior pelo mesmo documento); nulo quando vale. Quem já está pagando com o
     * desconto (link aberto ou boleto a vencer) o mantém, enquanto a tela não tiver avisado do contrário.
     */
    private String couponRefusal(UUID id) {
        return jdbc.sql("select case when s.coupon_refused is null and (exists (select 1 from signup_charge c where c.signup_id = s.id and c.status = 'PENDING' and c.expires_at > :now) or "
                + PENDING_BOLETO + ") then null else coupon_use_refusal(s.coupon_id, s.holder_document) end from signup s where s.id = :id")
                .param("id", id).param("now", now()).param("today", today()).query((rs, n) -> Optional.ofNullable(rs.getString(1))).single().orElse(null);
    }

    private Preview preview(Row row, boolean discounted) {
        long base = prices.at(today()).baseCents();
        if (row.couponId() == null || !discounted) return new Preview(base, null, base);
        Discount d = jdbc.sql("select kind, value, cycles_total from coupon where id = :c").param("c", row.couponId()).query((rs, n) -> {
            Discounts.Kind kind = Discounts.Kind.valueOf(rs.getString(1));
            return new Discount(kind.name(), rs.getLong(2), (Integer) rs.getObject(3), Discounts.abatement(kind, rs.getLong(2), base));
        }).single();
        return new Preview(base, d, base - d.cents());
    }

    View view(UUID id) {
        Row row = load(id);
        if (row.activated() || settle(id)) return new View("ACTIVE", 0, null, 0, List.of(), "PAID", null, null, null);
        String couponReason = couponRefusal(id);
        if (!Objects.equals(couponReason, row.couponRefused())) { // só aqui: guarda o que a tela passa a mostrar, e o "Pagar" confia nisso (D7)
            jdbc.sql("update signup set coupon_refused = :r where id = :id").param("r", couponReason, java.sql.Types.VARCHAR).param("id", id).update();
        }
        Preview p = preview(row, couponReason == null);
        Charge latest = jdbc.sql(CHARGE + " where signup_id = :id order by created_at desc, id limit 1").param("id", id).query(this::charge).optional().orElse(null);
        PortalFinance.Boleto boleto = jdbc.sql(CHARGE + " where signup_id = :id").param("id", id).query(this::charge).list().stream()
                .map(c -> provider.boleto(c.id())).filter(Objects::nonNull).findFirst().orElse(null);
        boolean open = latest != null && "PENDING".equals(latest.status()) && latest.expiresAt() != null && latest.expiresAt().isAfter(now());
        String result = latest == null ? null : provider.unpaid(latest.id(), "PENDING".equals(latest.status())).name();
        return new View(boleto != null || open ? "PENDING" : "AWAITING", p.baseCents(), p.discount(), p.totalCents(), documents(), result,
                open ? latest.checkoutUrl() : null, boleto, couponReason);
    }

    private List<Doc> documents() {
        return DOCUMENTS.stream().map(k -> new Doc(k, version(k))).toList();
    }

    private int version(String kind) {
        return platformDocuments.current(PlatformDocuments.Kind.valueOf(kind)).version();
    }

    Result pay(UUID id, PayRequest request, String key, String ip) {
        limit.hit(ip, SignupRateLimit.Kind.PAY);
        Row row = load(id);
        if (row.activated()) return new Result("PAID", null);
        List<ApiError.Field> errors = new ArrayList<>();
        if (key == null || key.isBlank()) errors.add(new ApiError.Field("Idempotency-Key", "obrigatório"));
        for (String kind : DOCUMENTS) {
            if (request == null || request.accepted() == null || !Boolean.TRUE.equals(request.accepted().get(kind))) errors.add(new ApiError.Field("accepted." + kind, "obrigatório"));
            if (request == null || request.versions() == null || request.versions().get(kind) == null) errors.add(new ApiError.Field("versions." + kind, "obrigatório"));
        }
        if (!errors.isEmpty()) throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, errors);
        String idem = key.strip();
        if (settle(id)) return new Result("PAID", null);
        // RN-CAD-02, RN-CAD-03: conferido antes de devolver o link ou cobrar; o que mudou desde o formulário aparece aqui.
        ErrorCode refusal = activation.refusal(id).orElse(null);
        if (refusal == ErrorCode.SIGNUP_DOCUMENT_EXISTS && Boolean.TRUE.equals(request.confirmDuplicate())) {
            jdbc.sql("update signup set duplicate_confirmed = true where id = :id").param("id", id).update();
        } else if (refusal != null) {
            throw new ApiStatusException(refusal);
        }

        Charge same = jdbc.sql(CHARGE + " where signup_id = :id and idempotency_key = :k").param("id", id).param("k", idem).query(this::charge).optional().orElse(null);
        if (same != null) return "PENDING".equals(same.status()) ? open(same) : new Result("REFUSED", null);

        // D7: nunca cobra mais do que a tela mostrou; o valor cheio só depois que a consulta contou por que o cupom não vale mais.
        String couponReason = couponRefusal(id);
        if (couponReason != null && !couponReason.equals(row.couponRefused())) throw SignupActivation.couponRefused(couponReason);
        Preview p = preview(row, couponReason == null);
        if (p.totalCents() > 0 && !gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        // Uma versão publicada depois que a tela abriu: o aceite não vale para um texto que a pessoa não viu.
        for (String kind : DOCUMENTS) {
            if (request.versions().get(kind) != version(kind)) throw new ApiStatusException(ErrorCode.TERMS_VERSION_CONFLICT);
        }
        for (String kind : DOCUMENTS) {
            jdbc.sql("insert into signup_acceptance (signup_id, kind, version, accepted_at, ip) values (:id, :k, :v, :now, :ip) on conflict (signup_id, kind, version) do nothing")
                    .param("id", id).param("k", kind).param("v", request.versions().get(kind)).param("now", now()).param("ip", ip).update();
        }
        if (p.totalCents() == 0) { // P7: nothing to charge
            activation.activate(id, null, ip);
            return new Result("PAID", null);
        }
        // RN-PAG-06: o link que ainda vale é reaproveitado; com outro valor, o antigo é cancelado.
        for (Charge live : jdbc.sql(CHARGE + " where signup_id = :id and status = 'PENDING' and expires_at > :now order by created_at desc").param("id", id).param("now", now())
                .query(this::charge).list()) {
            if (live.amountCents() == p.totalCents()) return open(live);
            jdbc.sql("update signup_charge set status = 'CANCELED' where id = :c").param("c", live.id()).update();
            cancel(live.checkoutId());
        }
        UUID chargeId = UUID.randomUUID();
        OffsetDateTime expiresAt = now().plus(PaymentAttempts.LINK_VALIDITY);
        jdbc.sql("insert into signup_charge (id, signup_id, amount_cents, idempotency_key, status, price_day, created_at, expires_at, ip) "
                + "values (:c, :id, :a, :k, 'PENDING', :d, :now, :e, :ip)").param("c", chargeId).param("id", id).param("a", p.totalCents()).param("k", idem)
                .param("d", today()).param("now", now()).param("e", expiresAt).param("ip", ip).update();
        return open(new Charge(chargeId, id, p.totalCents(), "PENDING", today(), null, null, expiresAt, now()));
    }

    /** O link da tentativa; sem ele gravado, pede ao provedor (idempotente pela referência), fora de transação. */
    private Result open(Charge c) {
        if (c.checkoutUrl() != null) return new Result("PENDING", c.checkoutUrl());
        PaymentGateway.Checkout checkout;
        try {
            checkout = gateway.createCheckout(PaymentGateway.Account.PLATFORM, c.id().toString(), c.amountCents(), EnumSet.allOf(PaymentMethod.class), c.expiresAt().toInstant());
        } catch (RuntimeException e) {
            LOG.warn("checkout not created signup={} cause={}", c.signupId(), e.getClass().getSimpleName());
            throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        jdbc.sql("update signup_charge set checkout_id = :c, checkout_url = :url where id = :id and checkout_id is null").param("c", checkout.id()).param("url", checkout.url())
                .param("id", c.id()).update();
        return new Result("PENDING", checkout.url());
    }

    /** Melhor esforço: o link vence sozinho; se for pago antes, a confirmação trata como qualquer pagamento. */
    void cancel(String checkoutId) {
        if (checkoutId == null || !gateway.isEnabled()) return;
        try {
            gateway.cancelCheckout(PaymentGateway.Account.PLATFORM, checkoutId);
        } catch (RuntimeException e) {
            LOG.warn("signup checkout not canceled cause={}", e.getClass().getSimpleName());
        }
    }

    /**
     * D8: pergunta ao provedor pelas tentativas em aberto do cadastro (e pelas canceladas com boleto) e ativa a aprovada; devolve se o cadastro está ativado. A falha
     * de uma vai ao log e não impede as outras. Usada pela consulta da tela, pelo "Pagar" e pelas tarefas.
     */
    boolean settle(UUID id) {
        for (UUID charge : jdbc.sql("select c.id from signup_charge c where c.signup_id = :id and (c.status = 'PENDING' or exists (select 1 from provider_payment pp "
                + "where pp.reference = c.id and pp.status = 'PENDING' and pp.boleto_due_on is not null)) order by c.created_at").param("id", id).query(UUID.class).list()) {
            try {
                apply(null, charge);
            } catch (RuntimeException e) {
                LOG.error("signup settle failed signup={} cause={}", id, e.getClass().getSimpleName());
            }
        }
        return jdbc.sql("select activated_at is not null from signup where id = :id").param("id", id).query(Boolean.class).optional().orElse(false);
    }

    @Override
    public String kind() {
        return "SIGNUP";
    }

    /** Sem organização no contexto: o pagamento do cadastro não tem uma. Repetir não ativa de novo nem marca duas vezes. */
    @Override
    public PaymentConfirmations.Result apply(UUID org, UUID reference) {
        Charge c = jdbc.sql(CHARGE + " where id = :c").param("c", reference).query(this::charge).optional().orElse(null);
        if (c == null || !gateway.isEnabled()) return PaymentConfirmations.Result.IGNORED;
        PaymentConfirmations.Result result = PaymentConfirmations.Result.IGNORED;
        for (PaymentCharge p : gateway.paymentsOf(PaymentGateway.Account.PLATFORM, reference.toString())) {
            if (provider.save(null, null, reference, p)) result = PaymentConfirmations.Result.APPLIED;
            if (p.status() != PaymentStatus.APPROVED) continue;
            boolean refused = false;
            if (p.amountCents() == c.amountCents() && winner(c.signupId()) == null) {
                // O dinheiro já recusado nunca ativa depois, nem que a recusa acabe: a devolução pode estar em curso (issue 1175, D5).
                refused = provider.duplicate(p.id());
                if (!refused) {
                    refused = !activate(c, p);
                    result = PaymentConfirmations.Result.APPLIED;
                }
            }
            // RN-PAG-19 (D6): dinheiro aprovado que não é o que ativou o cadastro volta a quem pagou.
            if (!p.id().equals(winner(c.signupId())) && provider.markDuplicate(p.id())) duplicate(c, p);
            // Depois da marca: se o processo parar entre as duas, a cobrança continua em aberto e a conciliação volta a ela.
            if (refused) jdbc.sql("update signup_charge set status = 'CANCELED' where id = :c and status = 'PENDING'").param("c", c.id()).update();
        }
        String closing = provider.closing(reference, c.expiresAt());
        if (closing != null && jdbc.sql("update signup_charge set status = :s where id = :c and status = 'PENDING'").param("s", closing).param("c", reference).update() > 0) {
            result = PaymentConfirmations.Result.APPLIED;
        }
        return result;
    }

    /** Ativa o cadastro com o pagamento; falso quando ele não pode mais virar organização ({@link SignupActivation#REFUSAL}). */
    private boolean activate(Charge c, PaymentCharge p) {
        boolean discounted = c.amountCents() < prices.at(c.priceDay()).baseCents();
        try {
            activation.activate(c.signupId(), new SignupActivation.Paid(c.id(), p.method().name(), p.id(), c.priceDay(), discounted, p.paidBetween(c.createdAt(), now())),
                    null);
            return true;
        } catch (ApiStatusException e) {
            if (e.code != ErrorCode.SIGNUP_DOCUMENT_EXISTS && e.code != ErrorCode.SIGNUP_ACCOUNT_UNAVAILABLE) throw e;
            LOG.warn("signup payment refused signup={} cause={}", c.signupId(), e.code);
            return false;
        }
    }

    @Override
    public void reconcile() {
        for (UUID id : jdbc.sql("select distinct c.signup_id from signup_charge c where c.status = 'PENDING' or (c.status = 'CANCELED' and exists (select 1 from provider_payment pp "
                + "where pp.reference = c.id and pp.status = 'PENDING' and pp.boleto_due_on is not null))").query(UUID.class).list()) {
            settle(id);
        }
    }

    /** O pagamento que ativou o cadastro; nulo antes da ativação. */
    private String winner(UUID signupId) {
        return jdbc.sql("select gateway_charge_id from signup_charge where signup_id = :id and status = 'PAID' limit 1").param("id", signupId)
                .query((rs, n) -> rs.getString(1)).list().stream().filter(Objects::nonNull).findFirst().orElse(null);
    }

    private void duplicate(Charge c, PaymentCharge p) {
        UUID org = jdbc.sql("select organization_id from signup where id = :id").param("id", c.signupId()).query((rs, n) -> Optional.ofNullable(rs.getObject(1, UUID.class)))
                .single().orElse(null);
        if (org == null) return;
        audit.record(org, new AuditEntry(SYSTEM, "subscription.invoice_duplicate", "signup", c.signupId().toString(), null, null,
                Map.of("amountCents", p.amountCents(), "method", p.method().name()), null, null));
    }

    private Charge charge(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Charge(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getLong(3), rs.getString(4), rs.getObject(5, LocalDate.class), rs.getString(6),
                rs.getString(7), rs.getObject(8, OffsetDateTime.class), rs.getObject(9, OffsetDateTime.class));
    }
}
