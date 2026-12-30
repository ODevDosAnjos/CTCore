package br.com.ctcore.agenda;

import br.com.ctcore.agenda.Agenda.Loaded;
import br.com.ctcore.agenda.Agenda.Status;
import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.communication.ClassNotices;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.reason.Reasons.Context;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.ZoneId;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-AGE-03: editar e cancelar aula. Organização, perfil e alcance vêm da sessão; {@code Agenda.can} é conferido de novo na gravação.
 * Uma transação por chamada (tudo ou nada). Sem lista de espera, presença ou frequência (RN-AGE-13).
 */
@Service
public class LessonWrite {
    private static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
    private static final Set<String> TRIAL_DECISIONS = Set.of("REBOOK", "CANCEL_TRIALS");

    public record EditInput(String scope, String date, String startsAt, String endsAt, UUID teacherId, String reason, String reasonText) {}

    public record CancelInput(String reason, String reasonText, String trialDecision) {}

    private record Edit(boolean following, LocalDate date, LocalTime start, LocalTime end, UUID teacherId, Clean reason) {}

    /**
     * keepSubstitute: aula seguinte que já tem substituto gravado (RN-AGE-04) mantém o professor e a marca de substituição. retime: a aula
     * recebe o horário novo; a de um dia com outro horário na turma mantém o próprio (issue 1282).
     */
    private record Row(UUID id, LocalDate date, LocalTime start, LocalTime end, boolean keepSubstitute, boolean retime) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Agenda agenda;
    private final AuditService audit;
    private final Clock clock;
    private final Permissions permissions;
    private final HolidayDays holidays;
    private final FutureLessons future;
    private final ClassNotices notices;

