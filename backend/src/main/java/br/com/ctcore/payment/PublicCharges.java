package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.signup.SignupRateLimit;
import br.com.ctcore.student.PortalFinance;
import br.com.ctcore.subscription.SubscriptionSituation;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-COB-21 (issue 1290): what the public payment link shows and does. One charge only, with the minimum to pay it: no internal id, last name, CPF, contact,
 * payer name or boleto address. A malformed code, an unknown one and one issued to who no longer pays answer the same 404, counted against the IP. Whoever
 * is logged in does not count: the organization comes from the code. The code is only searched by its hash and never logged.
 */
@Service
public class PublicCharges {
    /** The receipt of a paid charge; the public PDF of {@code code} carries the CPF masked (RN-COB-16). */
    record Receipt(int number, String suffix, String code) {}

    record Boleto(LocalDate dueOn) {}

    /**
     * {@code status}: OPEN, IN_REVIEW, PAID, CLOSED (canceled, renegotiated or refunded) or UNAVAILABLE (academy blocked); in the last two everything else
     * is null or false. {@code paidAt} and {@code receipt}: only when paid.
     */
    record View(String status, String academyName, String studentFirstName, String reference, LocalDate dueOn, Long amountCents, boolean online,
            boolean paymentUnderReview, Boleto pendingBoleto, OffsetDateTime paidAt, String timezone, Receipt receipt) {
        static View only(String status) {
            return new View(status, null, null, null, null, null, false, false, null, null, null, null);
        }
    }

    record Started(String checkoutUrl, OffsetDateTime expiresAt) {}

    private record Target(UUID organizationId, UUID chargeId, String hash) {}

    private record Row(String status, UUID unitId, String academy, String student, String reference, LocalDate dueOn, long amountCents, boolean held,
            String timezone, UUID linkPayer, UUID payer, String subscription) {
        /** What the page may show of this charge. */
        String situation() {
            if (subscription != null && SubscriptionSituation.valueOf(subscription).blocksAll()) return "UNAVAILABLE";
            return switch (status) {
                case "OPEN", "IN_REVIEW", "PAID" -> status;
                default -> "CLOSED";
            };
        }
    }

    private record Found(Target target, Row row) {}

    private record Paid(Receipt receipt, OffsetDateTime paidAt) {}

    /** The shape of {@link Codes#derived}: 32 bytes in base64url. */
    private static final Pattern CODE = Pattern.compile("[A-Za-z0-9_-]{43}");

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final SignupRateLimit limit;
    private final PortalPayments portal;
    private final PaymentAttempts attempts;
    private final Clock clock;

    public PublicCharges(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, SignupRateLimit limit, PortalPayments portal,
            PaymentAttempts attempts, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.limit = limit;
        this.portal = portal;
        this.attempts = attempts;
        this.clock = clock;
    }

    View view(String code, String ip) {
        limit.check(ip, SignupRateLimit.Kind.PAY_LINK);
        return open(code, ip, this::view);
    }

    /**
     * Starts the payment of the charge of the link with the same attempt, locks and duplicate handling of the portal. The attempt id is made here and no
     * account is recorded: the receipt goes to who pays the charge.
     */
    Started pay(String code, String ip) {
        limit.check(ip, SignupRateLimit.Kind.PAY_LINK);
        limit.hit(ip, SignupRateLimit.Kind.PAY_LINK_START);
        Found found = open(code, ip, Found::new);
        String situation = found.row().situation();
        if ("UNAVAILABLE".equals(situation)) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        if (!"OPEN".equals(situation)) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
        var attempt = attempts.start(found.target().organizationId(), found.row().unitId(), List.of(found.target().chargeId()), UUID.randomUUID(),
                new AuditActor(AuditActor.Type.SITE, null, null), ip);
        return new Started(attempt.checkoutUrl(), attempt.expiresAt());
    }

