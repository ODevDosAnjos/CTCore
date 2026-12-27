package br.com.ctcore.agenda;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.communication.AnnouncementWrite;
import br.com.ctcore.communication.AnnouncementWrite.DayNotice;
import br.com.ctcore.identity.ScopedAudit;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-AGE-09 (issue 657): os feriados nacionais são dias sem aula automáticos de cada unidade (origem HOLIDAY, sem autor), com o aviso às turmas
 * afetadas agendado para 7 dias antes às 09:00 no fuso da unidade (D3). Roda dentro da transação da organização de quem chama. Nada aqui toca
 * dado financeiro (RN-AGE-11).
 */
@Component
public class HolidayDays {
    static final int NOTICE_DAYS_BEFORE = 7;
    static final LocalTime NOTICE_TIME = LocalTime.of(9, 0);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    private static final Locale PT_BR = Locale.forLanguageTag("pt-BR");

    private final JdbcClient jdbc;
    private final AnnouncementWrite announcements;
    private final ScopedAudit audit;
    private final MessageSource messages;

    public HolidayDays(@Lazy JdbcClient jdbc, AnnouncementWrite announcements, ScopedAudit audit, MessageSource messages) {
        this.jdbc = jdbc;
        this.announcements = announcements;
        this.audit = audit;
        this.messages = messages;
    }

    static Instant noticeAt(LocalDate holiday, ZoneId zone) {
        return holiday.minusDays(NOTICE_DAYS_BEFORE).atTime(NOTICE_TIME).atZone(zone).toInstant();
    }

    /**
     * R1, R2: grava os feriados de {@code today} até 12 meses depois que a unidade ainda não tem e cancela as aulas de turma do dia que não terminaram.
     * O feriado que já existia (confirmado antes da issue 657) só ganha o código. Idempotente.
     */
    public void ensure(UUID org, UUID unitId, ZoneId zone, Instant at) {
        LocalDate today = LocalDate.ofInstant(at, zone);
        LocalDateTime now = LocalDateTime.ofInstant(at, zone);
        for (Holidays.Holiday h : Holidays.next12Months(today)) {
            String name = messages.getMessage("holiday." + h.code(), null, PT_BR);
            UUID id = jdbc.sql("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, origin, notice_status, notice_mode, notice_at, holiday_code) "
                    + "values (gen_random_uuid(), :org, :unit, :date, :date, :reason, 'HOLIDAY', 'Ainda não avisado', 'SCHEDULED', :at, :code) "
                    + "on conflict (organization_id, unit_id, starts_on) where origin = 'HOLIDAY' do nothing returning id")
                    .param("org", org).param("unit", unitId).param("date", h.date()).param("reason", name)
                    .param("at", noticeAt(h.date(), zone).atOffset(ZoneOffset.UTC)).param("code", h.code()).query(UUID.class).optional().orElse(null);
            if (id == null) {
                jdbc.sql("update no_class_day set holiday_code = :code where organization_id = :org and unit_id = :unit and starts_on = :date and origin = 'HOLIDAY' "
                        + "and holiday_code is null").param("code", h.code()).param("org", org).param("unit", unitId).param("date", h.date()).update();
                continue;
            }
            // D2: só aula de turma; a avulsa continua valendo.
            int cancelled = jdbc.sql("update lesson set cancelled = true, cancel_reason_code = 'HOLIDAY', cancel_reason = :reason, no_class_day_id = :day "
                    + "where organization_id = :org and unit_id = :unit and lesson_date = :date and class_id is not null and not cancelled "
                    + "and (lesson_date + ends_at) > cast(:now as timestamp)")
                    .param("reason", name).param("day", id).param("org", org).param("unit", unitId).param("date", h.date()).param("now", now).update();
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("startsOn", h.date().toString());
            after.put("endsOn", h.date().toString());
            after.put("holidayCode", h.code());
            after.put("origin", "HOLIDAY");
            after.put("noticeMode", "SCHEDULED");
            after.put("cancelledLessons", cancelled);
            audit.record(org, new AuditEntry(SYSTEM, "no_class_day.created", "no_class_day", id.toString(), unitId, null, after, null, null));
        }
    }

    /** Depois de gerar aulas: refaz o aviso dos feriados da unidade de {@code from} a {@code to} ainda não avisados. */
    public void refreshPending(UUID org, UUID unitId, LocalDate from, LocalDate to, Instant now) {
        jdbc.sql("select id from no_class_day where organization_id = :org and unit_id = :unit and origin = 'HOLIDAY' and starts_on between :from and :to "
                + "and notice_mode <> 'NONE' and notice_status <> 'Enviado' order by starts_on").param("org", org).param("unit", unitId).param("from", from)
                .param("to", to).query(UUID.class).list().forEach(id -> refreshNotice(org, id, now));
    }

    private record Day(UUID unitId, LocalDate start, LocalDate end, String reason, String mode, Instant at, String status) {}

    /**
     * R3, R4: o aviso vai só para as turmas com aula cancelada pelo feriado. Só refaz o comunicado pendente quando as turmas mudaram (senão o id
     * mudaria a cada execução); sem turma, o pendente sai. Agendado para o {@code notice_at} do dia, ou na hora se esse momento já passou.
     */
    public void refreshNotice(UUID org, UUID dayId, Instant now) {
        Day d = jdbc.sql("select unit_id, starts_on, ends_on, reason, notice_mode, notice_at, notice_status from no_class_day where organization_id = :org and id = :id")
                .param("org", org).param("id", dayId).query((rs, n) -> {
                    OffsetDateTime at = rs.getObject(6, OffsetDateTime.class);
                    return new Day(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class), rs.getString(4), rs.getString(5),
                            at == null ? null : at.toInstant(), rs.getString(7));
                }).single();
        if ("NONE".equals(d.mode()) || "Enviado".equals(d.status())) return;
        List<UUID> classes = jdbc.sql("select distinct class_id from lesson where organization_id = :org and no_class_day_id = :day and cancelled and class_id is not null "
                + "order by class_id").param("org", org).param("day", dayId).query(UUID.class).list();
        List<UUID> pending = jdbc.sql("select array(select c.class_id from announcement_class c where c.organization_id = a.organization_id and c.announcement_id = a.id "
                + "order by c.class_id) from announcement a where a.organization_id = :org and a.no_class_day_id = :day and a.sent_at is null")
                .param("org", org).param("day", dayId).query((rs, n) -> List.of((UUID[]) rs.getArray(1).getArray())).optional().orElse(null);
        if (Objects.equals(pending, classes) || pending == null && classes.isEmpty()) return;
        boolean later = d.at() != null && d.at().isAfter(now);
        String mode = classes.isEmpty() ? "NONE" : later ? "SCHEDULED" : "NOW";
        announcements.noClassDayNotice(org, null, new DayNotice(dayId, d.unitId(), d.start(), d.end(), d.reason(), classes, mode, later ? d.at() : null));
        // NOW: o envio na hora já pôs o dia em "Enviado".
        if (!"NOW".equals(mode)) {
            jdbc.sql("update no_class_day set notice_status = :status where organization_id = :org and id = :id")
                    .param("status", classes.isEmpty() ? "Ainda não avisado" : "Agendado").param("org", org).param("id", dayId).update();
        }
    }
}
