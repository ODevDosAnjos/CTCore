package br.com.ctcore.billing;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.reason.Reasons.Context;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-COB-02: painel da cobrança, cancelar (RN-COB-10) e renegociar (RN-COB-09). Só COLLECTIONS FULL na unidade da cobrança; as linhas envolvidas são travadas
 * ({@code for update}) e cada pedido é tudo ou nada. Cobrança paga, estornada, renegociada ou em conferência nunca muda (RN-COB-08). O Administrador só cancela
 * e estorna com a chave liberada no vínculo (RN-ACE-32): primeiro o alcance (404), depois a chave (403), antes de qualquer gravação.
 */
@Service
public class ChargeActions {
    static final int MAX_INSTALLMENTS = 6;

    public record Ref(UUID id, String type, LocalDate referenceMonth, LocalDate dueOn, long amountCents, String status) {}

    public record Named(UUID id, String name) {}

    /**
     * {@code periodStart} e {@code periodEnd} (o primeiro dia não coberto) só na mensalidade; {@code proratedDays} são os dias cobrados à parte (RN-PLA-10) e
     * {@code proratedCents}, quanto deles está no valor.
     */
    public record Composition(Named plan, long planCents, String benefitType, long benefitCents, long amountCents, LocalDate periodStart, LocalDate periodEnd,
            int proratedDays, long proratedCents) {}

    public record Payer(UUID id, String name, String kind, String email) {}

    /** Issue 104: o recibo vigente do pagamento (o de maior sufixo); {@code canceled} quando um estorno o cancelou (total ou contestação). */
    public record Receipt(int number, String code, String suffix, boolean canceled) {}

    public record PaymentView(UUID id, long amountCents, String method, String origin, OffsetDateTime paidAt, Named registeredBy, String observation, String status,
            Receipt receipt, long refundedCents) {}

    /** RF-PAG-08 (issue 104): um estorno; {@code reason} e {@code reasonText} nulos na contestação perdida (origem CHARGEBACK), feita pelo sistema. */
    public record RefundView(long amountCents, String kind, String origin, String reason, String reasonText, OffsetDateTime refundedAt, Named refundedBy) {}

    public record Actions(boolean cancel, boolean renegotiate, boolean registerPayment, boolean refund) {}

    public record ReminderView(String kind, String channel, String status, String reason, OffsetDateTime createdAt, Named sentBy) {}


    public record Detail(Charges.Row charge, LocalDate createdOn, int toleranceDays, Composition composition, Payer payer, Ref origin, List<Ref> replacedBy, String reason, String reasonText, OffsetDateTime canceledAt,
            Named canceledBy, Named renegotiatedBy, OffsetDateTime renegotiatedAt, List<PaymentView> payments, List<RefundView> refunds, List<ReminderView> reminders, Actions actions) {}

    public record RenegotiateInput(List<UUID> chargeIds, Long amountCents, String firstDueOn, Integer installments, String reason, String reasonText) {}

    public record BatchCancelInput(List<UUID> chargeIds, String reason, String reasonText) {}

    public record BatchCanceled(int canceled, int alreadyCanceled) {}

    private record Locked(UUID id, UUID unit, UUID student, UUID payer, UUID modalityRow, LocalDate reference, LocalDate dueOn, long amount, String status) {}

    private record Extra(int tolerance, String planName, UUID planId, long planCents, String benefitType, long benefitCents, UUID payerGuardian, String payerName,
            UUID origin, String reason, String reasonCode, OffsetDateTime canceledAt, UUID canceledBy, String canceledByName, String status, UUID renegotiation, LocalDate createdOn,
            String payerEmail, UUID renegotiatedBy, String renegotiatedByName, OffsetDateTime renegotiatedAt, LocalDate periodStart, LocalDate periodEnd, int proratedDays,
            long proratedCents) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Charges charges;
    private final Clock clock;

    public ChargeActions(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Charges charges, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.charges = charges;
        this.clock = clock;
    }

    private void requireCollections(AccountPrincipal who) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    private void requireFull(AccountPrincipal who, UUID unit) {
        if (permissions.grant(who, Permission.COLLECTIONS, unit) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    /** R1: o painel; 404 para cobrança inexistente, de outra organização ou de unidade fora do alcance. */
    public Detail detail(AccountPrincipal who, UUID id) {
        requireCollections(who);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            UUID unit = jdbc.sql("select unit_id from charge where organization_id = :org and id = :id").param("org", org).param("id", id).query(UUID.class).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            requireFull(who, unit);
            return read(who, id);
        });
    }

