package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PNL-01 e RN-PNL-02: entrar, ver só a organização em que entrou e sair. */
@Import({AuthBase.Config.class})
class SupportModeIT extends SupportBase {

    @Test
    @DisplayName("RF-PNL-04, issue 133 CA1: Dono e Suporte entram e saem; a sessão traz a organização como vínculo do Coordenador")
    void entersAndLeaves() throws Exception {
        UUID org = subscribed("Alfa");
        unit(org);
        for (String role : List.of("OWNER", "SUPPORT")) {
            Cookie session = staff(role);
            var entered = call(HttpMethod.POST, ENTER, Map.of("organizationId", org), session);
            assertThat(entered.getResponse().getStatus()).isEqualTo(200);
            JsonNode view = body(get("/api/v1/auth/session", session).andReturn());
            assertThat(view.path("support").path("organizationName").asText()).isEqualTo("Alfa");
            assertThat(view.path("support").path("canWrite").asBoolean()).isFalse();
            assertThat(view.path("links")).hasSize(1);
            assertThat(view.path("links").get(0).path("role").asText()).isEqualTo("COORDINATOR");
            assertThat(view.path("links").get(0).path("unitIds")).hasSize(1);
            assertThat(view.path("activeLinkId").asText()).isEqualTo(view.path("links").get(0).path("id").asText());
            var left = call(HttpMethod.DELETE, ENTER, null, session);
            assertThat(left.getResponse().getStatus()).isEqualTo(200);
            assertThat(body(left).path("support").isNull()).isTrue();
            assertThat(body(left).path("links")).isEmpty();
            assertThat(status(HttpMethod.GET, "/api/v1/units/current", session)).isEqualTo(403);
        }
        assertThat(count("select count(*) from account_link")).isZero();
        assertThat(actions(org)).containsExactlyInAnyOrder("support.entered", "support.left", "support.entered", "support.left");
        assertThat(auditActor(org, "support.entered")).isEqualTo("PLATFORM_SUPPORT");
    }

