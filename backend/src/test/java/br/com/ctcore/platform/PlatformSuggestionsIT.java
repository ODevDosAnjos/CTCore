package br.com.ctcore.platform;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.suggestion.SuggestionBase;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PNL-13 (issue 800): lista e troca de situação das sugestões pelo painel, só para a equipe ativa. */
class PlatformSuggestionsIT extends SuggestionBase {
    @org.springframework.beans.factory.annotation.Autowired org.springframework.jdbc.core.simple.JdbcClient runtime;

    static final String URL = "/api/v1/platform/suggestions";
    static final String TEXT = "Texto secreto da sugestão para a equipe";

    @AfterEach
    void cleanStaff() {
        adminJdbc().update("delete from platform_staff where account_id in (select id from account where email like 'sug-%@example.com')");
    }

    /** Conta sem vínculo com as duas etapas ativas (senão o portão de 2FA responde 403 no lugar da permissão). */
    private AccountPrincipal noLink() {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Equipe Sintética', 'ACTIVE')", id, "sug-" + id + "@example.com");
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, ?, now())", id, new byte[16]);
        return new AccountPrincipal(id, UUID.randomUUID(), null, null, null, Set.of());
    }

    private AccountPrincipal member(String role) {
        var who = noLink();
        adminJdbc().update("insert into platform_staff (account_id, role) values (?, ?)", who.accountId(), role);
        return who;
    }

    private MockHttpServletResponse send(HttpMethod method, String url, Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(method, URL + url);
        if (body != null) request.contentType("application/json").content(body instanceof String s ? s : json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    private String suggest(Tenant t, String area) throws Exception {
        return ok(post(java.util.Map.of("area", area, "text", TEXT), staff(t, Role.COORDINATOR)), 201).get("id").asText();
    }

    @Test
    @DisplayName("CA1: Dono e Suporte listam as sugestões de duas organizações, da mais nova para a mais antiga, com a organização e sem a pessoa")
    void lists() throws Exception {
        var a = tenant();
        var b = tenant();
        suggest(a, "finance");
        NOW.set(NOON.plusSeconds(60));
        suggest(b, "people");
        for (String role : new String[] {"OWNER", "SUPPORT"}) {
            JsonNode r = ok(send(HttpMethod.GET, "", null, member(role)), 200);
            assertThat(r.get("total").asInt()).isEqualTo(2);
            assertThat(r.get("items").get(0).get("organizationName").asText()).isEqualTo("Synthetic " + b.orgId());
            assertThat(r.get("items").get(0).get("organizationId").asText()).isEqualTo(b.orgId().toString());
            assertThat(r.get("items").get(1).get("area").asText()).isEqualTo("finance");
            assertThat(r.get("items").get(0).get("text").asText()).isEqualTo(TEXT);
            assertThat(r.toString()).doesNotContain("Gestora Sintética", "@example.com", "accountId");
        }
    }

    @Test
    @DisplayName("CA2: gestão, conta sem vínculo, equipe desativada e sem sessão não listam nem trocam")
    void denied() throws Exception {
        var t = tenant();
        String id = suggest(t, "finance");
        var inactive = member("OWNER");
        adminJdbc().update("update platform_staff set active = false where account_id = ?", inactive.accountId());
        var nobody = noLink();
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR, Role.TEACHER}) {
            var who = staff(t, role);
            adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, ?, now())", who.accountId(), new byte[16]);
            assertThat(send(HttpMethod.GET, "", null, who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(send(HttpMethod.PUT, "/" + id + "/status", "{\"status\":\"DONE\"}", who).getStatus()).as(role.name()).isEqualTo(403);
        }
        for (var who : new AccountPrincipal[] {inactive, nobody}) {
            assertThat(send(HttpMethod.GET, "", null, who).getStatus()).isEqualTo(403);
            assertThat(send(HttpMethod.PUT, "/" + id + "/status", "{\"status\":\"DONE\"}", who).getStatus()).isEqualTo(403);
        }
        assertThat(send(HttpMethod.GET, "", null, null).getStatus()).isEqualTo(401);
        assertThat(send(HttpMethod.PUT, "/" + id + "/status", "{\"status\":\"DONE\"}", null).getStatus()).isEqualTo(401);
        assertThat(count("select count(*) from suggestion where status = 'RECEIVED'")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA3: filtros de situação e de área, total do filtro, 400 com o campo e limite de página")
    void filters() throws Exception {
        var t = tenant();
        String planned = suggest(t, "finance");
        suggest(t, "people");
        var owner = member("OWNER");
        assertThat(send(HttpMethod.PUT, "/" + planned + "/status", "{\"status\":\"PLANNED\"}", owner).getStatus()).isEqualTo(204);
        assertThat(ok(send(HttpMethod.GET, "?status=PLANNED", null, owner), 200).get("total").asInt()).isEqualTo(1);
        assertThat(ok(send(HttpMethod.GET, "?status=PLANNED&area=people", null, owner), 200).get("total").asInt()).isZero();
        JsonNode r = ok(send(HttpMethod.GET, "?area=finance&status=PLANNED", null, owner), 200);
        assertThat(r.get("items")).hasSize(1);
        assertThat(ok(send(HttpMethod.GET, "?area=people&size=25&page=3", null, owner), 200).get("total").asInt()).isEqualTo(1);
        for (String bad : new String[] {"?status=OPEN", "?area=nope", "?size=10", "?page=0"}) {
            var response = send(HttpMethod.GET, bad, null, owner);
            assertThat(response.getStatus()).as(bad).isEqualTo(400);
            assertThat(response.getContentAsString()).contains(bad.substring(1, bad.indexOf('=')));
        }
    }

    @Test
    @DisplayName("CA4: a troca vale para quem sugeriu, grava updated_at e a auditoria sem o texto; o Suporte também troca")
    void changes() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        String id = ok(post(body(TEXT), who), 201).get("id").asText();
        var before = adminJdbc().queryForObject("select updated_at from suggestion where id = ?::uuid", java.time.OffsetDateTime.class, id);
        var owner = member("OWNER");
        assertThat(send(HttpMethod.PUT, "/" + id + "/status", "{\"status\":\"IN_REVIEW\"}", owner).getStatus()).isEqualTo(204);
        assertThat(ok(get("", who), 200).get("items").get(0).get("status").asText()).isEqualTo("IN_REVIEW");
        assertThat(adminJdbc().queryForObject("select updated_at from suggestion where id = ?::uuid", java.time.OffsetDateTime.class, id)).isAfter(before);
        var row = adminJdbc().queryForMap("select actor_id, actor_type, before_data::text as before, after_data::text as after from audit_log where action = 'suggestion.status_changed' and entity_id = ?", id);
        assertThat(row).containsEntry("actor_id", owner.accountId()).containsEntry("actor_type", "PLATFORM_OWNER");
        assertThat((String) row.get("before")).contains("RECEIVED").doesNotContain("secreto");
        assertThat((String) row.get("after")).contains("IN_REVIEW").doesNotContain("secreto");
        var support = member("SUPPORT");
        assertThat(send(HttpMethod.PUT, "/" + id + "/status", "{\"status\":\"WONT_DO\"}", support).getStatus()).isEqualTo(204);
        assertThat(ok(get("", who), 200).get("items").get(0).get("status").asText()).isEqualTo("WONT_DO");
        assertThat(count("select count(*) from audit_log where action = 'suggestion.status_changed' and entity_id = ? and actor_type = 'PLATFORM_SUPPORT'", id)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: situação inválida ou ausente dá 400, id inexistente 404, a mesma situação 204 sem auditoria")
    void validates() throws Exception {
        var t = tenant();
        String id = suggest(t, "home");
        var owner = member("OWNER");
        for (String bad : new String[] {"{\"status\":\"OPEN\"}", "{}", "{\"status\":null}"}) {
            var r = send(HttpMethod.PUT, "/" + id + "/status", bad, owner);
            assertThat(r.getStatus()).as(bad).isEqualTo(400);
            assertThat(r.getContentAsString()).contains("status");
        }
        assertThat(send(HttpMethod.PUT, "/" + UUID.randomUUID() + "/status", "{\"status\":\"DONE\"}", owner).getStatus()).isEqualTo(404);
        assertThat(send(HttpMethod.PUT, "/" + id + "/status", "{\"status\":\"RECEIVED\"}", owner).getStatus()).isEqualTo(204);
        assertThat(count("select count(*) from audit_log where action = 'suggestion.status_changed' and entity_id = ?", id)).isZero();
        assertThat(count("select count(*) from suggestion where id = ?::uuid and status = 'RECEIVED'", id)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA6: o papel operacional altera só status e updated_at; body e delete seguem negados")
    void grants() throws Exception {
        var t = tenant();
        String id = suggest(t, "home");
        
        runtime.sql("update suggestion set status = 'DONE', updated_at = now() where id = cast(:id as uuid)").param("id", id).update();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> runtime.sql("update suggestion set body = 'outro texto qualquer' where id = cast(:id as uuid)").param("id", id).update())
                .rootCause().hasMessageContaining("permission denied");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> runtime.sql("delete from suggestion where id = cast(:id as uuid)").param("id", id).update()).rootCause()
                .hasMessageContaining("permission denied");
    }

}