    /** The charge of the code, read in its organization's transaction; the 404 is counted outside of it, so it is not undone. */
    private <T> T open(String code, String ip, BiFunction<Target, Row, T> work) {
        if (!CODE.matcher(code).matches()) throw unknown(ip);
        String hash = Codes.hash(code);
        Target target = jdbc.sql("select organization_id, charge_id from public_charge_link(:hash)").param("hash", hash)
                .query((rs, n) -> new Target(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), hash))
                .optional().orElseThrow(() -> unknown(ip));
        return scoped(target, () -> row(target).map(row -> work.apply(target, row))).orElseThrow(() -> unknown(ip));
    }

    private ApiStatusException unknown(String ip) {
        limit.record(ip, SignupRateLimit.Kind.PAY_LINK);
        return new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private <T> T scoped(Target target, Supplier<T> work) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(target.organizationId()))) {
            return transactions.execute(work);
        }
    }

    /**
     * Empty when the link was issued to who no longer pays the charge (RN-RSP-05): compared with who pays today, or with who was recorded in the payment
     * when it is paid.
     */
    private Optional<Row> row(Target target) {
        return jdbc.sql("select c.status, c.unit_id, o.name, s.name, coalesce(nullif(" + PortalFinance.REFERENCE + ", ''), 'Cobrança'), c.due_on, c.amount_cents, "
                + Charges.heldByPayment("c") + ", u.timezone, l.payer_guardian_id, case when c.status = 'PAID' then c.payer_guardian_id else "
                + Charges.payerGuardian("c", "s") + " end, (select status from subscription where organization_id = c.organization_id) "
                + "from charge_pay_link l join charge c on c.organization_id = l.organization_id and c.id = l.charge_id "
                + "join organization o on o.id = c.organization_id join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id" + PortalFinance.JOIN
                + "where l.organization_id = :org and l.charge_id = :id and l.code_hash = :hash")
                .param("org", target.organizationId()).param("id", target.chargeId()).param("hash", target.hash()).param("now", OffsetDateTime.now(clock))
                .query((rs, n) -> new Row(rs.getString(1), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4), rs.getString(5),
                        rs.getObject(6, LocalDate.class), rs.getLong(7), rs.getBoolean(8), rs.getString(9), rs.getObject(10, UUID.class),
                        rs.getObject(11, UUID.class), rs.getString(12)))
                .optional().filter(row -> Objects.equals(row.linkPayer(), row.payer()));
    }

    private View view(Target target, Row row) {
        String situation = row.situation();
        if ("CLOSED".equals(situation) || "UNAVAILABLE".equals(situation)) return View.only(situation);
        boolean open = "OPEN".equals(situation);
        UUID org = target.organizationId();
        Paid paid = "PAID".equals(situation) ? paid(target).orElse(null) : null;
        Boleto boleto = null;
        if (open) {
            PortalFinance.Boleto pending = portal.pendingBoleto(org, List.of(target.chargeId()));
            if (pending != null) boleto = new Boleto(pending.dueOn());
        }
        return new View(situation, row.academy(), row.student().strip().split("\\s+")[0], row.reference(), row.dueOn(), row.amountCents(),
                open && portal.online(org, row.unitId()), open && row.held(), boleto, paid == null ? null : paid.paidAt(), row.timezone(),
                paid == null ? null : paid.receipt());
    }

    private Optional<Paid> paid(Target target) {
        return jdbc.sql("select r.number, r.suffix, r.code, p.paid_at from payment p join payment_latest_receipt r on r.organization_id = p.organization_id "
                + "and r.payment_id = p.id where p.organization_id = :org and p.charge_id = :id order by (p.status = 'CONFIRMED') desc, p.paid_at desc limit 1")
                .param("org", target.organizationId()).param("id", target.chargeId())
                .query((rs, n) -> new Paid(new Receipt(rs.getInt(1), rs.getString(2), rs.getString(3)), rs.getObject(4, OffsetDateTime.class)))
                .optional();
    }
}
