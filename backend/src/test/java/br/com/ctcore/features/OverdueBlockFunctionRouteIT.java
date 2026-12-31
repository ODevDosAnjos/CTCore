package br.com.ctcore.features;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-INA-01 (#1275): preview and deadline of the block for overdue, by profile and by organization. Dates are proven with a fixed clock in OverdueBlockSwitchIT. */
class OverdueBlockFunctionRouteIT extends OrganizationBase {
    private static final String URL = "/api/v1/organization/functions/overdue-block";

    @Autowired ObjectMapper json;

    private AccountPrincipal staff(Tenant t, Role role) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Dona Sintética', 'ACTIVE')", id, "ob-" + id + "@example.com");
        return new AccountPrincipal(id, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(t.unitId())).withKeys(AdminKeys.ALL);
    }

    private MockHttpServletResponse preview(String days, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get(URL + "/preview").param("days", days), who).getResponse();
    }

    private MockHttpServletResponse change(String body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put(URL + "/days").contentType("application/json").content(body), who).getResponse();
    }

    private int days(Tenant t) {
        return adminJdbc().queryForObject("select deactivation_days from organization_settings where organization_id = ?", Integer.class, t.orgId());
    }

    @Test
    @DisplayName("RN-INA-01: only the Owner previews and changes the deadline; 14, 91 and a non-number are refused; the other academy is untouched")
    void profilesAndIsolation() throws Exception {
        var t = tenant();
        var other = tenant();
        var owner = staff(t, Role.COORDINATOR);

        for (AccountPrincipal who : new AccountPrincipal[] {staff(t, Role.ADMINISTRATOR), who(t, Role.TEACHER), who(t, Role.STUDENT)}) {
            assertThat(preview("30", who).getStatus()).isEqualTo(403);
            assertThat(change("{\"days\":45}", who).getStatus()).isEqualTo(403);
        }
        assertThat(preview("30", null).getStatus()).isEqualTo(401);
        for (String bad : new String[] {"{\"days\":14}", "{\"days\":91}", "{\"days\":\"45\"}", "{}"}) {
            assertThat(change(bad, owner).getStatus()).as(bad).isEqualTo(400);
        }
        assertThat(preview("14", owner).getStatus()).isEqualTo(400);

        MockHttpServletResponse seen = preview("30", owner);
        assertThat(seen.getStatus()).as(seen.getContentAsString()).isEqualTo(200);
        assertThat(json.readTree(seen.getContentAsString()).get("count").asInt()).isZero();
        MockHttpServletResponse changed = change("{\"days\":45}", owner);
        assertThat(changed.getStatus()).as(changed.getContentAsString()).isEqualTo(200);
        JsonNode view = json.readTree(changed.getContentAsString());
        assertThat(view.at("/functions/1/days").asInt()).isEqualTo(45);
        assertThat(days(t)).isEqualTo(45);
        assertThat(days(other)).isEqualTo(30);
    }
}
