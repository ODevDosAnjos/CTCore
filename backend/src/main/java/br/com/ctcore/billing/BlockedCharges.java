package br.com.ctcore.billing;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.reason.Reasons;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-05 (#1276, D1): bloqueada a modalidade, a mensalidade em aberto que ainda não começou é cancelada, e as datas dela voltam ao início da primeira. Sem
 * isso a volta cobraria dias já cobrados, ou o bloqueado seguiria devendo um mês em que não treina.
 */
@Component
public class BlockedCharges {
    private static final Reasons.Clean REASON = new Reasons.Clean("STUDENT_BLOCKED", null);

    private final JdbcClient jdbc;
    private final ChargeActions actions;

    public BlockedCharges(@Lazy JdbcClient jdbc, ChargeActions actions) {
        this.jdbc = jdbc;
        this.actions = actions;
    }

    /** Na transação de quem bloqueia, com o aluno travado. {@code today}: o dia da unidade. A paga, a em conferência e a já começada não mudam. */
    public void cancelNotStarted(UUID org, UUID row, LocalDate today, AuditActor actor, String ip) {
        record Ahead(UUID id, LocalDate periodStart, LocalDate dueOn) {}
        List<Ahead> ahead = jdbc.sql("select c.id, c.period_start, c.due_on from charge c where c.organization_id = :org and c.enrollment_modality_id = :row "
                + "and c.type = 'MONTHLY' and c.status = 'OPEN' and c.period_start >= :today and not " + Charges.heldByPayment("c")
                + " order by c.period_start for update of c").param("org", org).param("row", row).param("today", today)
                .query((rs, n) -> new Ahead(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class))).list();
        if (ahead.isEmpty()) return;
        for (Ahead charge : ahead) {
            actions.cancelLocked(org, actor, charge.id(), REASON, ip);
            // A cancelada pelo bloqueio se distingue da cancelada pela gestão.
            jdbc.sql("update charge set origin = 'REPLACED' where organization_id = :org and id = :id").param("org", org).param("id", charge.id()).update();
        }
        jdbc.sql("update enrollment_modality set next_period_start = :start, next_due_on = :due where organization_id = :org and id = :id")
                .param("start", ahead.get(0).periodStart()).param("due", ahead.get(0).dueOn()).param("org", org).param("id", row).update();
    }
}
