package br.com.ctcore.communication;

import br.com.ctcore.communication.AnnouncementTargets.Destination;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.trainingclass.TrainingClasses;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Avisos automáticos de aula (issue 1183; RN-AGE-02, RN-AGE-05, RN-TUR-03, RN-COM-11). Rodam na transação de quem muda a aula ou a turma e só põem
 * na fila: nada é enviado sob as travas da agenda. Recebe quem receberia um comunicado para o mesmo destino (RN-COM-02), mesmo com os comunicados
 * desligados (RN-COM-13). Não geram comunicado. No portal (RF-POR-06, #1288) o mesmo título e texto viram aviso automático de quem acompanha o aluno.
 */
@Component
public class ClassNotices {
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

    /** {@code name}: sem dias nem hora, que são o que muda. */
    private record Klass(String name, String head) {}

    private record Hours(LocalTime start, LocalTime end) {}

    private final JdbcClient jdbc;
    private final AnnouncementRecipients recipients;
    private final EmailService email;
    private final MessageSource messages;
    private final Clock clock;
    private final PortalNotices notices;

    public ClassNotices(@Lazy JdbcClient jdbc, AnnouncementRecipients recipients, EmailService email, MessageSource messages, Clock clock, PortalNotices notices) {
        this.notices = notices;
        this.jdbc = jdbc;
        this.recipients = recipients;
        this.email = email;
        this.messages = messages;
        this.clock = clock;
    }

    /** Aula da turma ou, no Evento do tipo Aula ({@code eventName}), da turma que o vê; sem nenhuma das duas, a unidade. */
    public void lessonCanceled(UUID org, UUID unitId, UUID classId, String eventName, LocalDate date, String from, String to, String reason) {
        String name = eventName != null ? eventName : klass(org, classId).name();
        Destination dest = classId != null ? ofClass(classId) : new Destination("UNIT", null, null, unitId, null);
        String day = date.format(DATE);
        send(org, dest, EmailTemplate.LESSON_CANCELED, text("lesson-canceled.subject", name, day), text("lesson-canceled.body", name, day, from, to, reason), date, true);
    }

    /**
     * Um e-mail só com o que mudou. O horário (inteiro, agrupado) só entra se há aula à frente nele; sem nada a dizer, não sai.
     * {@code newTimes}: dias que entraram ou mudaram de hora, de onde sai o "a partir de"; vazio quando só saíram dias.
     */
    public void classChanged(UUID org, UUID classId, boolean schedule, Set<Integer> newTimes, boolean head) {
        Klass k = klass(org, classId);
        List<String> lines = new ArrayList<>(List.of(text("class-changed.body", k.name())));
        if (schedule) next(org, classId, newTimes).ifPresent(d -> lines.add(text("class-changed.schedule", week(org, classId), d.format(DATE))));
        boolean newSchedule = lines.size() > 1;
        if (head) lines.add(text("class-changed.head", k.head()));
        if (lines.size() == 1) return;
        lines.add(text("class-changed.closing"));
        // RN-COM-11 (issue 1289): só a troca de professor não muda o dia do aluno e fica no portal.
        send(org, ofClass(classId), EmailTemplate.CLASS_CHANGED, text("class-changed.subject", k.name()), String.join("\n", lines), null, newSchedule);
    }

    /** A turma desativada não tem aluno principal: chega a quem a tinha como outro horário. */
    public void classClosed(UUID org, UUID classId) {
        String name = klass(org, classId).name();
        send(org, ofClass(classId), EmailTemplate.CLASS_CLOSED, text("class-closed.subject", name), text("class-closed.body", name));
    }

    private static Destination ofClass(UUID classId) {
        return new Destination("CLASS", classId, null, null, null);
    }

    private void send(UUID org, Destination dest, EmailTemplate template, String subject, String body) {
        send(org, dest, template, subject, body, null, true);
    }

    /** {@code lessonDate}: o dia da aula que "Ver Aula" abre. Turma dá a modalidade e a unidade; o Evento sem turma fica só com a unidade. */
    private void send(UUID org, Destination dest, EmailTemplate template, String subject, String body, LocalDate lessonDate, boolean mail) {
        var found = recipients.find(org, dest, now());
        if (mail) email.enqueue(org, found.addresses(), template, subject, body, null, true);
        var place = dest.classId() == null ? PortalNotices.About.at(dest.unitId(), null)
                : jdbc.sql("select unit_id, modality_id from training_class where organization_id = :org and id = :id").param("org", org).param("id", dest.classId())
                        .query((rs, n) -> PortalNotices.About.at(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).single();
        notices.toFollowers(org, found.studentIds(), PortalNoticeType.valueOf(template.name()), new PortalNotices.Text(subject, body),
                new PortalNotices.About(place.unitId(), place.modalityId(), null, null, lessonDate));
    }

    private String text(String key, Object... args) {
        return messages.getMessage("mail." + key, args, PT_BR);
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private Klass klass(UUID org, UUID classId) {
        return jdbc.sql("select m.name, r.name, k.variation, t.name from training_class k join modality m on m.id = k.modality_id "
                + "join teacher t on t.organization_id = k.organization_id and t.id = k.head_teacher_id "
                + "left join age_range r on r.organization_id = k.organization_id and r.id = k.age_range_id where k.organization_id = :org and k.id = :id")
                .param("org", org).param("id", classId)
                .query((rs, n) -> new Klass(TrainingClasses.className(rs.getString(1), rs.getString(2), rs.getString(3), List.of()), rs.getString(4))).single();
    }

    /** "Seg e Qua, das 19:00 às 20:00; Sex, das 20:00 às 21:00": dias de mesmo início e término juntos, na ordem da semana. */
    private String week(UUID org, UUID classId) {
        Map<Hours, List<Integer>> days = new LinkedHashMap<>();
        jdbc.sql("select weekday, starts_at, ends_at from training_class_schedule where organization_id = :org and class_id = :id order by weekday")
                .param("org", org).param("id", classId)
                .query((rs, n) -> days.computeIfAbsent(new Hours(rs.getObject(2, LocalTime.class), rs.getObject(3, LocalTime.class)), k -> new ArrayList<>())
                        .add(rs.getInt(1))).list();
        return days.entrySet().stream().map(e -> text("class-changed.slot", TrainingClasses.weekdays(e.getValue()), e.getKey().start().format(TIME),
                e.getKey().end().format(TIME))).collect(Collectors.joining("; "));
    }

    /** O dia da próxima aula no horário da turma: a alterada à mão ou com substituto pode ter ficado no antigo. */
    private Optional<LocalDate> next(UUID org, UUID classId, Set<Integer> days) {
        var query = jdbc.sql("select l.lesson_date from lesson l join unit u on u.organization_id = l.organization_id and u.id = l.unit_id "
                + "join training_class_schedule s on s.organization_id = l.organization_id and s.class_id = l.class_id and s.weekday = extract(isodow from l.lesson_date) "
                + "and s.starts_at = l.starts_at and s.ends_at = l.ends_at where l.organization_id = :org and l.class_id = :id and not l.cancelled "
                + "and (l.lesson_date + l.starts_at) > (cast(:now as timestamptz) at time zone u.timezone) " + (days.isEmpty() ? "" : "and s.weekday in (:days) ")
                + "order by l.lesson_date limit 1").param("org", org).param("id", classId).param("now", now());
        if (!days.isEmpty()) query = query.param("days", days);
        return query.query((rs, n) -> rs.getObject(1, LocalDate.class)).optional();
    }
}
