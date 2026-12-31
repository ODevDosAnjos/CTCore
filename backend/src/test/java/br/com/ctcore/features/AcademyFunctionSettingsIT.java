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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-ORG-11 (#1274): the three routes of Funções, by profile and by organization, with audit. */
class AcademyFunctionSettingsIT extends OrganizationBase {
    private static final String URL = "/api/v1/organization/functions";

    @Autowired ObjectMapper json;

    private AccountPrincipal staff(Tenant t, Role role) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Dona Sintética', 'ACTIVE')", id, "fn-" + id + "@example.com");
        return new AccountPrincipal(id, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(t.unitId())).withKeys(AdminKeys.ALL);
    }

    private MockHttpServletResponse send(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        return call(request, who).getResponse();
    }

    private MockHttpServletResponse list(AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.get(URL), who);
    }

    private MockHttpServletResponse put(String key, String body, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.put(URL + "/" + key).contentType("application/json").content(body), who);
    }

    private MockHttpServletResponse pending(String key, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.get(URL + "/" + key + "/pending"), who);
    }

    private JsonNode ok(MockHttpServletResponse r) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private int audits(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'organization.function.update'", Integer.class, t.orgId());
    }

    @Test
    @DisplayName("RF-ORG-11: the Owner and the assistant read; the Teacher gets 403 and no session 401")
    void reading() throws Exception {
        var t = tenant();
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) {
            var view = ok(list(staff(t, role)));
            assertThat(view.get("functions").findValuesAsText("key")).containsExactly("pause", "overdue-block", "payables");
            assertThat(view.at("/functions/0/enabled").asBoolean()).isFalse();
            assertThat(view.at("/functions/1/enabled").asBoolean()).isFalse();
            assertThat(view.at("/functions/2/enabled").asBoolean()).isTrue();
            assertThat(view.get("lastChange").isNull()).isTrue();
        }
        assertThat(list(who(t, Role.TEACHER)).getStatus()).isEqualTo(403);
        assertThat(list(who(t, Role.STUDENT)).getStatus()).isEqualTo(403);
        assertThat(list(null).getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("RN-ORG-18: only the Owner changes; a change is audited once and the value that already holds records nothing")
    void changing() throws Exception {
        var t = tenant();
        var owner = staff(t, Role.COORDINATOR);
        var assistant = staff(t, Role.ADMINISTRATOR);
        assertThat(put("payables", "{\"enabled\":false}", assistant).getStatus()).isEqualTo(403);
        assertThat(put("payables", "{\"enabled\":false}", who(t, Role.TEACHER)).getStatus()).isEqualTo(403);
        assertThat(pending("payables", assistant).getStatus()).isEqualTo(403);
        assertThat(audits(t)).isZero();

        var off = ok(put("payables", "{\"enabled\":false}", owner));
        assertThat(off.at("/functions/2/enabled").asBoolean()).isFalse();
        assertThat(off.at("/lastChange/by").asText()).isEqualTo("Dona Sintética");
        assertThat(audits(t)).isEqualTo(1);
        ok(put("payables", "{\"enabled\":false}", owner));
        assertThat(audits(t)).isEqualTo(1);
        ok(put("payables", "{\"enabled\":true}", owner));
        assertThat(audits(t)).isEqualTo(2);

        for (String body : new String[] {"{}", "{\"enabled\":null}", "{\"enabled\":\"false\"}"}) {
            var r = put("payables", body, owner);
            assertThat(r.getStatus()).as(body).isEqualTo(400);
            assertThat(r.getContentAsString()).contains("enabled");
        }
        assertThat(put("unknown", "{\"enabled\":true}", owner).getStatus()).isEqualTo(404);
        assertThat(pending("unknown", owner).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("Isolation: turning off in one academy does not touch the other")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        ok(put("payables", "{\"enabled\":false}", staff(a, Role.COORDINATOR)));
        var other = ok(list(staff(b, Role.COORDINATOR)));
        assertThat(other.at("/functions/2/enabled").asBoolean()).isTrue();
        assertThat(other.get("lastChange").isNull()).isTrue();
        assertThat(audits(b)).isZero();
    }

    @Test
    @DisplayName("RN-PNL-07: what the platform keeps back is not offered and cannot be turned on")
    void heldByPlatform() throws Exception {
        var t = tenant();
        var owner = staff(t, Role.COORDINATOR);
        adminJdbc().update("insert into platform_feature (feature_key) values ('payables')");
        assertThat(ok(list(owner)).get("functions").findValuesAsText("key")).containsExactly("pause", "overdue-block");
        assertThat(put("payables", "{\"enabled\":true}", owner).getStatus()).isEqualTo(404);
        assertThat(pending("payables", owner).getStatus()).isEqualTo(404);
    }
}
