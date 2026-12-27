package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import jakarta.servlet.http.Cookie;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MvcResult;

/** #1010 (RNF-61): POST /api/v1/client-errors. Lives here to reuse the session helpers of AuthBase. */
@Import(AuthBase.Config.class)
@ExtendWith(OutputCaptureExtension.class)
class ClientErrorIT extends AuthBase {
    static final String URL = "/api/v1/client-errors";
    static final Map<String, String> BODY = Map.of("screen", "/alunos/:id", "error", "TypeError");

    @BeforeEach
    void data() {
        PostgresIT.truncateCascade(admin, "organization", "account", "login_attempt");
    }

    /** Account with one active link of the given role (null: no link at all). */
    Cookie sessionAs(String email, String role) throws Exception {
        UUID account = account(email);
        if (role != null) link(account, org(), role, "ACTIVE");
        return sessionOf(email);
    }

    @Test
    @DisplayName("CA10: 204 com X-Trace-Id e uma linha de log com o mesmo traceId, em qualquer perfil de qualquer organização")
    void logsWithTraceId(CapturedOutput out) throws Exception {
        for (String role : new String[] {"TEACHER", "STUDENT", null}) {
            Cookie session = sessionAs((role == null ? "none" : role.toLowerCase()) + "@example.com", role);
            MvcResult r = post(URL, BODY, session).andReturn();
            assertThat(r.getResponse().getStatus()).isEqualTo(204);
            String trace = r.getResponse().getHeader("X-Trace-Id");
            assertThat(out.getOut().lines().filter(l -> l.contains("Client screen error") && l.contains(trace)))
                    .singleElement().asString().contains("screen=/alunos/:id", "error=TypeError");
        }
    }

    @Test
    @DisplayName("CA10: sem sessão, 401; campo fora do formato ou ausente, 400, e o texto livre não vai ao log")
    void refuses(CapturedOutput out) throws Exception {
        assertThat(post(URL, BODY, null).andReturn().getResponse().getStatus()).isEqualTo(401);
        Cookie session = sessionAs("ana@example.com", "TEACHER");
        for (Map<String, String> bad : java.util.List.of(
                Map.of("screen", "/convite/abc?email=joao@example.com", "error", "TypeError"),
                Map.of("screen", "/alunos", "error", "João da Silva quebrou"),
                Map.of("screen", "/alunos"))) {
            assertThat(post(URL, bad, session).andReturn().getResponse().getStatus()).isEqualTo(400);
        }
        assertThat(out.getOut()).doesNotContain("Client screen error", "joao@example.com", "João da Silva quebrou");
    }
}
