package br.com.ctcore.billing;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.benefit.Benefits;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-PLA-05: reajuste de plano sobre as cobranças já geradas. "Ainda não pagas" são as mensalidades OPEN com vencimento de hoje em diante;
 * "pagas futuras", as PAID com mês de referência depois do mês de hoje (no fuso da unidade). Vencidas e pagas do mês corrente nunca mudam.
 * Roda dentro da transação da organização, do mesmo pedido que grava o valor novo (tudo ou nada).
 */
@Service
public class Repricing {
    private static final String[] MONTHS = {"jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"};
    private static final int DIFF_DUE_DAYS = 7;
    /** Motivo fixo da mensalidade que o reajuste deixaria em R$ 0,00 (RN-PLA-05, RN-COB-04). */
    private static final Clean ZEROED = new Clean(Reasons.OTHER, "Valor zerado pelo reajuste do plano");

    public record Counts(int unpaid, int paidFuture) {}

    /** Mensalidade em aberto que o reajuste mudou; {@code after} zero é a cancelada, que guarda o valor de antes. */
    public record Change(UUID charge, UUID student, String studentName, LocalDate reference, LocalDate dueOn, long before, long after) {}

    public record Result(List<Change> adjusted, List<Change> canceled, List<UUID> created) {}

    private record Paid(UUID id, UUID student, UUID payer, UUID modality, UUID benefit, LocalDate ref, long paid, long already, String type, Long value) {}

    private final JdbcClient jdbc;
    private final ChargeActions actions;
    private final Clock clock;

    public Repricing(@Lazy JdbcClient jdbc, ChargeActions actions, Clock clock) {
        this.jdbc = jdbc;
        this.actions = actions;
        this.clock = clock;
    }

    private LocalDate today(UUID unit) {
        String zone = jdbc.sql("select timezone from unit where id = :unit").param("unit", unit).query(String.class).single();
        return LocalDate.now(clock.withZone(ZoneId.of(zone)));
    }

    /** Alunos com modalidade ativa no plano. */
    public int students(UUID planId) {
        return jdbc.sql("select count(distinct student_id) from enrollment_modality where plan_id = :plan and status = 'ACTIVE'").param("plan", planId)
                .query(Integer.class).single();
    }

    /** RN-PLA-04: alunos com modalidade ativa que estarão neste plano na próxima mensalidade; a troca pendente (RN-MAT-15) vale no lugar do plano de hoje. */
    public List<UUID> nextStudents(UUID org, UUID planId) {
        return jdbc.sql("select distinct student_id from enrollment_modality where organization_id = :org and coalesce(next_plan_id, plan_id) = :plan and status = 'ACTIVE'")
                .param("org", org).param("plan", planId).query(UUID.class).list();
    }

    public Counts counts(UUID unit, UUID planId) {
        LocalDate today = today(unit);
        return jdbc.sql("select count(*) filter (where status = 'OPEN' and due_on >= :today), "
                + "count(*) filter (where status = 'PAID' and reference_month > :month) from charge where plan_id = :plan and type = 'MONTHLY'")
                .param("today", today).param("month", today.withDayOfMonth(1)).param("plan", planId)
                .query((rs, n) -> new Counts(rs.getInt(1), rs.getInt(2))).single();
    }

    public Result apply(UUID org, UUID unit, UUID planId, long newCents, boolean adjustUnpaid, boolean chargeDifference, AuditActor by, String ip) {
        LocalDate today = today(unit);
        List<Change> adjusted = new ArrayList<>();
        List<Change> canceled = new ArrayList<>();
        List<UUID> created = new ArrayList<>();
        if (adjustUnpaid) {
            var open = jdbc.sql("select c.id, c.student_id, s.name, c.reference_month, c.due_on, c.amount_cents, c.benefit_type, c.benefit_value from charge c "
                    + "join student s on s.organization_id = c.organization_id and s.id = c.student_id where c.organization_id = :org and c.plan_id = :plan "
                    + "and c.type = 'MONTHLY' and c.status = 'OPEN' and c.due_on >= :today order by c.id for update of c")
                    .param("org", org).param("plan", planId).param("today", today)
                    .query((rs, n) -> new Change(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getObject(4, LocalDate.class),
                            rs.getObject(5, LocalDate.class), rs.getLong(6), value(rs.getString(7), rs.getObject(8, Long.class), newCents))).list();
            for (Change c : open) {
                if (c.after() == 0) {
                    actions.cancelLocked(org, by, c.charge(), ZEROED, ip);
                    canceled.add(c);
                    continue;
                }
                jdbc.sql("update charge set plan_cents = :plan, benefit_cents = :discount, amount_cents = :amount where organization_id = :org and id = :id")
                        .param("plan", newCents).param("discount", newCents - c.after()).param("amount", c.after()).param("org", org).param("id", c.charge()).update();
                adjusted.add(c);
            }
        }
        if (chargeDifference) {
            var paid = jdbc.sql("select c.id, c.student_id, c.payer_guardian_id, c.enrollment_modality_id, c.benefit_id, c.reference_month, c.amount_cents, "
                    + "coalesce((select sum(d.amount_cents) from charge d where d.origin_charge_id = c.id and d.type = 'READJUSTMENT_DIFF' and d.status <> 'CANCELED'), 0), "
                    + "c.benefit_type, c.benefit_value from charge c where c.organization_id = :org and c.plan_id = :plan and c.type = 'MONTHLY' and c.status = 'PAID' "
                    + "and c.reference_month > :month order by c.id for update of c")
                    .param("org", org).param("plan", planId).param("month", today.withDayOfMonth(1))
                    .query((rs, n) -> new Paid(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getObject(4, UUID.class),
                            rs.getObject(5, UUID.class), rs.getObject(6, LocalDate.class), rs.getLong(7), rs.getLong(8), rs.getString(9), rs.getObject(10, Long.class)))
                    .list();
            for (Paid p : paid) {
                long missing = value(p.type(), p.value(), newCents) - p.paid() - p.already();
                if (missing <= 0) continue;
                UUID id = UUID.randomUUID();
                jdbc.sql("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, enrollment_modality_id, plan_id, benefit_id, benefit_type, "
                        + "benefit_value, reference_month, description, due_on, plan_cents, amount_cents, origin_charge_id, origin, created_by_account_id) values (:id, :org, :unit, "
                        + ":student, :payer, 'READJUSTMENT_DIFF', :row, :plan, :benefit, :benefitType, :benefitValue, :ref, :description, :due, :amount, :amount, :origin, "
                        + "'READJUSTMENT', :by)")
                        .param("id", id).param("org", org).param("unit", unit).param("student", p.student()).param("payer", p.payer()).param("row", p.modality())
                        .param("plan", planId).param("benefit", p.benefit()).param("benefitType", p.type()).param("benefitValue", p.value()).param("ref", p.ref())
                        .param("description", "Diferença de reajuste, referência " + MONTHS[p.ref().getMonthValue() - 1] + "/" + p.ref().getYear())
                        .param("due", today.plusDays(DIFF_DUE_DAYS)).param("amount", missing).param("origin", p.id()).param("by", by.accountId()).update();
                created.add(id);
            }
        }
        return new Result(adjusted, canceled, created);
    }

    /** Valor da mensalidade para o plano novo, com o benefício gravado na cobrança quando ela nasceu, não o de hoje (sem benefício, o plano inteiro). */
    private static long value(String benefitType, Long benefitValue, long planCents) {
        return benefitType == null ? planCents : Benefits.monthlyValueCents(benefitType, benefitValue, planCents);
    }
}
