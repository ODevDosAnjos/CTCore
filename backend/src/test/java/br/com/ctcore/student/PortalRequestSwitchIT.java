package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-16a: chaves dos pedidos pelo portal da academia; o encerramento não tem chave e os pedidos já abertos seguem o caminho normal. */
class PortalRequestSwitchIT extends PortalRequestBase {
    private static final String[] COLUMNS = {"portal_class_change_enabled", "portal_new_modality_enabled", "portal_plan_change_enabled"};

    private void off(Tenant t, UUID unit, String... columns) {
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), unit);
        for (String column : columns) adminJdbc().update("update unit_settings set " + column + " = false where unit_id = ?", unit);
    }

    private UUID offered(Tenant t, int kind, UUID... units) {
        UUID modality = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), kind);
        for (UUID unit : units) {
            adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true) on conflict do nothing",
                    t.orgId(), unit, modality);
        }
        return modality;
    }

    private static String newModality(UUID unit, UUID modality) {
        return "{\"kind\":\"NEW_MODALITY\",\"targetUnitId\":\"" + unit + "\",\"targetModalityId\":\"" + modality + "\"}";
    }

    private static void disabled(MockHttpServletResponse r) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(409);
        assertThat(r.getContentAsString()).contains("PORTAL_REQUEST_DISABLED");
    }

    private static JsonNode unit(JsonNode options, UUID id) {
        for (JsonNode u : options.get("units")) if (u.get("unitId").asText().equals(id.toString())) return u;
        throw new AssertionError("unidade ausente em units: " + id);
    }

    @Test
    @DisplayName("CA2 / CA3 / CA6: chave desligada recusa o tipo (409, nada gravado nem auditado) e religada aceita; options traz contato e chaves; encerramento passa")
    void switchesPerUnit() throws Exception {
        Tenant t = tenant();
        adminJdbc().update("update unit set phone = '2133334444', email = 'contato@unidade.example' where id = ?", t.unitId());
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        Setup here = setup(t, s, 0);
        Setup there = setup(t, s, 1);
        UUID modality = offered(t, 2, t.unitId());
        accepted(t, s, acc);
        var who = portal(t, acc, Role.STUDENT);
        off(t, t.unitId(), COLUMNS);

        disabled(request(who, s, classChange(here)));
        disabled(request(who, s, planChange(here)));
        disabled(request(who, s, newModality(t.unitId(), modality)));
        assertThat(requests("true")).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'portal_request.created'", Integer.class, t.orgId())).isZero();

        var options = body(get(who, "/students/" + s + "/request-options"));
        JsonNode a = unit(options, t.unitId());
        assertThat(a.get("phone").asText()).isEqualTo("2133334444");
        assertThat(a.get("email").asText()).isEqualTo("contato@unidade.example");
        assertThat(a.get("unit").asText()).isNotBlank();
        assertThat(a.get("classChange").asBoolean() || a.get("newModality").asBoolean() || a.get("planChange").asBoolean()).isFalse();
        assertThat(options.get("units")).hasSize(1);
        assertThat(options.get("modalities")).hasSize(2);

        assertThat(request(who, s, closure(here, "FINANCIAL")).getStatus()).isEqualTo(201);
        assertThat(requests("unit_id = ?", t.unitId())).isEqualTo(1);
        assertThat(requests("kind = 'CLOSURE' and unit_id = ?", t.unitId())).isEqualTo(1);

        for (String column : COLUMNS) adminJdbc().update("update unit_settings set " + column + " = true where unit_id = ?", t.unitId());
        JsonNode on = unit(body(get(who, "/students/" + s + "/request-options")), t.unitId());
        assertThat(on.get("classChange").asBoolean() && on.get("newModality").asBoolean() && on.get("planChange").asBoolean()).isTrue();
        assertThat(request(who, s, classChange(there)).getStatus()).isEqualTo(201);
        assertThat(request(who, s, planChange(there)).getStatus()).isEqualTo(201);
        assertThat(request(who, s, newModality(t.unitId(), modality)).getStatus()).isEqualTo(201);
    }

    @Test
    @DisplayName("CA5: pedidos abertos antes de desligar continuam nas listas do portal e da gestão e são aprovados ou recusados (200)")
    void openRequestsKeepGoing() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        Setup m = setup(t, s, 0);
        accepted(t, s, acc);
        var who = portal(t, acc, Role.STUDENT);
        String klass = body(request(who, s, classChange(m))).get("id").asText();
        String plan = body(request(who, s, planChange(m))).get("id").asText();
        off(t, t.unitId(), COLUMNS);

        assertThat(body(get(who, "/students/" + s + "/requests"))).hasSize(2);
        var coordinator = who(t, Role.COORDINATOR);
        assertThat(body(manage("GET", "", coordinator, null)).get("items")).hasSize(2);
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        var applied = call(MockMvcRequestBuilders.put("/api/v1/students/" + s + "/modalities/" + m.row() + "/class").contentType("application/json")
                .content("{\"primaryClassId\":\"" + m.otherClass() + "\",\"otherClassIds\":[],\"portalRequestId\":\"" + klass + "\"}"), admin).getResponse();
        assertThat(applied.getStatus()).as(applied.getContentAsString()).isEqualTo(200);
        assertThat(manage("POST", "/" + plan + "/refuse", admin, "{\"reason\":\"NO_VACANCY\"}").getStatus()).isEqualTo(200);
        assertThat(requests("status = 'APPROVED'")).isEqualTo(1);
        assertThat(requests("status = 'REFUSED'")).isEqualTo(1);
    }
}
