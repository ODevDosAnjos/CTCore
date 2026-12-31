package br.com.ctcore.trainingclass;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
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

/** RF-TUR-03: criar e editar turma e opções do formulário, com banco real. */
class TrainingClassWriteIT extends OrganizationBase {
    @Autowired ObjectMapper json;
    @Autowired java.time.Clock clock;
    @MockitoSpyBean ClassScheduleChange scheduleChange;
    @MockitoSpyBean TrainingClasses classes;

    @AfterEach
    void clean() {
        reset(scheduleChange, classes);
    }

    private MockHttpServletResponse post(Map<String, Object> body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/classes").contentType("application/json").content(json.writeValueAsString(body)), who).getResponse();
    }

    private MockHttpServletResponse put(UUID id, Map<String, Object> body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/classes/" + id).contentType("application/json").content(json.writeValueAsString(body)), who).getResponse();
    }

    private MockHttpServletResponse options(AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/classes/options"), who).getResponse();
    }

    private JsonNode body(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString());
    }

    private UUID modality(Tenant t, UUID unit, String name, boolean active, boolean offered) {
        UUID id = adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, name);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, ?) on conflict do nothing", t.orgId(), id, active);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, ?) on conflict do nothing", t.orgId(), unit, id, offered);
        return id;
    }

    private UUID teacher(Tenant t, String name, UUID unit, String status) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, status) values (?, ?, ?, ?, ?)", id, t.orgId(), name, Modalities.normalize(name), status);
        if (unit != null) adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, unit);
        return id;
    }

    private UUID age(Tenant t) {
        return adminJdbc().queryForObject("select id from age_range where organization_id = ? and name = 'Adulto'", UUID.class, t.orgId());
    }

    private Map<String, Object> slot(int day, String from, String to) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("weekday", day);
        m.put("startsAt", from);
        m.put("endsAt", to);
        return m;
    }

    /** Corpo válido: Judô oferecido na unidade, titular ativo da unidade, um horário (quarta 19h). O rótulo só nomeia o titular. */
    private Map<String, Object> valid(Tenant t, String name) {
        UUID m = modality(t, t.unitId(), "Judô", true, true);
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("unitId", t.unitId());
        b.put("modalityId", m);
        b.put("schedule", List.of(slot(3, "19:00", "20:00")));
        b.put("headTeacherId", teacherOf(t, "Titular " + name, t.unitId()));
        return b;
    }

    private UUID teacherOf(Tenant t, String name, UUID unit) {
        return teacherOf(t, name, unit, "Judô");
    }

    private UUID teacherOf(Tenant t, String name, UUID unit, String modality) {
        UUID id = teacher(t, name, unit, "ACTIVE");
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0)",
                t.orgId(), id, adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, modality));
        return id;
    }

    private UUID created(Tenant t, String name) throws Exception {
        var r = post(valid(t, name), who(t, Role.COORDINATOR));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return UUID.fromString(body(r).get("id").asText());
    }

    private void assertField(MockHttpServletResponse r, int status, String field) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        assertThat(body(r).get("fields").findValuesAsText("field")).contains(field);
    }

    private int classCount(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from training_class where organization_id = ?", Integer.class, t.orgId());
    }

    @Test
    @DisplayName("RN-TUR-05, RN-PRO-09: titular e auxiliares têm de ensinar a modalidade (400 no campo); turma antiga com titular que não ensina exige troca ao editar; opções trazem as modalidades de cada professor")
    void teachersMustTeachTheModality() throws Exception {
        var t = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        UUID outsider = teacher(t, "Fora", t.unitId(), "ACTIVE");
        var asHead = valid(t, "Turma A");
        asHead.put("headTeacherId", outsider);
        assertField(post(asHead, coordinator), 400, "headTeacherId");
        var asAssistant = valid(t, "Turma B");
        asAssistant.put("assistantIds", List.of(outsider));
        assertField(post(asAssistant, coordinator), 400, "assistantIds");
        assertThat(classCount(t)).isZero();

        var ok = valid(t, "Turma C");
        ok.put("assistantIds", List.of(teacherOf(t, "Aux", t.unitId())));
        var r = post(ok, coordinator);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        UUID id = UUID.fromString(body(r).get("id").asText());

        UUID head = UUID.fromString(ok.get("headTeacherId").toString());
        adminJdbc().update("delete from teacher_modality where teacher_id = ?", head);
        assertField(put(id, ok, coordinator), 400, "headTeacherId");
        ok.put("headTeacherId", teacherOf(t, "Novo titular", t.unitId()));
        assertThat(put(id, ok, coordinator).getStatus()).isEqualTo(200);
        ok.put("assistantIds", List.of(outsider));
        assertField(put(id, ok, coordinator), 400, "assistantIds");

        var teachers = body(options(coordinator)).get("units").get(0).get("teachers");
        UUID judo = adminJdbc().queryForObject("select id from modality where name = 'Judô'", UUID.class);
        for (var n : teachers) {
            boolean teaches = toList(n.get("modalityIds")).contains(judo.toString());
            assertThat(teaches).as(n.get("name").asText()).isEqualTo(!List.of("Fora", "Titular Turma C").contains(n.get("name").asText()));
        }
    }

    private static List<String> toList(JsonNode ids) {
        List<String> out = new ArrayList<>();
        ids.forEach(i -> out.add(i.asText()));
        return out;
    }

    @Test
    @DisplayName("#1182 CA13 (RN-TUR-01): com aluno ativo ou bloqueado, na principal ou em outro horário, trocar a modalidade dá 409 em modalityId e nada muda; encerrado ou sem aluno, 200")
    void modalityLockedByStudents() throws Exception {
        var t = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        UUID judo = modality(t, t.unitId(), "Judô", true, true), boxe = modality(t, t.unitId(), "Boxe", true, true);
        record Case(String status, boolean primary, int expected) {}
        int hour = 6;
        for (var c : List.of(new Case("ACTIVE", true, 409), new Case("ACTIVE", false, 409), new Case("BLOCKED_OVERDUE", true, 409), new Case("BLOCKED_MANAGEMENT", false, 409),
                new Case("ENDED", true, 200), new Case(null, true, 200))) {
            var b = valid(t, c.toString());
            b.put("schedule", List.of(slot(3, String.format("%02d:00", hour), String.format("%02d:30", hour++))));
            UUID id = UUID.fromString(body(post(b, coordinator)).get("id").asText());
            UUID head = UUID.fromString(b.get("headTeacherId").toString());
            if (c.status() != null) {
                UUID student = br.com.ctcore.billing.BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Fictício " + hour, "1990-01-01");
                UUID other = br.com.ctcore.student.EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), br.com.ctcore.billing.BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Outro " + hour, "1990-01-01"), t.unitId(), "ENDED", 0, null).klass();
                br.com.ctcore.student.EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), c.status(), judo, c.primary() ? id : other, c.primary() ? null : id, head);
            }
            adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0)", t.orgId(), head, boxe);
            b.put("modalityId", boxe);
            b.put("style", "OLYMPIC");
            var r = put(id, b, coordinator);
            assertThat(r.getStatus()).as(c + r.getContentAsString()).isEqualTo(c.expected());
            boolean refused = c.expected() == 409;
            if (refused) {
                assertThat(body(r).get("code").asText()).isEqualTo("CONFLICT");
                assertField(r, 409, "modalityId");
            }
            assertThat(adminJdbc().queryForObject("select modality_id || '|' || coalesce(style, '-') from training_class where id = ?", String.class, id))
                    .isEqualTo(refused ? judo + "|-" : boxe + "|OLYMPIC");
        }
    }

    @Test
    @DisplayName("CA1, CA10, CA11: Coordenador cria com todos os campos; aparece na lista; auditoria sem o link; sem presença")
    void create() throws Exception {
        var t = tenant();
        var b = valid(t, "Judô Infantil");
        UUID beto = teacherOf(t, "Beto", t.unitId());
        UUID caio = teacherOf(t, "Caio", t.unitId());
        b.put("schedule", List.of(slot(5, "18:00", "19:00"), slot(2, "18:00", "19:00")));
        b.put("assistantIds", List.of(beto, caio));
        b.put("ageRangeId", age(t));
        b.put("capacity", 25); // issue 1282: tela antiga ainda envia; é ignorado
        b.put("groupLink", "https://chat.example.com/segredo"); // #898 CA5: campo que não existe mais, ignorado
        b.put("name", "adulto 10%"); // #656 CA3: ignorado
        var r = post(b, who(t, Role.COORDINATOR));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        var d = body(r);
        assertThat(d.get("name").asText()).isEqualTo("Judô · Adulto · Ter e Sex 18h");
        assertThat(d.get("status").asText()).isEqualTo("ACTIVE");
        assertThat(d.get("schedule").findValues("weekday").stream().map(JsonNode::asInt)).containsExactly(2, 5);
        assertThat(d.get("assistants")).hasSize(2);
        assertThat(d.has("capacity")).isFalse();
        assertThat(d.has("overCapacity")).isFalse();
        assertThat(d.has("scheduleChanged")).isFalse();
        var list = body(call(MockMvcRequestBuilders.get("/api/v1/classes"), who(t, Role.COORDINATOR)).getResponse());
        assertThat(list.get("items").findValuesAsText("name")).contains("Judô · Adulto · Ter e Sex 18h");
        String audit = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'class.created'", String.class, t.orgId());
        assertThat(audit).contains("Judô · Adulto · Ter e Sex 18h").doesNotContain("capacity").doesNotContain("10%").doesNotContain("segredo").doesNotContain("chat.example.com");
        assertThat(adminJdbc().queryForObject("select count(*) from information_schema.columns where table_name like 'training_class%' and "
                + "(column_name ilike '%presen%' or column_name ilike '%frequen%' or column_name ilike '%attend%')", Integer.class)).isZero();
        assertThat(r.getContentAsString()).doesNotContainIgnoringCase("presen").doesNotContainIgnoringCase("frequen");
    }

    @Test
    @DisplayName("RN-TUR-01 (issue 1282): cada dia com o próprio horário, na criação e na edição, com os dias de mesmo início juntos no nome; dia inválido dá 400 sem gravar")
    void hoursPerDay() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        var b = valid(t, "x");
        for (var bad : List.of(List.of(slot(1, "18:00", "19:00"), slot(5, "20:00", "20:00")), List.of(slot(1, "18:00", "19:00"), slot(1, "20:00", "21:00")),
                List.<Map<String, Object>>of())) {
            b.put("schedule", bad);
            assertField(post(b, who), 400, "schedule");
        }
        assertThat(classCount(t)).isZero();

        b.put("schedule", List.of(slot(5, "20:00", "21:00"), slot(1, "19:00", "20:00"), slot(3, "19:00", "20:00")));
        var r = post(b, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(body(r).get("name").asText()).isEqualTo("Judô · Seg e Qua 19h, Sex 20h");
        UUID id = UUID.fromString(body(r).get("id").asText());
        assertThat(body(r).get("schedule").findValuesAsText("startsAt")).containsExactly("19:00", "19:00", "20:00");

        b.put("schedule", List.of(slot(1, "07:00", "08:00"), slot(3, "19:00", "20:30")));
        r = put(id, b, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(body(r).get("name").asText()).isEqualTo("Judô · Seg 7h, Qua 19h");
        b.put("schedule", List.of(slot(1, "07:00", "08:00"), slot(3, "19:00", "18:00")));
        assertField(put(id, b, who), 400, "schedule");
        assertThat(adminJdbc().queryForList("select weekday || ' ' || starts_at || ' ' || ends_at from training_class_schedule where class_id = ? order by weekday", String.class, id))
                .containsExactly("1 07:00:00 08:00:00", "3 19:00:00 20:30:00");
    }

    @Test
    @DisplayName("RN-TUR-01 (issue 1282): o nome que repete por causa de um dia dá 409; outro horário num dos dias passa")
    void uniqueNamePerDay() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        var first = valid(t, "Primeira");
        first.put("schedule", List.of(slot(1, "19:00", "20:00"), slot(5, "20:00", "21:00")));
        assertThat(post(first, who).getStatus()).isEqualTo(201);
        var second = valid(t, "Segunda");
        second.put("schedule", List.of(slot(1, "19:00", "20:00"), slot(5, "20:00", "22:00"))); // mesmo início, término diferente
        assertThat(post(second, who).getStatus()).isEqualTo(409);
        second.put("schedule", List.of(slot(1, "19:00", "20:00"), slot(5, "21:00", "22:00")));
        var r = post(second, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        second.put("schedule", first.get("schedule"));
        assertThat(put(UUID.fromString(body(r).get("id").asText()), second, who).getStatus()).isEqualTo(409);
        assertThat(classCount(t)).isEqualTo(2);
    }

    @Test
    @DisplayName("issue 1282: criar e editar com horário por dia respeita a organização, o alcance e o perfil; as aulas da outra organização não mudam")
    void hoursPerDayIsolation() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID theirs = created(b, "Alheia");
        String lessons = "select string_agg(id || ' ' || lesson_date || ' ' || starts_at, ',' order by lesson_date) from lesson where class_id = ?";
        String before = adminJdbc().queryForObject(lessons, String.class, theirs);
        assertThat(before).isNotBlank();
        var week = List.of(slot(3, "07:00", "08:00"), slot(5, "20:00", "21:00"));
        var mine = valid(a, "Invasora");
        mine.put("schedule", week);
        assertThat(put(theirs, mine, who(a, Role.COORDINATOR)).getStatus()).isEqualTo(404);
        mine.put("unitId", b.unitId());
        assertField(post(mine, who(a, Role.COORDINATOR)), 400, "unitId");

        var edit = valid(b, "Alheia");
        edit.put("schedule", week);
        var outOfReach = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), b.orgId(), Role.ADMINISTRATOR, java.util.Set.of(UUID.randomUUID()));
        assertThat(put(theirs, edit, outOfReach).getStatus()).isEqualTo(404);
        assertThat(post(edit, outOfReach).getStatus()).isEqualTo(403);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(put(theirs, edit, who(b, role)).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(post(edit, who(b, role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(adminJdbc().queryForObject(lessons, String.class, theirs)).isEqualTo(before);
        assertThat(adminJdbc().queryForObject("select name from training_class where id = ?", String.class, theirs)).isEqualTo("Judô · Qua 19h");
        assertThat(classCount(a)).isZero();
    }

    @Test
    @DisplayName("CA2: entradas inválidas dão 400 com o campo e não gravam; limites válidos salvam")
    void validation() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        Map<String, Object> b;
        for (String field : new String[] {"style", "level"}) { // RN-MOD-05: código fora da lista, também vazio
            for (String code : new String[] {"KIDS", ""}) {
                b = valid(t, "ok");
                b.put(field, code);
                assertField(post(b, who), 400, field);
            }
        }
        b = valid(t, "ok1");
        b.put("schedule", List.of());
        assertField(post(b, who), 400, "schedule");
        b = valid(t, "ok2");
        b.put("schedule", List.of(slot(1, "10:00", "11:00"), slot(1, "12:00", "13:00")));
        assertField(post(b, who), 400, "schedule");
        for (int day : new int[] {0, 8}) {
            b = valid(t, "ok3");
            b.put("schedule", List.of(slot(day, "10:00", "11:00")));
            assertField(post(b, who), 400, "schedule");
        }
        for (String[] range : new String[][] {{"10:00", "10:00"}, {"11:00", "10:00"}, {"25:00", "26:00"}, {"9h", "10h"}}) {
            b = valid(t, "ok4");
            b.put("schedule", List.of(slot(1, range[0], range[1])));
            assertField(post(b, who), 400, "schedule");
        }
        b = valid(t, "ok7");
        b.remove("headTeacherId");
        assertField(post(b, who), 400, "headTeacherId");
        b = valid(t, "ok8");
        b.remove("unitId");
        assertField(post(b, who), 400, "unitId");
        assertThat(classCount(t)).isZero();
        // issue 1282: a turma não tem limite de alunos; o que uma tela antiga ainda envia em `capacity` é ignorado, sem erro.
        b = valid(t, "Tela antiga");
        b.put("capacity", 201);
        var r = post(b, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(body(r).has("capacity")).isFalse();
        assertThat(body(r).has("groupLink")).isFalse();
        assertThat(body(r).get("style").isNull()).as("sem estilo").isTrue();
        assertThat(body(r).get("level").isNull()).as("sem nível").isTrue();
        UUID id = UUID.fromString(body(r).get("id").asText());
        b.put("capacity", 0);
        b.put("level", "KIDS");
        assertField(put(id, b, who), 400, "level");
        b.put("level", null);
        assertThat(put(id, b, who).getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select capacity from training_class where id = ?", Integer.class, id)).as("a coluna fica, com o padrão do banco").isEqualTo(30);
        assertThat(adminJdbc().queryForList("select coalesce(before_data::text, '') || coalesce(after_data::text, '') from audit_log where organization_id = ? and action like 'class.%'",
                String.class, t.orgId())).isNotEmpty().noneMatch(x -> x.contains("capacity"));
    }

    @Test
    @DisplayName("#656 CA1, CA3, RN-TUR-01: nome gerado com faixa, estilo e nível; o nome enviado é ignorado; auditoria com o texto, não o código")
    void generatedName() throws Exception {
        var t = tenant();
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        var b = valid(t, "x");
        b.put("modalityId", jj);
        b.put("headTeacherId", teacherOf(t, "Mestre", t.unitId(), "Jiu-Jitsu"));
        b.put("ageRangeId", age(t));
        b.put("style", "NO_GI");
        b.put("level", "BEGINNER");
        b.put("name", "adulto 10%");
        b.put("schedule", List.of(slot(3, "19:00", "20:30"), slot(1, "19:00", "20:30")));
        var r = post(b, who(t, Role.COORDINATOR));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(body(r).get("name").asText()).isEqualTo("Jiu-Jitsu · Adulto · No-Gi · Iniciante · Seg e Qua 19h");
        assertThat(body(r).get("style").get("code").asText()).isEqualTo("NO_GI");
        assertThat(body(r).get("style").get("name").asText()).isEqualTo("No-Gi");
        assertThat(body(r).get("level").get("code").asText()).isEqualTo("BEGINNER");
        assertThat(body(r).get("level").get("name").asText()).isEqualTo("Iniciante");
        assertThat(adminJdbc().queryForObject("select (after_data->>'name') || '|' || (after_data->>'style') || '|' || (after_data->>'level') "
                + "from audit_log where organization_id = ? and action = 'class.created'", String.class, t.orgId()))
                .isEqualTo("Jiu-Jitsu · Adulto · No-Gi · Iniciante · Seg e Qua 19h|No-Gi|Iniciante");
    }

    @Test
    @DisplayName("#656 CA2: nome com os dias e a hora de início; editar a hora muda o nome e a auditoria guarda antes e depois")
    void scheduleText() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        var b = valid(t, "a");
        b.put("schedule", List.of(slot(6, "09:30", "10:30"), slot(3, "09:30", "10:30")));
        assertThat(body(post(b, who)).get("name").asText()).isEqualTo("Judô · Qua e Sáb 9h30");
        var c = valid(t, "b");
        c.put("schedule", List.of(slot(1, "19:00", "20:00"), slot(3, "19:00", "20:00"), slot(5, "19:00", "20:00")));
        var r = post(c, who);
        assertThat(body(r).get("name").asText()).isEqualTo("Judô · Seg, Qua e Sex 19h");
        UUID id = UUID.fromString(body(r).get("id").asText());
        c.put("schedule", List.of(slot(1, "20:00", "21:00"), slot(3, "20:00", "21:00"), slot(5, "20:00", "21:00")));
        assertThat(body(put(id, c, who)).get("name").asText()).isEqualTo("Judô · Seg, Qua e Sex 20h");
        var audit = json.readTree(adminJdbc().queryForObject("select jsonb_build_object('b', before_data, 'a', after_data)::text from audit_log "
                + "where organization_id = ? and action = 'class.updated'", String.class, t.orgId()));
        assertThat(audit.get("b").get("name").asText()).isEqualTo("Judô · Seg, Qua e Sex 19h");
        assertThat(audit.get("a").get("name").asText()).isEqualTo("Judô · Seg, Qua e Sex 20h");
    }

    @Test
    @DisplayName("#656 CA11, CA13: opções trazem os feriados das próximas 8 semanas por unidade; busca e agenda mostram o nome gerado")
    void holidaysAndReaders() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        modality(t, t.unitId(), "Judô", true, true);
        var unit = body(options(who)).get("units").get(0);
        var today = java.time.LocalDate.now(clock.withZone(java.time.ZoneId.of("America/Sao_Paulo")));
        var expected = br.com.ctcore.agenda.Holidays.between(today, today.plusDays(56));
        assertThat(unit.get("holidays").findValuesAsText("code")).containsExactlyElementsOf(expected.stream().map(h -> h.code()).toList());
        assertThat(unit.get("holidays").findValuesAsText("date")).containsExactlyElementsOf(expected.stream().map(h -> h.date().toString()).toList());

        var b = valid(t, "x");
        b.put("level", "ADVANCED");
        b.put("schedule", List.of(slot(1, "19:00", "20:00"), slot(3, "19:00", "20:00")));
        assertThat(post(b, who).getStatus()).isEqualTo(201);
        var found = body(call(MockMvcRequestBuilders.get("/api/v1/classes?q=avancado"), who).getResponse());
        assertThat(found.get("items")).hasSize(1);
        assertThat(found.get("items").get(0).get("name").asText()).isEqualTo("Judô · Avançado · Seg e Qua 19h");
        var agenda = body(call(MockMvcRequestBuilders.get("/api/v1/agenda?from=" + today + "&to=" + today.plusDays(6)), who).getResponse());
        assertThat(agenda.get("lessons")).isNotEmpty();
        agenda.get("lessons").forEach(l -> assertThat(l.get("class").get("name").asText()).isEqualTo("Judô · Avançado · Seg e Qua 19h"));
    }

    @Test
    @DisplayName("RN-TUR-01, #656 CA5: nome gerado único na unidade entre ativas (409 sem campo); nível, outra academia, desativada e editar a si mesma passam")
    void uniqueName() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        UUID first = created(t, "Primeira");
        var same = valid(t, "Igual");
        same.put("schedule", List.of(slot(3, "19:00", "21:00"))); // término diferente
        var r = post(same, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(409);
        assertThat(body(r).path("fields").findValuesAsText("field")).isEmpty();
        assertThat(classCount(t)).isEqualTo(1);
        same.put("level", "WOMEN");
        assertThat(post(same, who).getStatus()).as("com nível").isEqualTo(201);
        var o = tenant();
        assertThat(post(valid(o, "Outro"), who(o, Role.COORDINATOR)).getStatus()).as("outra academia").isEqualTo(201);
        assertThat(put(first, valid(t, "Ela mesma"), who).getStatus()).isEqualTo(200);
        var third = valid(t, "Terceira");
        third.put("schedule", List.of(slot(4, "19:00", "20:00")));
        UUID thirdId = UUID.fromString(body(post(third, who)).get("id").asText());
        assertThat(put(thirdId, valid(t, "Como a primeira"), who).getStatus()).isEqualTo(409);
        assertThat(adminJdbc().queryForObject("select name from training_class where id = ?", String.class, thirdId)).isEqualTo("Judô · Qui 19h");
        adminJdbc().update("update training_class set status = 'INACTIVE' where id = ?", first);
        assertThat(post(valid(t, "Igual a desativada"), who).getStatus()).as("igual a desativada").isEqualTo(201);
    }

    @Test
    @DisplayName("RN-TUR-05: CA4: titular e auxiliares ativos da unidade e da organização; sem auxiliares salva")
    void teachers() throws Exception {
        var t = tenant();
        var o = tenant();
        var who = who(t, Role.COORDINATOR);
        for (UUID bad : new UUID[] {teacher(t, "Inativo", t.unitId(), "INACTIVE"),
                teacher(t, "Sem unidade", null, "ACTIVE"), teacher(o, "Alheio", o.unitId(), "ACTIVE"), UUID.randomUUID()}) {
            var b = valid(t, "T1");
            b.put("headTeacherId", bad);
            assertField(post(b, who), 400, "headTeacherId");
            b = valid(t, "T2");
            b.put("assistantIds", List.of(bad));
            assertField(post(b, who), 400, "assistantIds");
        }
        var b = valid(t, "T3");
        b.put("assistantIds", List.of(b.get("headTeacherId")));
        assertField(post(b, who), 400, "assistantIds");
        b = valid(t, "T4");
        UUID aux = teacherOf(t, "Aux", t.unitId());
        b.put("assistantIds", List.of(aux, aux));
        assertField(post(b, who), 400, "assistantIds");
        assertThat(post(valid(t, "T5"), who).getStatus()).isEqualTo(201);
    }

    @Test
    @DisplayName("RN-TUR-01: CA5: modalidade ativa e oferecida pela unidade; faixa da organização; sem faixa salva")
    void modalityAndAge() throws Exception {
        var t = tenant();
        var o = tenant();
        var who = who(t, Role.COORDINATOR);
        UUID inactive = modality(t, t.unitId(), "Boxe", false, true);
        UUID notOffered = modality(t, t.unitId(), "Karatê", true, false);
        UUID foreign = modality(o, o.unitId(), "MMA", true, true);
        for (UUID m : new UUID[] {inactive, notOffered, foreign}) {
            var b = valid(t, "M1");
            b.put("modalityId", m);
            assertField(post(b, who), 400, "modalityId");
        }
        var b = valid(t, "M2");
        b.put("ageRangeId", age(o));
        assertField(post(b, who), 400, "ageRangeId");
        assertThat(post(valid(t, "M3"), who).getStatus()).isEqualTo(201);
    }

    @Test
    @DisplayName("CA6: PUT substitui horários e auxiliares; unidade e situação ficam; desativada 409")
    void update() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        var b = valid(t, "Original");
        b.put("assistantIds", List.of(teacherOf(t, "Aux 1", t.unitId())));
        b.put("schedule", List.of(slot(1, "10:00", "11:00"), slot(3, "10:00", "11:00")));
        UUID id = UUID.fromString(body(post(b, who)).get("id").asText());

        UUID newHead = teacherOf(t, "Novo titular", t.unitId());
        UUID aux2 = teacherOf(t, "Aux 2", t.unitId());
        doReturn(9).when(classes).activeStudents(id);
        var e = valid(t, "Renomeada");
        e.put("unitId", UUID.randomUUID()); // ignorado: a unidade não muda
        e.put("headTeacherId", newHead);
        e.put("assistantIds", List.of(aux2));
        e.put("schedule", List.of(slot(6, "09:00", "10:30")));
        var r = put(id, e, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        var d = body(r);
        assertThat(d.get("name").asText()).isEqualTo("Judô · Sáb 9h");
        assertThat(d.get("unit").get("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(d.get("status").asText()).isEqualTo("ACTIVE");
        assertThat(d.get("head").get("id").asText()).isEqualTo(newHead.toString());
        assertThat(d.get("assistants").findValuesAsText("id")).containsExactly(aux2.toString());
        assertThat(d.get("schedule")).hasSize(1);
        assertThat(d.has("groupLink")).isFalse();
        assertThat(d.get("activeStudents").asInt()).isEqualTo(9);
        assertThat(adminJdbc().queryForObject("select count(*) from training_class_schedule where class_id = ?", Integer.class, id)).isEqualTo(1);

        adminJdbc().update("update training_class set status = 'INACTIVE' where id = ?", id);
        var again = put(id, valid(t, "Outra"), who);
        assertThat(again.getStatus()).isEqualTo(409);
        assertThat(adminJdbc().queryForObject("select name from training_class where id = ?", String.class, id)).isEqualTo("Judô · Sáb 9h");
    }

    @Test
    @DisplayName("CA7, CA10: horários alterados chamam o ponto único uma vez e a auditoria traz notifyClass; iguais não chamam")
    void scheduleChanged() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        UUID id = created(t, "Turma");
        var same = valid(t, "Turma");
        same.put("groupLink", "https://segredo.example.com/z");
        var r = put(id, same, who);
        assertThat(body(r).get("scheduleChanged").asBoolean()).isFalse();
        verify(scheduleChange, never()).changed(any(), any(), any(), any(), any());

        var changed = valid(t, "Turma");
        changed.put("schedule", List.of(slot(3, "19:00", "20:00"), slot(5, "19:00", "20:00")));
        changed.put("notifyClass", false);
        r = put(id, changed, who);
        assertThat(body(r).get("scheduleChanged").asBoolean()).isTrue();
        verify(scheduleChange, times(1)).changed(eq(id),
                eq(List.of(new TrainingClasses.Slot(3, "19:00", "20:00"))),
                eq(List.of(new TrainingClasses.Slot(3, "19:00", "20:00"), new TrainingClasses.Slot(5, "19:00", "20:00"))), any(), any());
        List<String> audits = adminJdbc().queryForList("select after_data::text from audit_log where organization_id = ? and action = 'class.updated' order by occurred_at",
                String.class, t.orgId());
        assertThat(audits).hasSize(2);
        assertThat(audits.get(1)).contains("notifyClass").contains("schedule");
        assertThat(String.join("", audits)).doesNotContain("segredo");
    }

    @Test
    @DisplayName("CA8: Professor, Aluno e Responsável 403; anônimo 401; Administrador só na unidade dele, e nada sem unidade no vínculo")
    void permissions() throws Exception {
        var t = tenant();
        var o = tenant();
        UUID id = created(t, "Existente");
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var w = who(t, role);
            assertThat(post(valid(t, "X" + role), w).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(put(id, valid(t, "Existente"), w).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(options(w).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(post(valid(t, "Anon"), null).getStatus()).isEqualTo(401);
        assertThat(put(id, valid(t, "Existente"), null).getStatus()).isEqualTo(401);
        assertThat(options(null).getStatus()).isEqualTo(401);
        var admin = who(t, Role.ADMINISTRATOR);
        var nowhere = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        var far = valid(t, "Fora");
        far.put("schedule", List.of(slot(5, "19:00", "20:00")));
        assertThat(post(far, nowhere).getStatus()).isEqualTo(403);
        var foreignUnit = valid(t, "Alheia");
        foreignUnit.put("unitId", o.unitId());
        assertThat(post(foreignUnit, admin).getStatus()).isEqualTo(403);
        var inside = valid(t, "Dentro");
        inside.put("schedule", List.of(slot(2, "19:00", "20:00")));
        assertThat(post(inside, admin).getStatus()).isEqualTo(201);
        var farCreated = post(far, who(t, Role.COORDINATOR));
        assertThat(farCreated.getStatus()).isEqualTo(201);
        UUID farId = UUID.fromString(body(farCreated).get("id").asText());
        assertThat(put(farId, far, nowhere).getStatus()).isEqualTo(404);
        assertThat(put(farId, far, who(t, Role.COORDINATOR)).getStatus()).isEqualTo(200);
        assertThat(put(id, valid(t, "Existente"), admin).getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA9: referências e turmas de outra organização; RLS com ctcore_app")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        var ca = who(a, Role.COORDINATOR);
        UUID theirs = created(b, "Alheia");
        var body = valid(a, "Invasora");
        body.put("unitId", b.unitId());
        assertField(post(body, ca), 400, "unitId");
        assertThat(put(theirs, valid(a, "Invasora"), ca).getStatus()).isEqualTo(404);
        assertThat(adminJdbc().queryForObject("select name from training_class where id = ?", String.class, theirs)).isEqualTo("Judô · Qua 19h");
        assertThat(classCount(a)).isZero();
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            try (var rows = sql.executeQuery("select count(*) from training_class")) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isZero();
            }
            assertThat(sql.executeUpdate("update training_class set name = 'x'")).isZero();
            app.rollback();
        }
    }

    @Test
    @DisplayName("CA12: opções só das unidades do alcance, com modalidades oferecidas e professores ativos")
    void optionsScope() throws Exception {
        var t = tenant();
        var o = tenant();
        modality(t, t.unitId(), "Judô", true, true);
        modality(t, t.unitId(), "Boxe", true, false);
        modality(t, t.unitId(), "Karatê", false, true);
        modality(o, o.unitId(), "Judô", true, true);
        teacherOf(t, "Ativo", t.unitId());
        teacher(t, "Inativo", t.unitId(), "INACTIVE");
        teacher(t, "Sem unidade", null, "ACTIVE");
        teacher(o, "Da outra", o.unitId(), "ACTIVE");
        var admin = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, java.util.Set.of(t.unitId()));
        var d = body(options(admin));
        assertThat(d.get("units")).hasSize(1);
        var mine = d.get("units").get(0);
        assertThat(mine.get("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(mine.get("modalities").findValuesAsText("name")).containsExactly("Judô");
        assertThat(mine.get("teachers").findValuesAsText("name")).containsExactly("Ativo");
        assertThat(d.get("ageRanges")).isNotEmpty();
        var all = body(options(who(t, Role.COORDINATOR)));
        List<String> ids = new ArrayList<>();
        all.get("units").forEach(u -> ids.add(u.get("id").asText()));
        assertThat(ids).containsExactly(t.unitId().toString());
        var nowhere = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        assertThat(body(options(nowhere)).get("units")).isEmpty();
        adminJdbc().update("update unit set active = false where id = ?", t.unitId()); // unidade desativada não entra nas opções
        assertThat(body(options(who(t, Role.COORDINATOR))).get("units")).isEmpty();
    }

    /** Corpo válido na modalidade dada, com titular que a ensina. */
    private Map<String, Object> validIn(Tenant t, String modalityName, String head) {
        var b = valid(t, head + " base");
        b.put("modalityId", modality(t, t.unitId(), modalityName, true, true));
        b.put("headTeacherId", teacherOf(t, head, t.unitId(), modalityName));
        return b;
    }

    private String stored(UUID id) {
        return adminJdbc().queryForObject("select coalesce(style, '-') || '|' || coalesce(level, '-') || '|' || name from training_class where id = ?", String.class, id);
    }

    @Test
    @DisplayName("RN-TUR-01 (#1317): os exemplos da regra, com estilo e nível, só com nível e sem nenhum dos dois")
    void nameExamples() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        var karate = validIn(t, "Karatê", "Karate");
        karate.put("ageRangeId", age(t));
        karate.put("style", "SHOTOKAN");
        karate.put("level", "BEGINNER");
        karate.put("schedule", List.of(slot(1, "19:00", "20:00"), slot(3, "19:00", "20:00")));
        var r = post(karate, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(body(r).get("name").asText()).isEqualTo("Karatê · Adulto · Shotokan · Iniciante · Seg e Qua 19h");

        var judo = validIn(t, "Judô", "Judo");
        judo.put("ageRangeId", adminJdbc().queryForObject("select id from age_range where organization_id = ? and name = 'Infantil'", UUID.class, t.orgId()));
        judo.put("level", "COMPETITION");
        judo.put("schedule", List.of(slot(2, "18:00", "19:00"), slot(4, "18:00", "19:00")));
        assertThat(body(post(judo, who)).get("name").asText()).isEqualTo("Judô · Infantil · Competição · Ter e Qui 18h");

        var boxe = validIn(t, "Boxe", "Boxe");
        boxe.put("ageRangeId", age(t));
        boxe.put("schedule", List.of(slot(6, "10:00", "11:00")));
        assertThat(body(post(boxe, who)).get("name").asText()).isEqualTo("Boxe · Adulto · Sáb 10h");
    }

    @Test
    @DisplayName("RN-MOD-05 (#1317): estilo de outra modalidade dá 400 em style na criação e na edição, sem gravar; trocar a modalidade exige trocar o estilo; editar limpa os dois")
    void styleOfAnotherModality() throws Exception {
        var t = tenant();
        var who = who(t, Role.COORDINATOR);
        for (String[] wrong : new String[][] {{"Boxe", "GI"}, {"Judô", "OLYMPIC"}, {"Jiu-Jitsu", "SHOTOKAN"}}) {
            var b = validIn(t, wrong[0], "Errado " + wrong[0]);
            b.put("style", wrong[1]);
            assertField(post(b, who), 400, "style");
        }
        assertThat(classCount(t)).isZero();

        var b = validIn(t, "Jiu-Jitsu", "Mestre");
        b.put("style", "GI");
        b.put("level", "BEGINNER");
        var r = post(b, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        UUID id = UUID.fromString(body(r).get("id").asText());

        UUID boxe = modality(t, t.unitId(), "Boxe", true, true);
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0)",
                t.orgId(), UUID.fromString(b.get("headTeacherId").toString()), boxe);
        var moved = new LinkedHashMap<>(b);
        moved.put("modalityId", boxe);
        assertField(put(id, moved, who), 400, "style");
        assertThat(stored(id)).isEqualTo("GI|BEGINNER|Jiu-Jitsu · Gi · Iniciante · Qua 19h");

        moved.put("style", "PROFESSIONAL");
        assertThat(put(id, moved, who).getStatus()).isEqualTo(200);
        assertThat(stored(id)).isEqualTo("PROFESSIONAL|BEGINNER|Boxe · Profissional · Iniciante · Qua 19h");
        var audit = json.readTree(adminJdbc().queryForObject("select jsonb_build_object('b', before_data, 'a', after_data)::text from audit_log "
                + "where organization_id = ? and action = 'class.updated'", String.class, t.orgId()));
        assertThat(audit.get("b").get("style").asText()).isEqualTo("Gi");
        assertThat(audit.get("a").get("style").asText()).isEqualTo("Profissional");

        moved.remove("style");
        moved.remove("level");
        assertThat(put(id, moved, who).getStatus()).isEqualTo(200);
        assertThat(stored(id)).isEqualTo("-|-|Boxe · Qua 19h");
    }

    @Test
    @DisplayName("RF-TUR-03 (#1317): opções trazem os estilos de cada modalidade em ordem, nenhum no Judô, e os cinco níveis")
    void styleOptions() throws Exception {
        var t = tenant();
        for (String name : new String[] {"Jiu-Jitsu", "Judô", "Kickboxing"}) modality(t, t.unitId(), name, true, true);
        var options = body(options(who(t, Role.COORDINATOR)));
        Map<String, List<String>> styles = new LinkedHashMap<>();
        options.get("units").get(0).get("modalities").forEach(m -> styles.put(m.get("name").asText(), m.get("styles").findValuesAsText("name")));
        assertThat(styles).containsEntry("Jiu-Jitsu", List.of("Gi", "No-Gi")).containsEntry("Judô", List.of())
                .containsEntry("Kickboxing", List.of("K-1", "Low Kick", "Full Contact", "Light Contact", "Kick Light", "Point Fighting", "Formas Musicais"));
        assertThat(options.get("levels").findValuesAsText("code")).containsExactly("BEGINNER", "INTERMEDIATE", "ADVANCED", "COMPETITION", "WOMEN");
        assertThat(options.get("levels").findValuesAsText("name")).containsExactly("Iniciante", "Intermediário", "Avançado", "Competição", "Feminino");
    }

    @Test
    @DisplayName("#1317: estilo e nível respeitam a organização e o perfil nas rotas de criar, editar, abrir e nas opções")
    void styleIsolation() throws Exception {
        var a = tenant();
        var b = tenant();
        var theirs = validIn(b, "Jiu-Jitsu", "Alheio");
        theirs.put("style", "GI");
        var r = post(theirs, who(b, Role.COORDINATOR));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        UUID id = UUID.fromString(body(r).get("id").asText());

        var mine = validIn(a, "Jiu-Jitsu", "Invasor");
        mine.put("style", "NO_GI");
        mine.put("level", "WOMEN");
        assertThat(put(id, mine, who(a, Role.COORDINATOR)).getStatus()).isEqualTo(404);
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/classes/" + id), who(a, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(404);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(put(id, theirs, who(b, role)).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(post(theirs, who(b, role)).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(options(who(b, role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(stored(id)).isEqualTo("GI|-|Jiu-Jitsu · Gi · Qua 19h");
        assertThat(classCount(a)).isZero();
    }
}
