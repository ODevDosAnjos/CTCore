package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MvcResult;

/** RF-PNL-11 (RN-PNL-10, RN-PNL-11, RN-ACE-17): o Dono convida e desativa a equipe da plataforma. */
@Import({AuthBase.Config.class})
class PlatformTeamIT extends PlatformActionsBase {
    private static final String STAFF = "/api/v1/platform/staff";

    private static Map<String, Object> person(String name, String email, String role) {
        return Map.of("name", name, "email", email, "role", role);
    }

    private int status(HttpMethod method, String url, Object body, Cookie session) throws Exception {
        return call(method, url, body, session).getResponse().getStatus();
    }

    private UUID invite(Cookie owner, String email, String role) throws Exception {
        MvcResult r = call(HttpMethod.POST, STAFF, person("Pessoa Fictícia", email, role), owner);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(201);
        return UUID.fromString(body(r).path("id").asText());
    }

    private JsonNode list(Cookie owner) throws Exception {
        MvcResult r = call(HttpMethod.GET, STAFF, null, owner);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return body(r);
    }

    private String mail() {
        assertThat(outbox.list()).hasSize(1);
        return outbox.list().get(0).content();
    }

    private String code() {
        var found = Pattern.compile("/redefinir-senha/([A-Za-z0-9_-]+)").matcher(mail());
        assertThat(found.find()).isTrue();
        return found.group(1);
    }

    private MvcResult useLink(String code) throws Exception {
        return post("/api/v1/auth/password-reset/" + code, Map.of("password", PASSWORD), null).andReturn();
    }

    private int staffRows() {
        return admin.queryForObject("select count(*) from platform_staff", Integer.class);
    }

    @Test
    @DisplayName("CA1: a lista traz só os ativos com os cinco dados; sem sessão 401; Suporte e Coordenador 403 nas três rotas, sem gravar")
    void permissionAndList() throws Exception {
        Cookie owner = staff("OWNER");
        UUID support = invite(owner, "suporte@x.test", "SUPPORT");
        UUID off = account("antigo@x.test");
        admin.update("insert into platform_staff (account_id, role, active) values (?, 'SUPPORT', false)", off);
        JsonNode team = list(owner);
        assertThat(team).hasSize(2);
        JsonNode added = team.get(0).path("accountId").asText().equals(support.toString()) ? team.get(0) : team.get(1);
        assertThat(added.path("name").asText()).isEqualTo("Pessoa Fictícia");
        assertThat(added.path("email").asText()).isEqualTo("suporte@x.test");
        assertThat(added.path("role").asText()).isEqualTo("SUPPORT");
        assertThat(added.path("twoFactor").asBoolean()).isFalse();
        assertThat(added.path("lastAccessAt").isNull()).isTrue();

        UUID org = subscribed("Alfa");
        UUID coordinator = account("coord@x.test");
        link(coordinator, org, "COORDINATOR", "ACTIVE");
        enableTwoFactor(coordinator, "coord@x.test");
        List<Cookie> denied = new ArrayList<>();
        denied.add(staff("SUPPORT"));
        denied.add(sessionOf("coord@x.test"));
        denied.add(null);
        int rows = staffRows();
        for (Cookie session : denied) {
            int expected = session == null ? 401 : 403;
            assertThat(status(HttpMethod.GET, STAFF, null, session)).isEqualTo(expected);
            assertThat(status(HttpMethod.POST, STAFF, person("Outra", "outra@x.test", "OWNER"), session)).isEqualTo(expected);
            assertThat(status(HttpMethod.POST, STAFF + "/" + support + "/deactivation", null, session)).isEqualTo(expected);
        }
        assertThat(staffRows()).isEqualTo(rows);
        assertThat(list(owner)).hasSize(3);
    }

    @Test
    @DisplayName("CA2: e-mail sem conta cria conta sem senha e link de 7 dias; o painel exige as duas etapas; link usado é recusado")
    void newAccount() throws Exception {
        Cookie owner = staff("OWNER");
        outbox.clear();
        UUID id = invite(owner, "novo@x.test", "OWNER");
        assertThat(admin.queryForMap("select status, password_hash from account where id = ?", id)).containsEntry("status", "ACTIVE").containsEntry("password_hash", null);
        assertThat(admin.queryForObject("select role from platform_staff where account_id = ? and active", String.class, id)).isEqualTo("OWNER");
        String code = code();
        clock.now = clock.now.plus(Duration.ofDays(7)).minusSeconds(60);
        MvcResult r = useLink(code);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        MvcResult gated = call(HttpMethod.GET, STAFF, null, r.getResponse().getCookie("SESSION"));
        assertThat(gated.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(gated).path("code").asText()).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");
        assertThat(body(useLink(code)).path("code").asText()).isEqualTo("RESET_LINK_INVALID");
    }

    @Test
    @DisplayName("CA2: o link vencido é recusado")
    void expiredLink() throws Exception {
        Cookie owner = staff("OWNER");
        outbox.clear();
        invite(owner, "novo@x.test", "SUPPORT");
        String code = code();
        clock.now = clock.now.plus(Duration.ofDays(7)).plusSeconds(1);
        assertThat(body(useLink(code)).path("code").asText()).isEqualTo("RESET_LINK_INVALID");
    }

    @Test
    @DisplayName("CA3: conta sem vínculo (maiúsculas diferentes) vira membro com a mesma senha e nome; aviso sem código")
    void existingAccount() throws Exception {
        Cookie owner = staff("OWNER");
        UUID existing = account("ja@x.test");
        int accounts = admin.queryForObject("select count(*) from account", Integer.class);
        outbox.clear();
        assertThat(invite(owner, "JA@X.test", "SUPPORT")).isEqualTo(existing);
        assertThat(admin.queryForMap("select name, password_hash from account where id = ?", existing)).containsEntry("name", "Nome")
                .containsEntry("password_hash", passwordHash);
        assertThat(admin.queryForObject("select count(*) from account", Integer.class)).isEqualTo(accounts);
        assertThat(mail()).contains("/entrar").doesNotContain("redefinir-senha");
        assertThat(admin.queryForObject("select count(*) from password_reset", Integer.class)).isZero();
    }

