package br.com.ctcore.billing;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.reason.Reasons;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-13 (#1277): as mensalidades da modalidade que se pausa, muda de data ou volta. A cancelada pela pausa sai como a do bloqueio (origem
 * {@code REPLACED}, fora da trava de geração) e as datas da modalidade voltam ao início dela, para os dias poderem ser cobrados de novo.
 */
@Component
public class PauseCharges {
    private static final Reasons.Clean REASON = new Reasons.Clean("STUDENT_PAUSED", null);

    /** Uma mensalidade em aberto da modalidade. */
    public record Due(UUID chargeId, UUID modalityRowId, String modality, LocalDate periodStart, LocalDate dueOn, long amountCents) {}

    private static final String SELECT = "select c.id, c.enrollment_modality_id, m.name, c.period_start, c.due_on, c.amount_cents from charge c "
            + "join enrollment_modality em on em.organization_id = c.organization_id and em.id = c.enrollment_modality_id "
            + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id join modality m on m.id = em.modality_id "
            + "where c.organization_id = :org and c.enrollment_modality_id in (:rows) and c.type = 'MONTHLY' and c.status = 'OPEN' and not "
            + Charges.heldByPayment("c");

    private final JdbcClient jdbc;
    private final ChargeActions actions;
    private final Clock clock;

    public PauseCharges(@Lazy JdbcClient jdbc, ChargeActions actions, Clock clock) {
        this.jdbc = jdbc;
        this.actions = actions;
        this.clock = clock;
    }

    /**
     * As que vencem na pausa: de hoje, no fuso da unidade, até a véspera de {@code until}. A mensalidade menor da própria pausa ({@code pause}) não entra.
     */
    public List<Due> dueDuring(UUID org, List<UUID> rows, LocalDate until, UUID pause) {
        return query(org, rows, " and c.due_on >= " + Charges.today("u") + " and c.due_on < cast(:day as date) and (cast(:pause as uuid) is null or c.pause_id is distinct from cast(:pause as uuid))",
                until, pause);
    }

    /** As menores da pausa que ainda não começaram e vencem de {@code from} em diante (nulo: as que não começaram). */
    public List<Due> reducedAhead(UUID org, UUID row, UUID pause, LocalDate from) {
        return query(org, List.of(row), " and c.pause_id = cast(:pause as uuid) and c.period_start >= " + Charges.today("u")
                + " and c.due_on >= coalesce(cast(:day as date), c.due_on)", from, pause);
    }

    private List<Due> query(UUID org, List<UUID> rows, String filter, LocalDate day, UUID pause) {
        if (rows.isEmpty()) return List.of();
        return jdbc.sql(SELECT + filter + " order by c.period_start, c.id").param("org", org).param("rows", rows)
                .param("day", day, java.sql.Types.DATE).param("pause", pause, java.sql.Types.OTHER)
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
                .query((rs, n) -> new Due(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getObject(4, LocalDate.class),
                        rs.getObject(5, LocalDate.class), rs.getLong(6))).list();
    }

    /** Cancela as mensalidades de uma modalidade, na ordem do período, e volta as datas dela. Na transação de quem chama, com o aluno travado. */
    public void replace(UUID org, UUID row, List<Due> charges, AuditActor actor, String ip) {
        if (charges.isEmpty()) return;
        for (Due charge : charges) {
            actions.cancelLocked(org, actor, charge.chargeId(), REASON, ip);
            jdbc.sql("update charge set origin = 'REPLACED' where organization_id = :org and id = :id").param("org", org).param("id", charge.chargeId()).update();
        }
        Due first = charges.get(0);
        jdbc.sql("update enrollment_modality set next_due_on = case when cast(:start as date) < next_period_start then cast(:due as date) else next_due_on end, "
                + "next_period_start = least(next_period_start, cast(:start as date)) where organization_id = :org and id = :id")
                .param("start", first.periodStart()).param("due", first.dueOn()).param("org", org).param("id", row).update();
    }

    /**
     * No plano de vários meses já pago, a pausa sem cobrança empurra o fim do período pelos dias parados. Devolve o primeiro dia que volta a ser cobrado
     * se o aluno voltar em {@code returnDay}, ou nulo quando não há período assim.
     */
    public LocalDate extendedEnd(UUID org, UUID row, LocalDate pausedOn, LocalDate returnDay) {
        return jdbc.sql("select c.period_end + (least(cast(:back as date), c.period_end) - greatest(cast(:from as date), c.period_start)) from charge c "
                + "where c.organization_id = :org and c.enrollment_modality_id = :row and c.type = 'MONTHLY' and c.status = 'PAID' and c.full_months > 1 "
                + "and c.period_end > cast(:from as date) and c.period_start < cast(:back as date) order by c.period_end desc limit 1")
                .param("org", org).param("row", row).param("from", pausedOn).param("back", returnDay)
                .query((rs, n) -> rs.getObject(1, LocalDate.class)).optional().orElse(null);
    }
}
