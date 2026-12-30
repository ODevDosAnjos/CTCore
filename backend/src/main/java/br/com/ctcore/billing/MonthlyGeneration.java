package br.com.ctcore.billing;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.reason.Reasons;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-COB-01 e 02: cada unidade tem um dia de vencimento só; a mensalidade de cada modalidade ativa nasce no dia 1º do mês de referência e vence no dia da
 * unidade. O ponteiro {@code next_charge_ref} é o próximo mês a gerar (nulo = mês corrente). A mesma conta serve à tarefa (mês corrente), à prévia (mês
 * seguinte, sem gravar) e ao cancelamento pela prévia; o "hoje" é o do fuso da unidade. Nenhum caminho gera mês posterior ao corrente (RN-COB-06 retirada).
 */
@Service
public class MonthlyGeneration {
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    private static final String FROM = "from enrollment_modality em join student s on s.id = em.student_id and s.organization_id = em.organization_id "
            + "join modality m on m.id = em.modality_id join plan p on p.id = em.plan_id left join plan np on np.id = em.next_plan_id "
            + "left join benefit b on b.enrollment_modality_id = em.id and b.status = 'ACTIVE' "
            + "left join student_guardian sg on sg.student_id = em.student_id and sg.financial "
            + "where em.organization_id = :org and em.unit_id = :unit and em.status = 'ACTIVE' and not " + Charges.closing("em");

    /** Resultado de uma execução; {@code failedUnits} só a tarefa preenche. */
    public record Run(int created, int skippedZero, int skippedExisting, int failedUnits) {
        Run plus(Run other) {
            return new Run(created + other.created, skippedZero + other.skippedZero, skippedExisting + other.skippedExisting, failedUnits + other.failedUnits);
        }
    }

    public record Created(UUID id, UUID modalityRowId, String type, UUID unitId, LocalDate referenceMonth, LocalDate dueOn, int toleranceDays, long amountCents) {}

    public record Line(UUID studentId, String student, UUID modalityRowId, String modality, String unit, String plan, long discountCents, long amountCents,
            LocalDate referenceMonth, boolean adjustable) {}

    public record Day(LocalDate dueOn, LocalDate generatesOn, int count, long totalCents, long previousTotalCents, List<Line> lines) {}

    public record Skipped(UUID studentId, String student, String modality, String unit, LocalDate referenceMonth, String reason) {}

    public record Preview(LocalDate referenceMonth, List<Day> days, int count, long totalCents, long previousMonthTotalCents, List<Skipped> skipped) {}

    /** {@code referenceMonth}: o mês que a prévia mostrou; tem de ser o mês seguinte ao corrente e o próximo a gerar da modalidade, senão 409 (D5). */
    public record CancelNext(String reason, String reasonText, String referenceMonth) {}

    public record Canceled(UUID chargeId, LocalDate referenceMonth) {}

    private record Row(UUID id, UUID studentId, String student, String modality, UUID planId, String planName, long planCents, UUID nextPlanId, String nextPlanName,
            long nextPlanCents, LocalDate pointer, UUID benefitId, String benefitType, long benefitValue, LocalDate benefitUntil, UUID guardianId, boolean minor) {}

    private record Planned(Row row, ChargePricing.Composition value, String planName, UUID payer, LocalDate ref, LocalDate dueOn) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final ScopedAudit scopedAudit;
    private final Clock clock;

    public MonthlyGeneration(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, ScopedAudit scopedAudit,
            Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.scopedAudit = scopedAudit;
        this.clock = clock;
    }

    private LocalDate today(UUID unit) {
        String zone = jdbc.sql("select timezone from unit where id = :unit").param("unit", unit).query(String.class).single();
        return LocalDate.now(clock.withZone(ZoneId.of(zone)));
    }

