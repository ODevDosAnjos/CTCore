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

    @Test
    @DisplayName("RF-PNL-02: CA1: lista de organizações: Dono e Suporte 200; sem duas etapas, sem sessão, outros perfis e equipe desativada recusados")
    void organizationsAccess() throws Exception {
        String url = "/api/v1/platform/organizations";
        for (String role : List.of("OWNER", "SUPPORT")) {
            var r = get(url, staffSession(role + "@x.test", role, true)).andReturn();
            assertThat(r.getResponse().getStatus()).isEqualTo(200);
            assertThat(body(r).fieldNames()).toIterable().contains("items", "page", "size", "total", "counts");
        }
        assertThat(get(url, null).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(get(url + "?sort=password,asc", staffSession("o2@x.test", "OWNER", true)).andReturn().getResponse().getStatus()).isEqualTo(400);

        UUID id = account("semduas@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", id);
        var gated = get(url, sessionOf("semduas@x.test")).andReturn();
        assertThat(gated.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(gated).path("code").asText()).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");

        int n = 0;
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            String email = "q" + n++ + "@x.test";
            UUID other = account(email);
            link(other, org(), role, "ACTIVE");
            enableTwoFactor(other, email);
            var r = get(url, sessionOf(email)).andReturn();
            assertThat(r.getResponse().getStatus()).as(role).isEqualTo(403);
            assertThat(body(r).path("code").asText()).isEqualTo("FORBIDDEN");
        }
        assertThat(get(url, staffSession("off2@x.test", "OWNER", false)).andReturn().getResponse().getStatus()).isEqualTo(403);
    }

    @Test
    @DisplayName("RF-PNL-03: CA1: ficha da organização: Dono e Suporte 200; 404 inexistente, 400 id inválido; sem duas etapas, sem sessão, outros perfis e equipe desativada recusados")
    void organizationDetailAccess() throws Exception {
        UUID target = org();
        String url = "/api/v1/platform/organizations/" + target;
        for (String role : List.of("OWNER", "SUPPORT")) {
            var r = get(url, staffSession(role + "@x.test", role, true)).andReturn();
            assertThat(r.getResponse().getStatus()).isEqualTo(200);
            assertThat(body(r).fieldNames()).toIterable().contains("organization", "document", "units", "people", "subscription", "activeDiscount", "coupon", "invoices", "features");
            assertThat(body(r).path("organization").path("id").asText()).isEqualTo(target.toString());
        }
        var staff = staffSession("o3@x.test", "OWNER", true);
        assertThat(get(url, null).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(get("/api/v1/platform/organizations/" + UUID.randomUUID(), staff).andReturn().getResponse().getStatus()).isEqualTo(404);
        assertThat(get("/api/v1/platform/organizations/nao-e-uuid", staff).andReturn().getResponse().getStatus()).isEqualTo(400);

        UUID id = account("semduas2@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", id);
        var gated = get(url, sessionOf("semduas2@x.test")).andReturn();
        assertThat(gated.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(gated).path("code").asText()).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");

        int n = 0;
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            String email = "d" + n++ + "@x.test";
            UUID other = account(email);
            link(other, target, role, "ACTIVE");
            enableTwoFactor(other, email);
            var r = get(url, sessionOf(email)).andReturn();
            assertThat(r.getResponse().getStatus()).as(role).isEqualTo(403);
            assertThat(body(r).path("code").asText()).isEqualTo("FORBIDDEN");
        }
        assertThat(get(url, staffSession("off3@x.test", "OWNER", false)).andReturn().getResponse().getStatus()).isEqualTo(403);
    }
}