    private Detail read(AccountPrincipal who, UUID id) {
        UUID org = who.organizationId();
        Charges.Row row = charges.one(org, id);
        Extra x = jdbc.sql("select c.tolerance_days, pl.name, c.plan_id, c.plan_cents, c.benefit_type, c.benefit_cents, g.id, g.name, c.origin_charge_id, c.reason, c.reason_code, "
                + "c.canceled_at, c.canceled_by_account_id, a.name, c.status, c.renegotiation_id, (c.created_at at time zone u.timezone)::date, " + Charges.payerEmail("c", "s", "pa") + ", c.renegotiated_by_account_id, ra.name, c.renegotiated_at, "
                + "c.period_start, c.period_end, c.prorated_days, " + Charges.PRORATED_CENTS + " "
                + "from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                + "left join plan pl on pl.id = c.plan_id "
                + "left join guardian g on g.id = " + Charges.payerGuardian("c", "s") + " left join account pa on pa.id = g.account_id left join account a on a.id = c.canceled_by_account_id left join account ra on ra.id = c.renegotiated_by_account_id "
                + "where c.organization_id = :org and c.id = :id").param("org", org).param("id", id).param("now", OffsetDateTime.now(clock))
                .query((rs, n) -> new Extra(rs.getInt(1), rs.getString(2), rs.getObject(3, UUID.class), rs.getLong(4), rs.getString(5), rs.getLong(6),
                        rs.getObject(7, UUID.class), rs.getString(8), rs.getObject(9, UUID.class), rs.getString(10), rs.getString(11), rs.getObject(12, OffsetDateTime.class),
                        rs.getObject(13, UUID.class), rs.getString(14), rs.getString(15), rs.getObject(16, UUID.class), rs.getObject(17, LocalDate.class), rs.getString(18),
                        rs.getObject(19, UUID.class), rs.getString(20), rs.getObject(21, OffsetDateTime.class), rs.getObject(22, LocalDate.class),
                        rs.getObject(23, LocalDate.class), rs.getInt(24), rs.getLong(25))).single();
        Payer payer = x.payerGuardian() == null ? new Payer(row.student().id(), row.student().name(), "STUDENT", x.payerEmail()) : new Payer(x.payerGuardian(), x.payerName(), "GUARDIAN", x.payerEmail());
        String refSql = "select id, type, reference_month, due_on, amount_cents, status from charge where organization_id = :org and ";
        Ref origin = x.origin() == null ? null : jdbc.sql(refSql + "id = :id").param("org", org).param("id", x.origin()).query(ChargeActions::ref).optional().orElse(null);
        // ponytail: uma parcela renegociada de novo perde o vínculo do grupo anterior (um só renegotiation_id); a origem segue pela cobrança de origem.
        List<Ref> replaced = !"RENEGOTIATED".equals(x.status()) || x.renegotiation() == null ? List.of()
                : jdbc.sql(refSql + "renegotiation_id = :r and id <> :id and origin = 'RENEGOTIATION' and status <> 'RENEGOTIATED' order by due_on, id")
                        .param("org", org).param("r", x.renegotiation()).param("id", id).query(ChargeActions::ref).list();
        List<PaymentView> payments = jdbc.sql("select p.id, p.amount_cents, p.method, p.origin, p.paid_at, p.registered_by_account_id, a.name, p.observation, p.status, r.number, r.code, "
                + "r.suffix, r.canceled, coalesce((select sum(f.amount_cents) from payment_refund f where f.organization_id = p.organization_id and f.payment_id = p.id), 0) "
                + "from payment p left join payment_latest_receipt r on r.payment_id = p.id left join account a on a.id = p.registered_by_account_id "
                + "where p.organization_id = :org and p.charge_id = :id order by p.paid_at, p.id").param("org", org).param("id", id)
                .query((rs, n) -> new PaymentView(rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getObject(5, OffsetDateTime.class),
                        rs.getObject(6, UUID.class) == null ? null : new Named(rs.getObject(6, UUID.class), rs.getString(7)), rs.getString(8), rs.getString(9),
                        rs.getObject(10) == null ? null : new Receipt(rs.getInt(10), rs.getString(11), rs.getString(12), rs.getBoolean(13)), rs.getLong(14))).list();
        List<RefundView> refunds = jdbc.sql("select f.amount_cents, f.kind, f.origin, f.reason_code, f.reason, f.refunded_at, f.refunded_by_account_id, a.name from payment_refund f "
                + "join receipt r on r.id = f.canceled_receipt_id left join account a on a.id = f.refunded_by_account_id "
                // No mesmo instante (relógio fixo), a ordem é a da cadeia de recibos do pagamento: cada estorno cancela o sufixo seguinte.
                + "where f.organization_id = :org and f.charge_id = :id order by f.refunded_at, r.suffix, f.id")
                .param("org", org).param("id", id).query((rs, n) -> new RefundView(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                        rs.getObject(6, OffsetDateTime.class), rs.getObject(7, UUID.class) == null ? null : new Named(rs.getObject(7, UUID.class), rs.getString(8)))).list();
        List<ReminderView> reminders = jdbc.sql("select r.kind, r.channel, r.status, r.reason, r.created_at, r.sent_by_account_id, a.name from charge_reminder r "
                + "left join account a on a.id = r.sent_by_account_id where r.organization_id = :org and r.charge_id = :id order by r.created_at desc, r.id")
                .param("org", org).param("id", id).query((rs, n) -> new ReminderView(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getObject(5, OffsetDateTime.class),
                        rs.getObject(6, UUID.class) == null ? null : new Named(rs.getObject(6, UUID.class), rs.getString(7)))).list();
        boolean open = "OPEN".equals(x.status());
        UUID unit = row.unit().id();
        return new Detail(row, x.createdOn(), x.tolerance(), new Composition(x.planId() == null ? null : new Named(x.planId(), x.planName()), x.planCents(), x.benefitType(), x.benefitCents(),
                row.amountCents(), x.periodStart(), x.periodEnd(), x.proratedDays(), x.proratedCents()), payer, origin, replaced, x.reasonCode(), x.reason(), x.canceledAt(),
                x.canceledBy() == null ? null : new Named(x.canceledBy(), x.canceledByName()),
                x.renegotiatedBy() == null ? null : new Named(x.renegotiatedBy(), x.renegotiatedByName()), x.renegotiatedAt(), payments, refunds, reminders,
                // RN-PAG-14 (issue 1005): o pagamento online só se estorna no provedor.
                new Actions(open && allowed(who, Permission.CHARGE_CANCEL, unit), open && allowed(who, Permission.RENEGOTIATION, unit), open,
                        "PAID".equals(x.status()) && allowed(who, Permission.REFUND, unit) && !paidOnline(org, id)));
    }

