package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio da issue 133: duas organizações com assinatura, a equipe em modo suporte e o Coordenador de cada uma. */
abstract class SupportBase extends PlatformActionsBase {
    static final String ENTER = "/api/v1/platform/support";
    static final String ACCESS = "/api/v1/support-access";
    static final String REASON = "Correção pedida pela academia";

    Cookie member(String role, UUID org, UUID... units) throws Exception {
        String email = role.toLowerCase() + "-" + UUID.randomUUID() + "@x.test";
        UUID id = account(email);
        UUID link = link(id, org, role, "ACTIVE");
        for (UUID unit : units) admin.update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, org, unit);
        enableTwoFactor(id, email);
        return sessionOf(email);
    }

    Cookie supporting(UUID org) throws Exception {
        Cookie session = staff("SUPPORT");
        assertThat(call(HttpMethod.POST, ENTER, Map.of("organizationId", org), session).getResponse().getStatus()).isEqualTo(200);
        return session;
    }

    MvcResult write(HttpMethod method, String url, Object body, Cookie session, String reason) throws Exception {
        var request = MockMvcRequestBuilders.request(method, url);
        if (reason != null) request.header("X-Support-Reason", URLEncoder.encode(reason, StandardCharsets.UTF_8).replace("+", "%20"));
        return send(request, body, session).andReturn();
    }

    int status(HttpMethod method, String url, Cookie session) throws Exception {
        return call(method, url, null, session).getResponse().getStatus();
    }

    String code(MvcResult result) throws Exception {
        return body(result).path("code").asText();
    }

    List<String> actions(UUID org) {
        return admin.queryForList("select action from audit_log where organization_id = ? order by occurred_at, id", String.class, org);
    }
}
