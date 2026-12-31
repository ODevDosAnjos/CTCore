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
 * RN-PLA-05: reajuste de plano sobre as cobranças já geradas. "Ainda não pagas" são as mensalidades OPEN com vencimento de hoje em diante
 * (no fuso da unidade). Vencida e paga nunca mudam, e o que já foi pago não gera cobrança nova.
 * Roda dentro da transação da organização, do mesmo pedido que grava o valor novo (tudo ou nada).
 */
@Service
public class Repricing {
    /** Motivo fixo da mensalidade que o reajuste deixaria em R$ 0,00 (RN-PLA-05, RN-COB-04). */
    private static final Clean ZEROED = new Clean(Reasons.OTHER, "Valor zerado pelo reajuste do plano");

    public record Counts(int unpaid) {}

    /** Mensalidade em aberto que o reajuste mudou; {@code after} zero é a cancelada, que guarda o valor de antes. */
    public record Change(UUID charge, UUID student, String studentName, LocalDate reference, LocalDate dueOn, long before, long after) {}

    public record Result(List<Change> adjusted, List<Change> canceled) {}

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
        return jdbc.sql("select count(*) from charge where plan_id = :plan and type = 'MONTHLY' and status = 'OPEN' and pause_id is null and due_on >= :today")
                .param("today", today).param("plan", planId).query((rs, n) -> new Counts(rs.getInt(1))).single();
    }

    public Result apply(UUID org, UUID unit, UUID planId, long newCents, boolean adjustUnpaid, AuditActor by, String ip) {
        LocalDate today = today(unit);
        List<Change> adjusted = new ArrayList<>();
        List<Change> canceled = new ArrayList<>();
        if (adjustUnpaid) {
            // RN-INA-13: a mensalidade menor da pausa tem o valor que a gestão informou e não é reajustada.
            // RN-COB-02: o reajuste refaz o valor do mesmo período: o mês inteiro, quando há um, mais os dias avulsos, sobre o valor novo com o benefício.
            record Open(Change change, long net) {}
            var open = jdbc.sql("select c.id, c.student_id, s.name, c.reference_month, c.due_on, c.amount_cents, c.benefit_type, c.benefit_value, c.full_months, "
                    + "c.prorated_days from charge c "
                    + "join student s on s.organization_id = c.organization_id and s.id = c.student_id where c.organization_id = :org and c.plan_id = :plan "
                    + "and c.type = 'MONTHLY' and c.status = 'OPEN' and c.pause_id is null and c.due_on >= :today order by c.id for update of c")
                    .param("org", org).param("plan", planId).param("today", today)
                    .query((rs, n) -> {
                        long net = value(rs.getString(7), rs.getObject(8, Long.class), newCents);
                        var month = new ChargePricing.Composition(planId, newCents, null, null, null, newCents - net, net);
                        long after = ChargePricing.charge(month, rs.getInt(9), rs.getInt(10)).amountCents();
                        return new Open(new Change(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getObject(4, LocalDate.class),
                                rs.getObject(5, LocalDate.class), rs.getLong(6), after), net);
                    }).list();
            for (Open item : open) {
                Change c = item.change();
                if (c.after() == 0) {
                    actions.cancelLocked(org, by, c.charge(), ZEROED, ip);
                    canceled.add(c);
                    continue;
                }
                jdbc.sql("update charge set plan_cents = :plan, benefit_cents = :discount, amount_cents = :amount where organization_id = :org and id = :id")
                        .param("plan", newCents).param("discount", newCents - item.net()).param("amount", c.after()).param("org", org).param("id", c.charge()).update();
                adjusted.add(c);
            }
        }
        return new Result(adjusted, canceled);
    }

    /** Valor do mês para o plano novo, com o benefício gravado na cobrança quando ela nasceu, não o de hoje (sem benefício, o plano inteiro). */
    private static long value(String benefitType, Long benefitValue, long planCents) {
        return benefitType == null ? planCents : Benefits.monthlyValueCents(benefitType, benefitValue, planCents);
    }
}
