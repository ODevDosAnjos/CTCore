package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.subscription.Discounts;
import br.com.ctcore.subscription.Prices;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-CAD-03 (issue 148): the first invoice of the pending sign-up and its payment. The amount is always computed here (price of the day and the coupon of the
 * sign-up, no seats, RN-ASS-25); the organization is created only by {@link SignupActivation}, after the approval (RN-CAD-04). Unknown or expired sign-up: 404.
 */
@Component
class SignupFirstInvoice {
    private static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");
    /** D5: version of the three texts the holder accepts; raise it when a text changes. */
    static final int DOCUMENT_VERSION = 1;
    static final List<String> DOCUMENTS = List.of("TERMS", "DPA", "PRIVACY");
    private static final Set<PaymentMethod> METHODS = Set.of(PaymentMethod.CREDIT_CARD, PaymentMethod.PIX, PaymentMethod.BOLETO);

    record Doc(String kind, int version) {}
    record Discount(String kind, long value, Integer cyclesTotal, long cents) {}
    record View(String state, long baseCents, Discount discount, long totalCents, List<String> methods, List<Doc> documents, String pixCode) {}
    record PayRequest(Map<String, Boolean> accepted, String method, String cardToken, Boolean renewAutomatically) {}
    record Result(String status, String pixCode) {}
    record Outcome(boolean activated, String pixCode) {}

    private record Row(boolean confirmed, UUID couponId, boolean activated) {}
    private record Preview(long baseCents, Discount discount, long totalCents) {}
    private record Charge(UUID id, String method, long amountCents, String gatewayId, String status, LocalDate priceDay) {
        SignupActivation.Paid paid() {
            return new SignupActivation.Paid(id, method, gatewayId, priceDay, null, false);
        }
    }

    private final JdbcClient jdbc;
    private final Clock clock;
    private final SignupRateLimit limit;
    private final Prices prices;
    private final PaymentGateway gateway;
    private final SignupActivation activation;