    /**
     * A mensalidade do mês {@code ref} de cada modalidade cujo ponteiro é nulo ou não passa de {@code ref} (modalidade com ponteiro em mês posterior não entra).
     * Meses anteriores a {@code ref} que ficaram sem gerar não são criados (D3). Com {@code lock}, trava as linhas (duas execuções não repetem).
     */
    private List<Planned> plan(UUID org, UUID unit, LocalDate today, LocalDate ref, UUID onlyRow, boolean lock) {
        int dueDay = jdbc.sql("select due_day from unit_settings where unit_id = :unit").param("unit", unit).query(Integer.class).single();
        LocalDate due = ref.withDayOfMonth(dueDay);
        String sql = "select em.id, em.student_id, s.name, m.name, em.plan_id, p.name, p.value_cents, em.next_plan_id, np.name, coalesce(np.value_cents, 0), "
                + "em.next_charge_ref, b.id, b.type, coalesce(b.value, 0), b.valid_until, sg.guardian_id, "
                + "(s.birth_date + interval '18 years')::date > cast(:today as date) " + FROM
                + " and (em.next_charge_ref is null or em.next_charge_ref <= cast(:ref as date))" + (onlyRow == null ? "" : " and em.id = :row") + " order by em.id"
                + (lock ? " for update of em" : "");
        var query = jdbc.sql(sql).param("org", org).param("unit", unit).param("today", today).param("ref", ref);
        if (onlyRow != null) query = query.param("row", onlyRow);
        List<Row> rows = query.query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4),
                rs.getObject(5, UUID.class), rs.getString(6), rs.getLong(7), rs.getObject(8, UUID.class), rs.getString(9), rs.getLong(10),
                rs.getObject(11, LocalDate.class), rs.getObject(12, UUID.class), rs.getString(13), rs.getLong(14), rs.getObject(15, LocalDate.class),
                rs.getObject(16, UUID.class), rs.getBoolean(17))).list();
        List<Planned> items = new ArrayList<>();
        // RN-COB-03: vale o benefício da data da geração: hoje na tarefa, o dia 1º que vem na prévia e no cancelamento por ela.
        LocalDate generatesOn = ref.isAfter(today) ? ref : today;
        for (Row r : rows) {
            if (r.minor() && r.guardianId() == null) throw new IllegalStateException("minor student without a financial guardian: " + r.studentId());
            // RN-MAT-15: a troca de plano agendada vale a partir da primeira mensalidade gerada.
            boolean promote = r.nextPlanId() != null;
            UUID planId = promote ? r.nextPlanId() : r.planId();
            String planName = promote ? r.nextPlanName() : r.planName();
            long planCents = promote ? r.nextPlanCents() : r.planCents();
            var benefit = r.benefitId() == null ? null : new ChargePricing.BenefitTerms(r.benefitId(), r.benefitType(), r.benefitValue(), r.benefitUntil(), false);
            items.add(new Planned(r, ChargePricing.compose(planId, planCents, benefit, generatesOn), planName, r.minor() ? r.guardianId() : null, ref, due));
        }
        return items;
    }

    /** Grava as candidatas de valor maior que zero (idempotente: o que já existe é pulado, RN-COB-05) e leva o ponteiro ao mês seguinte. */
    private Run apply(List<Planned> plan, UUID org, UUID unit, UUID by, String origin, List<Created> out) {
        int created = 0, zero = 0, existing = 0;
        for (Planned p : plan) {
            jdbc.sql("update enrollment_modality set next_charge_ref = :ref, "
                    + "plan_id = case when next_plan_id is not null then next_plan_id else plan_id end, next_plan_id = null where id = :id")
                    .param("ref", p.ref().plusMonths(1)).param("id", p.row().id()).update();
            if (p.value().amountCents() == 0) {
                zero++;
                continue;
            }
            UUID id = UUID.randomUUID();
            int inserted = jdbc.sql("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, enrollment_modality_id, plan_id, benefit_id, "
                    + "benefit_type, benefit_value, reference_month, due_on, plan_cents, benefit_cents, amount_cents, origin, created_by_account_id) "
                    + "values (:id, :org, :unit, :student, :payer, 'MONTHLY', :row, :plan, :benefit, :benefitType, :benefitValue, :ref, :due, :planCents, :benefitCents, "
                    + ":amount, :origin, :by) "
                    + "on conflict do nothing")
                    .param("id", id).param("org", org).param("unit", unit).param("student", p.row().studentId()).param("payer", p.payer()).param("row", p.row().id())
                    .param("plan", p.value().planId()).param("benefit", p.value().benefitId()).param("benefitType", p.value().benefitType())
                    .param("benefitValue", p.value().benefitValue()).param("ref", p.ref()).param("due", p.dueOn())
                    .param("planCents", p.value().planCents()).param("benefitCents", p.value().benefitCents()).param("amount", p.value().amountCents())
                    .param("origin", origin).param("by", by).update();
            if (inserted == 0) {
                existing++;
            } else {
                created++;
                out.add(new Created(id, p.row().id(), "MONTHLY", unit, p.ref(), p.dueOn(), 0, p.value().amountCents()));
            }
        }
        return new Run(created, zero, existing, 0);
    }

    /** RN-COB-02: a rodada diária de uma unidade (chamada dentro da transação da organização) cria só o mês corrente; audita como sistema. */
    public Run runUnit(UUID org, UUID unit) {
        LocalDate today = today(unit);
        Run run = apply(plan(org, unit, today, today.withDayOfMonth(1), null, true), org, unit, null, "GENERATION", new ArrayList<>());
        scopedAudit.record(org, new AuditEntry(SYSTEM, "charge.generation_run", "unit", unit.toString(), unit, Map.of(),
                Map.of("date", today.toString(), "created", run.created(), "skippedZero", run.skippedZero(), "skippedExisting", run.skippedExisting()), null, null));
        return run;
    }

    private record Unit(UUID id, String name) {}

    /** RF-COB-03: as mensalidades que nascem no próximo dia 1º (mês seguinte ao corrente, no fuso da unidade), sem gravar nada. Sem unidade: todas ao alcance. */
    public Preview preview(AccountPrincipal who, UUID unitId) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        LocalDate fallback = LocalDate.now(clock).withDayOfMonth(1).plusMonths(1);
        if (unitId != null && permissions.grant(who, Permission.COLLECTIONS, unitId) == Access.NONE) return new Preview(fallback, List.of(), 0, 0, 0, List.of());
        return transactions.execute(() -> {
            List<Unit> units = jdbc.sql("select id, name from unit where organization_id = :org and " + (unitId == null ? "active" : "id = :unit") + " order by name, id")
                    .params(unitId == null ? Map.of("org", who.organizationId()) : Map.of("org", who.organizationId(), "unit", unitId))
                    .query((rs, n) -> new Unit(rs.getObject(1, UUID.class), rs.getString(2))).list();
            if (unitId == null) units = units.stream().filter(u -> permissions.grant(who, Permission.COLLECTIONS, u.id()) != Access.NONE).toList();
            LocalDate month = fallback;
            Map<LocalDate, List<Line>> lines = new TreeMap<>();
            Map<LocalDate, Long> previousByDay = new HashMap<>();
            List<Skipped> skipped = new ArrayList<>();
            long total = 0, previousTotal = 0;
            int count = 0;
            for (Unit unit : units) {
                LocalDate today = today(unit.id());
                LocalDate ref = today.withDayOfMonth(1).plusMonths(1);
                month = ref;
                LocalDate dueOn = null;
                for (Planned p : plan(who.organizationId(), unit.id(), today, ref, null, false)) {
                    var v = p.value();
                    if (v.amountCents() == 0) {
                        skipped.add(new Skipped(p.row().studentId(), p.row().student(), p.row().modality(), unit.name(), p.ref(), "FULL_BENEFIT"));
                        continue;
                    }
                    dueOn = p.dueOn();
                    // D5: só se cancela pela prévia a mensalidade para a qual o ponteiro já aponta.
                    lines.computeIfAbsent(dueOn, d -> new ArrayList<>()).add(new Line(p.row().studentId(), p.row().student(), p.row().id(), p.row().modality(), unit.name(),
                            p.planName(), v.benefitCents(), v.amountCents(), p.ref(), ref.equals(p.row().pointer())));
                    total += v.amountCents();
                    count++;
                }
                skipped.addAll(closed(who.organizationId(), unit, ref));
                long previous = jdbc.sql("select coalesce(sum(amount_cents), 0) from charge where organization_id = :org and unit_id = :unit "
                        + "and type = 'MONTHLY' and reference_month = :ref and status <> 'CANCELED'")
                        .param("org", who.organizationId()).param("unit", unit.id()).param("ref", ref.minusMonths(1)).query(Long.class).single();
                previousTotal += previous;
                if (dueOn != null) previousByDay.merge(dueOn, previous, Long::sum);
            }
            LocalDate ref = month;
            List<Day> days = lines.entrySet().stream().map(e -> new Day(e.getKey(), e.getKey().withDayOfMonth(1), e.getValue().size(),
                    e.getValue().stream().mapToLong(Line::amountCents).sum(), previousByDay.get(e.getKey()), e.getValue())).toList();
            return new Preview(ref, days, count, total, previousTotal, skipped);
        });
    }

    /** RN-COB-04: quem não entra por encerramento, pedido (aberto) ou feito no mês corrente sem nova matrícula ativa na mesma modalidade. */
    private List<Skipped> closed(UUID org, Unit unit, LocalDate ref) {
        return jdbc.sql("select em.student_id, s.name, m.name, case when em.status = 'ACTIVE' then 'END_REQUESTED' else 'MODALITY_ENDED' end "
                + "from enrollment_modality em join student s on s.id = em.student_id and s.organization_id = em.organization_id "
                + "join modality m on m.id = em.modality_id join unit u on u.id = em.unit_id "
                + "where em.organization_id = :org and em.unit_id = :unit and ("
                + "(em.status = 'ACTIVE' and " + Charges.closing("em") + " and (em.next_charge_ref is null or em.next_charge_ref <= cast(:ref as date))) "
                + "or (em.status = 'ENDED' and date_trunc('month', em.ended_at at time zone u.timezone) = cast(:current as date) "
                + "and not exists (select 1 from enrollment_modality a where a.organization_id = em.organization_id and a.student_id = em.student_id "
                + "and a.modality_id = em.modality_id and a.status = 'ACTIVE'))) order by s.name, em.id")
                .param("org", org).param("unit", unit.id()).param("ref", ref).param("current", ref.minusMonths(1))
                .query((rs, n) -> new Skipped(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), unit.name(), ref, rs.getString(4))).list();
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    /** RN-COB-02, RN-COB-10 (D4, D5): grava a mensalidade do mês seguinte como cancelada, com motivo, e avança o ponteiro; outro mês é 409. */
    public Canceled cancelNext(AccountPrincipal who, UUID studentId, UUID rowId, CancelNext in, ChargeActions actions, String ip) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        Reasons.Clean reason = Reasons.validate(Reasons.Context.CANCEL_CHARGE, in == null ? null : in.reason(), in == null ? null : in.reasonText());
        LocalDate wanted = null;
        if (in.referenceMonth() != null) {
            try {
                wanted = Dates.parse(in.referenceMonth()).withDayOfMonth(1);
            } catch (java.time.format.DateTimeParseException e) {
                throw new ApiValidationException("referenceMonth", "data inválida");
            }
        }
        LocalDate asked = wanted;
        return transactions.execute(() -> {
            var row = jdbc.sql("select unit_id, case when " + Charges.closing("em") + " then 'CLOSING' else status end from enrollment_modality em where id = :id and student_id = :student and organization_id = :org")
                    .param("id", rowId).param("student", studentId).param("org", who.organizationId())
                    .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getString(2)}).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            UUID unit = (UUID) row[0];
            if (permissions.grant(who, Permission.COLLECTIONS, unit) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            permissions.require(who, Permission.CHARGE_CANCEL, unit); // RN-ACE-32: antes de criar a cobrança que seria cancelada.
            if (!"ACTIVE".equals(row[1])) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
            LocalDate ref = today(unit).withDayOfMonth(1).plusMonths(1);
            if (asked != null && !asked.equals(ref)) throw new ApiStatusException(ErrorCode.CONFLICT);
            List<Planned> plan = plan(who.organizationId(), unit, today(unit), ref, rowId, true);
            if (plan.isEmpty() || !ref.equals(plan.get(0).row().pointer())) throw new ApiStatusException(ErrorCode.CONFLICT);
            if (plan.get(0).value().amountCents() == 0) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
            List<Created> created = new ArrayList<>();
            apply(plan, who.organizationId(), unit, who.accountId(), "GENERATION", created);
            if (created.isEmpty()) throw new ApiStatusException(ErrorCode.CONFLICT);
            UUID chargeId = created.get(0).id();
            actions.cancelLocked(who, chargeId, reason, ip);
            audit.record(AuditEntry.coded(actor(who), "charge.generation_adjusted", "enrollment_modality", rowId.toString(), unit, Map.of(),
                    Map.of("action", "CANCELED", "referenceMonth", ref.toString(), "chargeId", chargeId.toString()), reason, ip));
            return new Canceled(chargeId, ref);
        });
    }
}
