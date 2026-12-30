package br.com.ctcore.deactivation;

import br.com.ctcore.billing.Charges;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-12 (#1275): academia sem bloqueio por atraso é avisada de quem chegou a 2 mensalidades sem pagar. Um aviso no sino por modalidade, quando ela entra
 * no alerta, a partir das 6h da unidade; {@code unpaid_alert_at} guarda que ela já entrou, e sai quando ela deixa de estar, para uma nova entrada avisar.
 */
@Component
public class UnpaidAlerts {
    private record Alert(UUID unit, UUID student, String studentName, String modalityName) {}

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final Notifications notifications;

    public UnpaidAlerts(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, Notifications notifications) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.notifications = notifications;
    }

    /** Dentro do contexto da organização. */
    public void refresh(UUID org, OffsetDateTime now) {
        List<Alert> entered = transactions.execute(() -> {
            jdbc.sql("update enrollment_modality m set unpaid_alert_at = null where m.organization_id = :org and m.unpaid_alert_at is not null and not "
                    + Charges.IN_UNPAID_ALERT).param("org", org).param("now", now).update();
            return jdbc.sql("update enrollment_modality m set unpaid_alert_at = :now from student s, modality md, unit u where m.organization_id = :org "
                    + "and m.unpaid_alert_at is null and s.organization_id = m.organization_id and s.id = m.student_id and md.id = m.modality_id "
                    + "and u.organization_id = m.organization_id and u.id = m.unit_id and extract(hour from cast(:now as timestamptz) at time zone u.timezone) >= 6 "
                    + "and " + Charges.IN_UNPAID_ALERT + " returning m.unit_id, s.id, s.name, md.name").param("org", org).param("now", now)
                    .query((rs, n) -> new Alert(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4))).list();
        });
        // Sem ref_id: o índice notification_once engoliria o aviso de quem volta ao alerta meses depois.
        for (Alert a : entered) {
            notifications.publish(org, a.unit(), NotificationType.TWO_UNPAID_MONTHS, "student", null,
                    Map.of("studentId", a.student().toString(), "studentName", a.studentName(), "modalityName", a.modalityName()));
        }
    }
}
