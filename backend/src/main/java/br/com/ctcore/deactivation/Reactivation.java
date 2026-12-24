package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** RN-INA-05 (issue 111): pago tudo, as modalidades bloqueadas por atraso voltam a Ativa; a bloqueada pela gestão não muda. */
@Component
public class Reactivation {
    public record Line(UUID row, UUID unit, UUID student, String studentName) {}

    /** D4: qualquer cobrança do aluno vencida (ou em conferência e vencida), menos a avulsa. */
    private static final String PENDING = "select exists (select 1 from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
            + "where c.organization_id = :org and c.student_id = :s and c.type <> 'ONE_OFF' and (" + Charges.overdue("c", "u")
            + " or (c.status = 'IN_REVIEW' and c.due_on + c.tolerance_days < " + Charges.today("u") + ")))";

    /** D6: se o vencimento do mês já passou, a geração só volta no mês seguinte. */
    private static final String MONTH = "cast(date_trunc('month', " + Charges.today("u") + ") as date)";
    private static final String APPLY = "update enrollment_modality m set status = 'ACTIVE', next_charge_ref = case when " + Charges.today("u") + " > " + MONTH
            + " + us.due_day - 1 then greatest(m.next_charge_ref, cast(" + MONTH + " + interval '1 month' as date)) else m.next_charge_ref end "
            + "from unit u, unit_settings us where u.organization_id = m.organization_id and u.id = m.unit_id and us.organization_id = m.organization_id "
            + "and us.unit_id = m.unit_id and m.organization_id = :org and m.student_id = :s and m.status = 'BLOCKED_OVERDUE' returning m.id, m.unit_id";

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

    /** Dentro da transação do pagamento. Devolve o que voltou, para {@link #notify} depois do commit. */
    public List<Line> apply(UUID org, UUID studentId, AuditActor actor) {
        // A trava da tarefa de bloqueio; as consultas seguintes já veem o que foi confirmado enquanto se esperava por ela.
        String name = jdbc.sql("select name from student where organization_id = :org and id = :s for no key update").param("org", org).param("s", studentId)
                .query(String.class).single();
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        if (jdbc.sql(PENDING).param("org", org).param("s", studentId).param("now", now).query(Boolean.class).single()) return List.of();
        List<Line> lines = jdbc.sql(APPLY).param("org", org).param("s", studentId).param("now", now)
                .query((rs, n) -> new Line(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), studentId, name)).list();
        for (Line l : lines) {
            audit.record(new AuditEntry(actor, "student.modality_reactivated", "student", studentId.toString(), l.unit(), Map.of("status", "BLOCKED_OVERDUE"),
                    Map.of("status", "ACTIVE", "modalityRowId", l.row().toString()), null, null));
        }
        return lines;
    }

    /** Depois do commit: e-mail ao pagador por modalidade e uma notificação no sino por aluno e unidade (D7). */
    public void notify(UUID org, List<Line> lines) {
        lines.forEach(l -> notice.send(org, l.student(), l.row(), SituationNotice.Change.REACTIVATED));
        lines.stream().map(l -> new Line(null, l.unit(), l.student(), l.studentName())).distinct()
                .forEach(l -> notifications.publish(org, l.unit(), NotificationType.MODALITY_REACTIVATED, "student", l.student(),
                        Map.of("studentName", l.studentName())));
    }
}
