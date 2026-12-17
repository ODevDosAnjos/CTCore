package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PNL-04 (CA1, CA2): perfil, duas etapas, CSRF e isolamento entre organizações de todas as rotas de ação. */
@Import({AuthBase.Config.class})
class PlatformActionsIsolationIT extends PlatformActionsBase {
    private record Route(HttpMethod method, String path, Object body, boolean supportAllowed) {}

    private static final String ZERO = "00000000-0000-0000-0000-000000000001";

    private static List<Route> routes() {
        return List.of(
                new Route(HttpMethod.POST, "/courtesy", Map.of("days", 5), false),
                new Route(HttpMethod.POST, "/discount", Map.of("kind", "PERCENT", "value", 10), false),
                new Route(HttpMethod.PUT, "/discount", Map.of("discountId", ZERO, "kind", "PERCENT", "value", 10), false),
                new Route(HttpMethod.DELETE, "/discount?discountId=" + ZERO, null, false),
                new Route(HttpMethod.POST, "/suspension", Map.of("reason", "motivo válido"), false),
                new Route(HttpMethod.DELETE, "/suspension", null, false),
                new Route(HttpMethod.POST, "/cancellation", Map.of("reason", "motivo válido"), false),
                new Route(HttpMethod.POST, "/refund", null, false),
                new Route(HttpMethod.POST, "/coordinator-invite/resend", null, false),
                new Route(HttpMethod.POST, "/coordination-transfer", Map.of("accountId", ZERO, "proof", "comprovação conferida"), true),
                new Route(HttpMethod.PUT, "/features/feature-x", Map.of("enabled", true), false));
    }

    private int status(Route route, UUID org, Cookie session) throws Exception {
        return call(route.method(), url(org, route.path()), route.body(), session).getResponse().getStatus();
    }

    @Test
    @DisplayName("CA1: Coordenador, Administrador, Professor, Aluno, Responsável e equipe desativada, 403; sem sessão, 401; sem duas etapas, TWO_FACTOR_SETUP_REQUIRED")
    void profiles() throws Exception {
        UUID org = subscribed("Alfa");
        int n = 0;
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            String email = "p" + n++ + "@x.test";
            UUID id = account(email);
            link(id, org, role, "ACTIVE");
            enableTwoFactor(id, email);
            Cookie session = sessionOf(email);
            for (Route r : routes()) assertThat(status(r, org, session)).as(role + " " + r.method() + r.path()).isEqualTo(403);
        }
        UUID off = account("off@x.test");
        admin.update("insert into platform_staff (account_id, role, active) values (?, 'OWNER', false)", off);
        enableTwoFactor(off, "off@x.test");
        Cookie offSession = sessionOf("off@x.test");
        UUID bare = account("sem2@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", bare);
        Cookie bareSession = sessionOf("sem2@x.test");
        for (Route r : routes()) {
            assertThat(status(r, org, null)).as("sem sessão " + r.path()).isEqualTo(401);
            assertThat(status(r, org, offSession)).as("desativada " + r.path()).isEqualTo(403);
            var gated = call(r.method(), url(org, r.path()), r.body(), bareSession);
            assertThat(gated.getResponse().getStatus()).isEqualTo(403);
            assertThat(body(gated).path("code").asText()).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");
        }
    }

    @Test
    @DisplayName("CA1: o Suporte só passa na transferência; organização inexistente 404, id inválido 400, escrita sem CSRF 403")
    void supportAndErrors() throws Exception {
        UUID org = subscribed("Beta");
        admin.update("insert into platform_feature (feature_key) values ('feature-x')");
        var support = staff("SUPPORT");
        var owner = staff("OWNER");
        for (Route r : routes()) {
            int s = status(r, org, support);
            if (r.supportAllowed()) assertThat(s).as("Suporte " + r.path()).isNotEqualTo(403);
            else assertThat(s).as("Suporte " + r.path()).isEqualTo(403);
            assertThat(status(r, UUID.randomUUID(), owner)).as("inexistente " + r.path()).isEqualTo(404);
            assertThat(call(r.method(), "/api/v1/platform/organizations/nao-e-uuid" + r.path(), r.body(), owner).getResponse().getStatus()).as("uuid " + r.path()).isEqualTo(400);
            var noCsrf = MockMvcRequestBuilders.request(r.method(), url(org, r.path())).secure(true).cookie(owner);
            if (r.body() != null) noCsrf.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(r.body()));
            assertThat(mvc.perform(noCsrf).andReturn().getResponse().getStatus()).as("sem CSRF " + r.path()).isEqualTo(403);
        }
        assertThat(subscriptionStatus(org)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("CA2: agir na organização A não muda B e a auditoria é de A")
    void isolation() throws Exception {
        var owner = staff("OWNER");
        UUID a = subscribed("Alfa"), b = subscribed("Beta");
        assertThat(call(HttpMethod.POST, url(a, "/suspension"), Map.of("reason", "motivo válido"), owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(call(HttpMethod.POST, url(a, "/courtesy"), Map.of("days", 5), owner).getResponse().getStatus()).isEqualTo(200);
        assertThat(call(HttpMethod.POST, url(a, "/discount"), Map.of("kind", "FIXED", "value", 100), owner).getResponse().getStatus()).isEqualTo(201);
        assertThat(subscriptionStatus(a)).isEqualTo("SUSPENDED");
        assertThat(subscriptionStatus(b)).isEqualTo("ACTIVE");
        assertThat(admin.queryForObject("select courtesy_until is null and suspended_at is null from subscription where organization_id = ?", Boolean.class, b)).isTrue();
        assertThat(admin.queryForObject("select count(*) from subscription_discount where organization_id = ?", Integer.class, b)).isZero();
        assertThat(admin.queryForObject("select count(*) from audit_log where organization_id = ? and actor_type like 'PLATFORM%'", Integer.class, b)).isZero();
        assertThat(admin.queryForObject("select count(*) from audit_log where organization_id = ? and actor_type = 'PLATFORM_OWNER'", Integer.class, a)).isGreaterThanOrEqualTo(3);
    }
}
