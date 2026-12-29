package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1182: turma às 19h com as 8 semanas de aulas geradas, e o que muda nelas. Hoje é quarta, 16/06/2027, 12:00 na unidade. */
abstract class FutureLessonsBase extends NoClassDayBase {
    static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    static final int MONDAY = 1, TUESDAY = 2, WEDNESDAY = 3, FRIDAY = 5;

    @Autowired LessonGenerator generator;
    @Autowired OrganizationTransactions transactions;

    record Setup(Tenant t, UUID judo, UUID ana, UUID beto, UUID klass, int[] weekdays) {}

    /** Ana é a titular; Beto também ensina a modalidade. */
    Setup setup(int... weekdays) {
        var t = tenant();
        UUID judo = modality(t, "Judô");
        UUID ana = teacher(t, "Ana", null);
        UUID beto = teaches(t, "Beto", judo);
        UUID klass = klass(t, "Turma", judo, ana, "ACTIVE");
        for (int d : weekdays) slot(t, klass, d, "19:00", "20:00");
        return new Setup(t, judo, ana, beto, klass, weekdays);
    }

    Setup generated(int... weekdays) {
        Setup s = setup(weekdays);
        generate(s.t());
        return s;
    }

    UUID teaches(Tenant t, String name, UUID modality) {
        UUID id = teacher(t, name, null);
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0)", t.orgId(), id, modality);
        return id;
    }

    int generate(Tenant t) {
        return transactions.provision(t.orgId(), () -> generator.forOrganization(t.orgId(), NOW, SYSTEM, "DAILY_JOB"));
    }

    Map<String, Object> classBody(Setup s, UUID head, String from, String to, int... weekdays) {
        List<Map<String, Object>> slots = new ArrayList<>();
        for (int d : weekdays) slots.add(Map.of("weekday", d, "startsAt", from, "endsAt", to));
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("unitId", s.t().unitId());
        b.put("capacity", 20);
        b.put("modalityId", s.judo());
        b.put("schedule", slots);
        b.put("headTeacherId", head);
        b.put("notifyClass", false);
        return b;
    }

    /** Turma com horário por dia (issue 1282): cada item é "dia início-término", como "5 20:00-21:00". */
    Map<String, Object> weekBody(Setup s, UUID head, String... slots) {
        Map<String, Object> b = classBody(s, head, "19:00", "20:00");
        b.put("schedule", java.util.Arrays.stream(slots).map(x -> x.split("[ -]"))
                .map(p -> Map.of("weekday", Integer.parseInt(p[0]), "startsAt", p[1], "endsAt", p[2])).toList());
        return b;
    }

    JsonNode newWeek(Setup s, AccountPrincipal who, String... slots) throws Exception {
        return body(putClass(s.klass(), weekBody(s, s.ana(), slots), who), 200);
    }

    /** As aulas do dia da semana, como "id|data|início|término|situação|substituição", para conferir que continuam as mesmas. */
    List<String> day(UUID klass, int weekday) {
        return adminJdbc().queryForList("select id || '|' || lesson_date || '|' || to_char(starts_at, 'HH24:MI') || '|' || to_char(ends_at, 'HH24:MI') || '|' "
                + "|| cancelled || '|' || substitute from lesson where class_id = ? and extract(isodow from coalesce(original_date, lesson_date)) = ? order by lesson_date, starts_at",
                String.class, klass, weekday);
    }

    MockHttpServletResponse putClass(UUID klass, Map<String, Object> body, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.put("/api/v1/classes/" + klass), body, who);
    }

    /** Só troca o titular: mesmos dias, às 19h. */
    JsonNode newHead(Setup s, UUID head, AccountPrincipal who) throws Exception {
        return body(putClass(s.klass(), classBody(s, head, "19:00", "20:00", s.weekdays()), who), 200);
    }

    /** Só muda o horário: titular Ana. */
    JsonNode newTime(Setup s, String from, String to, AccountPrincipal who, int... weekdays) throws Exception {
        return body(putClass(s.klass(), classBody(s, s.ana(), from, to, weekdays), who), 200);
    }

    MockHttpServletResponse deactivateTeacher(UUID teacher, Map<String, Object> replacement, AccountPrincipal who) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("reason", "RESIGNED");
        if (replacement != null) b.put("replacements", List.of(replacement));
        return send(MockMvcRequestBuilders.post("/api/v1/teachers/" + teacher + "/deactivate"), b, who);
    }

    UUID at(UUID klass, LocalDate date) {
        return adminJdbc().queryForObject("select id from lesson where class_id = ? and lesson_date = ?", UUID.class, klass, date);
    }

    void byHand(UUID lesson, String set, Object... args) {
        Object[] all = java.util.Arrays.copyOf(args, args.length + 1);
        all[args.length] = lesson;
        adminJdbc().update("update lesson set " + set + " where id = ?", all);
    }

    void cancelByHand(UUID lesson) {
        byHand(lesson, "cancelled = true, cancel_reason_code = 'OTHER', cancel_reason = 'Chuva'");
    }

    void substitute(UUID lesson, UUID teacher) {
        byHand(lesson, "teacher_id = ?, substitute = true, manually_edited = true, original_date = lesson_date, original_starts_at = starts_at", teacher);
    }

    void moved(UUID lesson, LocalDate date, String from, String to) {
        byHand(lesson, "manually_edited = true, original_date = lesson_date, original_starts_at = starts_at, lesson_date = ?, starts_at = ?, ends_at = ?", date,
                LocalTime.parse(from), LocalTime.parse(to));
    }

    UUID event(Tenant t, UUID teacher, UUID modality, LocalDate date) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into lesson (id, organization_id, unit_id, lesson_date, starts_at, ends_at, teacher_id, title, modality_id) "
                + "values (?, ?, ?, ?, '10:00', '11:00', ?, 'Judô', ?)", id, t.orgId(), t.unitId(), date, teacher, modality);
        return id;
    }

    /** Feriado da unidade, com o aviso ainda não enviado; as aulas geradas depois nascem Canceladas. */
    UUID holiday(Tenant t, LocalDate date) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, origin, notice_status, notice_mode, notice_at) "
                + "values (?, ?, ?, ?, ?, 'Feriado fictício', 'HOLIDAY', 'Ainda não avisado', 'SCHEDULED', ?)", id, t.orgId(), t.unitId(), date, date,
                java.sql.Timestamp.from(NOW.plusSeconds(86400)));
        return id;
    }

    UUID recess(Tenant t, LocalDate date, AccountPrincipal who) throws Exception {
        return UUID.fromString(body(post(body(date.toString(), date.toString(), "Recesso", t.unitId()), who), 201).get(0).get("id").asText());
    }

    /** "professor|data|início|situação|substituição", com "-" sem professor. */
    String row(UUID lesson) {
        return adminJdbc().queryForObject("select coalesce(t.name, '-') || '|' || l.lesson_date || '|' || to_char(l.starts_at, 'HH24:MI') || '|' "
                + "|| case when l.cancelled then 'CANCELLED' else 'SCHEDULED' end || '|' || l.substitute from lesson l left join teacher t on t.id = l.teacher_id where l.id = ?",
                String.class, lesson);
    }

    int count(String where, Object... args) {
        return adminJdbc().queryForObject("select count(*) from lesson where " + where, Integer.class, args);
    }

    /** Aulas que ainda não começaram (a unidade está às 12:00 de hoje). */
    int ahead(UUID klass, String and, Object... args) {
        Object[] all = new Object[args.length + 3];
        all[0] = klass;
        all[1] = TODAY;
        all[2] = TODAY;
        System.arraycopy(args, 0, all, 3, args.length);
        return count("class_id = ? and (lesson_date > ? or lesson_date = ? and starts_at > '12:00') and " + and, all);
    }

    void assertOnePerDay(UUID klass) {
        assertThat(adminJdbc().queryForList("select coalesce(original_date, lesson_date)::text from lesson where class_id = ? group by 1 having count(*) > 1", String.class, klass))
                .as("dias com duas aulas").isEmpty();
    }

    String audit(Tenant t, String action) {
        return adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = ? order by occurred_at desc limit 1", String.class, t.orgId(), action);
    }

    static LocalDate next(int weekday, int week) {
        return TODAY.plusDays(Math.floorMod(weekday - TODAY.getDayOfWeek().getValue(), 7) + 7L * week);
    }
}