    @Test
    @DisplayName("CA4: conta desativada ou com vínculo 400 em email; membro ativo 409; sem gravação nem e-mail")
    void refused() throws Exception {
        Cookie owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        link(account("ativo@x.test"), org, "STUDENT", "ACTIVE");
        link(account("pendente@x.test"), org, "TEACHER", "PENDING");
        admin.update("update account set status = 'DEACTIVATED' where id = ?", account("desativada@x.test"));
        UUID member = account("membro@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'SUPPORT')", member);
        int rows = staffRows();
        outbox.clear();
        for (String email : new String[] {"ativo@x.test", "pendente@x.test", "desativada@x.test"}) {
            MvcResult r = call(HttpMethod.POST, STAFF, person("Alguém", email, "OWNER"), owner);
            assertThat(r.getResponse().getStatus()).as(email).isEqualTo(400);
            assertThat(body(r).path("fields").get(0).path("field").asText()).isEqualTo("email");
        }
        assertThat(status(HttpMethod.POST, STAFF, person("Alguém", "membro@x.test", "OWNER"), owner)).isEqualTo(409);
        assertThat(staffRows()).isEqualTo(rows);
        assertThat(admin.queryForObject("select role from platform_staff where account_id = ?", String.class, member)).isEqualTo("SUPPORT");
        assertThat(outbox.list()).isEmpty();
    }

    @Test
    @DisplayName("CA5: nome, e-mail e papel inválidos dão 400 no campo")
    void validation() throws Exception {
        Cookie owner = staff("OWNER");
        Map<String, Map<String, Object>> cases = Map.of(
                "name", person(" ", "a@x.test", "OWNER"),
                "email", person("Ana", "sem-arroba", "OWNER"),
                "role", person("Ana", "a@x.test", "ADMINISTRATOR"));
        for (var c : cases.entrySet()) {
            MvcResult r = call(HttpMethod.POST, STAFF, c.getValue(), owner);
            assertThat(r.getResponse().getStatus()).as(c.getKey()).isEqualTo(400);
            assertThat(body(r).path("fields").get(0).path("field").asText()).isEqualTo(c.getKey());
        }
        assertThat(status(HttpMethod.POST, STAFF, person("a".repeat(121), "a@x.test", "OWNER"), owner)).isEqualTo(400);
        assertThat(staffRows()).isEqualTo(1);
    }

    @Test
    @DisplayName("CA6, CA8: desativar encerra a sessão e o link; reconvite reativa; auditoria sem organização, só com o papel")
    void deactivate() throws Exception {
        Cookie owner = staff("OWNER");
        outbox.clear();
        UUID id = invite(owner, "sup@x.test", "SUPPORT");
        String code = code();
        String url = STAFF + "/" + id + "/deactivation";
        admin.update("update account set password_hash = ? where id = ?", passwordHash, id);
        enableTwoFactor(id, "sup@x.test");
        Cookie session = sessionOf("sup@x.test");
        assertThat(status(HttpMethod.GET, "/api/v1/platform/suggestions", null, session)).isEqualTo(200);

        assertThat(status(HttpMethod.POST, url, null, owner)).isEqualTo(204);
        assertThat(status(HttpMethod.GET, "/api/v1/platform/suggestions", null, session)).isEqualTo(401);
        assertThat(body(useLink(code)).path("code").asText()).isEqualTo("RESET_LINK_INVALID");
        assertThat(status(HttpMethod.GET, "/api/v1/platform/suggestions", null, sessionOf("sup@x.test"))).isEqualTo(403);
        assertThat(list(owner)).hasSize(1);
        assertThat(status(HttpMethod.POST, url, null, owner)).isEqualTo(404);

        assertThat(invite(owner, "sup@x.test", "OWNER")).isEqualTo(id);
        assertThat(admin.queryForObject("select role from platform_staff where account_id = ? and active", String.class, id)).isEqualTo("OWNER");

        var audits = admin.queryForList("select action, actor_type, organization_id, actor_id, after_data::text as after from audit_log "
                + "where entity_type = 'platform_staff' and entity_id = ? order by occurred_at", id.toString());
        assertThat(audits).extracting(a -> a.get("action")).containsExactlyInAnyOrder("platform_staff.invited", "platform_staff.deactivated", "platform_staff.invited");
        assertThat(audits).allSatisfy(a -> {
            assertThat(a.get("actor_type")).isEqualTo("PLATFORM_OWNER");
            assertThat(a.get("organization_id")).isNull();
            assertThat(a.get("actor_id")).isNotNull();
            assertThat((String) a.get("after")).matches("\\{\"role\": ?\"(OWNER|SUPPORT)\"\\}");
        });
    }

    @Test
    @DisplayName("CA7: desativar a si mesmo é 409; id desconhecido é 404")
    void selfAndUnknown() throws Exception {
        Cookie owner = staff("OWNER");
        UUID me = admin.queryForObject("select account_id from platform_staff", UUID.class);
        assertThat(status(HttpMethod.POST, STAFF + "/" + me + "/deactivation", null, owner)).isEqualTo(409);
        assertThat(status(HttpMethod.POST, STAFF + "/" + UUID.randomUUID() + "/deactivation", null, owner)).isEqualTo(404);
        assertThat(list(owner)).hasSize(1);
    }
}
