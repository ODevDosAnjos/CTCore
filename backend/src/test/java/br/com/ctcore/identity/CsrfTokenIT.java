package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.ServletContext;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.test.web.support.WebTestUtils;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * Issue 1198 (RNF-07): o XSRF-TOKEN só muda ao entrar e ao sair. Aqui o pedido leva os cookies à mão, como o navegador: o {@code csrf()} do
 * spring-security-test troca o repositório do filtro e esconderia a troca do token.
 */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class CsrfTokenIT extends AuthBase {
    @Autowired InviteService invites;
    @Autowired CsrfTokenRepository csrfTokens;
    @Autowired ServletContext servlets;

    /** O {@code csrf()} das outras classes deixa o repositório trocado no filtro do contexto compartilhado: devolve o da produção. */
    @BeforeEach
    void productionRepository() {
        WebTestUtils.setCsrfTokenRepository(new MockHttpServletRequest(servlets), csrfTokens);
    }

    /** {@code token}: o cookie; {@code header}: o cabeçalho, que o SPA copia do cookie. */
    private MockHttpServletResponse browser(HttpMethod method, String url, Object body, Cookie session, String token, String header) throws Exception {
        var request = MockMvcRequestBuilders.request(method, url).secure(true);
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        if (session != null) request.cookie(session);
        if (token != null) request.cookie(new Cookie("XSRF-TOKEN", token));
        if (header != null) request.header("X-XSRF-TOKEN", header);
        return mvc.perform(request).andReturn().getResponse();
    }

    private MockHttpServletResponse write(HttpMethod method, String url, Object body, Cookie session, String token) throws Exception {
        return browser(method, url, body, session, token, token);
    }

    private MockHttpServletResponse read(String url, Cookie session, String token) throws Exception {
        return browser(HttpMethod.GET, url, null, session, token, null);
    }

    /** O token novo da resposta, ou nulo se ela não o trocou; nunca mais de um, nem vazio. */
    private static String renewed(MockHttpServletResponse r) {
        List<String> values = r.getHeaders("Set-Cookie").stream().filter(c -> c.startsWith("XSRF-TOKEN=")).toList();
        assertThat(values).hasSizeLessThanOrEqualTo(1);
        if (values.isEmpty()) return null;
        String value = values.get(0).substring("XSRF-TOKEN=".length()).split(";", 2)[0];
        assertThat(value).isNotBlank();
        return value;
    }

    private String firstVisit() throws Exception {
        String token = renewed(read("/api/v1/auth/session", null, null));
        assertThat(token).isNotNull();
        return token;
    }

    private MockHttpServletResponse signIn(String email, String token) throws Exception {
        return write(HttpMethod.POST, "/api/v1/auth/login", Map.of("email", email, "password", PASSWORD, "challengeToken", "t"), null, token);
    }

    private String codeIn(String marker) {
        var mails = outbox.list();
        Matcher m = Pattern.compile(marker + "/(\\S+)").matcher(mails.get(mails.size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    @Test
    @DisplayName("#1198 CA1, CA2, CA3, CA4, CA5: entrar troca o token; leitura, gravação, vínculo e senha não; sair troca, e o token novo serve para entrar de novo")
    void lifeOfTheToken() throws Exception {
        UUID ana = account("ana@x.com"), org = org();
        UUID manager = link(ana, org, "ADMINISTRATOR", "ACTIVE");
        link(ana, org(), "STUDENT", "ACTIVE");
        String planted = firstVisit();
        assertThat(renewed(read("/api/v1/auth/session", null, planted))).isNull();

        MockHttpServletResponse in = signIn("ana@x.com", planted);
        assertThat(in.getStatus()).isEqualTo(200);
        Cookie session = in.getCookie("SESSION");
        String token = renewed(in);
        assertThat(token).isNotNull().isNotEqualTo(planted);

        for (int i = 0; i < 3; i++) {
            MockHttpServletResponse r = read("/api/v1/auth/session", session, token);
            assertThat(r.getStatus()).isEqualTo(200);
            assertThat(renewed(r)).isNull();
        }
        MockHttpServletResponse chosen = write(HttpMethod.PUT, "/api/v1/auth/session/link", Map.of("linkId", manager), session, token);
        assertThat(chosen.getStatus()).isEqualTo(200);
        assertThat(renewed(chosen)).isNull();
        MockHttpServletResponse password = write(HttpMethod.POST, "/api/v1/auth/password", Map.of("currentPassword", PASSWORD, "newPassword", "Novasenha1"), session, token);
        assertThat(password.getStatus()).isEqualTo(204);
        assertThat(renewed(password)).isNull();

        // Sem o cabeçalho, com o de antes do login, com outro valor ou sem o cookie: 403, e a sessão continua.
        for (String[] pair : new String[][] {{token, null}, {token, planted}, {token, "outro-valor"}, {null, token}, {null, null}}) {
            assertThat(browser(HttpMethod.POST, "/api/v1/auth/logout", null, session, pair[0], pair[1]).getStatus()).as(pair[0] + " " + pair[1]).isEqualTo(403);
        }
        assertThat(read("/api/v1/auth/session", session, token).getStatus()).isEqualTo(200);

        MockHttpServletResponse out = write(HttpMethod.POST, "/api/v1/auth/logout", null, session, token);
        assertThat(out.getStatus()).isEqualTo(204);
        assertThat(out.getHeaders("Set-Cookie")).anyMatch(c -> c.startsWith("SESSION=") && c.contains("Max-Age=0"));
        String after = renewed(out);
        assertThat(after).isNotNull().isNotEqualTo(token);
        assertThat(read("/api/v1/auth/session", session, after).getStatus()).isEqualTo(401);
        account("bia@x.com");
        assertThat(signIn("bia@x.com", after).getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("#1198 CA3: convite, senha nova e o código das duas etapas também trocam; senha errada e o bilhete, não")
    void everyDoor() throws Exception {
        String token = firstVisit();
        var issued = invites.invite(new InviteRules.Inviter(account("coord@x.com"), Role.COORDINATOR, Set.of()), org(), "nova@x.com", "Nova", Role.ADMINISTRATOR, Set.of(), null);
        MockHttpServletResponse accepted = write(HttpMethod.POST, "/api/v1/auth/invitations/" + issued.code() + "/accept", Map.of("password", PASSWORD), null, token);
        assertThat(accepted.getStatus()).isEqualTo(200);
        assertThat(renewed(accepted)).isNotNull().isNotEqualTo(token);

        UUID ana = account("ana@x.com");
        assertThat(write(HttpMethod.POST, "/api/v1/auth/password-reset", Map.of("email", "ana@x.com", "challengeToken", "t"), null, token).getStatus()).isEqualTo(200);
        MockHttpServletResponse reset = write(HttpMethod.POST, "/api/v1/auth/password-reset/" + codeIn("redefinir-senha"), Map.of("password", PASSWORD + "x"), null, token);
        assertThat(reset.getStatus()).isEqualTo(200);
        assertThat(renewed(reset)).isNotNull().isNotEqualTo(token);

        MockHttpServletResponse wrong = signIn("ana@x.com", token); // a senha mudou acima
        assertThat(wrong.getStatus()).isEqualTo(401);
        assertThat(renewed(wrong)).isNull();

        admin.update("update account set password_hash = ? where id = ?", passwordHash, ana);
        byte[] secret = enableTwoFactor(ana, "ana@x.com");
        MockHttpServletResponse ticket = signIn("ana@x.com", token);
        assertThat(ticket.getStatus()).isEqualTo(200);
        assertThat(ticket.getCookie("SESSION")).isNull();
        assertThat(renewed(ticket)).isNull();
        MockHttpServletResponse code = write(HttpMethod.POST, "/api/v1/auth/login/two-factor",
                Map.of("ticket", json.readTree(ticket.getContentAsString()).path("ticket").asText(), "code", nextCode(secret)), null, token);
        assertThat(code.getStatus()).isEqualTo(200);
        assertThat(renewed(code)).isNotNull().isNotEqualTo(token);
    }
}
