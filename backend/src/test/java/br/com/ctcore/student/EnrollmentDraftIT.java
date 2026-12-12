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

    private MockHttpServletResponse send(String method, UUID student, String body, AccountPrincipal who) throws Exception {
        String path = "/api/v1/students/" + student + "/enrollment/draft";
        var request = switch (method) {
            case "PUT" -> MockMvcRequestBuilders.put(path).contentType("application/json").content(body);
            case "DELETE" -> MockMvcRequestBuilders.delete(path);
            default -> MockMvcRequestBuilders.get(path);
        };
        return call(request, who).getResponse();
    }

    private JsonNode ok(MockHttpServletResponse r) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private static String draft(String step, String data) {
        return "{\"step\":\"" + step + "\",\"data\":" + data + "}";
    }

    private int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }

    @Test
    @DisplayName("CA16 (servidor): grava, lê na mesma etapa com os mesmos dados, troca de etapa, descarta; lookup traz draftStep")
    void roundTrip() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        UUID s = student(t, t.unitId(), "52998224725");
        assertThat(send("GET", s, null, c).getStatus()).isEqualTo(404);
        var lookup = MockMvcRequestBuilders.get("/api/v1/students/lookup").param("cpf", "52998224725");
        assertThat(json.readTree(call(lookup, c).getResponse().getContentAsString()).get("draftStep").isNull()).isTrue();

        ok(send("PUT", s, draft("MODALITIES", "{\"modalities\":[{\"unitId\":\"u\"}]}"), c));
        ok(send("PUT", s, draft("MODALITIES", "{\"modalities\":[{\"unitId\":\"v\"}]}"), c));
        var read = ok(send("GET", s, null, c));
        assertThat(read.get("step").asText()).isEqualTo("MODALITIES");
        assertThat(read.at("/data/modalities/0/unitId").asText()).isEqualTo("v");
        assertThat(read.get("updatedAt").isNull()).isFalse();
        ok(send("PUT", s, draft("SUMMARY", "{\"units\":{}}"), c));
        assertThat(json.readTree(call(lookup, c).getResponse().getContentAsString()).get("draftStep").asText()).isEqualTo("SUMMARY");
        assertThat(audits(t, "student.enrollment_draft_saved")).as("D2: só a troca de etapa").isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action like 'student.enrollment_draft%' "
                + "and (coalesce(after_data::text, '') like '%modalities%' or coalesce(before_data::text, '') like '%modalities%')", Integer.class, t.orgId())).isZero();

        assertThat(send("DELETE", s, null, c).getStatus()).isEqualTo(204);
        assertThat(send("DELETE", s, null, c).getStatus()).as("idempotente").isEqualTo(204);
        assertThat(audits(t, "student.enrollment_draft_discarded")).isEqualTo(1);
        assertThat(send("GET", s, null, c).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA17: outra organização e Administrador fora do alcance 404, Professor/Aluno/Responsável 403, sem sessão 401, etapa ou conteúdo inválido 400")
    void access() throws Exception {
        var t = tenant();
        var other = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        UUID s = student(t, t.unitId(), null);
        ok(send("PUT", s, draft("STUDENT", "{}"), c));
        assertThat(send("GET", s, null, as(other, Role.COORDINATOR, other.unitId())).getStatus()).isEqualTo(404);
        assertThat(send("PUT", s, draft("STUDENT", "{}"), as(other, Role.ADMINISTRATOR, other.unitId())).getStatus()).isEqualTo(404);
        assertThat(send("DELETE", s, null, as(other, Role.ADMINISTRATOR, other.unitId())).getStatus()).isEqualTo(404);
        UUID farUnit = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", farUnit, t.orgId(), "u" + farUnit.toString().substring(0, 12));
        UUID far = student(t, farUnit, null);
        assertThat(send("PUT", far, draft("STUDENT", "{}"), as(t, Role.ADMINISTRATOR, t.unitId())).getStatus()).isEqualTo(404);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            for (String method : new String[] {"GET", "PUT", "DELETE"}) {
                assertThat(send(method, s, draft("STUDENT", "{}"), as(t, role, t.unitId())).getStatus()).as(role + " " + method).isEqualTo(403);
            }
        }
        assertThat(send("GET", s, null, null).getStatus()).isEqualTo(401);
        assertThat(send("PUT", s, draft("BILLING", "{}"), c).getStatus()).isEqualTo(400);
        assertThat(send("PUT", s, "{\"step\":\"STUDENT\"}", c).getStatus()).isEqualTo(400);
        assertThat(send("PUT", s, draft("STUDENT", "{\"x\":\"" + "a".repeat(EnrollmentDrafts.MAX_BYTES) + "\"}"), c).getStatus()).isEqualTo(400);
        assertThat(ok(send("GET", s, null, as(t, Role.ADMINISTRATOR, t.unitId()))).get("step").asText()).isEqualTo("STUDENT");
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_draft", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA16 (servidor): a conclusão apaga o rascunho na mesma transação; aluno com matrícula ativa recusa o rascunho com 409")
    void conclusionDeletes() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        UUID s = student(t, t.unitId(), null);
        ok(send("PUT", s, draft("SUMMARY", "{}"), c));
        UUID m = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        UUID klass = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), m, EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), null));
        UUID plan = UUID.randomUUID();
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), t.unitId(), m, EnrollmentFixtures.planAgeRange(adminJdbc(), t.orgId(), plan), "P" + plan, "p" + plan);
        String body = "{\"modalities\":[{\"unitId\":\"" + t.unitId() + "\",\"modalityId\":\"" + m + "\",\"primaryClassId\":\"" + klass + "\",\"otherClassIds\":[],"
                + "\"planId\":\"" + plan + "\"}],\"units\":[]}";
        var concluded = call(MockMvcRequestBuilders.post("/api/v1/students/" + s + "/enrollment/conclude").contentType("application/json").content(body), c).getResponse();
        assertThat(concluded.getStatus()).as(concluded.getContentAsString()).isEqualTo(201);
        assertThat(send("GET", s, null, c).getStatus()).isEqualTo(404);
        assertThat(send("PUT", s, draft("MODALITIES", "{}"), c).getStatus()).isEqualTo(409);
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_draft", Integer.class)).isZero();
    }
}
