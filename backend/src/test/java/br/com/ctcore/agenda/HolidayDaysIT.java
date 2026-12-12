package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-AGE-09, RF-AGE-05 (issue 657): feriados automáticos, aviso, "Não avisar", "Dar aula mesmo assim" e a janela de 24 h, com banco real e relógio fixo. */
class HolidayDaysIT extends NoClassDayBase {
    static final ZoneId SP = ZoneId.of("America/Sao_Paulo");
    static final LocalDate CHRISTMAS = LocalDate.of(2026, 12, 25); // sexta
    static final int FRIDAY = 5;
    static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    @MockitoSpyBean Clock clock;
    @Autowired LessonGenerator generator;
    @Autowired OrganizationTransactions transactions;

    @AfterEach
    void truncate() {
        adminJdbc().execute("truncate table announcement_class, announcement, lesson, no_class_day cascade");
    }

    private void at(int month, int day, int hour) {
        doReturn(LocalDateTime.of(2026, month, day, hour, 0).atZone(SP).toInstant()).when(clock).instant();
    }

    private void generate(Tenant t) {
        transactions.provision(t.orgId(), () -> generator.forOrganization(t.orgId(), clock.instant(), SYSTEM, "TEST"));
    }

    private record Setup(Tenant t, UUID teacher, UUID judo, UUID a) {}

    /** Unidade com a turma A às sextas, 19h. */
    private Setup setup() {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID judo = modality(t, "Judô");
        UUID a = klass(t, "Turma A", judo, ana, "ACTIVE");
        slot(t, a, FRIDAY, "19:00", "20:00");
        return new Setup(t, ana, judo, a);
    }

    private UUID holiday(Tenant t, LocalDate date) {
        return adminJdbc().queryForObject("select id from no_class_day where organization_id = ? and unit_id = ? and starts_on = ? and origin = 'HOLIDAY'", UUID.class,
                t.orgId(), t.unitId(), date);
    }

    private UUID lessonOn(UUID klass, LocalDate date) {
        return adminJdbc().queryForObject("select id from lesson where class_id = ? and lesson_date = ?", UUID.class, klass, date);
    }

    private List<Map<String, Object>> notices(UUID day) {
        return adminJdbc().queryForList("select id, author_account_id, type, target_kind, scheduled_for, sent_at, array_to_string(array(select class_id::text from announcement_class c "
                + "where c.announcement_id = a.id order by class_id), ',') as classes from announcement a where no_class_day_id = ?", day);
    }

