package br.com.ctcore.communication;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-COM-06 (issue 375): editar o comunicado ainda agendado. Datas fixas em 2099. */
class AnnouncementUpdateIT extends AnnouncementBase {
    @Autowired OrganizationTransactions transactions;
    @Autowired AnnouncementSender sender;

    private static Map<String, Object> draft(UUID unit) {
        Map<String, Object> d = new HashMap<>();
        d.put("targetKind", "UNIT");
        d.put("unitId", unit);
        d.put("type", "GENERAL");
        d.put("title", "Título novo");
        d.put("body", "Texto novo.");
        d.put("channels", List.of("EMAIL"));
        d.put("sendAt", "2099-03-01T12:00:00-03:00");
        return d;
    }

    private static Map<String, Object> with(Map<String, Object> d, String key, Object value) {
        Map<String, Object> copy = new HashMap<>(d);
        copy.put(key, value);
        return copy;
    }

    private MockHttpServletResponse put(UUID id, Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.put("/api/v1/announcements/" + id).contentType("application/json").content(json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    private String row(UUID id) {
        return adminJdbc().queryForObject("select a::text from announcement a where id = ?", String.class, id);
    }

    private String field(MockHttpServletResponse r, int status) throws Exception {
        return ok(r, status).get("fields").get(0).get("field").asText();
    }

    private int audits(Tenant t) {
        return count("select count(*) from audit_log where organization_id = ? and action = 'announcement.update'", t.orgId());
    }

    @Test
    @DisplayName("CA1, CA3, CA9: o PUT substitui tudo, troca os alunos, mantém o autor, devolve a prévia do destino novo e audita sem o corpo")
    void replaces() throws Exception {
        Tenant t = tenant();
        AccountPrincipal author = account(t, Role.COORDINATOR), editor = account(t, Role.COORDINATOR);
        UUID teacher = teacher(t, null), klass = klass(t, "Turma Edição", teacher);
        UUID first = enrolled(t, klass, teacher, "1990-01-01", "edit-1@example.test", "ACTIVE");
        UUID second = enrolled(t, klass, teacher, "1991-01-01", "edit-2@example.test", "ACTIVE");
        UUID id = scheduledToUnit(t, author, "Título antigo");

        Map<String, Object> students = with(with(draft(t.unitId()), "targetKind", "STUDENTS"), "studentIds", List.of(first));
        ok(put(id, students, editor), 200);
        students = with(with(students, "studentIds", List.of(second)), "pinnedUntil", "2099-03-10");
        students = with(with(students, "type", "OTHER"), "channels", List.of());
        JsonNode preview = ok(put(id, students, editor), 200);
        assertThat(preview).isEqualTo(ok(post("/announcements/preview", students, editor), 200));
        assertThat(count("select count(*) from announcement_student where announcement_id = ?", id)).isEqualTo(1);
        assertThat(count("select count(*) from announcement_student where announcement_id = ? and student_id = ?", id, second)).isEqualTo(1);
        assertThat(count("select count(*) from announcement where id = ? and title = 'Título novo' and body = 'Texto novo.' and type = 'OTHER' and target_kind = 'STUDENTS' "
                + "and channels = '{PORTAL}' and pinned_until = '2099-03-10' and scheduled_for = '2099-03-01T15:00:00Z' and sent_at is null and author_account_id = ?",
                id, author.accountId())).isEqualTo(1);

        Map<String, Object> klassDraft = with(with(draft(null), "targetKind", "CLASS"), "classId", klass);
        preview = ok(put(id, klassDraft, editor), 200);
        assertThat(preview).isEqualTo(ok(post("/announcements/preview", klassDraft, editor), 200));
        assertThat(preview.get("recipients").asInt()).isEqualTo(2);
        assertThat(ok(send(HttpMethod.GET, "/announcements", editor), 200).get("items").get(0).get("estimatedRecipients").asInt()).isEqualTo(2);
        assertThat(count("select count(*) from announcement_student where announcement_id = ?", id)).isZero();
        assertThat(count("select count(*) from announcement where id = ? and class_id = ? and unit_id = ? and pinned_until is null", id, klass, t.unitId())).isEqualTo(1);
        assertThat(count("select count(*) from email_message where organization_id = ?", t.orgId())).isZero();

        assertThat(audits(t)).isEqualTo(3);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'announcement.update' and before_data::text like '%Título antigo%' "
                + "and after_data::text like '%Título novo%' and before_data::text like '%2099-01-01T12:00:00Z%' and after_data::text like '%2099-03-01T15:00:00Z%'",
                t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and concat(before_data::text, after_data::text) like '%Texto novo%'", t.orgId())).isZero();
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'announcement.update' and before_data->>'studentIds' = ? "
                + "and after_data->>'studentIds' = ?", t.orgId(), first.toString(), second.toString())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA9: mudar só a unidade grava a unidade antiga e a nova na auditoria")
    void auditsUnitChange() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID second = secondUnit(t);
        UUID id = scheduledToUnit(t, coordinator, "Muda de unidade");
        ok(put(id, draft(second), coordinator), 200);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'announcement.update' and before_data->>'unitId' = ? "
                + "and after_data->>'unitId' = ?", t.orgId(), t.unitId().toString(), second.toString())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA2: campo inválido é 400 no campo e a linha não muda")
    void invalid() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID off = klassIn(t, t.unitId(), "Turma Parada", teacher(t, null), "INACTIVE");
        UUID id = scheduledToUnit(t, coordinator, "Intacto");
        String before = row(id);
        Map<String, Object> d = draft(t.unitId());
        Map<String, Map<String, Object>> cases = new java.util.LinkedHashMap<>();
        cases.put("sendAt", with(d, "sendAt", null));
        cases.put("title", with(d, "title", " "));
        cases.put("body", with(d, "body", "[x](javascript:alert(1))"));
        cases.put("imageName", with(d, "imageName", "a.png"));
        cases.put("noClassDayId", with(d, "noClassDayId", UUID.randomUUID()));
        cases.put("channels", with(d, "channels", List.of("PUSH")));
        cases.put("classId", with(with(d, "targetKind", "CLASS"), "classId", off));
        for (var c : cases.entrySet()) assertThat(field(put(id, c.getValue(), coordinator), 400)).isEqualTo(c.getKey());
        assertThat(field(put(id, with(d, "sendAt", "2000-01-01T12:00:00Z"), coordinator), 400)).isEqualTo("sendAt");
        assertThat(field(put(id, with(with(d, "aboutDate", "2099-02-01"), "aboutTime", "19:00"), coordinator), 400)).isEqualTo("sendAt");
        assertThat(row(id)).isEqualTo(before);
        assertThat(audits(t)).isZero();
    }

