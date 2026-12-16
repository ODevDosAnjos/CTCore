package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

@Import({AuthBase.Config.class})
class PlatformIsolationIT extends AuthBase {
    @AfterEach
    void cleanStaff() {
        admin.update("delete from platform_staff");
    }

    private Cookie staffSession(String email, String role, boolean active) throws Exception {
        UUID id = account(email);
        admin.update("insert into platform_staff (account_id, role, active) values (?, ?, ?)", id, role, active);
        enableTwoFactor(id, email);
        return sessionOf(email);
    }

    @Test
    @DisplayName("RF-PNL-01: CA2: Dono e Suporte recebem 200 com os cinco grupos; sem sessão 401")
    void staffReads() throws Exception {
        for (String role : List.of("OWNER", "SUPPORT")) {
            var r = get("/api/v1/platform/overview", staffSession(role + "@x.test", role, true)).andReturn();
            assertThat(r.getResponse().getStatus()).isEqualTo(200);
            assertThat(body(r).fieldNames()).toIterable().containsExactlyInAnyOrder("revenue", "funnel", "usage", "health", "alerts");
        }
        assertThat(get("/api/v1/platform/overview", null).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("RF-PNL-01: CA2: Coordenador, Administrador, Professor, Aluno, Responsável e equipe desativada recebem 403")
    void othersAreRefused() throws Exception {
        int n = 0;
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            String email = "r" + n++ + "@x.test";
            UUID id = account(email);
            link(id, org(), role, "ACTIVE");
            enableTwoFactor(id, email);
            var r = get("/api/v1/platform/overview", sessionOf(email)).andReturn();
            assertThat(r.getResponse().getStatus()).as(role).isEqualTo(403);
            assertThat(body(r).path("code").asText()).isEqualTo("FORBIDDEN");
        }
        assertThat(get("/api/v1/platform/overview", staffSession("off@x.test", "OWNER", false)).andReturn().getResponse().getStatus()).isEqualTo(403);
    }
}