    SignupFirstInvoice(@org.springframework.context.annotation.Lazy JdbcClient jdbc, Clock clock, SignupRateLimit limit, Prices prices, PaymentGateway gateway,
            SignupActivation activation) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.limit = limit;
        this.prices = prices;
        this.gateway = gateway;
        this.activation = activation;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(BRASILIA));
    }

    /** R2: 404 for unknown or expired (the same answer), 409 when the e-mail is not confirmed. */
    private Row load(UUID id) {
        Row row = jdbc.sql("select email_confirmed_at is not null, coupon_id, activated_at is not null from signup where id = :id and (activated_at is not null or expires_at > :now)")
                .param("id", id).param("now", now()).query((rs, n) -> new Row(rs.getBoolean(1), rs.getObject(2, UUID.class), rs.getBoolean(3))).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (!row.confirmed()) throw new ApiStatusException(ErrorCode.SIGNUP_EMAIL_PENDING);
        return row;
    }

    private Preview preview(Row row) {
        long base = prices.at(today()).baseCents();
        if (row.couponId() == null) return new Preview(base, null, base);
        Discount d = jdbc.sql("select kind, value, cycles_total from coupon where id = :c").param("c", row.couponId()).query((rs, n) -> {
            Discounts.Kind kind = Discounts.Kind.valueOf(rs.getString(1));
            return new Discount(kind.name(), rs.getLong(2), (Integer) rs.getObject(3), Discounts.abatement(kind, rs.getLong(2), base));
        }).single();
        return new Preview(base, d, base - d.cents());
    }

    View view(UUID id) {
        Row row = load(id);
        if (row.activated()) return new View("ACTIVE", 0, null, 0, List.of(), List.of(), null);
        Outcome outcome = settle(id);
        if (outcome.activated()) return new View("ACTIVE", 0, null, 0, List.of(), List.of(), null);
        Preview p = preview(row);
        return new View(outcome.pixCode() != null || pending(id) != null ? "PENDING" : "AWAITING", p.baseCents(), p.discount(), p.totalCents(),
                p.totalCents() == 0 ? List.of() : METHODS.stream().map(Enum::name).sorted().toList(), documents(), outcome.pixCode());
    }

    private static List<Doc> documents() {
        return DOCUMENTS.stream().map(k -> new Doc(k, DOCUMENT_VERSION)).toList();
    }

    Result pay(UUID id, PayRequest request, String key, String ip) {
        limit.hit(ip, SignupRateLimit.Kind.PAY);
        Row row = load(id);
        if (row.activated()) return new Result("PAID", null);
        List<ApiError.Field> errors = new ArrayList<>();
        if (key == null || key.isBlank()) errors.add(new ApiError.Field("Idempotency-Key", "obrigatório"));
        for (String kind : DOCUMENTS) {
            if (request == null || request.accepted() == null || !Boolean.TRUE.equals(request.accepted().get(kind))) errors.add(new ApiError.Field("accepted." + kind, "obrigatório"));
        }
        if (!errors.isEmpty()) throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, errors);
        String idem = key.strip();

        Charge same = jdbc.sql(CHARGE + " where signup_id = :id and idempotency_key = :k").param("id", id).param("k", idem).query(this::charge).optional().orElse(null);
        if (same != null) return again(id, same);
        if (settle(id).activated()) return new Result("PAID", null);
        if (pending(id) != null) throw new ApiStatusException(ErrorCode.PAYMENT_PENDING);

        Preview p = preview(row);
        PaymentMethod method = null;
        if (p.totalCents() > 0) {
            for (PaymentMethod m : METHODS) if (request.method() != null && m.name().equals(request.method())) method = m;
            if (method == null) throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, List.of(new ApiError.Field("method", "PIX, BOLETO ou CREDIT_CARD")));
            if (method == PaymentMethod.CREDIT_CARD && (request.cardToken() == null || request.cardToken().isBlank())) {
                throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, List.of(new ApiError.Field("cardToken", "obrigatório no cartão")));
            }
            if (!gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        for (String kind : DOCUMENTS) {
            jdbc.sql("insert into signup_acceptance (signup_id, kind, version, accepted_at, ip) values (:id, :k, :v, :now, :ip) on conflict (signup_id, kind, version) do nothing")
                    .param("id", id).param("k", kind).param("v", DOCUMENT_VERSION).param("now", now()).param("ip", ip).update();
        }
        if (p.totalCents() == 0) { // P7: nothing to charge
            activation.activate(id, null, ip);
            return new Result("PAID", null);
        }
        PaymentCharge charge;
        try {
            charge = gateway.createCharge("signup-" + id + "-" + idem, p.totalCents(), method, request.cardToken());
        } catch (IllegalStateException | IllegalArgumentException e) {
            throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        String status = charge.status() == PaymentStatus.APPROVED ? "PAID" : charge.status() == PaymentStatus.PENDING ? "PENDING" : "REFUSED";
        UUID chargeId = jdbc.sql("insert into signup_charge (signup_id, method, amount_cents, idempotency_key, gateway_charge_id, status, price_day, created_at, ip) "
                + "values (:id, :m, :a, :k, :g, :s, :d, :now, :ip) returning id").param("id", id).param("m", method.name()).param("a", p.totalCents()).param("k", idem)
                .param("g", charge.id()).param("s", status).param("d", today()).param("now", now()).param("ip", ip).query(UUID.class).single();
        if ("PAID".equals(status)) {
            activation.activate(id, new SignupActivation.Paid(chargeId, method.name(), charge.id(), today(), request.cardToken(),
                    method == PaymentMethod.CREDIT_CARD && !Boolean.FALSE.equals(request.renewAutomatically())), ip);
            return new Result("PAID", null);
        }
        return new Result(status, "PENDING".equals(status) ? charge.pixCode() : null);
    }

    /** Same key again: the same answer, without a new charge (R4). */
    private Result again(UUID id, Charge c) {
        return switch (c.status()) {
            case "PAID" -> {
                activation.activate(id, c.paid(), null);
                yield new Result("PAID", null);
            }
            case "PENDING" -> {
                Outcome o = settle(id);
                yield o.activated() ? new Result("PAID", null) : new Result("PENDING", o.pixCode());
            }
            default -> new Result("REFUSED", null);
        };
    }

    /**
     * D8: asks the provider about the pending charge and activates when it was approved; an expired or refused one frees a new attempt. A paid charge that was
     * not activated (failure after the charge) is activated here too. Used by the screen query and by the daily job.
     */
    Outcome settle(UUID id) {
        Charge c = jdbc.sql(CHARGE + " where signup_id = :id and status in ('PENDING', 'PAID') order by created_at desc limit 1").param("id", id).query(this::charge).optional()
                .orElse(null);
        if (c == null) return new Outcome(false, null);
        if ("PAID".equals(c.status())) {
            activation.activate(id, c.paid(), null);
            return new Outcome(true, null);
        }
        if (!gateway.isEnabled() || c.gatewayId() == null) return new Outcome(false, null);
        PaymentCharge seen;
        try {
            seen = gateway.consult(c.gatewayId());
        } catch (RuntimeException e) {
            return new Outcome(false, null);
        }
        if (seen.status() == PaymentStatus.APPROVED && seen.amountCents() == c.amountCents()) {
            activation.activate(id, c.paid(), null);
            return new Outcome(true, null);
        }
        if (seen.status() == PaymentStatus.EXPIRED || seen.status() == PaymentStatus.REFUSED) {
            jdbc.sql("update signup_charge set status = :s where id = :c").param("s", seen.status().name()).param("c", c.id()).update();
            return new Outcome(false, null);
        }
        return new Outcome(false, seen.pixCode());
    }

    private Charge pending(UUID id) {
        return jdbc.sql(CHARGE + " where signup_id = :id and status = 'PENDING' limit 1").param("id", id).query(this::charge).optional().orElse(null);
    }

    private static final String CHARGE = "select id, method, amount_cents, gateway_charge_id, status, price_day from signup_charge";

    private Charge charge(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Charge(rs.getObject(1, UUID.class), rs.getString(2), rs.getLong(3), rs.getString(4), rs.getString(5), rs.getObject(6, LocalDate.class));
    }
}
