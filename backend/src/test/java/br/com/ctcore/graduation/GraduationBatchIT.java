package br.com.ctcore.graduation;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.student.EnrollmentFixtures;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-GRA-03: graduar vários alunos de uma turma, tudo ou nada, com banco real e relógio fixo. */
@Import(GraduationBatchIT.FixedClock.class)
class GraduationBatchIT extends OrganizationBase {
    /** 22:00 de 09/03/2027 em São Paulo: em UTC já é dia 10. */
    static final Instant NOW = Instant.parse("2027-03-10T01:00:00Z");
    static final String TODAY = "2027-03-09";

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock graduationBatchClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        adminJdbc().execute("truncate student_graduation, graduation_level, enrollment_modality, enrollment, student_guardian, guardian, student, plan, training_class, "
                + "teacher, unit_modality, organization_modality, email_message cascade");
    }

    /** Turma de Jiu-Jitsu graduável: Ana (Branca, 1 grau), Bruno (Branca, grau máximo), Carla (Azul, 2 graus) e Davi (Roxa, o último nível). */
    private record World(Tenant t, UUID klass, UUID modality, UUID white, UUID blue, UUID purple, UUID teacher, UUID author, UUID ana, UUID bruno, UUID carla,
            UUID davi) {}

    private World world() {
        Tenant t = tenant();
        UUID ana = student(t, "Ana", "ana@aluno.example");
        var enrolled = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), ana, t.unitId(), "ACTIVE", 0, null);
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, enrolled.row());
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ? and modality_id = ?", t.orgId(), modality);
        UUID author = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Coordenadora Sintética', 'ACTIVE')", author, author + "@example.com");
        UUID white = level(t, modality, 0, "Branca"), blue = level(t, modality, 1, "Azul"), purple = level(t, modality, 2, "Roxa");
        UUID teacher = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, status) values (?, ?, 'Professor Sintético', 'professor sintético', 'ACTIVE')",
                teacher, t.orgId());
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id) values (?, ?, ?)", t.orgId(), teacher, modality);
        UUID bruno = inClass(t, enrolled.klass(), modality, "Bruno", "bruno@aluno.example");
        UUID carla = inClass(t, enrolled.klass(), modality, "Carla", "carla@aluno.example");
        UUID davi = inClass(t, enrolled.klass(), modality, "Davi", "davi@aluno.example");
        var w = new World(t, enrolled.klass(), modality, white, blue, purple, teacher, author, ana, bruno, carla, davi);
        previous(w, ana, white, 1, "2025-01-10");
        previous(w, bruno, white, 4, "2025-01-10");
        previous(w, carla, blue, 2, "2025-01-10");
        previous(w, davi, purple, 0, "2025-01-10");
        return w;
    }

    private UUID student(Tenant t, String name, String email) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, email, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, '1990-01-01', ?, '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, t.orgId(), t.unitId(), name, name.toLowerCase(), email);
        return id;
    }

    private UUID inClass(Tenant t, UUID klass, UUID modality, String name, String email) {
        UUID id = student(t, name, email);
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), id, t.unitId(), "ACTIVE", modality, klass, null, null);
        return id;
    }

    private UUID level(Tenant t, UUID modality, int position, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, min_age, max_age, kids) "
                + "values (?, ?, ?, ?, ?, '#112233', 4, 16, null, false)", id, t.orgId(), modality, position, name);
        return id;
    }

    private void previous(World w, UUID student, UUID level, int degree, String date) {
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, "
                + "registered_by_account_id, created_at) values (?, ?, ?, ?, ?, ?, ?::date, false, false, ?, timestamptz '2020-01-01')", UUID.randomUUID(),
                w.t().orgId(), student, w.modality(), level, degree, date, w.author());
    }

    private AccountPrincipal coordinator(World w) {
        return new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.COORDINATOR, Set.of());
    }

    private static Map<String, Object> item(UUID student, UUID level, int degree, String action) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("studentId", student);
        m.put("fromLevelId", level);
        m.put("fromDegree", degree);
        m.put("action", action);
        return m;
    }

    @SafeVarargs
    private static Map<String, Object> body(World w, Map<String, Object>... items) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("classId", w.klass());
        m.put("achievedOn", TODAY);
        m.put("teacherId", w.teacher());
        m.put("items", List.of(items));
        return m;
    }

    /** Ana +1 grau, Carla +1 grau e Bruno (grau máximo) para o próximo nível. */
    private Map<String, Object> usual(World w) {
        return body(w, item(w.ana(), w.white(), 1, "NEXT_DEGREE"), item(w.carla(), w.blue(), 2, "NEXT_DEGREE"), item(w.bruno(), w.white(), 4, "NEXT_LEVEL"));
    }

    private static Map<String, Object> with(Map<String, Object> m, String key, Object value) {
        m.put(key, value);
        return m;
    }

    private MockHttpServletResponse post(Map<String, Object> body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/graduations/batch").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), who)
                .getResponse();
    }

    private MockHttpServletResponse context(UUID klass, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/graduations/batch-context?classId=" + klass), who).getResponse();
    }

    private JsonNode created(Map<String, Object> body, AccountPrincipal who) throws Exception {
        var r = post(body, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return json.readTree(r.getContentAsString());
    }

    private String rejected(Map<String, Object> body, AccountPrincipal who, int status, String field) throws Exception {
        var r = post(body, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        JsonNode first = json.readTree(r.getContentAsString()).get("fields").get(0);
        assertThat(first.get("field").asText()).isEqualTo(field);
        return first.get("message").asText();
    }

    private int rows() {
        return adminJdbc().queryForObject("select count(*) from student_graduation where created_at > timestamptz '2021-01-01'", Integer.class);
    }

    private int audits(World w) {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = 'student.graduation_registered' and organization_id = ?", Integer.class, w.t().orgId());
    }

    private int mails() {
        return adminJdbc().queryForObject("select count(*) from email_message where template = 'GRADUATION'", Integer.class);
    }

    private void nothingWritten(World w) {
        assertThat(rows()).isZero();
        assertThat(audits(w)).isZero();
        assertThat(mails()).isZero();
    }

    private String money() {
        return adminJdbc().queryForObject("select coalesce((select string_agg(e::text, '' order by e.id) from enrollment_modality e), '') || "
                + "coalesce((select string_agg(p::text, '' order by p.id) from plan p), '') || (select count(*) from charge)", String.class);
    }

    @Test
    @DisplayName("CA1, CA9: três alunos de uma vez, cada um com a linha nova, auditoria, selo e aviso no portal, sem mexer em valores")
    void registers() throws Exception {
        var w = world();
        String before = money();
        UUID ana = PortalNoticeFixtures.studentAccount(adminJdbc(), w.ana());
        var ids = created(usual(w), coordinator(w)).get("ids");
        // #1288: cada aluno do lote ganha o aviso dele no portal.
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "GRADUATION")).singleElement().satisfies(n -> {
            assertThat(n.get("account_id")).isEqualTo(ana);
            assertThat(n.get("student_id")).isEqualTo(w.ana());
            assertThat((String) n.get("body")).contains("Branca, 2º grau");
        });
        assertThat(ids).hasSize(3);
        var saved = adminJdbc().queryForList("select s.name || ':' || l.name || ':' || g.degree || ':' || g.achieved_on || ':' || g.notify || ':' || (g.teacher_id = ?) "
                + "|| ':' || (g.registered_by_account_id = ?) from student_graduation g join student s on s.id = g.student_id join graduation_level l on l.id = g.level_id "
                + "where g.created_at > timestamptz '2021-01-01' order by s.name", String.class, w.teacher(), w.author());
        assertThat(saved).containsExactly("Ana:Branca:2:" + TODAY + ":true:true:true", "Bruno:Azul:0:" + TODAY + ":true:true:true",
                "Carla:Azul:3:" + TODAY + ":true:true:true");
        assertThat(audits(w)).isEqualTo(3);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'student.graduation_registered' and entity_type = 'student' and organization_id = '" + w.t().orgId() + "' "
                + "and (after_data ->> 'batch') = 'true'", Integer.class)).isEqualTo(3);
        assertThat(mails()).isZero(); // issue 1289: só no portal
        assertThat(money()).isEqualTo(before);
        var list = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/graduations"), coordinator(w)).getResponse().getContentAsString());
        assertThat(list.get("total").asInt()).isEqualTo(7);
    }

    @Test
    @DisplayName("CA2, CA3: grau máximo com mais um grau e último nível com próximo nível dão 400 no aluno; nenhum aluno é gravado")
    void allOrNothing() throws Exception {
        var w = world();
        var coord = coordinator(w);
        String msg = rejected(body(w, item(w.ana(), w.white(), 1, "NEXT_DEGREE"), item(w.carla(), w.blue(), 2, "NEXT_DEGREE"),
                item(w.bruno(), w.white(), 4, "NEXT_DEGREE")), coord, 400, "items[2]");
        assertThat(msg).startsWith("Bruno");
        rejected(body(w, item(w.ana(), w.white(), 1, "NEXT_DEGREE"), item(w.davi(), w.purple(), 0, "NEXT_LEVEL")), coord, 400, "items[1]");
        rejected(body(w, item(w.ana(), w.white(), 1, "FLY")), coord, 400, "items[0]");
        nothingWritten(w);
        // Davi no último nível ainda pode ganhar grau.
        created(body(w, item(w.davi(), w.purple(), 0, "NEXT_DEGREE")), coord);
        assertThat(rows()).isEqualTo(1);
    }

    @Test
    @DisplayName("CA4: data de amanhã ou anterior à atual de qualquer marcado dá 400 em achievedOn; hoje vale")
    void dates() throws Exception {
        var w = world();
        var coord = coordinator(w);
        rejected(with(usual(w), "achievedOn", "2027-03-10"), coord, 400, "achievedOn");
        rejected(with(usual(w), "achievedOn", "2025-01-09"), coord, 400, "achievedOn");
        nothingWritten(w);
        created(with(usual(w), "achievedOn", "2025-01-10"), coord);
        assertThat(rows()).isEqualTo(3);
    }

    @Test
    @DisplayName("CA5: professor ausente, inativo, de outra modalidade ou de outra organização dá 400 em teacherId")
    void teachers() throws Exception {
        var w = world();
        var other = world();
        var coord = coordinator(w);
        UUID inactive = UUID.randomUUID(), unrelated = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, status) values (?, ?, 'Inativo', 'inativo', 'INACTIVE')", inactive, w.t().orgId());
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id) values (?, ?, ?)", w.t().orgId(), inactive, w.modality());
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, status) values (?, ?, 'Outra', 'outra', 'ACTIVE')", unrelated, w.t().orgId());
        for (UUID bad : new UUID[] {inactive, unrelated, other.teacher(), UUID.randomUUID()}) {
            rejected(with(usual(w), "teacherId", bad), coord, 400, "teacherId");
        }
        rejected(with(usual(w), "teacherId", null), coord, 400, "teacherId");
        nothingWritten(w);
    }

    @Test
    @DisplayName("CA6: aluno de outra turma, sem matrícula ativa, sem graduação anterior ou repetido dá 400 no item; modalidade sem graduação, em classId")
    void eligibility() throws Exception {
        var w = world();
        var coord = coordinator(w);
        UUID elsewhere = student(w.t(), "Eva", "eva@aluno.example");
        UUID otherClass = UUID.randomUUID();
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) "
                + "values (?, ?, ?, 'Outra turma', 'outra turma', ?, ?, 'ACTIVE')", otherClass, w.t().orgId(), w.t().unitId(), w.modality(), w.teacher());
        EnrollmentFixtures.enroll(adminJdbc(), w.t().orgId(), elsewhere, w.t().unitId(), "ACTIVE", w.modality(), otherClass, null, null);
        previous(w, elsewhere, w.white(), 0, "2025-01-10");
        UUID fresh = inClass(w.t(), w.klass(), w.modality(), "Fábio", "fabio@aluno.example");
        UUID gone = inClass(w.t(), w.klass(), w.modality(), "Gil", "gil@aluno.example");
        previous(w, gone, w.white(), 0, "2025-01-10");
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where student_id = ?", gone);
        rejected(body(w, item(elsewhere, w.white(), 0, "NEXT_DEGREE")), coord, 400, "items[0]");
        rejected(body(w, item(fresh, w.white(), 0, "NEXT_DEGREE")), coord, 400, "items[0]");
        rejected(body(w, item(gone, w.white(), 0, "NEXT_DEGREE")), coord, 400, "items[0]");
        rejected(body(w, item(w.ana(), w.white(), 1, "NEXT_DEGREE"), item(w.ana(), w.white(), 1, "NEXT_DEGREE")), coord, 400, "items[1]");
        rejected(body(w), coord, 400, "items");
        var names = json.readTree(context(w.klass(), coord).getContentAsString()).get("students").findValuesAsText("name");
        assertThat(names).containsExactly("Ana", "Bruno", "Carla", "Davi");
        nothingWritten(w);
        adminJdbc().update("update organization_modality set graduation_enabled = false where organization_id = ?", w.t().orgId());
        rejected(usual(w), coord, 400, "classId");
        assertThat(context(w.klass(), coord).getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("CA7: o mesmo lote duas vezes grava uma vez só (409 com o nome); graduação atual diferente da vista dá 409 sem gravar")
    void repeats() throws Exception {
        var w = world();
        var coord = coordinator(w);
        created(usual(w), coord);
        String msg = rejected(usual(w), coord, 409, "items[0]");
        assertThat(msg).startsWith("Ana");
        assertThat(rows()).isEqualTo(3);
        assertThat(audits(w)).isEqualTo(3);
        // Carla mudou depois da tela: o lote inteiro, inclusive o primeiro item, não grava.
        var w2 = world();
        rejected(body(w2, item(w2.ana(), w2.white(), 1, "NEXT_DEGREE"), item(w2.carla(), w2.blue(), 1, "NEXT_DEGREE")), coordinator(w2), 409, "items[1]");
        assertThat(rows()).isEqualTo(3);
    }

    @Test
    @DisplayName("CA8: Administrador só na unidade dele; Professor, Aluno e Responsável 403; anônimo 401; outra organização 404; RLS")
    void reachAndProfiles() throws Exception {
        var w = world();
        var stranger = world();
        var admin = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, Set.of(w.t().unitId()));
        var elsewhere = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        var nowhere = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, Set.of());
        for (var who : new AccountPrincipal[] {elsewhere, nowhere, coordinator(stranger)}) {
            assertThat(context(w.klass(), who).getStatus()).isEqualTo(404);
            assertThat(post(usual(w), who).getStatus()).isEqualTo(404);
        }
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(context(w.klass(), who(w.t(), role)).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(post(usual(w), who(w.t(), role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(context(w.klass(), null).getStatus()).isEqualTo(401);
        assertThat(post(usual(w), null).getStatus()).isEqualTo(401);
        assertThat(context(UUID.randomUUID(), coordinator(w)).getStatus()).isEqualTo(404);
        assertThat(rows()).isZero();
        assertThat(context(w.klass(), admin).getStatus()).isEqualTo(200);
        created(usual(w), admin);
        assertThat(jdbcCount(stranger.t().orgId())).isZero();
        assertThat(jdbcCount(w.t().orgId())).isEqualTo(3);
    }

    @Test
    @DisplayName("CA9: desmarcado, nem selo nem e-mail; sem endereço grava sem e-mail; falha de envio não desfaz o lote")
    void notice() throws Exception {
        var w = world();
        var coord = coordinator(w);
        created(with(usual(w), "notify", false), coord);
        assertThat(mails()).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from student_graduation where created_at > timestamptz '2021-01-01' and not notify", Integer.class))
                .isEqualTo(3);

        adminJdbc().update("update student set email = null where id = ?", w.ana());
        created(body(w, item(w.ana(), w.white(), 2, "NEXT_DEGREE"), item(w.davi(), w.purple(), 0, "NEXT_DEGREE")), coord);
        assertThat(mails()).isZero();

        adminJdbc().execute("alter table email_message add constraint email_message_broken check (false) not valid");
        try {
            created(body(w, item(w.davi(), w.purple(), 1, "NEXT_DEGREE")), coord);
        } finally {
            adminJdbc().execute("alter table email_message drop constraint email_message_broken");
        }
        assertThat(rows()).isEqualTo(6);
    }

    @Test
    @DisplayName("CA2, CA6: contexto traz turma, hoje da unidade, atual, níveis, professores e a chave de aviso")
    void batchContext() throws Exception {
        var w = world();
        var coord = coordinator(w);
        JsonNode body = json.readTree(context(w.klass(), coord).getContentAsString());
        assertThat(body.get("class").get("id").asText()).isEqualTo(w.klass().toString());
        assertThat(body.get("modality").get("id").asText()).isEqualTo(w.modality().toString());
        assertThat(body.get("today").asText()).isEqualTo(TODAY);
        assertThat(body.get("notifyDefault").asBoolean()).isTrue();
        assertThat(body.get("levels").findValuesAsText("name")).containsExactly("Branca", "Azul", "Roxa");
        assertThat(body.get("teachers").findValuesAsText("id")).containsExactly(w.teacher().toString());
        var ana = body.get("students").get(0);
        assertThat(ana.get("name").asText()).isEqualTo("Ana");
        assertThat(ana.get("current").get("levelId").asText()).isEqualTo(w.white().toString());
        assertThat(ana.get("current").get("degree").asInt()).isEqualTo(1);
        assertThat(ana.get("current").get("achievedOn").asText()).isEqualTo("2025-01-10");
        adminJdbc().update("update organization_settings set notify_graduation = false where organization_id = ?", w.t().orgId());
        assertThat(json.readTree(context(w.klass(), coord).getContentAsString()).get("notifyDefault").asBoolean()).isFalse();
        List<Map<String, Object>> many = new ArrayList<>();
        for (int n = 0; n < 201; n++) many.add(item(w.ana(), w.white(), 1, "NEXT_DEGREE"));
        rejected(with(usual(w), "items", many), coord, 400, "items");
    }

    @Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    @Autowired org.springframework.jdbc.core.simple.JdbcClient runtime;

    private int jdbcCount(UUID org) {
        return transactions.provision(org, () -> runtime.sql("select count(*) from student_graduation where created_at > timestamptz '2021-01-01'")
                .query(Integer.class).single());
    }
}
