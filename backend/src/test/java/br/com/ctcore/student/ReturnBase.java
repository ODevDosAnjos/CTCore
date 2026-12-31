package br.com.ctcore.student;

import br.com.ctcore.billing.BillingFixtures;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Cenários da volta do bloqueio (#1276). O relógio é 16/12/2026; o aluno vence no dia 12 e cada mensalidade custa R$ 160,00: voltando hoje sem nada cobrado
 * adiante, são 27 dias (até 12/01/2027), R$ 144,00.
 */
abstract class ReturnBase extends BlockBase {
    static final LocalDate NEXT = LocalDate.of(2027, 1, 12);
    static final long DAYS_CENTS = 14400;

    record Debtor(Tenant t, UUID student, UUID row) {}

    Debtor debtor(Tenant t, String email) {
        UUID s = adult(t, email);
        return new Debtor(t, s, enrolled(t, s, 0, "BLOCKED_OVERDUE"));
    }

    /** Modalidade paga (ou cobrada) até 12/12, com o dia 12 e o plano de R$ 160,00, na situação dada. */
    UUID enrolled(Tenant t, UUID student, int kind, String situation) {
        UUID row = setup(t, student, kind).row();
        adminJdbc().update("update enrollment set due_day = 12 where student_id = ?", student);
        adminJdbc().update("update plan set value_cents = 16000 where id = (select plan_id from enrollment_modality where id = ?)", row);
        BillingFixtures.nextDue(adminJdbc(), row, "2026-12-12");
        status(row, situation);
        return row;
    }

    /** Mensalidade cheia que cobre de {@code start} a {@code end}, com vencimento no primeiro dia. */
    UUID monthly(Debtor d, UUID row, String start, String end) {
        UUID id = charge(d.t(), d.student(), row, LocalDate.parse(start));
        adminJdbc().update("update charge set period_end = ?::date, amount_cents = 16000, plan_cents = 16000 where id = ?", end, id);
        return id;
    }

    /** As cobranças que a volta criou. */
    List<Map<String, Object>> born(UUID student) {
        return adminJdbc().queryForList("select id, enrollment_modality_id as row, amount_cents as cents, prorated_days as days, full_months as months, "
                + "period_start::text as start, period_end::text as until, due_on::text as due, status from charge where student_id = ? and origin = 'REACTIVATION' "
                + "order by created_at, amount_cents desc", student);
    }

    String nextDue(UUID row) {
        return adminJdbc().queryForObject("select next_due_on::text from enrollment_modality where id = ?", String.class, row);
    }
}
