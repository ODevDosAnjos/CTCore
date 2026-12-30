package br.com.ctcore.staff;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1268: o convite grava a unidade da academia sozinho; vínculo sem unidade não alcança nada; as escolhas de unidade saíram. */
class StaffUsersSingleUnitIT extends StaffBase {
    @Test
    @DisplayName("O convite sem unidade no corpo grava a da academia da sessão; a de outra academia no corpo não entra nem aparece")
    void serverChoosesTheUnit() throws Exception {
        var t = tenant();
        var foreign = tenant();
        var coordinator = coordinator(t);
        for (String body : new String[] {"{\"email\":\"a-" + t.orgId() + "@synthetic.example\",\"name\":\"Sem Corpo\"}",
                inviteBody("b-" + t.orgId() + "@synthetic.example", "Com Outra", foreign.unitId())}) {
            var response = call(invite(body), coordinator);
            assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
            assertThat(unitsOf(UUID.fromString(body(response).path("linkId").asText()))).containsExactly(t.unitId());
            assertThat(response.getContentAsString()).doesNotContain(foreign.unitId().toString());
        }
        assertThat(adminJdbc().queryForObject("select count(*) from account_link_unit where unit_id = ?", Integer.class, foreign.unitId())).isZero();
    }

    @Test
    @DisplayName("Vínculo de Administrador sem unidade não alcança a academia: nunca vale como \"tudo\"")
    void linkWithoutUnitReachesNothing() throws Exception {
        var t = tenant();
        var loose = member(t, Role.ADMINISTRATOR, "Solto", "ACTIVE");
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/units/current"), loose).getStatus()).isEqualTo(404);
        assertThat(body(call(MockMvcRequestBuilders.get("/api/v1/units/reachable"), loose)).path("units")).isEmpty();
        assertThat(call(MockMvcRequestBuilders.post("/api/v1/teachers").contentType("application/json").content("{\"name\":\"Prof Ficticio\"}"), loose)
                .getStatus()).isEqualTo(403);
    }

    @Test
    @DisplayName("Trocar as unidades de um Administrador e nomear a si mesmo não existem mais, e nada muda")
    void unitRoutesAreGone() throws Exception {
        var t = tenant();
        var coordinator = coordinator(t);
        var admin = member(t, Role.ADMINISTRATOR, "Ana Admin", "ACTIVE", t.unitId());
        var units = MockMvcRequestBuilders.put("/api/v1/users/" + admin.link() + "/units").contentType("application/json").content("{\"unitIds\":[]}");
        var appointment = MockMvcRequestBuilders.post("/api/v1/users/coordinator-appointment").contentType("application/json").content("{}");
        assertThat(call(units, coordinator).getStatus()).isIn(404, 405);
        assertThat(call(appointment, coordinator).getStatus()).isIn(404, 405);
        assertThat(unitsOf(admin.link())).containsExactly(t.unitId());
        assertThat(adminJdbc().queryForObject("select count(*) from account_link where account_id = ? and role = 'ADMINISTRATOR'",
                Integer.class, coordinator.account())).isZero();
    }
}
