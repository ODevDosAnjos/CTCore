package br.com.ctcore.communication;

import br.com.ctcore.communication.AnnouncementTargets.Destination;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * R7: envia o comunicado (agora ou pela tarefa). Reivindica a linha com {@code update ... where sent_at is null}, grava {@code sent_at} e
 * {@code recipient_count} e põe na fila o e-mail, uma vez por endereço (issue 1183); o {@code EmailService} pula quem desligou os avisos ou está "Com problema". O portal
 * não tem envio: o aluno lê pela tela (Sprint 10). Roda dentro de uma transação da organização e não chama o provedor.
 */
@Component
public class AnnouncementSender {
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final String OPT_OUT = "mail.announcement.opt-out";

    private final JdbcClient jdbc;
    private final AnnouncementRecipients recipients;
    private final EmailService email;
    private final MessageSource messages;

    public AnnouncementSender(@Lazy JdbcClient jdbc, AnnouncementRecipients recipients, EmailService email, MessageSource messages) {
        this.messages = messages;
        this.jdbc = jdbc;
        this.recipients = recipients;
        this.email = email;
    }

    private record Row(Destination destination, String title, String body, boolean byEmail, boolean noClassDay) {}

    /** O aviso de Recesso e feriado chega mesmo a quem desligou os comunicados (RN-COM-13); os outros respeitam o desligamento. */
    public int dispatch(UUID org, UUID id, OffsetDateTime now) {
        return dispatch(org, id, now, false);
    }

    /** Número de destinatários, ou -1 se não há o que enviar em {@code now}: já saiu, foi cancelado ou a edição o adiou. */
    public int dispatch(UUID org, UUID id, OffsetDateTime now, boolean always) {
        // Trava antes, em instrução própria: se uma edição (issue 375) estiver no meio, a leitura abaixo já vê o conteúdo e o horário novos.
        if (jdbc.sql("select 1 from announcement where organization_id = :org and id = :id and sent_at is null and scheduled_for <= :now for update")
                .param("org", org).param("id", id).param("now", now).query(Integer.class).optional().isEmpty()) return -1;
        Row row = jdbc.sql("select target_kind, class_id, modality_id, unit_id, title, body, 'EMAIL' = any(channels), no_class_day_id is not null, "
                + "array(select class_id from announcement_class c where c.organization_id = a.organization_id and c.announcement_id = a.id), "
                + "array(select student_id from announcement_student s where s.organization_id = a.organization_id and s.announcement_id = a.id) "
                + "from announcement a where a.organization_id = :org and a.id = :id and a.sent_at is null").param("org", org).param("id", id)
                .query((rs, n) -> {
                    List<UUID> classes = List.of((UUID[]) rs.getArray(9).getArray());
                    return new Row(new Destination(rs.getString(1), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getObject(4, UUID.class), classes,
                            List.of((UUID[]) rs.getArray(10).getArray())),
                            rs.getString(5), rs.getString(6), rs.getBoolean(7), rs.getBoolean(8));
                }).optional().orElse(null);
        if (row == null) return -1;
        var found = recipients.find(org, row.destination(), now);
        if (jdbc.sql("update announcement set sent_at = :now, recipient_count = :n where organization_id = :org and id = :id and sent_at is null")
                .param("now", now).param("n", found.recipients()).param("org", org).param("id", id).update() != 1) {
            return -1;
        }
        jdbc.sql("update no_class_day set notice_status = 'Enviado' where organization_id = :org and id = "
                + "(select no_class_day_id from announcement where organization_id = :org and id = :id)").param("org", org).param("id", id).update();
        if (row.byEmail()) {
            String text = row.title() + "\n\n" + AnnouncementText.plain(row.body());
            // RF-COM-04: a linha leva o comunicado, para o histórico saber quem leu no portal.
            // RN-COM-11 (issue 1289): o assunto é o título; o que pode ser desligado diz como.
            boolean mandatory = always || row.noClassDay();
            email.enqueue(org, found.addresses(), EmailTemplate.ANNOUNCEMENT, row.title(), mandatory ? text : text + "\n\n" + messages.getMessage(OPT_OUT, null, PT_BR),
                    id, mandatory);
        }
        return found.recipients();
    }
}