    @Test
    @DisplayName("CA4: enviado é 409 ANNOUNCEMENT_ALREADY_SENT e não muda")
    void sent() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        AccountPrincipal admin = accountIn(t, Role.ADMINISTRATOR, t.unitId());
        UUID id = sentToUnit(t, coordinator, "Já saiu", "2026-10-01T12:00:00Z");
        String before = row(id);
        for (AccountPrincipal who : new AccountPrincipal[] {coordinator, admin}) {
            assertThat(ok(put(id, draft(t.unitId()), who), 409).get("code").asText()).isEqualTo("ANNOUNCEMENT_ALREADY_SENT");
        }
        assertThat(row(id)).isEqualTo(before);
        assertThat(audits(t)).isZero();
    }

    @Test
    @DisplayName("CA5, CA6: perfil sem alcance é 403, anônimo 401, outra organização ou id inexistente 404; nada muda")
    void access() throws Exception {
        Tenant t = tenant(), other = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        AccountPrincipal admin = accountIn(t, Role.ADMINISTRATOR, t.unitId());
        UUID second = secondUnit(t);
        UUID mine = scheduledToUnit(t, coordinator, "Da unidade");
        UUID theirs = announcement(t, coordinator, "UNIT", second, null, "GENERAL", "Da outra", "2099-01-01T12:00:00Z", null);
        UUID all = announcement(t, coordinator, "ORGANIZATION", null, null, "GENERAL", "De todas", "2099-01-01T12:00:00Z", null);
        String before = row(mine) + row(theirs) + row(all);
        Map<String, Object> d = draft(t.unitId());

        AccountPrincipal teacherAuthor = account(t, Role.TEACHER);
        UUID own = scheduledToUnit(t, teacherAuthor, "Do professor");
        for (AccountPrincipal who : new AccountPrincipal[] {teacherAuthor, account(t, Role.STUDENT), account(t, Role.GUARDIAN)}) {
            ok(put(mine, d, who), 403);
            ok(put(own, d, who), 403);
        }
        assertThat(put(mine, d, null).getStatus()).isEqualTo(401);
        ok(put(theirs, d, admin), 403);
        ok(put(mine, draft(second), admin), 403);
        AccountPrincipal nowhere = accountIn(t, Role.ADMINISTRATOR);
        for (UUID id : new UUID[] {mine, theirs, all}) ok(put(id, d, nowhere), 403);
        ok(put(mine, with(d, "targetKind", "ORGANIZATION"), nowhere), 403);

        AccountPrincipal foreign = account(other, Role.COORDINATOR);
        ok(put(mine, draft(other.unitId()), foreign), 404);
        ok(put(mine, draft(other.unitId()), coordinator), 404);
        UUID foreignClass = klass(other, "Turma Alheia", teacher(other, null));
        ok(put(mine, with(with(d, "targetKind", "CLASS"), "classId", foreignClass), coordinator), 404);
        UUID foreignStudent = student(other, "1990-01-01");
        ok(put(mine, with(with(d, "targetKind", "STUDENTS"), "studentIds", List.of(foreignStudent)), coordinator), 404);
        ok(put(UUID.randomUUID(), d, coordinator), 404);
        assertThat(row(mine) + row(theirs) + row(all)).isEqualTo(before);
        assertThat(audits(t)).isZero();

        ok(put(mine, d, admin), 200);
        ok(put(mine, with(d, "targetKind", "ORGANIZATION"), admin), 200);
        ok(put(all, d, admin), 200);
    }

    @Test
    @DisplayName("CA7: mover para um dia cheio é 409 ANNOUNCEMENT_DAILY_LIMIT; editar sem mudar de dia passa")
    void dailyLimit() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID full = null;
        for (int i = 0; i < AnnouncementWrite.DAILY_LIMIT; i++) full = announcement(t, coordinator, "UNIT", t.unitId(), null, "GENERAL", "Cheio " + i, "2099-03-01T15:00:00Z", null);
        UUID outside = scheduledToUnit(t, coordinator, "De outro dia");
        String before = row(outside);
        assertThat(ok(put(outside, draft(t.unitId()), coordinator), 409).get("code").asText()).isEqualTo("ANNOUNCEMENT_DAILY_LIMIT");
        assertThat(row(outside)).isEqualTo(before);
        ok(put(full, with(draft(t.unitId()), "sendAt", "2099-03-01T18:00:00-03:00"), coordinator), 200);
    }

    @Test
    @DisplayName("CA8: a tarefa que listou antes de a edição adiar não envia")
    void postponedIsNotSent() throws Exception {
        Tenant t = tenant();
        UUID id = scheduledToUnit(t, account(t, Role.COORDINATOR), "Adiado");
        adminJdbc().update("update announcement set channels = '{PORTAL,EMAIL}' where id = ?", id);
        int result = transactions.provision(t.orgId(), () -> sender.dispatch(t.orgId(), id, OffsetDateTime.parse("2098-12-31T12:00:00Z")));
        assertThat(result).isEqualTo(-1);
        assertThat(count("select count(*) from announcement where id = ? and sent_at is null", id)).isEqualTo(1);
        assertThat(count("select count(*) from email_message where organization_id = ?", t.orgId())).isZero();
    }

    private MockHttpServletResponse get(UUID id, AccountPrincipal who) throws Exception {
        return send(HttpMethod.GET, "/announcements/" + id, who);
    }

    @Test
    @DisplayName("1112 CA1, CA3: o GET devolve o agendado como está gravado, com studentIds só em STUDENTS, e a lista marca editable")
    void reads() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID teacher = teacher(t, null), klass = klass(t, "Turma Leitura", teacher);
        UUID student = enrolled(t, klass, teacher, "1990-01-01", "read-1@example.test", "ACTIVE");
        UUID id = announcement(t, coordinator, "CLASS", t.unitId(), klass, "GENERAL", "Da turma", "2099-01-01T12:00:00Z", null);
        JsonNode body = ok(get(id, coordinator), 200);
        assertThat(body.get("targetKind").asText()).isEqualTo("CLASS");
        assertThat(body.get("classId").asText()).isEqualTo(klass.toString());
        assertThat(body.get("unitId").asText()).isEqualTo(t.unitId().toString());
        assertThat(body.get("studentIds").isNull()).isTrue();
        assertThat(body.get("body").asText()).isEqualTo("Corpo fictício");
        assertThat(OffsetDateTime.parse(body.get("sendAt").asText()).toInstant()).hasToString("2099-01-01T12:00:00Z");

        Map<String, Object> students = with(with(with(draft(t.unitId()), "targetKind", "STUDENTS"), "studentIds", List.of(student)), "pinnedUntil", "2099-03-10");
        ok(put(id, students, coordinator), 200);
        body = ok(get(id, coordinator), 200);
        assertThat(body.get("studentIds").get(0).asText()).isEqualTo(student.toString());
        assertThat(body.get("pinnedUntil").asText()).isEqualTo("2099-03-10");
        assertThat(body.get("channels").toString()).isEqualTo("[\"PORTAL\",\"EMAIL\"]");

        UUID all = announcement(t, coordinator, "ORGANIZATION", null, null, "GENERAL", "De todas", "2099-01-01T12:00:00Z", null);
        assertThat(ok(get(all, coordinator), 200).get("unitId").isNull()).isTrue();
        sentToUnit(t, coordinator, "Já saiu", "2026-10-01T12:00:00Z");
        ok(send(HttpMethod.GET, "/announcements", coordinator), 200).get("items")
                .forEach(i -> assertThat(i.get("editable").asBoolean()).isEqualTo("SCHEDULED".equals(i.get("status").asText())));
    }

    @Test
    @DisplayName("1112 CA2: o GET tem o alcance e os erros da edição")
    void readAccess() throws Exception {
        Tenant t = tenant(), other = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        AccountPrincipal admin = accountIn(t, Role.ADMINISTRATOR, t.unitId());
        UUID mine = scheduledToUnit(t, coordinator, "Da unidade");
        UUID theirs = announcement(t, coordinator, "UNIT", secondUnit(t), null, "GENERAL", "Da outra", "2099-01-01T12:00:00Z", null);
        UUID all = announcement(t, coordinator, "ORGANIZATION", null, null, "GENERAL", "De todas", "2099-01-01T12:00:00Z", null);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) ok(get(mine, account(t, role)), 403);
        assertThat(get(mine, null).getStatus()).isEqualTo(401);
        ok(get(mine, admin), 200);
        ok(get(theirs, admin), 403);
        ok(get(all, admin), 200);
        for (UUID id : new UUID[] {mine, all}) ok(get(id, accountIn(t, Role.ADMINISTRATOR)), 403);
        ok(get(mine, account(other, Role.COORDINATOR)), 404);
        ok(get(UUID.randomUUID(), coordinator), 404);
        UUID sent = sentToUnit(t, coordinator, "Já saiu", "2026-10-01T12:00:00Z");
        assertThat(ok(get(sent, coordinator), 409).get("code").asText()).isEqualTo("ANNOUNCEMENT_ALREADY_SENT");
    }

    @Test
    @DisplayName("CA10: o comunicado de dia sem aula (véspera e feriado automático) é 409 CONFLICT em noClassDayId")
    void noClassDay() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID day = UUID.randomUUID();
        adminJdbc().update("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, notice_mode, notice_status) "
                + "values (?, ?, ?, '2099-07-01', '2099-07-10', 'Recesso', 'NOW', 'Agendado')", day, t.orgId(), t.unitId());
        for (String phase : new String[] {"MAIN", "EVE"}) {
            UUID id = scheduledToUnit(t, coordinator, "Aviso " + phase);
            adminJdbc().update("update announcement set no_class_day_id = ?, no_class_day_phase = ?, type = 'NO_CLASS_DAY' where id = ?", day, phase, id);
            if ("MAIN".equals(phase)) adminJdbc().update("update announcement set author_account_id = null where id = ?", id);
            String before = row(id);
            assertThat(ok(get(id, coordinator), 409).get("code").asText()).isEqualTo("CONFLICT");
            for (JsonNode i : ok(send(HttpMethod.GET, "/announcements", coordinator), 200).get("items")) assertThat(i.get("editable").asBoolean()).isFalse();
            var response = put(id, draft(t.unitId()), coordinator);
            assertThat(field(response, 409)).isEqualTo("noClassDayId");
            assertThat(ok(response, 409).get("code").asText()).isEqualTo("CONFLICT");
            assertThat(row(id)).isEqualTo(before);
        }
        assertThat(audits(t)).isZero();
    }
}