    private boolean allowed(AccountPrincipal who, Permission permission, UUID unit) {
        return permissions.grant(who, permission, unit) != Access.NONE;
    }

    private boolean paidOnline(UUID org, UUID charge) {
        return jdbc.sql("select count(*) > 0 from payment p join provider_payment pp on pp.organization_id = p.organization_id and p.external_id = pp.provider_payment_id || ':' || p.charge_id "
                + "where p.organization_id = :org and p.charge_id = :id and p.status = 'CONFIRMED'").param("org", org).param("id", charge).query(Boolean.class).single();
    }

    private static Ref ref(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Ref(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, LocalDate.class), rs.getObject(4, LocalDate.class), rs.getLong(5), rs.getString(6));
    }

    /** R4 a R6, R9, R10. */
    public Detail cancel(AccountPrincipal who, UUID id, String reason, String reasonText, String ip) {
        requireCollections(who);
        Clean why = Reasons.validate(Context.CANCEL_CHARGE, reason, reasonText);
        return transactions.execute(() -> {
            cancelLocked(who, id, why, ip);
            return read(who, id);
        });
    }

    /** RN-COB-10 em lote (issue 799): um motivo para todas, tudo ou nada. A já cancelada não muda e é contada à parte. */
    public BatchCanceled cancelBatch(AccountPrincipal who, BatchCancelInput in, String ip) {
        requireCollections(who);
        Clean why = Reasons.validate(Context.CANCEL_CHARGE, in == null ? null : in.reason(), in == null ? null : in.reasonText());
        List<UUID> ids = BatchIds.require("chargeIds", in.chargeIds());
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            List<Locked> found = lock(org, ids);
            if (found.size() != ids.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            for (Locked c : found) requireFull(who, c.unit());
            for (Locked c : found) permissions.require(who, Permission.CHARGE_CANCEL, c.unit());
            for (Locked c : found) {
                if ("OPEN".equals(c.status()) || "CANCELED".equals(c.status())) continue;
                String name = jdbc.sql("select name from student where organization_id = :org and id = :id").param("org", org).param("id", c.student()).query(String.class).single();
                throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("chargeIds[" + ids.indexOf(c.id()) + "]", name + ": a cobrança não está em aberto")));
            }
            int canceled = 0;
            for (Locked c : found) if (cancel(c, actor(who), why, ip)) canceled++;
            return new BatchCanceled(canceled, found.size() - canceled);
        });
    }

    /** Cancela dentro da transação em curso (também usada ao encerrar a modalidade). Devolve falso quando já estava cancelada (sem efeito, sem auditoria). */
    public boolean cancelLocked(AccountPrincipal who, UUID id, Clean reason, String ip) {
        Locked c = lock(who.organizationId(), List.of(id)).stream().findFirst().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        requireFull(who, c.unit());
        permissions.require(who, Permission.CHARGE_CANCEL, c.unit());
        return cancel(c, actor(who), reason, ip);
    }

    /** Igual ao anterior, para quem já foi autorizado (encerramento automático, ator sistema). */
    public boolean cancelLocked(UUID org, AuditActor actor, UUID id, Clean reason, String ip) {
        Locked c = lock(org, List.of(id)).stream().findFirst().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        return cancel(c, actor, reason, ip);
    }

    private boolean cancel(Locked c, AuditActor actor, Clean reason, String ip) {
        if ("CANCELED".equals(c.status())) return false;
        if (!"OPEN".equals(c.status())) throw new ApiStatusException(ErrorCode.CONFLICT);
        jdbc.sql("update charge set status = 'CANCELED', reason = :reason, reason_code = :code, canceled_at = :now, canceled_by_account_id = :by where id = :id")
                .param("reason", reason.text()).param("code", reason.code()).param("now", OffsetDateTime.now(clock)).param("by", actor.accountId()).param("id", c.id()).update();
        audit.record(AuditEntry.coded(actor, "charge.canceled", "charge", c.id().toString(), c.unit(), snapshot(c),
                Map.of("status", "CANCELED", "amountCents", c.amount(), "dueOn", c.dueOn().toString()), reason, ip));
        return true;
    }

    private static Map<String, Object> snapshot(Locked c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("status", c.status());
        m.put("amountCents", c.amount());
        m.put("dueOn", c.dueOn().toString());
        return m;
    }

    private List<Locked> lock(UUID org, List<UUID> ids) {
        return jdbc.sql("select id, unit_id, student_id, payer_guardian_id, enrollment_modality_id, reference_month, due_on, amount_cents, status from charge "
                + "where organization_id = :org and id in (:ids) order by id for update").param("org", org).param("ids", ids)
                .query((rs, n) -> new Locked(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getObject(4, UUID.class),
                        rs.getObject(5, UUID.class), rs.getObject(6, LocalDate.class), rs.getObject(7, LocalDate.class), rs.getLong(8), rs.getString(9))).list();
    }

    /** R7 a R10 (D4): as originais viram Renegociadas e nascem as parcelas; devolve as linhas novas, no formato da lista. */
    public List<Charges.Row> renegotiate(AccountPrincipal who, RenegotiateInput in, String ip) {
        requireCollections(who);
        Clean why = Reasons.validate(Context.RENEGOTIATE, in == null ? null : in.reason(), in == null ? null : in.reasonText());
        if (in.chargeIds() == null || in.chargeIds().isEmpty() || in.chargeIds().contains(null) || new HashSet<>(in.chargeIds()).size() != in.chargeIds().size()) {
            throw new ApiValidationException("chargeIds", "uma ou mais cobranças, sem repetir");
        }
        int n = in.installments() == null ? 0 : in.installments();
        if (n < 1 || n > MAX_INSTALLMENTS) throw new ApiValidationException("installments", "de 1 a " + MAX_INSTALLMENTS);
        LocalDate first;
        try {
            first = Dates.parse(in.firstDueOn());
        } catch (DateTimeParseException | NullPointerException e) {
            throw new ApiValidationException("firstDueOn", "data inválida");
        }
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            ChargeLocks.lock(jdbc, org, in.chargeIds());
            List<Locked> found = lock(org, in.chargeIds());
            if (found.size() != in.chargeIds().size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            for (Locked c : found) requireFull(who, c.unit());
            for (Locked c : found) permissions.require(who, Permission.RENEGOTIATION, c.unit());
            Locked head = found.stream().min(Comparator.comparing(Locked::dueOn).thenComparing(Locked::id)).orElseThrow();
            if (found.stream().anyMatch(c -> !c.unit().equals(head.unit()) || !c.student().equals(head.student()))) {
                throw new ApiValidationException("chargeIds", "do mesmo aluno e da mesma academia");
            }
            // RN-COB-09, RN-INA-01: as parcelas têm uma modalidade só; misturar tiraria dívida do bloqueio ou a passaria para outra modalidade.
            if (found.stream().anyMatch(c -> !Objects.equals(c.modalityRow(), head.modalityRow()))) {
                throw new ApiValidationException("chargeIds", "da mesma modalidade, sem misturar mensalidade com avulsa ou taxa");
            }
            long sum = found.stream().mapToLong(Locked::amount).sum();
            if (in.amountCents() != null && found.size() > 1 && in.amountCents() != sum) throw new ApiValidationException("amountCents", "só muda com uma cobrança");
            long total = in.amountCents() == null ? sum : in.amountCents();
            if (total <= 0) throw new ApiValidationException("amountCents", "maior que zero");
            if (total > OneOffCharges.MAX_CENTS) throw new ApiValidationException("amountCents", "até " + OneOffCharges.MAX_CENTS + " centavos");
            if (total < n) throw new ApiValidationException("installments", "ao menos 1 centavo por parcela");
            String zone = jdbc.sql("select timezone from unit where id = :id").param("id", head.unit()).query(String.class).single();
            if (first.isBefore(LocalDate.now(clock.withZone(ZoneId.of(zone))))) throw new ApiValidationException("firstDueOn", "não pode ser anterior a hoje");
            if (found.stream().anyMatch(c -> !"OPEN".equals(c.status()))) throw new ApiStatusException(ErrorCode.CONFLICT);

            UUID group = UUID.randomUUID();
            for (Locked c : found) {
                jdbc.sql("update charge set status = 'RENEGOTIATED', reason = :reason, reason_code = :code, renegotiation_id = :g, renegotiated_at = :now, renegotiated_by_account_id = :by where id = :id").param("reason", why.text()).param("code", why.code()).param("g", group)
                        .param("now", OffsetDateTime.now(clock)).param("by", who.accountId()).param("id", c.id()).update();
            }
            long base = total / n, rest = total % n;
            List<UUID> created = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                UUID id = UUID.randomUUID();
                created.add(id);
                jdbc.sql("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, enrollment_modality_id, reference_month, due_on, amount_cents, "
                        + "origin, origin_charge_id, renegotiation_id, created_by_account_id, reason, reason_code) values (:id, :org, :unit, :student, :payer, 'INSTALLMENT', :row, :ref, :due, "
                        + ":amount, 'RENEGOTIATION', :origin, :g, :by, :why, :code)").param("id", id).param("org", org).param("unit", head.unit()).param("student", head.student())
                        .param("payer", head.payer()).param("row", head.modalityRow()).param("ref", head.reference()).param("due", first.plusMonths(i))
                        .param("amount", i == 0 ? base + rest : base).param("origin", head.id()).param("g", group).param("by", who.accountId()).param("why", why.text()).param("code", why.code()).update();
            }
            audit.record(AuditEntry.coded(actor(who), "charge.renegotiated", "charge", head.id().toString(), head.unit(), snapshot(head),
                    Map.of("status", "RENEGOTIATED", "amountCents", total, "dueOn", first.toString(), "originalIds", found.stream().map(c -> c.id().toString()).toList(),
                            "newIds", created.stream().map(UUID::toString).toList(), "installments", n), why, ip));
            return created.stream().map(id -> charges.one(org, id)).toList();
        });
    }
}
