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
import java.util.LinkedHashMap;
import java.util.Map;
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

/** RF-GRA-02: registro, validações, próximo passo, professores, perfis, isolamento, auditoria e aviso, com banco real e relógio fixo. */
@Import(GraduationRegistrationIT.FixedClock.class)
class GraduationRegistrationIT extends OrganizationBase {
    /** 22:00 de 09/03/2027 em São Paulo: em UTC já é dia 10. */
    static final Instant NOW = Instant.parse("2027-03-10T01:00:00Z");
    static final String TODAY = "2027-03-09";

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock graduationClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        adminJdbc().execute("truncate student_graduation, graduation_level, enrollment_modality, enrollment, student_guardian, guardian, student, plan, training_class, "
                + "teacher, unit_modality, organization_modality, email_message cascade");
    }

    /** Organização com Jiu-Jitsu graduável (Branca, Azul, Roxa, 4 graus), um aluno adulto matriculado e um professor da modalidade. */
    private record World(Tenant t, UUID modality, UUID white, UUID blue, UUID purple, UUID teacher, UUID student, UUID author) {}

    private World world() {
        Tenant t = tenant();
        UUID student = student(t, "Ana", "1990-01-01", "ana@aluno.example");
        var enrolled = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), "ACTIVE", 0, null);
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, enrolled.row());
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ? and modality_id = ?", t.orgId(), modality);
        UUID author = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Coordenadora Sintética', 'ACTIVE')", author, author + "@example.com");
        return new World(t, modality, level(t, modality, 0, "Branca"), level(t, modality, 1, "Azul"), level(t, modality, 2, "Roxa"),
                teacher(t, modality, "Professor Sintético", "ACTIVE"), student, author);
    }

    private UUID student(Tenant t, String name, String birth, String email) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, email, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, ?::date, ?, '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, t.orgId(), t.unitId(), name, name.toLowerCase(), birth, email);
        return id;
    }

    private UUID level(Tenant t, UUID modality, int position, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, min_age, max_age, kids) "
                + "values (?, ?, ?, ?, ?, '#112233', 4, 16, null, false)", id, t.orgId(), modality, position, name);
        return id;
    }

    private UUID teacher(Tenant t, UUID modality, String name, String status) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, status) values (?, ?, ?, ?, ?)", id, t.orgId(), name, name.toLowerCase(), status);
        if (modality != null) adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id) values (?, ?, ?)", t.orgId(), id, modality);
        return id;
    }

    private void previous(World w, UUID level, int degree, String date, boolean origin) {
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, "
                + "registered_by_account_id, created_at) values (?, ?, ?, ?, ?, ?, ?::date, ?, false, ?, timestamptz '2020-01-01')", UUID.randomUUID(), w.t().orgId(),
                w.student(), w.modality(), level, degree, date, origin, w.author());
    }

    private AccountPrincipal coordinator(World w) {
        return new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.COORDINATOR, java.util.Set.of());
    }

    private static Map<String, Object> body(World w, UUID level, int degree) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("studentId", w.student());
        m.put("modalityId", w.modality());
        m.put("levelId", level);
        m.put("degree", degree);
        m.put("achievedOn", TODAY);
        m.put("teacherId", w.teacher());
        return m;
    }

    private static Map<String, Object> with(Map<String, Object> m, String key, Object value) {
        m.put(key, value);
        return m;
    }

    private MockHttpServletResponse post(Map<String, Object> body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/graduations").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), who)
                .getResponse();
    }

    private MockHttpServletResponse context(UUID student, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/graduations/context?studentId=" + student), who).getResponse();
    }

    private void created(Map<String, Object> body, AccountPrincipal who) throws Exception {
        var r = post(body, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
    }

    private void rejected(Map<String, Object> body, AccountPrincipal who, String field) throws Exception {
        var r = post(body, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(400);
        assertThat(json.readTree(r.getContentAsString()).get("fields").get(0).get("field").asText()).isEqualTo(field);
    }

    private int rows(World w) {
        return adminJdbc().queryForObject("select count(*) from student_graduation where student_id = ? and not origin and created_at > timestamptz '2021-01-01'",
                Integer.class, w.student());
    }

    private String money() {
        return adminJdbc().queryForObject("select coalesce((select string_agg(e::text, '' order by e.id) from enrollment_modality e), '') || "
                + "coalesce((select string_agg(p::text, '' order by p.id) from plan p), '') || (select count(*) from charge)", String.class);
    }

    @Test
    @DisplayName("CA1: grau seguinte grava sem motivo, aparece na lista com anterior e quem registrou, audita e não mexe em valores")
    void registers() throws Exception {
        var w = world();
        previous(w, w.blue(), 1, "2025-01-10", true);
        String before = money();
        var coord = coordinator(w);
        created(with(with(body(w, w.blue(), 2), "note", "  Boa evolução  "), "reason", "OTHER"), coord); // motivo ignorado no próximo passo
        var list = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/graduations"), coord).getResponse().getContentAsString());
        var item = list.get("items").get(0);
        assertThat(item.get("previous").get("degree").asInt()).isEqualTo(1);
        assertThat(item.get("current").get("degree").asInt()).isEqualTo(2);
        assertThat(item.get("achievedOn").asText()).isEqualTo(TODAY);
        assertThat(item.get("registeredBy").asText()).isEqualTo("Coordenadora Sintética");
        var saved = adminJdbc().queryForMap("select note, teacher_id, skip_reason_code, notify from student_graduation where not origin");
        assertThat(saved.get("note")).isEqualTo("Boa evolução");
        assertThat(saved.get("teacher_id")).isEqualTo(w.teacher());
        assertThat(saved.get("skip_reason_code")).isNull();
        assertThat(saved.get("notify")).isEqualTo(true);
        var log = adminJdbc().queryForMap("select entity_type, entity_id, reason_code from audit_log where action = 'student.graduation_registered' "
                + "and organization_id = ?", w.t().orgId());
        assertThat(log.get("entity_type")).isEqualTo("student");
        assertThat(log.get("entity_id")).isEqualTo(w.student().toString());
        assertThat(money()).isEqualTo(before);
    }

    @Test
    @DisplayName("CA2, CA4: data futura ou anterior à atual, mesmo grau e grau menor são recusados; o segundo envio não duplica; origem sem data não limita")
    void datesAndRepeats() throws Exception {
        var w = world();
        var coord = coordinator(w);
        previous(w, w.blue(), 1, "2027-03-01", false);
        int start = rows(w);
        rejected(with(body(w, w.blue(), 2), "achievedOn", "2027-03-10"), coord, "achievedOn");
        rejected(with(body(w, w.blue(), 2), "achievedOn", "2027-02-28"), coord, "achievedOn");
        rejected(body(w, w.blue(), 1), coord, "degree");
        rejected(body(w, w.blue(), 0), coord, "degree");
        rejected(body(w, w.blue(), 5), coord, "degree");
        created(body(w, w.blue(), 2), coord);
        rejected(body(w, w.blue(), 2), coord, "degree");
        assertThat(rows(w)).isEqualTo(start + 1);

        var fresh = world();
        previous(fresh, fresh.blue(), 1, null, true);
        created(with(body(fresh, fresh.blue(), 2), "achievedOn", "2001-01-01"), coordinator(fresh));
    }

    @Test
    @DisplayName("CA3, CA5: primeira graduação e nível seguinte no grau máximo sem motivo; pular ou voltar pede motivo; idade fora da faixa grava")
    void steps() throws Exception {
        var w = world();
        var coord = coordinator(w);
        created(with(body(w, w.white(), 3), "achievedOn", "2027-01-01"), coord); // primeira: sem motivo
        rejected(with(body(w, w.blue(), 0), "achievedOn", "2027-01-02"), coord, "reason"); // ainda não está no grau máximo
        rejected(with(body(w, w.white(), 5), "achievedOn", "2027-01-02"), coord, "degree");
        created(with(body(w, w.white(), 4), "achievedOn", "2027-01-02"), coord);
        rejected(with(body(w, w.blue(), 1), "achievedOn", "2027-01-03"), coord, "reason");
        rejected(with(body(w, w.purple(), 0), "achievedOn", "2027-01-03"), coord, "reason");
        created(with(body(w, w.blue(), 0), "achievedOn", "2027-01-03"), coord);
        rejected(with(body(w, w.white(), 4), "achievedOn", "2027-01-04"), coord, "reason"); // voltar de nível
        rejected(with(with(body(w, w.purple(), 0), "achievedOn", "2027-01-04"), "reason", "HOLIDAY"), coord, "reason");
        rejected(with(with(body(w, w.purple(), 0), "achievedOn", "2027-01-04"), "reason", "OTHER"), coord, "reasonText");
        created(with(with(with(body(w, w.purple(), 0), "achievedOn", "2027-01-04"), "reason", "OTHER"), "reasonText", "Veio de outra equipe"), coord);
        created(with(with(body(w, w.white(), 0), "achievedOn", "2027-01-05"), "reason", "PREVIOUS_EXPERIENCE"), coord);
        assertThat(adminJdbc().queryForList("select coalesce(skip_reason_code, '-') || ':' || coalesce(skip_reason_text, '-') from student_graduation "
                + "where student_id = ? order by achieved_on", String.class, w.student()))
                .containsExactly("-:-", "-:-", "-:-", "OTHER:Veio de outra equipe", "PREVIOUS_EXPERIENCE:-");

        UUID child = student(w.t(), "Criança", "2017-01-01", null);
        EnrollmentFixtures.enroll(adminJdbc(), w.t().orgId(), child, w.t().unitId(), "ACTIVE", 0, null);
        created(with(body(w, w.white(), 0), "studentId", child), coord);
    }

    @Test
    @DisplayName("CA6: só professores ativos da modalidade; os demais e o de outra organização dão 400")
    void teachers() throws Exception {
        var w = world();
        var other = world();
        var coord = coordinator(w);
        UUID inactive = teacher(w.t(), w.modality(), "Inativo", "INACTIVE");
        UUID unrelated = teacher(w.t(), null, "Outra Modalidade", "ACTIVE");
        var modality = json.readTree(context(w.student(), coord).getContentAsString()).get("modalities").get(0);
        assertThat(modality.get("teachers").findValuesAsText("id")).containsExactly(w.teacher().toString());
        for (UUID bad : new UUID[] {inactive, unrelated, other.teacher(), UUID.randomUUID()}) {
            rejected(with(body(w, w.white(), 0), "teacherId", bad), coord, "teacherId");
        }
        rejected(with(body(w, w.white(), 0), "teacherId", null), coord, "teacherId");
        assertThat(rows(w)).isZero();
    }

    @Test
    @DisplayName("CA5, CA7: contexto traz hoje da unidade, atual, níveis e a chave; modalidade encerrada ou sem graduação fica fora; nível alheio 400")
    void contextAndEligibility() throws Exception {
        var w = world();
        var coord = coordinator(w);
        previous(w, w.blue(), 1, "2025-01-10", true);
        JsonNode body = json.readTree(context(w.student(), coord).getContentAsString());
        assertThat(body.get("name").asText()).isEqualTo("Ana");
        assertThat(body.get("birthDate").asText()).isEqualTo("1990-01-01");
        assertThat(body.get("notifyDefault").asBoolean()).isTrue();
        var modality = body.get("modalities").get(0);
        assertThat(modality.get("today").asText()).isEqualTo(TODAY);
        assertThat(modality.get("current").get("levelId").asText()).isEqualTo(w.blue().toString());
        assertThat(modality.get("current").get("degree").asInt()).isEqualTo(1);
        assertThat(modality.get("levels").findValuesAsText("name")).containsExactly("Branca", "Azul", "Roxa");
        assertThat(modality.get("levels").get(0).get("maxDegree").asInt()).isEqualTo(4);
        assertThat(modality.get("levels").get(0).get("minAge").asInt()).isEqualTo(16);
        adminJdbc().update("update organization_settings set notify_graduation = false where organization_id = ?", w.t().orgId());
        assertThat(json.readTree(context(w.student(), coord).getContentAsString()).get("notifyDefault").asBoolean()).isFalse();

        rejected(with(body(w, w.blue(), 2), "levelId", world().white()), coord, "levelId");
        rejected(with(body(w, w.blue(), 2), "modalityId", UUID.randomUUID()), coord, "modalityId");
        rejected(with(body(w, w.blue(), 2), "note", "x".repeat(501)), coord, "note");
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where student_id = ?", w.student());
        assertThat(json.readTree(context(w.student(), coord).getContentAsString()).get("modalities")).isEmpty();
        rejected(body(w, w.blue(), 2), coord, "modalityId");
        adminJdbc().update("update enrollment_modality set status = 'ACTIVE', ended_at = null where student_id = ?", w.student());
        adminJdbc().update("update organization_modality set graduation_enabled = false where organization_id = ?", w.t().orgId());
        assertThat(json.readTree(context(w.student(), coord).getContentAsString()).get("modalities")).isEmpty();
        rejected(body(w, w.blue(), 2), coord, "modalityId");
        assertThat(rows(w)).isZero();
    }

    @Test
    @DisplayName("CA8: Administrador só na unidade dele; Professor, Aluno e Responsável 403; anônimo 401; outra organização 404, no código e na RLS")
    void reachAndProfiles() throws Exception {
        var w = world();
        var stranger = world();
        var admin = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, java.util.Set.of(w.t().unitId()));
        var elsewhere = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, java.util.Set.of(UUID.randomUUID()));
        var nowhere = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        for (var who : new AccountPrincipal[] {elsewhere, nowhere, coordinator(stranger)}) {
            assertThat(context(w.student(), who).getStatus()).isEqualTo(404);
            assertThat(post(body(w, w.white(), 0), who).getStatus()).isEqualTo(404);
        }
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(context(w.student(), who(w.t(), role)).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(post(body(w, w.white(), 0), who(w.t(), role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(context(w.student(), null).getStatus()).isEqualTo(401);
        assertThat(post(body(w, w.white(), 0), null).getStatus()).isEqualTo(401);
        assertThat(rows(w)).isZero();
        assertThat(context(w.student(), admin).getStatus()).isEqualTo(200);
        created(body(w, w.white(), 0), admin);
        // RLS: na organização de fora, o registro nem é visível ao papel de execução.
        assertThat(jdbcCount(stranger.t().orgId())).isZero();
        assertThat(jdbcCount(w.t().orgId())).isEqualTo(1);
    }

    private java.util.List<String> mails() {
        return adminJdbc().queryForList("select to_email from email_message where template = 'GRADUATION' order by to_email", String.class);
    }


    @Test
    @DisplayName("CA9: marcado, um e-mail ao adulto ou ao responsável financeiro do menor; sem endereço ou desmarcado, nenhum; falha não desfaz")
    void notice() throws Exception {
        var w = world();
        var coord = coordinator(w);
        created(with(body(w, w.white(), 0), "achievedOn", "2027-01-01"), coord);
        assertThat(mails()).containsExactly("ana@aluno.example");
        var mail = adminJdbc().queryForMap("select organization_id, subject from email_message where template = 'GRADUATION'");
        assertThat(mail.get("organization_id")).isEqualTo(w.t().orgId());
        assertThat(mail.get("subject")).isEqualTo("Nova graduação");

        created(with(with(body(w, w.white(), 1), "achievedOn", "2027-01-02"), "notify", false), coord);
        assertThat(mails()).hasSize(1);
        assertThat(adminJdbc().queryForObject("select count(*) from student_graduation where not notify", Integer.class)).isEqualTo(1);

        UUID minor = student(w.t(), "Criança", "2017-01-01", "crianca@aluno.example");
        EnrollmentFixtures.enroll(adminJdbc(), w.t().orgId(), minor, w.t().unitId(), "ACTIVE", 0, null);
        UUID account = UUID.randomUUID(), guardian = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, 'mae@responsavel.example', 'Mãe', 'ACTIVE')", account);
        adminJdbc().update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Mãe', '52998224725', '11900000000')", guardian, w.t().orgId(), account);
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, true)", w.t().orgId(), minor, guardian);
        created(with(body(w, w.white(), 0), "studentId", minor), coord);
        assertThat(mails()).containsExactly("ana@aluno.example", "mae@responsavel.example");

        adminJdbc().update("update student set email = null where id = ?", w.student());
        created(with(body(w, w.white(), 2), "achievedOn", "2027-01-03"), coord);
        assertThat(mails()).hasSize(2);

        adminJdbc().update("update student set email = 'ana@aluno.example' where id = ?", w.student());
        adminJdbc().execute("alter table email_message add constraint email_message_broken check (false) not valid");
        try {
            created(with(body(w, w.white(), 3), "achievedOn", "2027-01-04"), coord);
        } finally {
            adminJdbc().execute("alter table email_message drop constraint email_message_broken");
        }
        assertThat(rows(w)).isEqualTo(4);
    }

    @Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    @Autowired org.springframework.jdbc.core.simple.JdbcClient runtime;

    private int jdbcCount(UUID org) {
        return transactions.provision(org, () -> runtime.sql("select count(*) from student_graduation").query(Integer.class).single());
    }

    @Test
    @DisplayName("#1288: com \"Avisar\" marcado a graduação entra no portal de quem acompanha o aluno, sem o nome dele; desmarcado, não")
    void portalNotice() throws Exception {
        var w = world();
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), w.student());
        var coord = coordinator(w);
        created(with(with(body(w, w.white(), 0), "achievedOn", "2027-01-01"), "notify", false), coord);
        assertThat(PortalNoticeFixtures.count(adminJdbc())).isZero();

        created(with(body(w, w.white(), 1), "achievedOn", "2027-01-02"), coord);

        String modality = adminJdbc().queryForObject("select name from modality where id = ?", String.class, w.modality());
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "GRADUATION")).singleElement().satisfies(n -> {
            assertThat(n.get("account_id")).isEqualTo(account);
            assertThat(n.get("modality_id")).isEqualTo(w.modality());
            assertThat(n.get("title")).isEqualTo("Nova graduação");
            assertThat(n.get("body")).isEqualTo("A graduação em " + modality + " foi registrada: Branca, 1º grau, em 02/01/2027.");
        });
    }
}
