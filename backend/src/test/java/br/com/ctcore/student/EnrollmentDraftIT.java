package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-24 (#659, CA16 e CA17): rascunho da matrícula no servidor, com banco real. */
class EnrollmentDraftIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "enrollment_draft", "charge", "enrollment_start", "enrollment_modality_class", "enrollment_modality", "enrollment", "student",
                "plan", "training_class", "teacher", "unit_modality", "organization_modality");
        adminJdbc().update("delete from account where email like '%@draft.example'");
    }

    private AccountPrincipal as(Tenant t, Role role, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@draft.example");
        return p;
    }

    private UUID student(Tenant t, UUID unit, String cpf) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, cpf, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Fictício', 'aluno ficticio', ?, ?, '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, t.orgId(), unit,
                LocalDate.of(1990, 1, 1), cpf);
        return id;
    }

    private static final String CPF = "52998224725";

    private MockHttpServletResponse get(String cpf, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/enrollment-drafts").param("cpf", cpf), who).getResponse();
    }

    private MockHttpServletResponse put(String body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/enrollment-drafts").contentType("application/json").content(body), who).getResponse();
    }

    private MockHttpServletResponse delete(String cpf, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.delete("/api/v1/enrollment-drafts").param("cpf", cpf), who).getResponse();
    }

    private JsonNode ok(MockHttpServletResponse r) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private static String draft(String cpf, String step, String data) {
        return "{\"cpf\":\"" + cpf + "\",\"step\":\"" + step + "\",\"data\":" + data + "}";
    }

    private int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }

    private int rows(String table) {
        return adminJdbc().queryForObject("select count(*) from " + table, Integer.class);
    }

    @Test
    @DisplayName("CA1, CA2: CPF sem aluno grava e lê na mesma etapa com os mesmos dados sem criar aluno; descartar é idempotente e não deixa nada")
    void roundTrip() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        int before = rows("student") + rows("enrollment") + rows("charge");
        assertThat(get(CPF, c).getStatus()).isEqualTo(404);

        ok(put(draft("529.982.247-25", "MODALITIES", "{\"modalities\":[{\"unitId\":\"u\"}]}"), c));
        ok(put(draft(CPF, "MODALITIES", "{\"modalities\":[{\"unitId\":\"v\"}]}"), c));
        var read = ok(get(CPF, c));
        assertThat(read.get("step").asText()).isEqualTo("MODALITIES");
        assertThat(read.at("/data/modalities/0/unitId").asText()).isEqualTo("v");
        assertThat(read.get("updatedAt").isNull()).isFalse();
        ok(put(draft(CPF, "SUMMARY", "{\"units\":{}}"), c));
        assertThat(rows("student") + rows("enrollment") + rows("charge")).isEqualTo(before);
        assertThat(audits(t, "student.enrollment_draft_saved")).as("D2: só a troca de etapa").isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action like 'student.enrollment_draft%' "
                + "and (coalesce(after_data::text, '') || coalesce(before_data::text, '') || entity_id::text) ~ 'modalities|52998224725'", Integer.class, t.orgId())).isZero();

        assertThat(delete(CPF, c).getStatus()).isEqualTo(204);
        assertThat(delete(CPF, c).getStatus()).as("idempotente").isEqualTo(204);
        assertThat(audits(t, "student.enrollment_draft_discarded")).isEqualTo(1);
        assertThat(get(CPF, c).getStatus()).isEqualTo(404);
        assertThat(rows("student") + rows("enrollment") + rows("charge")).isEqualTo(before);
    }

    @Test
    @DisplayName("CA8: aluno fora do alcance 404, organização B não alcança o rascunho de A, Professor/Aluno/Responsável 403, sem sessão 401")
    void access() throws Exception {
        var t = tenant();
        var other = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        UUID s = student(t, t.unitId(), CPF);
        ok(put(draft(CPF, "STUDENT", "{}"), c));
        var lookup = call(MockMvcRequestBuilders.get("/api/v1/students/lookup").param("cpf", CPF), c).getResponse();
        assertThat(json.readTree(lookup.getContentAsString()).get("draftStep").asText()).isEqualTo("STUDENT");
        var b = as(other, Role.COORDINATOR, other.unitId());
        assertThat(get(CPF, b).getStatus()).isEqualTo(404);
        assertThat(delete(CPF, b).getStatus()).isEqualTo(204);
        ok(put(draft(CPF, "SUMMARY", "{}"), b));
        assertThat(ok(get(CPF, c)).get("step").asText()).as("cada organização tem o seu").isEqualTo("STUDENT");

        UUID farUnit = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", farUnit, t.orgId(), "u" + farUnit.toString().substring(0, 12));
        student(t, farUnit, "11144477735");
        var admin = as(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(put(draft("11144477735", "STUDENT", "{}"), admin).getStatus()).isEqualTo(404);
        assertThat(get("11144477735", admin).getStatus()).isEqualTo(404);
        assertThat(delete("11144477735", admin).getStatus()).isEqualTo(404);
        assertThat(ok(get(CPF, admin)).get("step").asText()).isEqualTo("STUDENT");

        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var p = as(t, role, t.unitId());
            assertThat(get(CPF, p).getStatus()).as(role + " GET").isEqualTo(403);
            assertThat(put(draft(CPF, "STUDENT", "{}"), p).getStatus()).as(role + " PUT").isEqualTo(403);
            assertThat(delete(CPF, p).getStatus()).as(role + " DELETE").isEqualTo(403);
        }
        assertThat(get(CPF, null).getStatus()).isEqualTo(401);
        assertThat(s).isNotNull();
    }

    @Test
    @DisplayName("CA3: CPF inválido ou ausente, etapa desconhecida, dados ausentes ou acima de 64 KB dão 400 e nada é gravado")
    void invalid() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        assertThat(put(draft("11111111111", "STUDENT", "{}"), c).getStatus()).isEqualTo(400);
        assertThat(put(draft("", "STUDENT", "{}"), c).getStatus()).isEqualTo(400);
        assertThat(get("123", c).getStatus()).isEqualTo(400);
        assertThat(put(draft(CPF, "BILLING", "{}"), c).getStatus()).isEqualTo(400);
        assertThat(put("{\"cpf\":\"" + CPF + "\",\"step\":\"STUDENT\"}", c).getStatus()).isEqualTo(400);
        assertThat(put(draft(CPF, "STUDENT", "{\"x\":\"" + "a".repeat(EnrollmentDrafts.MAX_BYTES) + "\"}"), c).getStatus()).isEqualTo(400);
        assertThat(rows("enrollment_draft")).isZero();
    }

    @Test
    @DisplayName("a conclusão de aluno existente apaga o rascunho na mesma transação; aluno com matrícula ativa recusa o rascunho com 409")
    void conclusionDeletes() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        UUID s = student(t, t.unitId(), CPF);
        ok(put(draft(CPF, "SUMMARY", "{}"), c));
        UUID m = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        UUID klass = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), m, EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), null));
        UUID plan = UUID.randomUUID();
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), t.unitId(), m, EnrollmentFixtures.planAgeRange(adminJdbc(), t.orgId(), plan), "P" + plan, "p" + plan);
        String body = "{\"modalities\":[{\"unitId\":\"" + t.unitId() + "\",\"modalityId\":\"" + m + "\",\"primaryClassId\":\"" + klass + "\",\"otherClassIds\":[],"
                + "\"planId\":\"" + plan + "\"}],\"units\":[]}";
        var concluded = call(MockMvcRequestBuilders.post("/api/v1/students/" + s + "/enrollment/conclude").contentType("application/json").content(body), c).getResponse();
        assertThat(concluded.getStatus()).as(concluded.getContentAsString()).isEqualTo(201);
        assertThat(get(CPF, c).getStatus()).isEqualTo(404);
        assertThat(put(draft(CPF, "MODALITIES", "{}"), c).getStatus()).isEqualTo(409);
        assertThat(rows("enrollment_draft")).isZero();
    }
}
