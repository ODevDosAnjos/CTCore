package br.com.ctcore.platform;

import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-PNL-08 (R6, D5): o aviso importante que entrou no ar vai, uma vez, aos Coordenadores de cada organização ativa pela notificação urgente (sino e e-mail na hora).
 * O envio é reservado antes ({@code email_sent_at}), então criar, editar e a tarefa não repetem; a falha numa organização fica no log de {@link Notifications} e não impede as outras.
 */
@Component
public class PlatformNoticeMail {
    private final JdbcClient jdbc;
    private final Notifications notifications;
    private final Clock clock;

    public PlatformNoticeMail(@Lazy JdbcClient jdbc, Notifications notifications, Clock clock) {
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** Quantos avisos foram enviados nesta chamada. */
    public int sendDue() {
        var today = PlatformNotices.today(clock);
        record Due(UUID id, String title, String text) {}
        List<Due> due = jdbc.sql("select id, title, body from platform_notice where important and ended_at is null and email_sent_at is null and starts_on <= :d and ends_on >= :d "
                + "order by created_at, id").param("d", today).query((rs, n) -> new Due(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3))).list();
        int sent = 0;
        for (Due n : due) {
            int claimed = jdbc.sql("update platform_notice set email_sent_at = :now where id = :id and email_sent_at is null").param("now", OffsetDateTime.now(clock)).param("id", n.id()).update();
            if (claimed == 0) continue;
            for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
                notifications.publish(org, null, NotificationType.PLATFORM_NOTICE, "platform_notice", n.id(), Map.of("title", n.title(), "emailArgs", List.of(n.title(), n.text())));
            }
            sent++;
        }
        return sent;
    }
}
