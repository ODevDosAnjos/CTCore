package br.com.ctcore.graduation;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.student.EnrollmentFixtures;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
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

/** RN-GRA-12: correção de graduação por registro novo; o errado fica marcado, sai da faixa atual e nada é apagado nem avisado. */
@Import(GraduationCorrectionIT.FixedClock.class)
class GraduationCorrectionIT extends OrganizationBase {
    /** 22:00 de 09/03/2027 em São Paulo: em UTC já é dia 10. */
    static final Instant NOW = Instant.parse("2027-03-10T01:00:00Z");
    static final String TODAY = "2027-03-09";

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock graduationCorrectionClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        adminJdbc().execute("truncate student_graduation, graduation_level, enrollment_modality, enrollment, student_guardian, guardian, student, plan, training_class, "
                + "teacher, unit_modality, organization_modality, email_message cascade");
    }

    private record World(Tenant t, UUID modality, UUID white, UUID blue, UUID purple, UUID student, UUID author, UUID wrong) {}

    /** Aluno com origem (azul 1º grau, 2025) e um registro errado (azul 2º grau, 01/03/2027). */
    private World world() {
        Tenant t = tenant();
        UUID student = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, email, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Ana', 'ana', date '1990-01-01', 'ana@aluno.example', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", student, t.orgId(), t.unitId());
        var enrolled = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), "ACTIVE", 0, null);
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, enrolled.row());
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ? and modality_id = ?", t.orgId(), modality);
        UUID author = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Coordenadora Sintética', 'ACTIVE')", author, author + "@example.com");
        UUID white = level(t, modality, 0, "Branca"), blue = level(t, modality, 1, "Azul"), purple = level(t, modality, 2, "Roxa");
        var w = new World(t, modality, white, blue, purple, student, author, null);
        graduation(w, blue, 1, "2025-01-10", true, "2020-01-01");
        UUID wrong = graduation(w, blue, 2, "2027-03-01", false, "2027-03-01");
        return new World(t, modality, white, blue, purple, student, author, wrong);
    }

    private UUID level(Tenant t, UUID modality, int position, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, min_age, max_age, kids) "
                + "values (?, ?, ?, ?, ?, '#112233', 4, 16, null, false)", id, t.orgId(), modality, position, name);
        return id;
    }

    private UUID graduation(World w, UUID level, int degree, String date, boolean origin, String createdAt) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, "
                + "registered_by_account_id, created_at) values (?, ?, ?, ?, ?, ?, ?::date, ?, false, ?, ?::timestamptz)", id, w.t().orgId(), w.student(), w.modality(),
                level, degree, date, origin, w.author(), createdAt + "T00:00:00Z");
        return id;
    }

    private AccountPrincipal coordinator(World w) {
        return new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.COORDINATOR, Set.of());
    }

    private static Map<String, Object> body(UUID level, int degree, String date) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("levelId", level);
        m.put("degree", degree);
        m.put("achievedOn", date);
        m.put("reason", "WRONG_LEVEL_OR_DEGREE");
        return m;
    }

    private static Map<String, Object> with(Map<String, Object> m, String key, Object value) {
        m.put(key, value);
        return m;
    }

    private MockHttpServletResponse post(UUID id, Map<String, Object> body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/graduations/" + id + "/correction").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)), who).getResponse();
    }

    private UUID created(UUID id, Map<String, Object> body, AccountPrincipal who) throws Exception {
        var r = post(id, body, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return UUID.fromString(json.readTree(r.getContentAsString()).get("id").asText());
    }

    private void rejected(World w, Map<String, Object> body, String field) throws Exception {
        var r = post(w.wrong(), body, coordinator(w));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(400);
        assertThat(json.readTree(r.getContentAsString()).get("fields").get(0).get("field").asText()).isEqualTo(field);
    }

    private int rows() {
        return adminJdbc().queryForObject("select count(*) from student_graduation", Integer.class);
    }

    private String money() {
        return adminJdbc().queryForObject("select coalesce((select string_agg(e::text, '' order by e.id) from enrollment_modality e), '') || "
                + "coalesce((select string_agg(p::text, '' order by p.id) from plan p), '') || (select count(*) from charge)", String.class);
    }

    @Test
    @DisplayName("CA3, CA5, CA6: a correção grava o registro novo, marca o errado, audita com motivo, tira o errado da lista e não avisa nem mexe em valores")
    void corrects() throws Exception {
        var w = world();
        var coord = coordinator(w);
        String before = money();
        UUID fixed = created(w.wrong(), with(body(w.blue(), 3, "2027-03-02"), "reason", "WRONG_DATE"), coord);
        var saved = adminJdbc().queryForMap("select corrects_id, corrected, degree, achieved_on::text as on_, origin, notify, correction_reason_code, registered_by_account_id "
                + "from student_graduation where id = ?", fixed);
        assertThat(saved.get("corrects_id")).isEqualTo(w.wrong());
        assertThat(saved.get("corrected")).isEqualTo(false);
        assertThat(saved.get("degree")).isEqualTo(3);
        assertThat(saved.get("on_")).isEqualTo("2027-03-02");
        assertThat(saved.get("origin")).isEqualTo(false);
        assertThat(saved.get("notify")).isEqualTo(false);
        assertThat(saved.get("correction_reason_code")).isEqualTo("WRONG_DATE");
        assertThat(adminJdbc().queryForObject("select corrected from student_graduation where id = ?", Boolean.class, w.wrong())).isTrue();
        var log = adminJdbc().queryForMap("select entity_type, entity_id, reason_code from audit_log where action = 'student.graduation_corrected' and organization_id = ?",
                w.t().orgId());
        assertThat(log.get("entity_type")).isEqualTo("student");
        assertThat(log.get("entity_id")).isEqualTo(w.student().toString());
        assertThat(log.get("reason_code")).isEqualTo("WRONG_DATE");

        var list = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/graduations"), coord).getResponse().getContentAsString()).get("items");
        assertThat(list).hasSize(1);
        assertThat(list.get(0).get("current").get("degree").asInt()).isEqualTo(3);
        assertThat(list.get(0).get("previous").get("degree").asInt()).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where template = 'GRADUATION'", Integer.class)).isZero();
        assertThat(money()).isEqualTo(before);
    }

    @Test
    @DisplayName("CA4: um registro só se corrige uma vez, a correção pode ser corrigida e nada é apagado")
    void onlyOnce() throws Exception {
        var w = world();
        var coord = coordinator(w);
        UUID fixed = created(w.wrong(), body(w.blue(), 3, "2027-03-02"), coord);
        assertThat(post(w.wrong(), body(w.blue(), 4, "2027-03-02"), coord).getStatus()).isEqualTo(409);
        UUID again = created(fixed, body(w.purple(), 0, "2027-03-03"), coord);
        assertThat(rows()).isEqualTo(4);
        assertThat(adminJdbc().queryForList("select id from student_graduation where not corrected and not origin", UUID.class)).containsExactly(again);
        var current = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/graduations"), coord).getResponse().getContentAsString()).get("items").get(0);
        assertThat(current.get("current").get("name").asText()).isEqualTo("Roxa");
        // O banco recusa uma segunda correção do mesmo registro, mesmo sem passar pelo código.
        org.junit.jupiter.api.Assertions.assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () -> adminJdbc().update(
                "insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, registered_by_account_id, "
                        + "corrects_id) values (?, ?, ?, ?, ?, 0, date '2027-03-04', false, false, ?, ?)", UUID.randomUUID(), w.t().orgId(), w.student(), w.modality(),
                w.white(), w.author(), w.wrong()));
    }

    @Test
    @DisplayName("CA7: nível alheio, grau fora do máximo, data futura, motivo inválido e correção sem mudança dão 400; hoje e data anterior à atual valem")
    void validations() throws Exception {
        var w = world();
        var other = world();
        rejected(w, body(other.white(), 0, TODAY), "levelId");
        rejected(w, body(UUID.randomUUID(), 0, TODAY), "levelId");
        rejected(w, body(w.blue(), 5, TODAY), "degree");
        rejected(w, body(w.blue(), -1, TODAY), "degree");
        rejected(w, body(w.blue(), 3, "2027-03-10"), "achievedOn");
        rejected(w, with(body(w.blue(), 3, TODAY), "reason", null), "reason");
        rejected(w, with(body(w.blue(), 3, TODAY), "reason", "HOLIDAY"), "reason");
        rejected(w, with(body(w.blue(), 3, TODAY), "reason", "OTHER"), "reasonText");
        rejected(w, with(with(body(w.blue(), 3, TODAY), "reason", "OTHER"), "reasonText", "ab"), "reasonText");
        rejected(w, body(w.blue(), 2, "2027-03-01"), "levelId");
        assertThat(rows()).isEqualTo(4);
        created(w.wrong(), with(with(body(w.blue(), 2, "2027-03-09"), "reason", "OTHER"), "reasonText", "Data lançada errada"), coordinator(w));
        // Data anterior à graduação anterior (D5): vale, porque a correção repara história.
        var old = world();
        created(old.wrong(), body(old.white(), 0, "2020-01-01"), coordinator(old));
        assertThat(adminJdbc().queryForObject("select correction_reason_text from student_graduation where corrects_id = ?", String.class, w.wrong()))
                .isEqualTo("Data lançada errada");
    }

    @Test
    @DisplayName("CA7: modalidade com graduação desligada ou matrícula encerrada dão 400")
    void eligibility() throws Exception {
        var w = world();
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where student_id = ?", w.student());
        rejected(w, body(w.blue(), 3, TODAY), "levelId");
        adminJdbc().update("update enrollment_modality set status = 'ACTIVE', ended_at = null where student_id = ?", w.student());
        adminJdbc().update("update organization_modality set graduation_enabled = false where organization_id = ?", w.t().orgId());
        rejected(w, body(w.blue(), 3, TODAY), "levelId");
        assertThat(rows()).isEqualTo(2);
    }

    @Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    @Autowired org.springframework.jdbc.core.simple.JdbcClient runtime;

    @Test
    @DisplayName("CA8: Administrador só na unidade dele; Professor, Aluno e Responsável 403; anônimo 401; outra organização e registro inexistente 404, no código e na RLS")
    void reachAndProfiles() throws Exception {
        var w = world();
        var stranger = world();
        var admin = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, Set.of(w.t().unitId()));
        var elsewhere = new AccountPrincipal(w.author(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        for (var who : new AccountPrincipal[] {elsewhere, coordinator(stranger)}) {
            assertThat(post(w.wrong(), body(w.blue(), 3, TODAY), who).getStatus()).isEqualTo(404);
        }
        assertThat(post(UUID.randomUUID(), body(w.blue(), 3, TODAY), coordinator(w)).getStatus()).isEqualTo(404);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(post(w.wrong(), body(w.blue(), 3, TODAY), who(w.t(), role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(post(w.wrong(), body(w.blue(), 3, TODAY), null).getStatus()).isEqualTo(401);
        assertThat(rows()).isEqualTo(4);
        created(w.wrong(), body(w.blue(), 3, TODAY), admin);
        int mine = transactions.provision(w.t().orgId(), () -> runtime.sql("select count(*) from student_graduation").query(Integer.class).single());
        int theirs = transactions.provision(stranger.t().orgId(), () -> runtime.sql("select count(*) from student_graduation").query(Integer.class).single());
        assertThat(mine).isEqualTo(3);
        assertThat(theirs).isEqualTo(2);
    }
}
