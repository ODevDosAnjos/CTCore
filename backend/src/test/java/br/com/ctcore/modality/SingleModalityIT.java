package br.com.ctcore.modality;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1268: uma lista só de modalidades; ativar oferece na unidade da academia e desativar retira, com banco real. */
class SingleModalityIT extends OrganizationBase {
    @Autowired ObjectMapper json;
    @MockitoBean ModalityUsage usage;

    private MockHttpServletResponse activation(UUID id, boolean active, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/modalities/" + id + "/activation").contentType("application/json")
                .content("{\"active\":" + active + "}"), who).getResponse();
    }

    private boolean listed(UUID id, AccountPrincipal who) throws Exception {
        var response = call(MockMvcRequestBuilders.get("/api/v1/modalities"), who).getResponse();
        for (JsonNode n : json.readTree(response.getContentAsString())) {
            if (n.get("id").asText().equals(id.toString())) return n.get("active").asBoolean();
        }
        throw new AssertionError("modalidade fora da lista: " + id);
    }

    private UUID id(String name) {
        return adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, name);
    }

    private List<Boolean> offered(Tenant t, UUID modality) {
        return adminJdbc().queryForList("select offered from unit_modality where organization_id = ? and unit_id = ? and modality_id = ?",
                Boolean.class, t.orgId(), t.unitId(), modality);
    }

    private List<String> audits(Tenant t) {
        return adminJdbc().queryForList("select action from audit_log where organization_id = ? and action like '%modality.%' order by action",
                String.class, t.orgId());
    }

    @Test
    @DisplayName("ativar oferece na unidade da academia; repetir não grava de novo; desativar retira; outra academia não muda")
    void offersAndWithdraws() throws Exception {
        var t = tenant();
        var other = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        UUID judo = id("Judô");

        assertThat(activation(judo, true, coordinator).getStatus()).isEqualTo(200);
        assertThat(activation(judo, true, coordinator).getStatus()).isEqualTo(200);
        assertThat(offered(t, judo)).containsExactly(true);
        assertThat(listed(judo, coordinator)).isTrue();
        assertThat(audits(t)).containsExactly("modality.activated", "unit.modality.offered");
        assertThat(adminJdbc().queryForObject("select unit_id from audit_log where organization_id = ? and action = 'unit.modality.offered'",
                UUID.class, t.orgId())).isEqualTo(t.unitId());

        assertThat(activation(judo, false, coordinator).getStatus()).isEqualTo(200);
        assertThat(offered(t, judo)).containsExactly(false);
        assertThat(listed(judo, coordinator)).isFalse();
        assertThat(audits(t)).containsExactly("modality.activated", "modality.deactivated", "unit.modality.offered", "unit.modality.withdrawn");
        assertThat(offered(other, judo)).isEmpty();
        assertThat(audits(other)).isEmpty();
    }

    @Test
    @DisplayName("desativar em uso é recusado e a oferta fica; Administrador não ativa nem desativa")
    void refusals() throws Exception {
        var t = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        UUID judo = id("Judô");
        assertThat(activation(judo, true, who(t, Role.ADMINISTRATOR)).getStatus()).isEqualTo(403);
        assertThat(offered(t, judo)).isEmpty();
        activation(judo, true, coordinator);
        when(usage.activeClasses(judo)).thenReturn(1);
        assertThat(activation(judo, false, coordinator).getStatus()).isEqualTo(409);
        assertThat(activation(judo, false, who(t, Role.ADMINISTRATOR)).getStatus()).isEqualTo(403);
        assertThat(offered(t, judo)).containsExactly(true);
        assertThat(audits(t)).containsExactly("modality.activated", "unit.modality.offered");
    }

    @Test
    @DisplayName("ativada na academia sem oferta na unidade aparece inativa; ativar só grava a oferta")
    void activeButNotOffered() throws Exception {
        var t = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        UUID judo = id("Judô");
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true)", t.orgId(), judo);
        assertThat(listed(judo, coordinator)).isFalse();
        activation(judo, true, coordinator);
        assertThat(listed(judo, coordinator)).isTrue();
        assertThat(audits(t)).containsExactly("unit.modality.offered");
    }
}
