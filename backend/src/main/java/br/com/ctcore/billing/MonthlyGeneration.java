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
import br.com.ctcore.subscription.AccessRestored;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-COB-01 e 02: o vencimento é do aluno. A mensalidade de cada modalidade ativa nasce 10 dias antes do vencimento e guarda o período que cobre;
 * {@code next_due_on} é o vencimento da próxima e {@code next_period_start} é até onde já foi cobrado. A mesma conta serve à tarefa, à prévia dos próximos 30
 * dias (sem gravar) e ao cancelamento pela prévia; o "hoje" é o do fuso da unidade. A tarefa que ficou parada cria o que faltou, com o vencimento certo.
 * RN-INA-13: a pausada com valor menor também gera, com esse valor até a data de volta; a pausada sem cobrança não gera.
 */
@Service
public class MonthlyGeneration {
    /** Quantos dias antes do vencimento a mensalidade nasce. */
    public static final int LEAD_DAYS = 10;
    /** Até quantos dias à frente a prévia mostra. */
    public static final int PREVIEW_DAYS = 30;

    private static final Logger LOG = LoggerFactory.getLogger(MonthlyGeneration.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    private static final String FROM = "from enrollment_modality em join enrollment e on e.id = em.enrollment_id and e.organization_id = em.organization_id "
            + "join student s on s.id = em.student_id and s.organization_id = em.organization_id "
            + "join modality m on m.id = em.modality_id join plan p on p.id = em.plan_id left join plan np on np.id = em.next_plan_id "
            + "left join benefit b on b.enrollment_modality_id = em.id and b.status = 'ACTIVE' "
            + "left join student_guardian sg on sg.student_id = em.student_id and sg.financial "
            + "left join enrollment_pause ep on ep.organization_id = em.organization_id and ep.enrollment_modality_id = em.id and ep.ended_on is null "
            + "and ep.mode = 'REDUCED' "
            + "where em.organization_id = :org and em.unit_id = :unit and (em.status = 'ACTIVE' or (em.status = 'PAUSED' and ep.id is not null)) and not "
            + Charges.closing("em");

    /** Resultado de uma execução; {@code failures} só a tarefa preenche (aluno ou unidade que falhou). */
    public record Run(int created, int skippedZero, int skippedExisting, int failures) {
        Run plus(Run other) {
            return new Run(created + other.created, skippedZero + other.skippedZero, skippedExisting + other.skippedExisting, failures + other.failures);
        }
    }

    public record Created(UUID id, UUID modalityRowId, String type, UUID unitId, LocalDate referenceMonth, LocalDate dueOn, int toleranceDays, long amountCents) {}

    public record Line(UUID studentId, String student, UUID modalityRowId, String modality, String unit, String plan, long discountCents, long amountCents,
            LocalDate dueOn, boolean adjustable) {}

    public record Day(LocalDate dueOn, LocalDate generatesOn, int count, long totalCents, List<Line> lines) {}

    public record Skipped(UUID studentId, String student, String modality, String unit, LocalDate dueOn, String reason) {}

    /** As mensalidades que já nasceram e ainda se espera receber no mesmo intervalo (em aberto e em análise). */
    public record AlreadyCreated(int count, long totalCents) {}

    public record Preview(LocalDate from, LocalDate to, List<Day> days, int count, long totalCents, AlreadyCreated alreadyCreated, List<Skipped> skipped) {}

    /** {@code dueOn}: o vencimento que a prévia mostrou; tem de ser o da próxima mensalidade da modalidade, senão 409 (D5). */
    public record CancelNext(String reason, String reasonText, String dueOn) {}

    public record Canceled(UUID chargeId, LocalDate referenceMonth) {}

    private record Row(UUID id, UUID studentId, String student, String modality, UUID planId, String planName, long planCents, UUID nextPlanId, String nextPlanName,
            long nextPlanCents, LocalDate periodStart, LocalDate dueOn, int dueDay, UUID benefitId, String benefitType, long benefitValue, LocalDate benefitUntil,
            UUID guardianId, boolean minor, Pause pause) {}

    /** A pausa em andamento com valor menor (RN-INA-13). */
    private record Pause(UUID id, LocalDate returnsOn, long amountCents) {}

    /** {@code pauseId}: a mensalidade menor da pausa, que o reajuste não toca. */
    private record Planned(Row row, ChargePricing.Composition value, String planName, UUID payer, EnrollmentSchedule.Slice slice, UUID pauseId) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final ScopedAudit scopedAudit;
    private final MonthlyCharges charges;
    private final Clock clock;

    public MonthlyGeneration(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, ScopedAudit scopedAudit,
            MonthlyCharges charges, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.scopedAudit = scopedAudit;
        this.charges = charges;
        this.clock = clock;
    }

    /** O dia em que a mensalidade que vence em {@code dueOn} nasce: 10 dias antes, nunca antes de hoje. Vale o benefício desse dia (RN-COB-03). */
    public static LocalDate bornOn(LocalDate today, LocalDate dueOn) {
        LocalDate born = dueOn.minusDays(LEAD_DAYS);
        return born.isBefore(today) ? today : born;
    }

    private LocalDate today(UUID unit) {
        String zone = jdbc.sql("select timezone from unit where id = :unit").param("unit", unit).query(String.class).single();
        return LocalDate.now(clock.withZone(ZoneId.of(zone)));
    }

    /**
     * As modalidades ativas, sem pedido de encerramento, cuja próxima mensalidade vence até {@code limit} ({@code null}: sem limite). {@code student} e
     * {@code row} restringem. Com {@code lock}, trava as linhas (duas execuções não repetem).
     */
    private List<Row> rows(UUID org, UUID unit, LocalDate today, LocalDate limit, UUID student, UUID row, boolean lock) {
        String sql = "select em.id, em.student_id, s.name, m.name, em.plan_id, p.name, p.value_cents, em.next_plan_id, np.name, coalesce(np.value_cents, 0), "
                + "em.next_period_start, em.next_due_on, e.due_day, b.id, b.type, coalesce(b.value, 0), b.valid_until, sg.guardian_id, "
                + "(s.birth_date + interval '18 years')::date > cast(:today as date), ep.id, ep.returns_on, ep.amount_cents " + FROM
                + (limit == null ? "" : " and em.next_due_on <= cast(:limit as date)") + (student == null ? "" : " and em.student_id = :student")
                + (row == null ? "" : " and em.id = :row") + " order by em.id" + (lock ? " for update of em" : "");
        var query = jdbc.sql(sql).param("org", org).param("unit", unit).param("today", today);
        if (limit != null) query = query.param("limit", limit);
        if (student != null) query = query.param("student", student);
        if (row != null) query = query.param("row", row);
        return query.query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4), rs.getObject(5, UUID.class),
                rs.getString(6), rs.getLong(7), rs.getObject(8, UUID.class), rs.getString(9), rs.getLong(10), rs.getObject(11, LocalDate.class),
                rs.getObject(12, LocalDate.class), rs.getInt(13), rs.getObject(14, UUID.class), rs.getString(15), rs.getLong(16), rs.getObject(17, LocalDate.class),
                rs.getObject(18, UUID.class), rs.getBoolean(19),
                rs.getObject(20, UUID.class) == null ? null : new Pause(rs.getObject(20, UUID.class), rs.getObject(21, LocalDate.class), rs.getLong(22)))).list();
    }

    /** A próxima mensalidade de uma modalidade, a que vence em {@code dueOn} e cobre desde {@code periodStart}. */
    private static Planned next(Row r, LocalDate today, LocalDate periodStart, LocalDate dueOn) {
        if (r.minor() && r.guardianId() == null) throw new IllegalStateException("minor student without a financial guardian: " + r.studentId());
        // RN-MAT-15: a troca de plano agendada vale a partir da primeira mensalidade gerada.
        boolean promote = r.nextPlanId() != null;
        UUID planId = promote ? r.nextPlanId() : r.planId();
        String planName = promote ? r.nextPlanName() : r.planName();
        long planCents = promote ? r.nextPlanCents() : r.planCents();
        var benefit = r.benefitId() == null ? null : new ChargePricing.BenefitTerms(r.benefitId(), r.benefitType(), r.benefitValue(), r.benefitUntil(), false);
        var slice = EnrollmentSchedule.regular(periodStart, dueOn, r.dueDay());
        // RN-INA-13: vence antes da volta, o valor menor que a gestão informou (sem descontar o benefício de novo); na volta ou depois, o cheio.
        boolean reduced = r.pause() != null && dueOn.isBefore(r.pause().returnsOn());
        var month = reduced ? new ChargePricing.Composition(planId, r.pause().amountCents(), null, null, null, 0, r.pause().amountCents())
                : ChargePricing.compose(planId, planCents, benefit, bornOn(today, dueOn));
        return new Planned(r, ChargePricing.charge(month, slice.fullMonths(), slice.days()), planName, r.minor() ? r.guardianId() : null, slice,
                reduced ? r.pause().id() : null);
    }

    /** As mensalidades de uma modalidade que vencem até {@code limit}, na ordem. */
    private static List<Planned> upTo(Row r, LocalDate today, LocalDate limit) {
        List<Planned> items = new ArrayList<>();
        LocalDate start = r.periodStart(), due = r.dueOn();
        while (!due.isAfter(limit)) {
            Planned item = next(r, today, start, due);
            items.add(item);
            start = item.slice().periodEnd();
            due = item.slice().periodEnd();
        }
        return items;
    }

    /** Leva a modalidade ao período seguinte e promove o plano agendado. */
    private void advance(Planned p) {
        jdbc.sql("update enrollment_modality set next_period_start = :next, next_due_on = :next, "
                + "plan_id = case when next_plan_id is not null then next_plan_id else plan_id end, next_plan_id = null where id = :id")
                .param("next", p.slice().periodEnd()).param("id", p.row().id()).update();
    }

    private Optional<UUID> insert(UUID org, UUID unit, Planned p, LocalDate today, UUID by) {
        // A cobrança que nasce depois do vencimento (tarefa parada) conta o bloqueio de quando nasceu.
        LocalDate blockFrom = today.isAfter(p.slice().dueOn()) ? today : null;
        Optional<UUID> id = charges.insert(org, new MonthlyCharges.NewCharge(unit, p.row().studentId(), p.payer(), p.row().id(), null, p.value(), p.slice(), 0,
                blockFrom, "GENERATION", by));
        if (p.pauseId() != null) {
            id.ifPresent(charge -> jdbc.sql("update charge set pause_id = :pause where organization_id = :org and id = :id").param("pause", p.pauseId())
                    .param("org", org).param("id", charge).update());
        }
        return id;
    }

    /** Os alunos da unidade com mensalidade para nascer. Dentro da transação da organização. */
    public List<UUID> pendingStudents(UUID org, UUID unit) {
        return jdbc.sql("select distinct em.student_id from enrollment_modality em where em.organization_id = :org and em.unit_id = :unit and (em.status = 'ACTIVE' "
                + "or (em.status = 'PAUSED' and exists (select 1 from enrollment_pause ep where ep.organization_id = em.organization_id "
                + "and ep.enrollment_modality_id = em.id and ep.ended_on is null and ep.mode = 'REDUCED'))) and not " + Charges.closing("em") + " and em.next_due_on <= cast(:limit as date) order by em.student_id")
                .param("org", org).param("unit", unit).param("limit", today(unit).plusDays(LEAD_DAYS)).query(UUID.class).list();
    }

    /**
     * RN-COB-02 e 05: as mensalidades de um aluno que vencem nos próximos 10 dias, inclusive as que faltaram. Dentro da transação da organização: ou todas, ou
     * nenhuma. O aluno vem travado primeiro ({@link ChargeLocks}).
     */
    public Run runStudent(UUID org, UUID unit, UUID student) {
        LocalDate today = today(unit);
        lockStudent(org, student);
        int created = 0, zero = 0, existing = 0;
        for (Row row : rows(org, unit, today, today.plusDays(LEAD_DAYS), student, null, true)) {
            for (Planned p : upTo(row, today, today.plusDays(LEAD_DAYS))) {
                advance(p);
                if (p.value().amountCents() == 0) {
                    zero++;
                } else if (insert(org, unit, p, today, null).isPresent()) {
                    created++;
                } else {
                    existing++;
                    LOG.warn("monthly charge already covered org={} modality={} dueOn={}", org, row.id(), p.slice().dueOn());
                }
            }
        }
        return new Run(created, zero, existing, 0);
    }

    private void lockStudent(UUID org, UUID student) {
        jdbc.sql("select id from student where organization_id = :org and id = :id for no key update").param("org", org).param("id", student)
                .query(UUID.class).list();
    }

    /** Audita como sistema o que a rodada de uma unidade fez; rodada sem nada não grava. Dentro da transação da organização. */
    public void record(UUID org, UUID unit, Run run) {
        if (run.created() + run.skippedZero() + run.skippedExisting() == 0) return;
        scopedAudit.record(org, new AuditEntry(SYSTEM, "charge.generation_run", "unit", unit.toString(), unit, Map.of(), Map.of("date", today(unit).toString(),
                "created", run.created(), "skippedZero", run.skippedZero(), "skippedExisting", run.skippedExisting()), null, null));
    }

    /** A rodada de uma unidade inteira dentro da transação de quem chama; a tarefa diária faz uma transação por aluno. */
    public Run runUnit(UUID org, UUID unit) {
        Run run = new Run(0, 0, 0, 0);
        for (UUID student : pendingStudents(org, unit)) run = run.plus(runStudent(org, unit, student));
        record(org, unit, run);
        return run;
    }

    /**
     * RN-ASS-08 (#1269): a organização voltou a ter acesso. Os vencimentos que passaram enquanto ela estava parada não viram cobrança: cada modalidade segue no
     * primeiro vencimento do aluno a partir de hoje. Na transação de quem devolveu o acesso.
     */
    @EventListener
    public void onAccessRestored(AccessRestored event) {
        UUID org = event.organizationId();
        record Late(UUID id, int dueDay, LocalDate today) {}
        String today = Charges.today("u");
        List<Late> late = jdbc.sql("select em.id, e.due_day, " + today + " from enrollment_modality em "
                + "join enrollment e on e.id = em.enrollment_id and e.organization_id = em.organization_id join unit u on u.id = em.unit_id "
                + "where em.organization_id = :org and em.status <> 'ENDED' and em.next_due_on < " + today + " order by em.id for update of em")
                .param("org", org).param("now", OffsetDateTime.now(clock))
                .query((rs, n) -> new Late(rs.getObject(1, UUID.class), rs.getInt(2), rs.getObject(3, LocalDate.class))).list();
        if (late.isEmpty()) return;
        for (Late row : late) {
            jdbc.sql("update enrollment_modality set next_period_start = :next, next_due_on = :next where id = :id")
                    .param("next", DueDates.firstOnOrAfter(row.today(), row.dueDay())).param("id", row.id()).update();
        }
        scopedAudit.record(org, new AuditEntry(SYSTEM, "charge.dates_skipped", "organization", org.toString(), null, Map.of(), Map.of("modalities", late.size()),
                null, null));
    }

    private record Unit(UUID id, String name) {}

    /** RF-COB-03: as mensalidades que vencem nos próximos 30 dias e ainda não nasceram, sem gravar nada, nas unidades ao alcance. */
    public Preview preview(AccountPrincipal who) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        LocalDate fallback = LocalDate.now(clock);
        return transactions.execute(() -> {
            List<Unit> units = jdbc.sql("select id, name from unit where organization_id = :org and active order by name, id").param("org", who.organizationId())
                    .query((rs, n) -> new Unit(rs.getObject(1, UUID.class), rs.getString(2))).list().stream()
                    .filter(u -> permissions.grant(who, Permission.COLLECTIONS, u.id()) != Access.NONE).toList();
            LocalDate from = fallback;
            Map<LocalDate, List<Line>> lines = new TreeMap<>();
            Map<LocalDate, LocalDate> generatesOn = new TreeMap<>();
            List<Skipped> skipped = new ArrayList<>();
            long total = 0, createdTotal = 0;
            int count = 0, createdCount = 0;
            for (Unit unit : units) {
                LocalDate today = today(unit.id());
                from = today;
                LocalDate to = today.plusDays(PREVIEW_DAYS);
                for (Row row : rows(who.organizationId(), unit.id(), today, to, null, null, false)) {
                    for (Planned p : upTo(row, today, to)) {
                        var v = p.value();
                        LocalDate dueOn = p.slice().dueOn();
                        if (v.amountCents() == 0) {
                            skipped.add(new Skipped(row.studentId(), row.student(), row.modality(), unit.name(), dueOn, "FULL_BENEFIT"));
                            continue;
                        }
                        // D5: só se cancela pela prévia a próxima mensalidade da modalidade.
                        // A da pausada não se cancela pela prévia: a mensalidade menor é o que a gestão escolheu cobrar.
                        lines.computeIfAbsent(dueOn, d -> new ArrayList<>()).add(new Line(row.studentId(), row.student(), row.id(), row.modality(), unit.name(),
                                p.planName(), v.benefitCents(), v.amountCents(), dueOn, row.pause() == null && dueOn.equals(row.dueOn())));
                        generatesOn.put(dueOn, bornOn(today, dueOn));
                        total += v.amountCents();
                        count++;
                    }
                }
                skipped.addAll(closed(who.organizationId(), unit, today, to));
                AlreadyCreated already = jdbc.sql("select count(*), coalesce(sum(amount_cents), 0) from charge where organization_id = :org and unit_id = :unit "
                        + "and type = 'MONTHLY' and status in ('OPEN', 'IN_REVIEW') and due_on between cast(:from as date) and cast(:to as date)")
                        .param("org", who.organizationId()).param("unit", unit.id()).param("from", today).param("to", to)
                        .query((rs, n) -> new AlreadyCreated(rs.getInt(1), rs.getLong(2))).single();
                createdCount += already.count();
                createdTotal += already.totalCents();
            }
            List<Day> days = lines.entrySet().stream().map(e -> new Day(e.getKey(), generatesOn.get(e.getKey()), e.getValue().size(),
                    e.getValue().stream().mapToLong(Line::amountCents).sum(), e.getValue())).toList();
            return new Preview(from, from.plusDays(PREVIEW_DAYS), days, count, total, new AlreadyCreated(createdCount, createdTotal), skipped);
        });
    }

    /**
     * RN-COB-04: quem não entra por encerramento, pedido (aberto) ou feito no mês corrente sem nova matrícula ativa na mesma modalidade, e quem está
     * pausado sem cobrança (RN-INA-13) com vencimento antes da volta.
     */
    private List<Skipped> closed(UUID org, Unit unit, LocalDate today, LocalDate to) {
        return jdbc.sql("select em.student_id, s.name, m.name, em.next_due_on, case when " + Charges.closing("em") + " and em.status <> 'ENDED' then 'END_REQUESTED' "
                + "when em.status = 'PAUSED' then 'PAUSED' else 'MODALITY_ENDED' end "
                + "from enrollment_modality em join student s on s.id = em.student_id and s.organization_id = em.organization_id "
                + "join modality m on m.id = em.modality_id join unit u on u.id = em.unit_id "
                + "where em.organization_id = :org and em.unit_id = :unit and em.next_due_on <= cast(:to as date) and ("
                + "(em.status in ('ACTIVE', 'PAUSED') and " + Charges.closing("em") + ") "
                + "or (em.status = 'PAUSED' and exists (select 1 from enrollment_pause ep where ep.organization_id = em.organization_id "
                + "and ep.enrollment_modality_id = em.id and ep.ended_on is null and ep.mode = 'NO_CHARGE' and em.next_due_on < ep.returns_on)) "
                + "or (em.status = 'ENDED' and date_trunc('month', em.ended_at at time zone u.timezone) = cast(:current as date) "
                + "and not exists (select 1 from enrollment_modality a where a.organization_id = em.organization_id and a.student_id = em.student_id "
                + "and a.modality_id = em.modality_id and a.status = 'ACTIVE'))) order by s.name, em.id")
                .param("org", org).param("unit", unit.id()).param("to", to).param("current", today.withDayOfMonth(1))
                .query((rs, n) -> new Skipped(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), unit.name(), rs.getObject(4, LocalDate.class),
                        rs.getString(5))).list();
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    /**
     * RN-COB-02, RN-COB-10 (D4, D5): grava a próxima mensalidade da modalidade como cancelada, com motivo, e passa ao período seguinte; só a que a prévia
     * mostra (vence em até 30 dias), e vencimento diferente é 409.
     */
    public Canceled cancelNext(AccountPrincipal who, UUID studentId, UUID rowId, CancelNext in, ChargeActions actions, String ip) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        Reasons.Clean reason = Reasons.validate(Reasons.Context.CANCEL_CHARGE, in == null ? null : in.reason(), in == null ? null : in.reasonText());
        LocalDate wanted = null;
        if (in.dueOn() != null) {
            try {
                wanted = Dates.parse(in.dueOn());
            } catch (java.time.format.DateTimeParseException e) {
                throw new ApiValidationException("dueOn", "data inválida");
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
            LocalDate today = today(unit);
            lockStudent(who.organizationId(), studentId);
            List<Row> rows = rows(who.organizationId(), unit, today, today.plusDays(PREVIEW_DAYS), null, rowId, true);
            if (rows.isEmpty() || (asked != null && !asked.equals(rows.get(0).dueOn()))) throw new ApiStatusException(ErrorCode.CONFLICT);
            Planned planned = next(rows.get(0), today, rows.get(0).periodStart(), rows.get(0).dueOn());
            if (planned.value().amountCents() == 0) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
            advance(planned);
            UUID chargeId = insert(who.organizationId(), unit, planned, today, who.accountId()).orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
            actions.cancelLocked(who, chargeId, reason, ip);
            LocalDate dueOn = planned.slice().dueOn(), ref = dueOn.withDayOfMonth(1);
            audit.record(AuditEntry.coded(actor(who), "charge.generation_adjusted", "enrollment_modality", rowId.toString(), unit, Map.of(),
                    Map.of("action", "CANCELED", "dueOn", dueOn.toString(), "referenceMonth", ref.toString(), "chargeId", chargeId.toString()), reason, ip));
            return new Canceled(chargeId, ref);
        });
    }
}
