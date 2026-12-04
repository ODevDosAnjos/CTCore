package br.com.ctcore.benefit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-BEN-03 / RN-BEN-03 (#654): editar tipo, valor, validade e motivo de um benefício, com banco real e relógio fixo (10/03/2027 em Brasília). */
class BenefitEditIT extends OrganizationBase {
    private static final String TODAY = "2027-03-10";

    @Autowired ObjectMapper json;
    @MockitoSpyBean Clock clock;

    @BeforeEach
    void setUp() {
        clean();
        doReturn(Instant.parse(TODAY + "T15:00:00Z")).when(clock).instant();
    }

    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "benefit", "enrollment_modality", "enrollment", "student", "plan", "training_class", "teacher", "unit_modality",
                "organization_modality");
        adminJdbc().update("delete from account where email like 'edit-%@example.com'");
    }

    private record Fx(UUID student, UUID row) {}

    private AccountPrincipal account(Tenant t, Role role) {
        AccountPrincipal p = who(t, role);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Gestora Sintética', 'ACTIVE')", p.accountId(), "edit-" + p.accountId() + "@example.com");
        return p;
    }

    private UUID unit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, t.orgId(), name, "u" + id.toString().substring(0, 12));
        return id;
    }

    private Fx enrolled(Tenant t, UUID unit, String name) {
        UUID modality = adminJdbc().queryForList("select id from modality order by name", UUID.class).get(0);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true) on conflict do nothing", t.orgId(), modality);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true) on conflict do nothing", t.orgId(), unit, modality);
        UUID teacher = UUID.randomUUID(), klass = UUID.randomUUID(), plan = UUID.randomUUID(), student = UUID.randomUUID(), enrollment = UUID.randomUUID(), row = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key) values (?, ?, 'Professor', 'professor')", teacher, t.orgId());
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')",
                klass, t.orgId(), unit, "T" + klass, "t" + klass, modality, teacher);
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 15000, 'ACTIVE')",
                plan, t.orgId(), unit, modality, br.com.ctcore.student.EnrollmentFixtures.planAgeRange(adminJdbc(), t.orgId(), plan), "P" + plan, "p" + plan);
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, date '1990-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", student, t.orgId(), unit, name, Modalities.normalize(name));
        adminJdbc().update("insert into enrollment (id, organization_id, student_id, enrolled_at) values (?, ?, ?, now())", enrollment, t.orgId(), student);
        adminJdbc().update("insert into enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, "
                + "status, started_at) values (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', now())", row, t.orgId(), enrollment, student, unit, modality, klass, plan);
        return new Fx(student, row);
    }

    private UUID grant(Fx fx, AccountPrincipal c) throws Exception {
        var m = Map.of("studentId", fx.student(), "modalityRowId", fx.row(), "type", "PERCENT", "value", 30, "reason", "FAMILY");
        var r = call(MockMvcRequestBuilders.post("/api/v1/benefits").contentType("application/json").content(json.writeValueAsString(m)), c).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return UUID.fromString(json.readTree(r.getContentAsString()).get("id").asText());
    }

    private static Map<String, Object> body(String type, Object value, String validUntil, String reason) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        m.put("value", value);
        m.put("validUntil", validUntil);
        m.put("reason", reason);
        return m;
    }

    private MockHttpServletResponse put(UUID id, Object body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/benefits/" + id).contentType("application/json").content(json.writeValueAsString(body)), who).getResponse();
    }

    private String row(UUID id) {
        return adminJdbc().queryForObject("select concat_ws('|', type, value, coalesce(valid_until::text, '-'), reason_code, status) from benefit where id = ?",
                String.class, id);
    }

    private int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }

    @Test
    @DisplayName("CA5: bolsa 30% FAMILY vira desconto de R$ 50 até o mês seguinte com PROMOTION; mesmo id e modalidade; benefit.updated com antes e depois")
    void edits() throws Exception {
        var t = tenant();
        var fx = enrolled(t, t.unitId(), "Ana");
        var c = account(t, Role.COORDINATOR);
        UUID id = grant(fx, c);
        var r = put(id, body("AMOUNT", 5000, "2027-04-30", "PROMOTION"), c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        JsonNode out = json.readTree(r.getContentAsString());
        assertThat(out.get("id").asText()).isEqualTo(id.toString());
        assertThat(out.get("modalityRowId").asText()).isEqualTo(fx.row().toString());
        assertThat(out.get("type").asText()).isEqualTo("AMOUNT");
        assertThat(out.get("value").asLong()).isEqualTo(5000);
        assertThat(out.get("validUntil").asText()).isEqualTo("2027-04-30");
        assertThat(out.get("reason").asText()).isEqualTo("PROMOTION");
        assertThat(out.get("monthlyValueCents").asLong()).isEqualTo(10000);
        assertThat(row(id)).isEqualTo("AMOUNT|5000|2027-04-30|PROMOTION|ACTIVE");
        assertThat(adminJdbc().queryForObject("select count(*) from benefit", Integer.class)).isEqualTo(1);
        var audit = adminJdbc().queryForMap("select before_data::text as b, after_data::text as a, unit_id, actor_id from audit_log where action = 'benefit.updated' and entity_id = ?",
                id.toString());
        assertThat((String) audit.get("b")).contains("\"type\": \"PERCENT\"", "\"value\": 30", "\"reasonCode\": \"FAMILY\"");
        assertThat((String) audit.get("a")).contains("\"type\": \"AMOUNT\"", "\"value\": 5000", "\"reasonCode\": \"PROMOTION\"", "\"validUntil\": \"2027-04-30\"");
        assertThat(audit.get("unit_id")).isEqualTo(t.unitId());
        assertThat(audit.get("actor_id")).isEqualTo(c.accountId());
    }

    @Test
    @DisplayName("CA2: na edição, desconto de R$ 150,01 dá 400 em value; R$ 150,00 vale; bolsa 0 e 101 dão 400; 100 vale com mensalidade 0")
    void limits() throws Exception {
        var t = tenant();
        var c = account(t, Role.COORDINATOR);
        UUID id = grant(enrolled(t, t.unitId(), "Ana"), c);
        for (Object[] bad : new Object[][] {{"AMOUNT", 15001}, {"PERCENT", 0}, {"PERCENT", 101}}) {
            var r = put(id, body((String) bad[0], bad[1], null, "FAMILY"), c);
            assertThat(r.getStatus()).as(bad[0] + " " + bad[1]).isEqualTo(400);
            assertThat(r.getContentAsString()).contains("value");
        }
        assertThat(row(id)).isEqualTo("PERCENT|30|-|FAMILY|ACTIVE");
        assertThat(put(id, body("AMOUNT", 15000, null, "FAMILY"), c).getStatus()).isEqualTo(200);
        var r = put(id, body("PERCENT", 100, null, "FAMILY"), c);
        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(json.readTree(r.getContentAsString()).get("monthlyValueCents").asLong()).isZero();
    }

    @Test
    @DisplayName("CA6: encerrado dá 409 e nada muda; vencido editado com validade de hoje volta a ativo; validade passada, motivo fora da lista e Outro curto dão 400")
    void statesAndValidation() throws Exception {
        var t = tenant();
        var c = account(t, Role.COORDINATOR);
        UUID ended = grant(enrolled(t, t.unitId(), "Ana"), c);
        adminJdbc().update("update benefit set status = 'ENDED', ended_at = now(), end_reason_code = 'OTHER', end_reason = 'Fim' where id = ?", ended);
        String before = row(ended);
        assertThat(put(ended, body("PERCENT", 40, null, "FAMILY"), c).getStatus()).isEqualTo(409);
        assertThat(row(ended)).isEqualTo(before);

        UUID expired = grant(enrolled(t, t.unitId(), "Bia"), c);
        adminJdbc().update("update benefit set valid_until = date '2020-01-31' where id = ?", expired);
        var r = put(expired, body("PERCENT", 30, "2027-03-09", "FAMILY"), c);
        assertThat(r.getStatus()).isEqualTo(400);
        assertThat(r.getContentAsString()).contains("validUntil");
        var unknown = put(expired, body("PERCENT", 30, TODAY, "INVENTADO"), c);
        assertThat(unknown.getStatus()).isEqualTo(400);
        var shortOther = body("PERCENT", 30, TODAY, "OTHER");
        shortOther.put("reasonText", "ab");
        assertThat(put(expired, shortOther, c).getStatus()).isEqualTo(400);
        assertThat(row(expired)).isEqualTo("PERCENT|30|2020-01-31|FAMILY|ACTIVE");
        r = put(expired, body("PERCENT", 30, TODAY, "FAMILY"), c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(json.readTree(r.getContentAsString()).get("status").asText()).isEqualTo("ACTIVE");
        assertThat(audits(t, "benefit.updated")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA7: Professor 403; Administrador fora do alcance 403; outra organização ou inexistente 404; nada muda")
    void access() throws Exception {
        var t = tenant();
        UUID other = unit(t, "Zona Sul");
        var c = account(t, Role.COORDINATOR);
        UUID foreign = grant(enrolled(t, other, "Alheia"), c);
        UUID mine = grant(enrolled(t, t.unitId(), "Minha"), c);
        var change = body("PERCENT", 40, null, "FAMILY");
        assertThat(put(mine, change, who(t, Role.TEACHER)).getStatus()).isEqualTo(403);
        var admin = account(t, Role.ADMINISTRATOR);
        assertThat(put(foreign, change, admin).getStatus()).isEqualTo(403);
        var otherOrg = tenant();
        assertThat(put(mine, change, account(otherOrg, Role.COORDINATOR)).getStatus()).isEqualTo(404);
        assertThat(put(UUID.randomUUID(), change, c).getStatus()).isEqualTo(404);
        assertThat(row(mine)).isEqualTo("PERCENT|30|-|FAMILY|ACTIVE");
        assertThat(row(foreign)).isEqualTo("PERCENT|30|-|FAMILY|ACTIVE");
        assertThat(audits(t, "benefit.updated")).isZero();
        assertThat(put(mine, change, admin).getStatus()).as("Administrador da unidade").isEqualTo(200);
    }
}