    public LessonWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Agenda agenda, AuditService audit, Clock clock,
            Permissions permissions, HolidayDays holidays, FutureLessons future, ClassNotices notices) {
        this.notices = notices;
        this.future = future;
        this.holidays = holidays;
        this.permissions = permissions;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.agenda = agenda;
        this.audit = audit;
        this.clock = clock;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static LocalDate date(String raw) {
        try {
            if (raw == null || raw.isBlank()) throw new ApiValidationException("date", "obrigatório");
            return Dates.parse(raw);
        } catch (DateTimeParseException e) {
            throw new ApiValidationException("date", "data inválida, use yyyy-MM-dd");
        }
    }

    private static LocalTime time(String field, String raw) {
        if (raw == null || !TIME.matcher(raw).matches()) throw new ApiValidationException(field, "horário HH:mm");
        return LocalTime.parse(raw);
    }

    private static Edit clean(EditInput in) {
        if (in == null) throw new ApiValidationException("scope", "obrigatório");
        if (!"THIS".equals(in.scope()) && !"FOLLOWING".equals(in.scope())) throw new ApiValidationException("scope", "use THIS ou FOLLOWING");
        LocalDate date = date(in.date());
        LocalTime start = time("startsAt", in.startsAt());
        LocalTime end = time("endsAt", in.endsAt());
        if (!end.isAfter(start)) throw new ApiValidationException("endsAt", "o término precisa ser depois do início");
        if (in.teacherId() == null) throw new ApiValidationException("teacherId", "obrigatório");
        return new Edit("FOLLOWING".equals(in.scope()), date, start, end, in.teacherId(), Reasons.optional(Context.CORRECT_TEACHER, in.reason(), in.reasonText()));
    }

    /** Dentro da transação: 403 sem AGENDA_EDIT; 409 se o estado da aula não permite. */
    private void requireAllowed(Loaded l, boolean edit) {
        if (!l.editPermission()) throw new AccessDeniedException("Permission denied");
        if (edit ? !l.can().edit() : !l.can().cancel()) throw new ApiStatusException(ErrorCode.CONFLICT);
    }

    public record CreateInput(UUID unitId, UUID modalityId, String date, String startsAt, String endsAt, UUID teacherId, UUID visibilityClassId) {}

    private static final DateTimeFormatter DAY_MONTH = DateTimeFormatter.ofPattern("dd/MM");

    /** RF-AGE-04, RNF-54 (issue 655, D1): o título da avulsa é gerado, "<Modalidade> · dd/MM", e acompanha a data. */
    static String adhocTitle(String modality, LocalDate date) {
        return modality + " · " + date.format(DAY_MONTH);
    }

    private static ApiStatusException unprocessable(String field, String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field(field, message)));
    }

    /** RF-AGE-04: cria aula avulsa (sem turma). Permissão e alcance antes da validação; uma transação, aula e auditoria juntas. */
    public Agenda.LessonDetail create(AccountPrincipal who, CreateInput in, String ip) {
        if (in == null) throw new ApiValidationException("unitId", "obrigatório");
        return transactions.execute(() -> {
            agenda.requireView(who);
            UUID org = who.organizationId();
            if (in.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
            String zone = jdbc.sql("select timezone from unit where id = :id and organization_id = :org and active")
                    .param("id", in.unitId()).param("org", org).query(String.class).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (who.role() != Role.COORDINATOR && (who.units() == null || !who.units().contains(in.unitId()))) {
                throw new ApiStatusException(ErrorCode.NOT_FOUND);
            }
            if (permissions.grant(who, Permission.AGENDA_EDIT, in.unitId()) == Access.NONE) throw new AccessDeniedException("Permission denied");
            if (who.role() == Role.TEACHER) {
                UUID me = jdbc.sql("select id from teacher where organization_id = :org and account_id = :acc")
                        .param("org", org).param("acc", who.accountId()).query(UUID.class).optional().orElse(null);
                if (me == null || !me.equals(in.teacherId())) throw new AccessDeniedException("Permission denied");
            }
            if (in.modalityId() == null) throw new ApiValidationException("modalityId", "obrigatório");
            if (in.teacherId() == null) throw new ApiValidationException("teacherId", "obrigatório");
            LocalDate date = date(in.date());
            LocalTime start = time("startsAt", in.startsAt());
            LocalTime end = time("endsAt", in.endsAt());
            if (!end.isAfter(start)) throw new ApiValidationException("endsAt", "o término precisa ser depois do início");
            if (date.atTime(start).isBefore(LocalDateTime.ofInstant(clock.instant(), ZoneId.of(zone)))) {
                throw new ApiValidationException("date", "o início não pode ficar no passado");
            }
            String modality = jdbc.sql("select m.name from modality m join organization_modality o on o.modality_id = m.id and o.organization_id = :org "
                    + "and o.active join unit_modality um on um.modality_id = m.id and um.unit_id = :unit and um.offered where m.id = :m")
                    .param("org", org).param("unit", in.unitId()).param("m", in.modalityId()).query(String.class).optional()
                    .orElseThrow(() -> unprocessable("modalityId", "escolha uma modalidade ativa oferecida pela academia"));
            String title = adhocTitle(modality, date);
            future.lock(org); // a inativação do professor em curso termina antes da conferência
            checkTeacher(org, in.teacherId(), in.modalityId());
            if (in.visibilityClassId() != null) {
                String cls = jdbc.sql("select unit_id, status, modality_id from training_class where id = :id and organization_id = :org")
                        .param("id", in.visibilityClassId()).param("org", org)
                        .query((rs, n) -> rs.getObject(1, UUID.class) + "|" + rs.getString(2) + "|" + rs.getObject(3, UUID.class))
                        .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
                if (!cls.equals(in.unitId() + "|ACTIVE|" + in.modalityId())) throw unprocessable("visibilityClassId", "escolha uma turma ativa da academia e da modalidade");
            }
            UUID id = UUID.randomUUID();
            jdbc.sql("insert into lesson (id, organization_id, unit_id, class_id, lesson_date, starts_at, ends_at, teacher_id, substitute, title, "
                    + "modality_id, visibility_class_id, created_by_account_id) values (:id, :org, :unit, null, :date, :start, :end, :teacher, false, :title, :m, :v, :by)")
                    .param("id", id).param("org", org).param("unit", in.unitId()).param("date", date).param("start", start).param("end", end)
                    .param("teacher", in.teacherId()).param("title", title).param("m", in.modalityId()).param("v", in.visibilityClassId()).param("by", who.accountId()).update();
            Map<String, Object> next = new LinkedHashMap<>();
            next.put("unitId", in.unitId().toString());
            next.put("title", title);
            next.put("modalityId", in.modalityId().toString());
            next.put("date", date.toString());
            next.put("startsAt", start.toString());
            next.put("endsAt", end.toString());
            next.put("teacherId", in.teacherId().toString());
            if (in.visibilityClassId() != null) next.put("visibilityClassId", in.visibilityClassId().toString());
            audit.record(new AuditEntry(actor(who), "lesson.created", "lesson", id.toString(), in.unitId(), null, next, null, ip));
            return agenda.load(who, id, false).detail();
        });
    }

    public Agenda.LessonDetail update(AccountPrincipal who, UUID id, EditInput input, String ip) {
        Edit e = clean(input);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            future.lockLesson(org, id);
            Loaded l = agenda.load(who, id); // permissão de ver, alcance e 404
            requireAllowed(l, true);
            Agenda.LessonDetail before = l.detail();
            boolean completed = before.status() == Status.COMPLETED;
            if (completed) { // RN-AGE-08: só o professor, com motivo
                if (!e.date().toString().equals(before.date()) || !e.start().toString().equals(before.startsAt())
                        || !e.end().toString().equals(before.endsAt())) {
                    throw new ApiValidationException("date", "aula concluída: só o professor pode ser corrigido");
                }
                if (e.following()) throw new ApiValidationException("scope", "aula concluída: use THIS");
                if (e.reason() == null) throw new ApiValidationException("reason", "obrigatório para aula concluída");
            }
            boolean adhoc = before.trainingClass() == null; // RF-AGE-04: aula avulsa não tem série
            if (adhoc && e.following()) throw new ApiValidationException("scope", "aula avulsa: use THIS");
            UUID classId = adhoc ? null : before.trainingClass().id();
            checkTeacher(org, e.teacherId(), before.modality().id());
            boolean substitute = !adhoc && !e.teacherId().equals(l.headId());
            LocalDate oldDate = LocalDate.parse(before.date());
            long delta = ChronoUnit.DAYS.between(oldDate, e.date());
            LocalDateTime now = LocalDateTime.ofInstant(clock.instant(), l.zone());

            List<Row> rows = new ArrayList<>();
            rows.add(new Row(id, oldDate, LocalTime.parse(before.startsAt()), LocalTime.parse(before.endsAt()), false, true));
            if (e.following()) {
                Predicate<DayOfWeek> retime = sameHours(org, classId, id);
                jdbc.sql("select id, lesson_date, starts_at, ends_at, cancelled, substitute, coalesce(original_date, lesson_date) from lesson "
                        + "where organization_id = :org and class_id = :class "
                        + "and lesson_date > :date and id <> :id order by lesson_date, starts_at").param("org", org).param("class", classId)
                        .param("date", oldDate).param("id", id).query((rs, n) -> {
                            LocalDate d = rs.getObject(2, LocalDate.class);
                            LocalTime s = rs.getObject(3, LocalTime.class);
                            LocalTime en = rs.getObject(4, LocalTime.class);
                            boolean open = Agenda.status(rs.getBoolean(5), d.atTime(s), d.atTime(en), now) == Status.SCHEDULED;
                            return open ? new Row(rs.getObject(1, UUID.class), d, s, en, rs.getBoolean(6),
                                    retime.test(rs.getObject(7, LocalDate.class).getDayOfWeek())) : null;
                        }).list().stream().filter(r -> r != null).forEach(rows::add);
            }
            // Sem colidir na própria operação: avançando as datas, a última aula vai primeiro; recuando, a primeira.
            if (delta > 0) java.util.Collections.reverse(rows);
            for (Row r : rows) {
                LocalDate nd = r.date().plusDays(delta);
                LocalTime start = r.retime() ? e.start() : r.start();
                LocalTime end = r.retime() ? e.end() : r.end();
                boolean moved = !nd.equals(r.date()) || !start.equals(r.start());
                if (moved && nd.atTime(start).isBefore(now)) {
                    throw new ApiValidationException("date", "o novo início não pode ficar no passado");
                }
                try {
                    jdbc.sql("update lesson set lesson_date = :date, starts_at = :start, ends_at = :end, teacher_id = case when :keep then teacher_id else :teacher end, "
                            + "substitute = case when :keep then substitute else :sub end, "
                            + "manually_edited = true, original_date = coalesce(original_date, :od), original_starts_at = coalesce(original_starts_at, :os) "
                            + "where id = :id and organization_id = :org").param("date", completed ? r.date() : nd).param("start", start)
                            .param("end", end).param("teacher", e.teacherId()).param("sub", substitute).param("keep", r.keepSubstitute()).param("od", r.date())
                            .param("os", r.start()).param("id", r.id()).param("org", org).update();
                } catch (DuplicateKeyException ex) {
                    throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("startsAt", "já existe aula da turma neste dia e horário")));
                }
            }
            if (adhoc && delta != 0 && !completed) { // RNF-54 (issue 655, D1): o título da avulsa acompanha a nova data
                jdbc.sql("update lesson set title = :t where id = :id and organization_id = :org").param("t", adhocTitle(before.modality().name(), e.date()))
                        .param("id", id).param("org", org).update();
            }
            Map<String, Object> old = snapshot(before.date(), before.startsAt(), before.endsAt(), before.teacher() == null ? null : before.teacher().id(), before.substitute());
            Map<String, Object> next = snapshot(e.date().toString(), e.start().toString(), e.end().toString(), e.teacherId(), substitute);
            next.put("scope", e.following() ? "FOLLOWING" : "THIS");
            next.put("lessons", rows.size());
            audit.record(AuditEntry.coded(actor(who), "lesson.updated", "lesson", id.toString(), before.unit().id(), old, next, e.reason(), ip));
            return agenda.load(who, id, false).detail();
        });
    }

    /**
     * RN-AGE-04 com horário por dia (issue 1282): de que dias originais as aulas seguintes recebem o horário novo. Turma de um horário só, de
     * todos; senão, do dia da aula editada e dos que têm na turma o mesmo horário dele.
     */
    private Predicate<DayOfWeek> sameHours(UUID org, UUID classId, UUID lessonId) {
        Map<DayOfWeek, String> week = new HashMap<>();
        jdbc.sql("select weekday, starts_at, ends_at from training_class_schedule where organization_id = :org and class_id = :class")
                .param("org", org).param("class", classId)
                .query((rs, n) -> week.put(DayOfWeek.of(rs.getInt(1)), rs.getString(2) + rs.getString(3))).list();
        if (week.values().stream().distinct().count() <= 1) return day -> true;
        DayOfWeek edited = jdbc.sql("select coalesce(original_date, lesson_date) from lesson where organization_id = :org and id = :id")
                .param("org", org).param("id", lessonId).query(LocalDate.class).single().getDayOfWeek();
        String hours = week.get(edited);
        return day -> day == edited || hours != null && hours.equals(week.get(day));
    }

    private static Map<String, Object> snapshot(String date, String start, String end, UUID teacher, boolean substitute) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("date", date);
        m.put("startsAt", start);
        m.put("endsAt", end);
        m.put("teacherId", teacher == null ? null : teacher.toString());
        m.put("substitute", substitute);
        return m;
    }

    /** RN-PRO-06, RN-PRO-09: ativo, da organização e que ensina a modalidade da aula, inclusive o titular da turma. */
    private void checkTeacher(UUID org, UUID teacherId, UUID modalityId) {
        int ok = jdbc.sql("select count(*) from teacher t where t.organization_id = :org and t.id = :id and t.status = 'ACTIVE' "
                + "and exists (select 1 from teacher_modality tm where tm.teacher_id = t.id and tm.modality_id = :m)")
                .param("org", org).param("id", teacherId).param("m", modalityId).query(Integer.class).single();
        if (ok == 0) {
            throw new ApiStatusException(ErrorCode.UNPROCESSABLE,
                    List.of(new ApiError.Field("teacherId", "escolha um professor ativo que ensine a modalidade da aula")));
        }
    }

    /** RN-AGE-06: com aula experimental marcada, a decisão é obrigatória (422). */
    static void requireTrialDecision(int trialClasses, String decision) {
        if (trialClasses > 0 && decision == null) {
            throw new ApiStatusException(ErrorCode.UNPROCESSABLE,
                    List.of(new ApiError.Field("trialDecision", "há aula experimental marcada: escolha remarcar ou cancelar")));
        }
    }

    public Agenda.LessonDetail cancel(AccountPrincipal who, UUID id, CancelInput in, String ip) {
        Clean why = Reasons.validate(Context.CANCEL_LESSON, in == null ? null : in.reason(), in == null ? null : in.reasonText());
        String text = why.text();
        if (in.trialDecision() != null && !TRIAL_DECISIONS.contains(in.trialDecision())) throw new ApiValidationException("trialDecision", "valor inválido");
        String cancelText = text;
        return transactions.execute(() -> {
            future.lockLesson(who.organizationId(), id);
            Loaded l = agenda.load(who, id);
            requireAllowed(l, false);
            requireTrialDecision(l.detail().trialClasses(), in.trialDecision());
            jdbc.sql("update lesson set cancelled = true, cancel_reason_code = :code, cancel_reason = :text where id = :id and organization_id = :org")
                    .param("code", in.reason()).param("text", cancelText).param("id", id).param("org", who.organizationId()).update();
            if (l.detail().trialClasses() > 0) agenda.resolveTrials(id, in.trialDecision());
            Map<String, Object> old = new LinkedHashMap<>();
            old.put("cancelled", false);
            Map<String, Object> next = new LinkedHashMap<>();
            next.put("cancelled", true);
            next.put("reasonCode", in.reason());
            if (cancelText != null) next.put("reasonText", cancelText);
            if (in.trialDecision() != null) next.put("trialDecision", in.trialDecision());
            audit.record(AuditEntry.coded(actor(who), "lesson.cancelled", "lesson", id.toString(), l.detail().unit().id(), old, next, why, ip));
            var d = l.detail(); // RN-AGE-05: avisa sozinho, também quando quem cancela é o Professor
            var target = d.trainingClass() != null ? d.trainingClass() : d.visibilityClass();
            notices.lessonCanceled(who.organizationId(), d.unit().id(), target == null ? null : target.id(), d.trainingClass() != null ? null : d.modality().name(),
                    LocalDate.parse(d.date()), d.startsAt(), d.endsAt(), why.display());
            return agenda.load(who, id, false).detail();
        });
    }

    /**
     * RN-AGE-09 (issue 657, D4): "Dar aula mesmo assim" na aula cancelada pelo feriado que não terminou. Exige "Feriados e recessos" na unidade da
     * aula (403); 404 fora do alcance; 409 se a aula não está cancelada por feriado ou já terminou. A aula volta a Agendada, alterada à mão (a
     * mudança de horário da turma não a recancela), e a turma sai do aviso ainda não enviado (D8: aviso já enviado fica como está).
     */
    public Agenda.LessonDetail teachAnyway(AccountPrincipal who, UUID id, String ip) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.NO_CLASS_DAYS) == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
        return transactions.execute(() -> {
            future.lockLesson(who.organizationId(), id);
            Loaded l = agenda.load(who, id);
            UUID unit = l.detail().unit().id();
            if (permissions.grant(who, Permission.NO_CLASS_DAYS, unit) == Access.NONE) throw new AccessDeniedException("Permission denied");
            if (!l.detail().canTeachAnyway()) throw new ApiStatusException(ErrorCode.CONFLICT);
            UUID org = who.organizationId();
            UUID day = jdbc.sql("select no_class_day_id from lesson where id = :id and organization_id = :org").param("id", id).param("org", org).query(UUID.class).single();
            jdbc.sql("update lesson set cancelled = false, cancel_reason_code = null, cancel_reason = null, no_class_day_id = null, manually_edited = true "
                    + "where id = :id and organization_id = :org").param("id", id).param("org", org).update();
            holidays.refreshNotice(org, day, clock.instant());
            Map<String, Object> old = new LinkedHashMap<>();
            old.put("cancelled", true);
            old.put("noClassDayId", day.toString());
            Map<String, Object> next = new LinkedHashMap<>();
            next.put("cancelled", false);
            audit.record(new AuditEntry(actor(who), "lesson.taught_anyway", "lesson", id.toString(), unit, old, next, null, ip));
            return agenda.load(who, id, false).detail();
        });
    }
}
