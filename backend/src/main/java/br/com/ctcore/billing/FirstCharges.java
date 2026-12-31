package br.com.ctcore.billing;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountPrincipal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-MAT-05, RN-MAT-07, RN-MAT-19 e RN-MAT-22: as cobranças que a conclusão da matrícula cria, na transação dela. Uma mensalidade por modalidade adicionada
 * quando há o que cobrar (o mês inteiro, ou só os dias até o vencimento do aluno; vence na data da matrícula, com tolerância), a taxa da unidade quando houver,
 * e o ponteiro da próxima mensalidade, que a tarefa diária cria.
 */
@Service
public class FirstCharges {
    /** O que a conclusão decidiu para uma unidade: o início da matrícula, a data de "hoje" no fuso dela, a tolerância e a taxa a cobrar. */
    public record UnitTerms(UUID unitId, UUID startId, LocalDate today, int toleranceDays, long feeCents) {}

    public record Charge(UUID id, String type, UUID unitId, LocalDate referenceMonth, LocalDate dueOn, int toleranceDays, long amountCents) {}

    private record Row(UUID id, UUID unitId, UUID planId, long planCents, UUID benefitId, String benefitType, long benefitValue, LocalDate benefitUntil, UUID guardianId,
            LocalDate birthDate) {}

    private final JdbcClient jdbc;
    private final AuditService audit;
    private final MonthlyCharges monthly;

    public FirstCharges(@Lazy JdbcClient jdbc, AuditService audit, MonthlyCharges monthly) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.monthly = monthly;
    }

    /** {@code schedules}: o que cada modalidade de {@code rowIds} cobra agora e de onde segue, na mesma ordem. */
    public List<Charge> create(AccountPrincipal who, UUID studentId, List<UUID> rowIds, List<EnrollmentSchedule.Result> schedules, Map<UUID, UnitTerms> units,
            String ip) {
        UUID org = who.organizationId();
        List<Charge> out = new ArrayList<>();
        Map<UUID, UUID> payers = new HashMap<>();
        for (int i = 0; i < rowIds.size(); i++) {
            UUID rowId = rowIds.get(i);
            EnrollmentSchedule.Result schedule = schedules.get(i);
            Row r = jdbc.sql("select em.id, em.unit_id, em.plan_id, p.value_cents, b.id, b.type, coalesce(b.value, 0), b.valid_until, sg.guardian_id, s.birth_date "
                    + "from enrollment_modality em join plan p on p.id = em.plan_id and p.organization_id = em.organization_id "
                    + "join student s on s.id = em.student_id and s.organization_id = em.organization_id "
                    + "left join benefit b on b.enrollment_modality_id = em.id and b.status = 'ACTIVE' "
                    + "left join student_guardian sg on sg.student_id = em.student_id and sg.financial where em.organization_id = :org and em.id = :id")
                    .param("org", org).param("id", rowId)
                    .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getLong(4),
                            rs.getObject(5, UUID.class), rs.getString(6), rs.getLong(7), rs.getObject(8, LocalDate.class), rs.getObject(9, UUID.class),
                            rs.getObject(10, LocalDate.class)))
                    .single();
            UnitTerms u = units.get(r.unitId());
            UUID payer = null;
            if (r.birthDate().plusYears(18).isAfter(u.today())) {
                payer = r.guardianId();
                if (payer == null) throw new IllegalStateException("minor student without a financial guardian: " + studentId);
            }
            payers.put(u.unitId(), payer);
            var slice = schedule.first();
            if (slice != null) {
                var benefit = r.benefitId() == null ? null : new ChargePricing.BenefitTerms(r.benefitId(), r.benefitType(), r.benefitValue(), r.benefitUntil(), false);
                var value = ChargePricing.charge(ChargePricing.compose(r.planId(), r.planCents(), benefit, u.today()), slice.fullMonths(), slice.days());
                if (value.amountCents() > 0) {
                    out.add(monthly(who, studentId, u, payer, rowId, value, slice, ip));
                }
            }
            // RN-COB-02: a próxima mensalidade nasce 10 dias antes deste vencimento.
            jdbc.sql("update enrollment_modality set next_period_start = :start, next_due_on = :due where id = :id").param("start", schedule.nextPeriodStart())
                    .param("due", schedule.nextDueOn()).param("id", rowId).update();
        }
        for (UnitTerms u : units.values()) {
            if (u.feeCents() > 0) {
                out.add(fee(who, studentId, u, payers.get(u.unitId()), ip));
            }
        }
        return out;
    }

    private Charge monthly(AccountPrincipal who, UUID studentId, UnitTerms u, UUID payer, UUID rowId, ChargePricing.Composition v, EnrollmentSchedule.Slice slice,
            String ip) {
        UUID id = monthly.insert(who.organizationId(), new MonthlyCharges.NewCharge(u.unitId(), studentId, payer, rowId, null, v, slice, u.toleranceDays(), null,
                "ENROLLMENT", who.accountId())).orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
        LocalDate ref = slice.dueOn().withDayOfMonth(1);
        Map<String, Object> after = created("MONTHLY", v.amountCents(), slice.dueOn());
        after.put("referenceMonth", ref.toString());
        after.put("periodStart", slice.periodStart().toString());
        after.put("periodEnd", slice.periodEnd().toString());
        after.put("proratedDays", slice.days());
        audit(who, id, u.unitId(), after, ip);
        return new Charge(id, "MONTHLY", u.unitId(), ref, slice.dueOn(), u.toleranceDays(), v.amountCents());
    }

    private Charge fee(AccountPrincipal who, UUID studentId, UnitTerms u, UUID payer, String ip) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, enrollment_start_id, description, due_on, tolerance_days, "
                + "amount_cents, origin, created_by_account_id) "
                + "values (:id, :org, :unit, :student, :payer, 'ENROLLMENT_FEE', :start, 'Taxa de matrícula', :due, :tolerance, :amount, 'ENROLLMENT', :by)")
                .param("id", id).param("org", who.organizationId()).param("unit", u.unitId()).param("student", studentId).param("payer", payer)
                .param("start", u.startId()).param("due", u.today()).param("tolerance", u.toleranceDays()).param("amount", u.feeCents())
                .param("by", who.accountId()).update();
        audit(who, id, u.unitId(), created("ENROLLMENT_FEE", u.feeCents(), u.today()), ip);
        return new Charge(id, "ENROLLMENT_FEE", u.unitId(), null, u.today(), u.toleranceDays(), u.feeCents());
    }

    private static Map<String, Object> created(String type, long amountCents, LocalDate dueOn) {
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("type", type);
        after.put("origin", "ENROLLMENT");
        after.put("amountCents", amountCents);
        after.put("dueOn", dueOn.toString());
        return after;
    }

    private void audit(AccountPrincipal who, UUID chargeId, UUID unitId, Map<String, Object> after, String ip) {
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "charge.created", "charge", chargeId.toString(),
                unitId, null, after, null, ip));
    }
}
