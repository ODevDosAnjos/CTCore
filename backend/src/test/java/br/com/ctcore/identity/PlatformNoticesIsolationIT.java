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

/** RF-PNL-08 (CA1): perfil, duas etapas, CSRF e id inválido de todas as rotas do painel de avisos e notas. */
@Import({AuthBase.Config.class})
class PlatformNoticesIsolationIT extends PlatformNoticesBase {
    private record Route(HttpMethod method, String path, Object body) {}

    private static final String ZERO = "00000000-0000-0000-0000-000000000001";

    private static List<Route> routes() {
        return List.of(
                new Route(HttpMethod.GET, NOTICES, null),
                new Route(HttpMethod.POST, NOTICES, notice("Título válido", List.of("TEACHER"), false, "2026-10-17", "2026-10-18")),
                new Route(HttpMethod.PUT, NOTICES + "/" + ZERO, notice("Título válido", List.of("TEACHER"), false, "2026-10-17", "2026-10-18")),
                new Route(HttpMethod.POST, NOTICES + "/" + ZERO + "/end", null),
                new Route(HttpMethod.GET, NOTES, null),
                new Route(HttpMethod.POST, NOTES, note("2026-10-17", "home", "Título válido")),
                new Route(HttpMethod.PUT, NOTES + "/" + ZERO, note("2026-10-17", "home", "Título válido")),
                new Route(HttpMethod.DELETE, NOTES + "/" + ZERO, null));
    }

    private int status(Route r, Cookie session) throws Exception {
        return call(r.method(), r.path(), r.body(), session).getResponse().getStatus();
    }

    @Test
    @DisplayName("CA1: Suporte, Coordenador, Administrador, Professor, Aluno, Responsável e equipe desativada, 403; sem sessão, 401; sem duas etapas, TWO_FACTOR_SETUP_REQUIRED")
    void profiles() throws Exception {
        UUID org = subscribed("Alfa");
        int n = 0;
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            Cookie session = member(org, role, "p" + n++ + "@x.test");
            for (Route r : routes()) assertThat(status(r, session)).as(role + " " + r.method() + r.path()).isEqualTo(403);
        }
        Cookie support = staff("SUPPORT");
        UUID off = account("off@x.test");
        admin.update("insert into platform_staff (account_id, role, active) values (?, 'OWNER', false)", off);
        enableTwoFactor(off, "off@x.test");
        Cookie offSession = sessionOf("off@x.test");
        UUID bare = account("sem2@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", bare);
        Cookie bareSession = sessionOf("sem2@x.test");
        for (Route r : routes()) {
            assertThat(status(r, support)).as("Suporte " + r.path()).isEqualTo(403);
            assertThat(status(r, null)).as("sem sessão " + r.path()).isEqualTo(401);
            assertThat(status(r, offSession)).as("desativada " + r.path()).isEqualTo(403);
            var gated = call(r.method(), r.path(), r.body(), bareSession);
            assertThat(gated.getResponse().getStatus()).isEqualTo(403);
            assertThat(body(gated).path("code").asText()).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");
        }
    }

    @Test
    @DisplayName("CA1: o Dono passa; id que não é UUID, 400; id inexistente, 404; escrita sem CSRF, 403")
    void ownerAndErrors() throws Exception {
        Cookie owner = staff("OWNER");
        for (Route r : routes()) {
            int s = status(r, owner);
            assertThat(s).as("Dono " + r.method() + r.path()).isIn(200, 201, 404);
            if (r.path().contains(ZERO)) assertThat(s).isEqualTo(404);
            if (r.path().contains(ZERO)) {
                assertThat(call(r.method(), r.path().replace(ZERO, "nao-e-uuid"), r.body(), owner).getResponse().getStatus()).as("uuid " + r.path()).isEqualTo(400);
            }
            if (r.method() != HttpMethod.GET) {
                var noCsrf = MockMvcRequestBuilders.request(r.method(), r.path()).secure(true).cookie(owner);
                if (r.body() != null) noCsrf.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(r.body()));
                assertThat(mvc.perform(noCsrf).andReturn().getResponse().getStatus()).as("sem CSRF " + r.path()).isEqualTo(403);
            }
        }
    }
}
