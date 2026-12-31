package br.com.ctcore.billing;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-COB-02 e RN-COB-05: o único lugar que grava mensalidade, sempre com o período que ela cobre. O banco recusa o que se repete ({@code charge_period_once}:
 * períodos vivos da mesma modalidade não se cruzam; {@code charge_generated_once}: a tarefa não recria o que foi cancelado ou estornado).
 */
@Component
public class MonthlyCharges {
    /** {@code blockFrom}: de quando o prazo de bloqueio conta, na cobrança que nasceu depois do vencimento; nulo = do vencimento. */
    public record NewCharge(UUID unit, UUID student, UUID payer, UUID modalityRow, UUID enrollmentStart, ChargePricing.Composition value, EnrollmentSchedule.Slice slice,
            int toleranceDays, LocalDate blockFrom, String origin, UUID createdBy) {}

    private final JdbcClient jdbc;

    public MonthlyCharges(@Lazy JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** O id da cobrança gravada, ou vazio quando o período já está cobrado. */
    public Optional<UUID> insert(UUID org, NewCharge c) {
        UUID id = UUID.randomUUID();
        var v = c.value();
        var slice = c.slice();
        int inserted = jdbc.sql("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, enrollment_modality_id, enrollment_start_id, plan_id, "
                + "benefit_id, benefit_type, benefit_value, reference_month, due_on, tolerance_days, block_from, plan_cents, benefit_cents, amount_cents, period_start, "
                + "period_end, full_months, prorated_days, origin, created_by_account_id) "
                + "values (:id, :org, :unit, :student, :payer, 'MONTHLY', :row, :start, :plan, :benefit, :benefitType, :benefitValue, :ref, :due, :tolerance, :blockFrom, "
                + ":planCents, :benefitCents, :amount, :periodStart, :periodEnd, :fullMonths, :days, :origin, :by) on conflict do nothing")
                .param("id", id).param("org", org).param("unit", c.unit()).param("student", c.student()).param("payer", c.payer()).param("row", c.modalityRow())
                .param("start", c.enrollmentStart()).param("plan", v.planId()).param("benefit", v.benefitId()).param("benefitType", v.benefitType())
                .param("benefitValue", v.benefitValue()).param("ref", slice.dueOn().withDayOfMonth(1)).param("due", slice.dueOn()).param("tolerance", c.toleranceDays())
                .param("blockFrom", c.blockFrom()).param("planCents", v.planCents()).param("benefitCents", v.benefitCents()).param("amount", v.amountCents())
                .param("periodStart", slice.periodStart()).param("periodEnd", slice.periodEnd()).param("fullMonths", slice.fullMonths()).param("days", slice.days())
                .param("origin", c.origin()).param("by", c.createdBy()).update();
        return inserted == 0 ? Optional.empty() : Optional.of(id);
    }

    /** O primeiro dia que o aluno ainda não pagou naquela modalidade, somadas todas as matrículas dele nela; nulo quando nunca foi cobrado. */
    public LocalDate coveredUntil(UUID org, UUID student, UUID modality) {
        return jdbc.sql("select max(c.period_end) from charge c join enrollment_modality em on em.id = c.enrollment_modality_id and em.organization_id = c.organization_id "
                + "where c.organization_id = :org and c.student_id = :student and em.modality_id = :modality and c.type = 'MONTHLY' "
                + "and c.status not in ('CANCELED', 'REFUNDED')")
                .param("org", org).param("student", student).param("modality", modality)
                .query((rs, n) -> rs.getObject(1, LocalDate.class)).optional().orElse(null);
    }
}