    @Test
    @DisplayName("RF-PNL-04, issue 133 CA1: quem não é da equipe ativa 403; sem sessão 401; sem duas etapas e organização inexistente")
    void refusals() throws Exception {
        UUID org = subscribed("Alfa");
        Object body = Map.of("organizationId", org);
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            assertThat(call(HttpMethod.POST, ENTER, body, member(role, org)).getResponse().getStatus()).as(role).isEqualTo(403);
        }
        assertThat(call(HttpMethod.POST, ENTER, body, null).getResponse().getStatus()).isEqualTo(401);
        UUID bare = account("sem2@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", bare);
        assertThat(code(call(HttpMethod.POST, ENTER, body, sessionOf("sem2@x.test")))).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");
        assertThat(call(HttpMethod.POST, ENTER, Map.of("organizationId", UUID.randomUUID()), staff("OWNER")).getResponse().getStatus()).isEqualTo(404);
        assertThat(actions(org)).isEmpty();
    }

    @Test
    @DisplayName("RN-PNL-01, issue 133 CA2: as leituras trazem só a organização em que entrou; equipe desativada perde o acesso")
    void isolation() throws Exception {
        UUID alfa = subscribed("Alfa");
        UUID beta = subscribed("Beta");
        UUID inAlfa = academyUnit(alfa);
        UUID inBeta = academyUnit(beta);
        Cookie session = staff("SUPPORT");
        assertThat(status(HttpMethod.GET, "/api/v1/units/current", session)).isEqualTo(403);
        call(HttpMethod.POST, ENTER, Map.of("organizationId", alfa), session);

        var list = call(HttpMethod.GET, "/api/v1/units/current", null, session);
        assertThat(list.getResponse().getStatus()).isEqualTo(200);
        assertThat(list.getResponse().getContentAsString()).contains(inAlfa.toString()).doesNotContain(inBeta.toString());
        assertThat(status(HttpMethod.GET, "/api/v1/units/" + inBeta, session)).isEqualTo(404);
        assertThat(status(HttpMethod.GET, "/api/v1/notifications/unread-count", session)).isEqualTo(200);
        assertThat(status(HttpMethod.GET, "/api/v1/notifications", session)).isEqualTo(200);

        admin.update("update platform_staff set active = false");
        assertThat(status(HttpMethod.GET, "/api/v1/units/current", session)).isEqualTo(403);
    }

    @Test
    @DisplayName("RN-PNL-02, issue 133 CA4: assinatura suspensa ou cancelada e termos pendentes não impedem a consulta")
    void readsAnySituation() throws Exception {
        UUID org = subscribed("Alfa");
        academyUnit(org);
        Cookie session = supporting(org);
        for (String situation : List.of("SUSPENDED", "CANCELED")) {
            admin.update("update subscription set status = ? where organization_id = ?", situation, org);
            assertThat(status(HttpMethod.GET, "/api/v1/units/current", session)).as(situation).isEqualTo(200);
        }
        admin.update("update subscription set status = 'ACTIVE' where organization_id = ?", org);
        admin.update("insert into platform_document (kind, version, body, published_by_account_id) values ('TERMS', 99, 'Termos novos da plataforma.', ?)",
                UUID.randomUUID());
        try {
            Cookie coordinator = member("COORDINATOR", org);
            assertThat(code(call(HttpMethod.GET, "/api/v1/units/current", null, coordinator))).isEqualTo("PLATFORM_TERMS_PENDING");
            assertThat(status(HttpMethod.GET, "/api/v1/units/current", session)).isEqualTo(200);
        } finally {
            admin.update("delete from platform_document where version = 99");
        }
    }

    @Test
    @DisplayName("RN-PNL-02, issue 133 CA12: em modo suporte a conta pessoal não muda, não sai e não entra na auditoria da academia")
    void ownAccountIsRefused() throws Exception {
        UUID org = subscribed("Alfa");
        Cookie session = supporting(org);
        var before = admin.queryForList("select name, phone, photo from account order by id");
        var audited = actions(org);
        assertThat(call(HttpMethod.PUT, "/api/v1/auth/profile", Map.of("name", "Outro Nome"), session).getResponse().getStatus()).isEqualTo(403);
        var photo = MockMvcRequestBuilders.multipart(HttpMethod.PUT, "/api/v1/auth/profile/photo")
                .file(new MockMultipartFile("file", "foto.png", "image/png", new byte[] {1}));
        assertThat(send(photo, null, session).andReturn().getResponse().getStatus()).isEqualTo(403);
        assertThat(status(HttpMethod.DELETE, "/api/v1/auth/profile/photo", session)).isEqualTo(403);
        assertThat(status(HttpMethod.GET, "/api/v1/auth/data-export", session)).isEqualTo(403);
        assertThat(admin.queryForList("select name, phone, photo from account order by id")).isEqualTo(before);
        assertThat(actions(org)).isEqualTo(audited);
    }

    @Test
    @DisplayName("RN-PNL-02, issue 133 CA10: cada caminho consultado é registrado uma vez por entrada, sem a consulta digitada")
    void viewedOncePerEntry() throws Exception {
        UUID org = subscribed("Alfa");
        academyUnit(org);
        Cookie session = supporting(org);
        get("/api/v1/units/current", session);
        get("/api/v1/units/current?q=nome", session);
        clock.now = clock.now.plusSeconds(60);
        assertThat(count("select count(*) from audit_log where action = 'support.viewed' and entity_id = '/api/v1/units/current'")).isEqualTo(1);
        call(HttpMethod.DELETE, ENTER, null, session);
        clock.now = clock.now.plusSeconds(60);
        call(HttpMethod.POST, ENTER, Map.of("organizationId", org), session);
        get("/api/v1/units/current", session);
        assertThat(count("select count(*) from audit_log where action = 'support.viewed' and entity_id = '/api/v1/units/current'")).isEqualTo(2);
        assertThat(count("select count(*) from audit_log where action = 'support.viewed' and (after_data::text like '%nome%')")).isZero();
    }

    /** GET /units/current só acha a unidade que tem as configurações, como toda unidade criada pelo sistema. */
    private UUID academyUnit(UUID org) {
        UUID id = unit(org);
        admin.update("insert into unit_settings (organization_id, unit_id) values (?, ?)", org, id);
        return id;
    }
}
