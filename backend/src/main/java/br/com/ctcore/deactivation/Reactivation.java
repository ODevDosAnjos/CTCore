package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.billing.DueDates;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** RN-INA-05 e 07: pago tudo, as modalidades bloqueadas por atraso voltam a Ativa; a bloqueada pela gestão só quando a cobrança paga estava vencida. */
@Component
public class Reactivation {
    public record Line(UUID row, UUID unit, UUID student, String studentName) {}

    /** D4: qualquer cobrança do aluno vencida (ou em conferência e vencida), menos a avulsa e a parcela dela. */
    private static final String PENDING = "select exists (select 1 from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
            + "where c.organization_id = :org and c.student_id = :s and not " + Charges.ONE_OFF + " and (" + Charges.overdue("c", "u")
            + " or (c.status = 'IN_REVIEW' and c.due_on + c.tolerance_days < " + Charges.today("u") + ")))";

    /** D5: a cobrança paga estava vencida e não é avulsa nem parcela de avulsa. */
    private static final String WAS_OVERDUE = "select not " + Charges.ONE_OFF + " and c.due_on + c.tolerance_days < " + Charges.today("u")
            + " from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id where c.organization_id = :org and c.id = :charge";

    private final JdbcClient jdbc;
    private final AuditService audit;
    private final SituationNotice notice;
    private final Notifications notifications;
    private final Clock clock;

    public Reactivation(@Lazy JdbcClient jdbc, AuditService audit, SituationNotice notice, Notifications notifications, Clock clock) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.notice = notice;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** Dentro da transação do pagamento da cobrança {@code chargeId}. Devolve o que voltou, para {@link #notify} depois do commit. */
    public List<Line> apply(UUID org, UUID studentId, UUID chargeId, AuditActor actor) {
        // A trava da tarefa de bloqueio; as consultas seguintes já veem o que foi confirmado enquanto se esperava por ela.
        String name = jdbc.sql("select name from student where organization_id = :org and id = :s for no key update").param("org", org).param("s", studentId)
                .query(String.class).single();
        OffsetDateTime now = now();
        if (jdbc.sql(PENDING).param("org", org).param("s", studentId).param("now", now).query(Boolean.class).single()) return List.of();
        boolean management = jdbc.sql(WAS_OVERDUE).param("org", org).param("charge", chargeId).param("now", now).query(Boolean.class).single();
        record Held(UUID row, UUID unit, String status) {}
        List<Held> held = jdbc.sql("select id, unit_id, status from enrollment_modality where organization_id = :org and student_id = :s and status in (:statuses)")
                .param("org", org).param("s", studentId).param("statuses", management ? List.of("BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT") : List.of("BLOCKED_OVERDUE"))
                .query((rs, n) -> new Held(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3))).list();
        if (held.isEmpty()) return List.of();
        activate(org, held.stream().map(Held::row).toList(), now);
        for (Held h : held) {
            audit.record(new AuditEntry(actor, "student.modality_reactivated", "student", studentId.toString(), h.unit(), Map.of("status", h.status()),
                    Map.of("status", "ACTIVE", "modalityRowId", h.row().toString()), null, null));
            notice.record(org, studentId, h.row(), SituationNotice.Change.REACTIVATED);
        }
        return held.stream().map(h -> new Line(h.row(), h.unit(), studentId, name)).toList();
    }

    /**
     * Volta as linhas a Ativa (o pagamento e a reativação manual). A próxima mensalidade vence no primeiro dia do aluno a partir de hoje, sem cobrar os dias
     * parados; o período que já estava pago à frente continua valendo (RN-COB-02).
     */
    void activate(UUID org, List<UUID> rows, OffsetDateTime now) {
        record Row(UUID id, LocalDate periodStart, int dueDay, LocalDate today) {}
        List<Row> held = jdbc.sql("select m.id, m.next_period_start, e.due_day, " + Charges.today("u") + " from enrollment_modality m "
                + "join enrollment e on e.organization_id = m.organization_id and e.id = m.enrollment_id "
                + "join unit u on u.organization_id = m.organization_id and u.id = m.unit_id "
                + "where m.organization_id = :org and m.id in (:rows) order by m.id for update of m")
                .param("org", org).param("rows", rows).param("now", now)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getInt(3), rs.getObject(4, LocalDate.class))).list();
        for (Row row : held) {
            boolean paidAhead = row.periodStart().isAfter(row.today());
            LocalDate due = DueDates.firstOnOrAfter(paidAhead ? row.periodStart() : row.today(), row.dueDay());
            jdbc.sql("update enrollment_modality set status = 'ACTIVE', blocked_at = null, next_period_start = :start, next_due_on = :due where organization_id = :org "
                    + "and id = :id").param("start", paidAhead ? row.periodStart() : due).param("due", due).param("org", org).param("id", row.id()).update();
        }
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** Depois do commit: e-mail ao pagador por modalidade e uma notificação no sino por aluno e unidade (D7). */
    public void notify(UUID org, List<Line> lines) {
        lines.forEach(l -> notice.send(org, l.student(), l.row(), SituationNotice.Change.REACTIVATED));
        ring(org, lines);
    }

    /** Issue 1279: o mesmo depois de um lote de pagamentos, com os e-mails na fila. */
    public void notifyQueued(UUID org, List<Line> lines) {
        lines.forEach(l -> notice.queue(org, l.student(), l.row(), SituationNotice.Change.REACTIVATED));
        ring(org, lines);
    }

    private void ring(UUID org, List<Line> lines) {
        lines.stream().map(l -> new Line(null, l.unit(), l.student(), l.studentName())).distinct()
                .forEach(l -> notifications.publish(org, l.unit(), NotificationType.MODALITY_REACTIVATED, "student", l.student(),
                        Map.of("studentName", l.studentName())));
    }
}
