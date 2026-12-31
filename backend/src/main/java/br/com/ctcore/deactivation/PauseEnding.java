package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.billing.DueDates;
import br.com.ctcore.billing.EnrollmentSchedule;
import br.com.ctcore.billing.PauseCharges;
import br.com.ctcore.billing.ReturnCharges;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** RN-INA-13 (#1277): o que acaba junto com a pausa, pela volta (tarefa ou "Reativar") ou pelo encerramento da modalidade. */
@Component
public class PauseEnding {
    /** D5: com dívida antiga, o aviso de bloqueio sai no dia seguinte à volta e o bloqueio 6 dias depois dela. */
    static final int BLOCK_FLOOR_DAYS = 6;

    private record Open(UUID id, UUID row, LocalDate startsOn, LocalDate returnsOn, boolean reduced, LocalDate nextPeriodStart, int dueDay, LocalDate today) {}

    private final JdbcClient jdbc;
    private final PauseCharges charges;
    private final Clock clock;

    public PauseEnding(@Lazy JdbcClient jdbc, PauseCharges charges, Clock clock) {
        this.jdbc = jdbc;
        this.charges = charges;
        this.clock = clock;
    }

    private List<Open> open(UUID org, List<UUID> rows) {
        if (rows.isEmpty()) return List.of();
        return jdbc.sql("select ep.id, ep.enrollment_modality_id, ep.starts_on, ep.returns_on, ep.mode = 'REDUCED', em.next_period_start, e.due_day, "
                + Charges.today("u") + " from enrollment_pause ep "
                + "join enrollment_modality em on em.organization_id = ep.organization_id and em.id = ep.enrollment_modality_id "
                + "join enrollment e on e.organization_id = em.organization_id and e.id = em.enrollment_id "
                + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
                + "where ep.organization_id = :org and ep.enrollment_modality_id in (:rows) and ep.ended_on is null order by ep.enrollment_modality_id")
                .param("org", org).param("rows", rows).param("now", now())
                .query((rs, n) -> new Open(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, LocalDate.class), rs.getObject(4, LocalDate.class),
                        rs.getBoolean(5), rs.getObject(6, LocalDate.class), rs.getInt(7), rs.getObject(8, LocalDate.class))).list();
    }

    /** O que a volta hoje mudaria antes da conta dos dias, para a prévia; só lê. */
    Map<UUID, ReturnCharges.Adjust> forecast(UUID org, List<UUID> rows) {
        Map<UUID, ReturnCharges.Adjust> adjust = new HashMap<>();
        for (Open p : open(org, rows)) {
            List<PauseCharges.Due> ahead = charges.reducedAhead(org, p.row(), p.id(), null);
            LocalDate start = ahead.isEmpty() || !ahead.get(0).periodStart().isBefore(p.nextPeriodStart()) ? p.nextPeriodStart() : ahead.get(0).periodStart();
            LocalDate extended = p.reduced() ? null : charges.extendedEnd(org, p.row(), p.startsOn(), p.today());
            if (extended != null && extended.isAfter(start)) start = extended;
            List<EnrollmentSchedule.Period> paid = p.reduced() ? List.of()
                    : charges.paidCoverage(org, p.row(), new EnrollmentSchedule.Period(p.startsOn(), p.today()));
            adjust.put(p.row(), new ReturnCharges.Adjust(ahead.stream().map(PauseCharges.Due::chargeId).collect(Collectors.toSet()), paid, start));
        }
        return adjust;
    }

    /**
     * Na transação da volta, com o aluno travado e antes de a linha voltar a Ativa: a menor que não começou sai para a cheia nascer, o período pago de vários
     * meses anda, a dívida antiga ganha a data mínima de bloqueio (D5) e a pausa fecha.
     */
    void settle(UUID org, List<UUID> rows, UUID by, AuditActor actor, String ip) {
        for (Open p : open(org, rows)) {
            charges.replace(org, p.row(), charges.reducedAhead(org, p.row(), p.id(), null), actor, ip);
            if (!p.reduced()) extend(org, p);
            jdbc.sql("update charge set block_not_before = greatest(coalesce(block_not_before, cast(:floor as date)), cast(:floor as date)) "
                    + "where organization_id = :org and enrollment_modality_id = :row and status in ('OPEN', 'IN_REVIEW') and due_on < cast(:today as date)")
                    .param("floor", p.today().plusDays(BLOCK_FLOOR_DAYS)).param("today", p.today()).param("org", org).param("row", p.row()).update();
            jdbc.sql("update enrollment_pause set ended_on = :today, ended_how = :how, ended_by_account_id = :by where organization_id = :org and id = :id")
                    .param("today", p.today()).param("how", p.returnsOn().isAfter(p.today()) ? "EARLY" : "DATE").param("by", by, java.sql.Types.OTHER)
                    .param("org", org).param("id", p.id()).update();
        }
    }

    private void extend(UUID org, Open p) {
        LocalDate end = charges.extendedEnd(org, p.row(), p.startsOn(), p.today());
        if (end == null) return;
        jdbc.sql("update enrollment_modality set next_period_start = :end, next_due_on = :due where organization_id = :org and id = :id and next_period_start < :end")
                .param("end", end).param("due", DueDates.firstOnOrAfter(end, p.dueDay())).param("org", org).param("id", p.row()).update();
    }

    /** Encerrada a modalidade, a pausa fecha; as cobranças ficam com o que o encerramento decidiu. */
    public void close(UUID org, UUID row, UUID by) {
        jdbc.sql("update enrollment_pause ep set ended_on = " + Charges.today("u") + ", ended_how = 'CLOSED', ended_by_account_id = :by "
                + "from enrollment_modality em join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
                + "where ep.organization_id = :org and ep.enrollment_modality_id = :row and ep.ended_on is null "
                + "and em.organization_id = ep.organization_id and em.id = ep.enrollment_modality_id")
                .param("by", by, java.sql.Types.OTHER).param("org", org).param("row", row).param("now", now()).update();
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
