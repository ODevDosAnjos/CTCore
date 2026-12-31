package br.com.ctcore.billing;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.student.Students;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-COB-01 (#1269): a gestão muda o dia de vencimento do aluno. Nada é cobrado na hora: a próxima mensalidade de cada modalidade ativa passa a vencer no
 * primeiro dia novo depois do que já está cobrado (nunca hoje nem antes) e leva os dias da diferença. O que já nasceu não muda. A pausada com valor menor
 * (RN-INA-13) muda junto, com o valor menor até a volta; a pausada sem cobrança usa o dia novo quando voltar.
 */
@Service
public class DueDayChange {
    public record Line(UUID modalityRowId, String modality, String plan, LocalDate currentDueOn, LocalDate newDueOn, int proratedDays, long proratedCents,
            long amountCents) {}

    public record Preview(int currentDueDay, int dueDay, List<Line> lines, long totalCents) {}

    /** {@code totalCents}: o total que a tela mostrou; diferente do de agora é 409, para ninguém confirmar um valor que não viu. */
    public record Input(Integer dueDay, Long totalCents) {}

    private record Row(UUID id, UUID unit, String modality, UUID planId, String planName, long planCents, UUID benefitId, String benefitType, long benefitValue,
            LocalDate benefitUntil, LocalDate periodStart, LocalDate dueOn, ZoneId zone, Long pauseCents, LocalDate returnsOn) {}

    private record Enrollment(UUID id, int dueDay, int open) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final AuditService audit;
    private final Clock clock;

    public DueDayChange(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.audit = audit;
        this.clock = clock;
    }

    private static ApiStatusException rule(String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field("dueDay", message)));
    }

    /** O que mudaria, sem gravar nada. */
    public Preview preview(AccountPrincipal who, UUID studentId, Integer day) {
        students.requireAccess(who);
        if (day == null) throw new ApiValidationException("dueDay", "obrigatório");
        return transactions.execute(() -> compute(who, studentId, day, false).preview());
    }

    public void change(AccountPrincipal who, UUID studentId, Input in, String ip) {
        students.requireAccess(who);
        if (in == null || in.dueDay() == null) throw new ApiValidationException("dueDay", "obrigatório");
        if (in.totalCents() == null) throw new ApiValidationException("totalCents", "obrigatório");
        transactions.execute(() -> {
            UUID org = who.organizationId();
            Computed computed = compute(who, studentId, in.dueDay(), true);
            Preview preview = computed.preview();
            if (preview.totalCents() != in.totalCents()) throw new ApiStatusException(ErrorCode.CONFLICT);
            jdbc.sql("update enrollment set due_day = :day where organization_id = :org and id = :id").param("day", in.dueDay()).param("org", org)
                    .param("id", computed.enrollmentId()).update();
            for (Line line : preview.lines()) {
                jdbc.sql("update enrollment_modality set next_due_on = :due where organization_id = :org and id = :id").param("due", line.newDueOn()).param("org", org)
                        .param("id", line.modalityRowId()).update();
            }
            List<Map<String, String>> moved = preview.lines().stream()
                    .map(l -> Map.of("modalityRowId", l.modalityRowId().toString(), "from", l.currentDueOn().toString(), "to", l.newDueOn().toString())).toList();
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "student.due_day_changed", "student",
                    studentId.toString(), computed.unit(), Map.of("dueDay", preview.currentDueDay()), Map.of("dueDay", in.dueDay(), "modalities", moved), null, ip));
            return null;
        });
    }

    private record Computed(Preview preview, UUID enrollmentId, UUID unit) {}

    private Computed compute(AccountPrincipal who, UUID studentId, int day, boolean lock) {
        UUID org = who.organizationId();
        if (lock) {
            jdbc.sql("select id from student where organization_id = :org and id = :id for update").param("org", org).param("id", studentId).query(UUID.class).list();
        }
        students.detail(who, studentId); // RN-ALU-07: aluno fora do alcance é 404
        students.requireNotAnonymized(org, studentId);
        Enrollment enrollment = jdbc.sql("select e.id, e.due_day, (select count(*) from enrollment_modality em where em.organization_id = e.organization_id "
                + "and em.enrollment_id = e.id and em.status <> 'ENDED') from enrollment e where e.organization_id = :org and e.student_id = :s")
                .param("org", org).param("s", studentId).query((rs, n) -> new Enrollment(rs.getObject(1, UUID.class), rs.getInt(2), rs.getInt(3))).optional()
                .orElseThrow(() -> rule("o aluno não tem matrícula"));
        if (enrollment.open() == 0) throw rule("o aluno não tem modalidade em aberto");
        if (day < 1 || day > DueDates.MAX_DAY) throw rule("use um dia de 1 a " + DueDates.MAX_DAY);
        if (day == enrollment.dueDay()) throw rule("o aluno já vence neste dia");
        List<Row> rows = jdbc.sql("select em.id, em.unit_id, m.name, coalesce(np.id, p.id), coalesce(np.name, p.name), coalesce(np.value_cents, p.value_cents), "
                + "b.id, b.type, coalesce(b.value, 0), b.valid_until, em.next_period_start, em.next_due_on, u.timezone, ep.amount_cents, ep.returns_on "
                + "from enrollment_modality em "
                + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id join modality m on m.id = em.modality_id "
                + "join plan p on p.id = em.plan_id left join plan np on np.id = em.next_plan_id "
                + "left join benefit b on b.enrollment_modality_id = em.id and b.status = 'ACTIVE' "
                + "left join enrollment_pause ep on ep.organization_id = em.organization_id and ep.enrollment_modality_id = em.id and ep.ended_on is null "
                + "and ep.mode = 'REDUCED' "
                + "where em.organization_id = :org and em.student_id = :s and (em.status = 'ACTIVE' or (em.status = 'PAUSED' and ep.id is not null)) "
                + "order by m.name, em.id" + (lock ? " for update of em" : ""))
                .param("org", org).param("s", studentId)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getObject(4, UUID.class), rs.getString(5),
                        rs.getLong(6), rs.getObject(7, UUID.class), rs.getString(8), rs.getLong(9), rs.getObject(10, LocalDate.class),
                        rs.getObject(11, LocalDate.class), rs.getObject(12, LocalDate.class), ZoneId.of(rs.getString(13)), rs.getObject(14, Long.class),
                        rs.getObject(15, LocalDate.class))).list();
        List<Line> lines = new ArrayList<>();
        long total = 0;
        for (Row row : rows) {
            LocalDate today = LocalDate.ofInstant(clock.instant(), row.zone()), tomorrow = today.plusDays(1);
            LocalDate due = DueDates.firstOnOrAfter(row.periodStart().isAfter(tomorrow) ? row.periodStart() : tomorrow, day);
            int days = (int) ChronoUnit.DAYS.between(row.periodStart(), due);
            var benefit = row.benefitId() == null ? null
                    : new ChargePricing.BenefitTerms(row.benefitId(), row.benefitType(), row.benefitValue(), row.benefitUntil(), false);
            var month = row.pauseCents() != null && due.isBefore(row.returnsOn())
                    ? new ChargePricing.Composition(row.planId(), row.pauseCents(), null, null, null, 0, row.pauseCents())
                    : ChargePricing.compose(row.planId(), row.planCents(), benefit, MonthlyGeneration.bornOn(today, due));
            long amount = ChargePricing.charge(month, 1, days).amountCents();
            lines.add(new Line(row.id(), row.modality(), row.planName(), row.dueOn(), due, days, amount - month.amountCents(), amount));
            total += amount;
        }
        return new Computed(new Preview(enrollment.dueDay(), day, lines, total), enrollment.id(), rows.isEmpty() ? null : rows.get(0).unit());
    }
}