    private MockHttpServletResponse teachAnyway(UUID lesson, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.post("/api/v1/agenda/lessons/" + lesson + "/teach-anyway"), null, who);
    }

    private MockHttpServletResponse skip(UUID day, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.post(PATH + "/" + day + "/skip-notice"), null, who);
    }

    @Test
    @DisplayName("CA1: o gerador cria os feriados dos próximos 12 meses sem autor, a aula do Natal nasce Cancelada, o aviso fica agendado para 18/12 09:00 e audita; de novo não duplica")
    void creates() {
        at(12, 10, 12);
        var s = setup();
        generate(s.t());

        assertThat(adminJdbc().queryForObject("select count(*) from no_class_day where organization_id = ? and origin = 'HOLIDAY'", Integer.class, s.t().orgId())).isEqualTo(10);
        UUID day = holiday(s.t(), CHRISTMAS);
        Map<String, Object> row = adminJdbc().queryForMap("select created_by, holiday_code, ends_on, reason, notice_status from no_class_day where id = ?", day);
        assertThat(row.get("created_by")).isNull();
        assertThat(row.get("holiday_code")).isEqualTo("CHRISTMAS");
        assertThat(row.get("ends_on").toString()).isEqualTo("2026-12-25");
        assertThat(row.get("reason")).isEqualTo("Natal");
        assertThat(row.get("notice_status")).isEqualTo("Agendado");
        assertThat(adminJdbc().queryForObject("select cancelled || '|' || cancel_reason_code || '|' || no_class_day_id from lesson where id = ?", String.class,
                lessonOn(s.a(), CHRISTMAS))).isEqualTo("true|HOLIDAY|" + day);
        List<Map<String, Object>> notices = notices(day);
        assertThat(notices).hasSize(1);
        Map<String, Object> n = notices.get(0);
        assertThat(n.get("author_account_id")).isNull();
        assertThat(n.get("type")).isEqualTo("NO_CLASS_DAY");
        assertThat(n.get("target_kind")).isEqualTo("CLASSES");
        assertThat(n.get("classes")).isEqualTo(s.a().toString());
        assertThat(n.get("sent_at")).isNull();
        assertThat(((java.sql.Timestamp) n.get("scheduled_for")).toInstant()).isEqualTo(LocalDateTime.of(2026, 12, 18, 9, 0).atZone(SP).toInstant());
        assertThat(adminJdbc().queryForObject("select actor_type from audit_log where action = 'no_class_day.created' and entity_id = ?", String.class, day.toString()))
                .isEqualTo("SYSTEM");

        generate(s.t());
        assertThat(adminJdbc().queryForObject("select count(*) from no_class_day where organization_id = ? and origin = 'HOLIDAY'", Integer.class, s.t().orgId())).isEqualTo(10);
        assertThat(notices(day)).hasSize(1);
        assertThat(notices(day).get(0).get("id")).isEqualTo(n.get("id"));
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'no_class_day.created' and entity_id = ?", Integer.class, day.toString())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA2: feriado a menos de 7 dias com aulas já geradas: a de turma é cancelada, a avulsa e a cancelada à mão ficam, e o aviso sai na hora")
    void existingLessonsAndNow() {
        at(12, 20, 12);
        var s = setup();
        UUID byClass = lesson(s.t(), s.a(), s.teacher(), CHRISTMAS, "19:00", "20:00", false, false);
        UUID manual = lesson(s.t(), s.a(), s.teacher(), CHRISTMAS, "21:00", "22:00", true, false);
        adminJdbc().update("update lesson set cancel_reason_code = 'ACADEMY_EVENT' where id = ?", manual);
        UUID adhoc = UUID.randomUUID();
        adminJdbc().update("insert into lesson (id, organization_id, unit_id, lesson_date, starts_at, ends_at, teacher_id, title, modality_id) "
                + "values (?, ?, ?, ?, '10:00', '11:00', ?, 'Avulsa', ?)", adhoc, s.t().orgId(), s.t().unitId(), CHRISTMAS, s.teacher(), s.judo());

        generate(s.t());

        UUID day = holiday(s.t(), CHRISTMAS);
        assertThat(status(byClass)).isEqualTo("CANCELLED");
        assertThat(adminJdbc().queryForObject("select no_class_day_id from lesson where id = ?", UUID.class, byClass)).isEqualTo(day);
        assertThat(adminJdbc().queryForObject("select cancel_reason_code || '|' || coalesce(no_class_day_id::text, '-') from lesson where id = ?", String.class, manual))
                .isEqualTo("ACADEMY_EVENT|-");
        assertThat(status(adhoc)).isEqualTo("SCHEDULED");
        assertThat(notices(day)).hasSize(1);
        assertThat(notices(day).get(0).get("sent_at")).isNotNull();
        assertThat(adminJdbc().queryForObject("select notice_status from no_class_day where id = ?", String.class, day)).isEqualTo("Enviado");
    }

    @Test
    @DisplayName("CA3: unidade sem aula no feriado: o feriado existe e não há comunicado")
    void noLessonNoNotice() {
        at(12, 10, 12);
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID c = klass(t, "Turma Segunda", modality(t, "Judô"), ana, "ACTIVE");
        slot(t, c, 1, "19:00", "20:00");
        generate(t);
        assertThat(holiday(t, CHRISTMAS)).isNotNull();
        assertThat(adminJdbc().queryForObject("select count(*) from announcement where organization_id = ?", Integer.class, t.orgId())).isZero();
        assertThat(adminJdbc().queryForObject("select notice_status from no_class_day where id = ?", String.class, holiday(t, CHRISTMAS))).isEqualTo("Ainda não avisado");
    }

    @Test
    @DisplayName("CA3: 20 comunicados já agendados para a unidade no dia do aviso não impedem o aviso do feriado nem derrubam o gerador")
    void dailyLimitIgnored() {
        at(12, 10, 12);
        var s = setup();
        var coord = who(s.t(), Role.COORDINATOR);
        for (int i = 0; i < 20; i++) {
            adminJdbc().update("insert into announcement (id, organization_id, unit_id, target_kind, type, title, body, scheduled_for, author_account_id) "
                    + "values (gen_random_uuid(), ?, ?, 'UNIT', 'GENERAL', 'Aviso', 'Corpo', ?, ?)", s.t().orgId(), s.t().unitId(),
                    OffsetDateTime.of(2026, 12, 18, 15, 0, 0, 0, java.time.ZoneOffset.UTC), coord.accountId());
        }
        generate(s.t());
        assertThat(notices(holiday(s.t(), CHRISTMAS))).hasSize(1);
    }

    @Test
    @DisplayName("CA4: Dar aula mesmo assim: 200, aula Agendada alterada à mão, a turma sai do aviso (ou ele some), auditoria; mudar o horário da turma não recancela")
    void teachAnywayFlow() throws Exception {
        at(12, 10, 12);
        var s = setup();
        UUID b = klass(s.t(), "Turma B", s.judo(), s.teacher(), "ACTIVE");
        slot(s.t(), b, FRIDAY, "19:00", "20:00");
        generate(s.t());
        UUID day = holiday(s.t(), CHRISTMAS);
        var coord = who(s.t(), Role.COORDINATOR);
        UUID la = lessonOn(s.a(), CHRISTMAS);

        JsonNode detail = body(send(MockMvcRequestBuilders.get("/api/v1/agenda/lessons/" + la), null, coord), 200);
        assertThat(detail.get("canTeachAnyway").asBoolean()).isTrue();
        JsonNode r = body(teachAnyway(la, coord), 200);
        assertThat(r.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(r.get("canTeachAnyway").asBoolean()).isFalse();
        assertThat(adminJdbc().queryForObject("select manually_edited || '|' || coalesce(no_class_day_id::text, '-') || '|' || coalesce(cancel_reason_code, '-') from lesson where id = ?",
                String.class, la)).isEqualTo("true|-|-");
        assertThat(notices(day)).hasSize(1);
        assertThat(notices(day).get(0).get("classes")).isEqualTo(b.toString());
        assertThat(adminJdbc().queryForObject("select actor_type || '|' || unit_id from audit_log where action = 'lesson.taught_anyway' and entity_id = ?", String.class, la.toString()))
                .isEqualTo("ACCOUNT|" + s.t().unitId());

        assertThat(teachAnyway(lessonOn(b, CHRISTMAS), coord).getStatus()).isEqualTo(200);
        assertThat(notices(day)).isEmpty();
        assertThat(adminJdbc().queryForObject("select notice_status from no_class_day where id = ?", String.class, day)).isEqualTo("Ainda não avisado");

        // RN-AGE-02: a mudança de horário refaz as aulas futuras não alteradas à mão; a do feriado com "Dar aula mesmo assim" fica Agendada.
        Map<String, Object> slot = new LinkedHashMap<>();
        slot.put("weekday", FRIDAY);
        slot.put("startsAt", "18:00");
        slot.put("endsAt", "19:00");
        Map<String, Object> klass = new LinkedHashMap<>();
        klass.put("unitId", s.t().unitId());
        klass.put("capacity", 20);
        klass.put("modalityId", s.judo());
        klass.put("schedule", List.of(slot));
        klass.put("headTeacherId", s.teacher());
        klass.put("notifyClass", false);
        assertThat(send(MockMvcRequestBuilders.put("/api/v1/classes/" + s.a()), klass, coord).getStatus()).isEqualTo(200);
        assertThat(status(la)).isEqualTo("SCHEDULED");
        assertThat(adminJdbc().queryForObject("select cancelled from lesson where class_id = ? and lesson_date = ? and starts_at = '18:00'", Boolean.class, s.a(), CHRISTMAS)).isTrue();
    }

    @Test
    @DisplayName("CA5: 409 para cancelada à mão, por recesso, já terminada ou não cancelada; Professor, Aluno e Responsável 403; sem sessão 401; outra organização e fora do alcance 404")
    void teachAnywayRefused() throws Exception {
        at(12, 10, 12);
        var s = setup();
        generate(s.t());
        var coord = who(s.t(), Role.COORDINATOR);
        UUID holidayLesson = lessonOn(s.a(), CHRISTMAS);
        UUID manual = lesson(s.t(), s.a(), s.teacher(), CHRISTMAS, "21:00", "22:00", true, false);
        UUID open = lesson(s.t(), s.a(), s.teacher(), LocalDate.of(2026, 12, 21), "21:00", "22:00", false, false);
        UUID recess = UUID.randomUUID();
        adminJdbc().update("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, origin) values (?, ?, ?, '2026-12-22', '2026-12-22', 'Recesso', 'UNIT')",
                recess, s.t().orgId(), s.t().unitId());
        UUID byRecess = lesson(s.t(), s.a(), s.teacher(), LocalDate.of(2026, 12, 22), "19:00", "20:00", true, false);
        adminJdbc().update("update lesson set no_class_day_id = ? where id = ?", recess, byRecess);
        for (UUID l : new UUID[] {manual, open, byRecess}) {
            assertThat(teachAnyway(l, coord).getStatus()).isEqualTo(409);
        }
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(teachAnyway(holidayLesson, who(s.t(), role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(teachAnyway(holidayLesson, null).getStatus()).isEqualTo(401);
        assertThat(teachAnyway(holidayLesson, who(tenant(), Role.COORDINATOR)).getStatus()).isEqualTo(404);
        Tenant second = secondUnit(s.t());
        assertThat(teachAnyway(holidayLesson, admin(s.t(), second.unitId())).getStatus()).isEqualTo(404);
        at(12, 25, 21); // a aula de 19h às 20h já terminou
        assertThat(teachAnyway(holidayLesson, coord).getStatus()).isEqualTo(409);
        assertThat(status(holidayLesson)).isEqualTo("CANCELLED");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'lesson.taught_anyway' and organization_id = ?", Integer.class, s.t().orgId())).isZero();
    }

    @Test
    @DisplayName("CA6: Não avisar apaga o agendado, o feriado fica NONE e Não avisado, audita e o gerador não volta a avisar; Enviado ou recesso 409; Professor 403; 401; 404")
    void skipNotice() throws Exception {
        at(12, 10, 12);
        var s = setup();
        generate(s.t());
        UUID day = holiday(s.t(), CHRISTMAS);
        var admin = admin(s.t(), s.t().unitId());
        assertThat(skip(day, who(s.t(), Role.TEACHER)).getStatus()).isEqualTo(403);
        assertThat(skip(day, null).getStatus()).isEqualTo(401);
        assertThat(skip(day, who(tenant(), Role.COORDINATOR)).getStatus()).isEqualTo(404);
        assertThat(skip(day, admin(s.t(), secondUnit(s.t()).unitId())).getStatus()).isEqualTo(404);

        assertThat(skip(day, admin).getStatus()).isEqualTo(204);
        assertThat(notices(day)).isEmpty();
        JsonNode h = body(get(PATH, who(s.t(), Role.COORDINATOR)), 200).get("holidays").get(0);
        assertThat(h.get("id").asText()).isEqualTo(day.toString());
        assertThat(h.get("notice").get("mode").asText()).isEqualTo("NONE");
        assertThat(h.get("notice").get("status").asText()).isEqualTo("NOT_NOTIFIED");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'no_class_day.notice_skipped' and entity_id = ?", Integer.class, day.toString())).isEqualTo(1);
        generate(s.t());
        assertThat(notices(day)).isEmpty();

        UUID recess = UUID.randomUUID();
        adminJdbc().update("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, origin) values (?, ?, ?, '2026-12-28', '2026-12-28', 'Recesso', 'UNIT')",
                recess, s.t().orgId(), s.t().unitId());
        assertThat(skip(recess, admin).getStatus()).isEqualTo(409);

        at(12, 20, 12); // outra unidade gerada a 5 dias do Natal: o aviso sai na hora
        var sent = setup();
        generate(sent.t());
        UUID sentDay = holiday(sent.t(), CHRISTMAS);
        assertThat(adminJdbc().queryForObject("select notice_status from no_class_day where id = ?", String.class, sentDay)).isEqualTo("Enviado");
        assertThat(skip(sentDay, who(sent.t(), Role.COORDINATOR)).getStatus()).isEqualTo(409);
        assertThat(notices(sentDay)).hasSize(1);
    }

    @Test
    @DisplayName("CA7: a lista traz holidays por data com código, aulas e aviso; days só o recesso com unitsInBatch 2 e createdBy; sem suggestions")
    void list() throws Exception {
        at(12, 10, 12);
        var s = setup();
        Tenant second = secondUnit(s.t());
        generate(s.t());
        var coord = who(s.t(), Role.COORDINATOR);
        Map<String, Object> recess = body("2027-01-11", "2027-01-15", "VACATION", s.t().unitId(), second.unitId());
        body(post(recess, coord), 201);

        JsonNode v = body(get(PATH + "?unitId=" + s.t().unitId(), coord), 200);
        assertThat(v.has("suggestions")).isFalse();
        JsonNode holidays = v.get("holidays");
        assertThat(holidays).hasSize(10);
        assertThat(holidays.findValuesAsText("date")).isSorted().startsWith("2026-12-25", "2027-01-01");
        assertThat(holidays.get(0).get("code").asText()).isEqualTo("CHRISTMAS");
        assertThat(holidays.get(0).get("affectedLessons").asInt()).isEqualTo(1);
        assertThat(holidays.get(0).get("notice").get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(holidays.get(0).get("notice").get("sendAt").asText()).isEqualTo("2026-12-18T12:00:00Z");
        assertThat(v.get("days")).hasSize(1);
        JsonNode d = v.get("days").get(0);
        assertThat(d.get("origin").asText()).isEqualTo("COORDINATOR");
        assertThat(d.get("unitsInBatch").asInt()).isEqualTo(2);
        assertThat(d.get("createdBy").get("id").asText()).isEqualTo(coord.accountId().toString());
    }

    @Test
    @DisplayName("CA8: PUT e DELETE no feriado dão 409; recesso sobre o feriado 201 e a aula continua do feriado; dois recessos sobrepostos 409")
    void holidayIsFixed() throws Exception {
        at(12, 10, 12);
        var s = setup();
        generate(s.t());
        var coord = who(s.t(), Role.COORDINATOR);
        UUID day = holiday(s.t(), CHRISTMAS);
        assertThat(put(day, body("2026-12-24", "2026-12-24", "VACATION", s.t().unitId()), coord).getStatus()).isEqualTo(409);
        assertThat(delete(day, "", coord).getStatus()).isEqualTo(409);
        assertThat(adminJdbc().queryForObject("select starts_on from no_class_day where id = ?", LocalDate.class, day)).isEqualTo(CHRISTMAS);

        assertThat(post(body("2026-12-24", "2026-12-26", "YEAR_END_BREAK", s.t().unitId()), coord).getStatus()).isEqualTo(201);
        assertThat(adminJdbc().queryForObject("select no_class_day_id from lesson where id = ?", UUID.class, lessonOn(s.a(), CHRISTMAS))).isEqualTo(day);
        var clash = post(body("2026-12-26", "2026-12-27", "VACATION", s.t().unitId()), coord);
        assertThat(clash.getStatus()).isEqualTo(409);
        assertThat(field(clash)).isEqualTo("startsOn");
    }

    @Test
    @DisplayName("CA9: agendar o aviso do recesso a menos de 24 h do início, no passado ou sem sendAt dá 400 em notice; 24 h antes vale (criar e editar)")
    void noticeWindow() throws Exception {
        at(12, 10, 12);
        var t = tenant();
        var coord = who(t, Role.COORDINATOR);
        String late = LocalDateTime.of(2026, 12, 19, 10, 0).atZone(SP).toInstant().toString();
        String past = LocalDateTime.of(2026, 12, 9, 10, 0).atZone(SP).toInstant().toString();
        String ok = LocalDateTime.of(2026, 12, 19, 0, 0).atZone(SP).toInstant().toString();
        for (Map<String, Object> notice : List.<Map<String, Object>>of(Map.of("mode", "SCHEDULED", "sendAt", late), Map.of("mode", "SCHEDULED", "sendAt", past),
                Map.of("mode", "SCHEDULED"))) {
            Map<String, Object> b = body("2026-12-20", "2026-12-20", "VACATION", t.unitId());
            b.put("notice", notice);
            var r = post(b, coord);
            assertThat(r.getStatus()).as(notice.toString()).isEqualTo(400);
            assertThat(field(r)).isEqualTo("notice");
        }
        assertThat(days(t)).isZero();
        Map<String, Object> b = body("2026-12-20", "2026-12-20", "VACATION", t.unitId());
        b.put("notice", Map.of("mode", "SCHEDULED", "sendAt", ok));
        JsonNode created = body(post(b, coord), 201).get(0);
        assertThat(created.get("notice").get("status").asText()).isEqualTo("SCHEDULED");
        UUID id = UUID.fromString(created.get("id").asText());
        b.put("notice", Map.of("mode", "SCHEDULED", "sendAt", late));
        var edit = put(id, b, coord);
        assertThat(edit.getStatus()).isEqualTo(400);
        assertThat(field(edit)).isEqualTo("notice");
    }

    @Test
    @DisplayName("CA10: sem a tabela de ignorados nem a rota; holiday no corpo é ignorado; o feriado já confirmado no Natal só ganha o código")
    void migration() throws Exception {
        at(12, 10, 12);
        var s = setup();
        var coord = who(s.t(), Role.COORDINATOR);
        assertThat(adminJdbc().queryForObject("select to_regclass('no_class_day_ignored_holiday') is null", Boolean.class)).isTrue();
        var gone = send(MockMvcRequestBuilders.post(PATH + "/ignored-holidays"), Map.of("unitId", s.t().unitId().toString(), "date", "2026-12-25"), coord);
        assertThat(gone.getStatus()).isIn(404, 405);
        Map<String, Object> b = body("2027-01-11", "2027-01-11", "VACATION", s.t().unitId());
        b.put("holiday", true);
        assertThat(body(post(b, coord), 201).get(0).get("origin").asText()).isEqualTo("COORDINATOR");

        UUID confirmed = UUID.randomUUID();
        adminJdbc().update("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, origin) values (?, ?, ?, ?, ?, 'Feriado confirmado', 'HOLIDAY')",
                confirmed, s.t().orgId(), s.t().unitId(), CHRISTMAS, CHRISTMAS);
        generate(s.t());
        assertThat(holiday(s.t(), CHRISTMAS)).isEqualTo(confirmed);
        assertThat(adminJdbc().queryForObject("select holiday_code from no_class_day where id = ?", String.class, confirmed)).isEqualTo("CHRISTMAS");
    }
}
