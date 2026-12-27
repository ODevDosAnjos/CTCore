package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE-10, RNF-10 (#1177): três proxies na hospedagem da API e o front reconhecido pelo segredo. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
@TestPropertySource(properties = {"ctcore.security.proxy.trusted-hops=3", "ctcore.security.proxy.front-secret=front-de-teste"})
class ClientAddressIT extends AuthBase {
    private static final String LOGIN = "/api/v1/auth/login";
    private static final String PROXIES = ", 198.51.100.1, 10.0.0.1";

    /** Quem chama a API direto: o que ele escreveu, o endereço dele e os proxies da hospedagem. */
    private static MockHttpServletRequestBuilder direct(String url, String written, String caller) {
        return MockMvcRequestBuilders.post(url).header("X-Forwarded-Proto", "https").header("X-Forwarded-For", written + ", " + caller + PROXIES);
    }

    /** Quem entra pelo front: ele põe o endereço do visitante e o segredo; a API vê ainda a saída do front e os proxies. */
    private static MockHttpServletRequestBuilder viaFront(String url, String visitor) {
        return MockMvcRequestBuilders.post(url).header("X-Forwarded-Proto", "https").header("X-Forwarded-For", visitor + ", 198.51.100.2" + PROXIES)
                .header("X-Front-Proxy-Secret", "front-de-teste");
    }

    private int status(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return send(request, body, null).andReturn().getResponse().getStatus();
    }

    private static Map<String, String> wrong(String email) {
        return Map.of("email", email, "password", "Errada123", "challengeToken", "t");
    }

    @Test
    @DisplayName("RN-ACE-10: CA1, CA3: o cabeçalho escrito pelo visitante não escapa das 20 falhas por IP, e o IP gravado é o de quem chamou")
    void writtenHeader() throws Exception {
        for (int i = 0; i < 20; i++) {
            assertThat(status(direct(LOGIN, "192.0.2." + i, "203.0.113.7"), wrong("a" + i + "@x.com"))).isEqualTo(401);
        }
        assertThat(status(direct(LOGIN, "192.0.2.99", "203.0.113.7"), wrong("a99@x.com"))).isEqualTo(429);
        assertThat(status(direct(LOGIN, "192.0.2.98", "203.0.113.7").header("Forwarded", "for=192.0.2.97;proto=https"), wrong("a98@x.com"))).isEqualTo(429);
        assertThat(admin.queryForList("select distinct ip from login_attempt", String.class)).containsExactly("203.0.113.7");
    }

    @Test
    @DisplayName("RN-ACE-10: CA2: dois visitantes que entram pelo front não dividem o limite")
    void twoVisitors() throws Exception {
        for (int i = 0; i < 20; i++) {
            assertThat(status(viaFront(LOGIN, "203.0.113.21"), wrong("b" + i + "@x.com"))).isEqualTo(401);
        }
        assertThat(status(viaFront(LOGIN, "203.0.113.21"), wrong("b99@x.com"))).isEqualTo(429);
        assertThat(status(viaFront(LOGIN, "203.0.113.22"), wrong("b98@x.com"))).isEqualTo(401);
    }

    @Test
    @DisplayName("RN-LGP-01: CA3: a auditoria grava o endereço de quem chamou")
    void auditedAddress() throws Exception {
        link(account("d@x.com"), org(), "ADMINISTRATOR", "ACTIVE");
        Cookie session = sessionOf("d@x.com");
        send(direct("/api/v1/auth/reauth", "192.0.2.1", "203.0.113.7"), Map.of("action", "FULL_EXPORT", "password", "Errada123"), session);
        assertThat(admin.queryForList("select ip from audit_log where action = 'account.reauth_failed'", String.class)).containsExactly("203.0.113.7");
    }

    @Test
    @DisplayName("RNF-10: CA4: formulário público: o cabeçalho escrito pelo visitante não escapa do limite por hora")
    void publicForm() throws Exception {
        for (int i = 0; i < 30; i++) {
            assertThat(status(direct("/api/v1/public/signup/coupon-check", "192.0.2." + i, "203.0.113.8"), Map.of("code", "NADA"))).isEqualTo(200);
        }
        assertThat(status(direct("/api/v1/public/signup/coupon-check", "192.0.2.99", "203.0.113.8"), Map.of("code", "NADA"))).isEqualTo(429);
    }
}
