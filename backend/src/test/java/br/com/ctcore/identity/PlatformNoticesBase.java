package br.com.ctcore.identity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MvcResult;

/** Apoio da issue 142: o Dono, avisos e notas gravados pelas rotas reais (relógio dos testes: 2026-10-17, 09:00 em Brasília). */
abstract class PlatformNoticesBase extends PlatformActionsBase {
    static final String NOTICES = "/api/v1/platform/notices";
    static final String NOTES = "/api/v1/platform/release-notes";

    @AfterEach
    void cleanNotices() {
        admin.update("delete from notification");
        admin.update("delete from email_message");
        admin.update("delete from platform_notice");
        admin.update("delete from release_note");
        admin.execute("alter table audit_log disable trigger user");
        admin.update("delete from audit_log where organization_id is null");
        admin.execute("alter table audit_log enable trigger user");
    }

    static Map<String, Object> notice(String title, List<String> audience, boolean important, String startsOn, String endsOn) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("text", "Texto do aviso para a gestão.");
        m.put("audience", audience);
        m.put("important", important);
        m.put("startsOn", startsOn);
        m.put("endsOn", endsOn);
        return m;
    }

    static Map<String, Object> note(String publishedOn, String area, String title) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("publishedOn", publishedOn);
        m.put("area", area);
        m.put("title", title);
        m.put("text", "Texto da nota de versão.");
        return m;
    }

    int status(HttpMethod method, String url, Object body, Cookie session) throws Exception {
        return call(method, url, body, session).getResponse().getStatus();
    }

    JsonNode read(String url, Cookie session) throws Exception {
        MvcResult r = call(HttpMethod.GET, url, null, session);
        org.assertj.core.api.Assertions.assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return body(r);
    }

    /** Cria pelo painel e devolve o id. */
    UUID create(Cookie owner, Object body) throws Exception {
        MvcResult r = call(HttpMethod.POST, NOTICES, body, owner);
        org.assertj.core.api.Assertions.assertThat(r.getResponse().getStatus()).isEqualTo(201);
        return UUID.fromString(body(r).path("id").asText());
    }

    /** Pessoa da gestão com vínculo ativo na organização e a sessão dela. */
    Cookie member(UUID org, String role, String email) throws Exception {
        UUID id = account(email);
        link(id, org, role, "ACTIVE");
        enableTwoFactor(id, email);
        return sessionOf(email);
    }

    int audits(String action, String entityId) {
        return admin.queryForObject("select count(*) from audit_log where organization_id is null and action = ? and entity_id = ? and actor_type = 'PLATFORM_OWNER'", Integer.class, action, entityId);
    }
}
