package br.com.ctcore.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** RN-ACE-10, RNF-10: de onde sai o endereço de quem acessa, em cada configuração. 192.0.2.1 é a conexão TCP. */
class ClientAddressFilterTest {
    static final String SECRET = "front-de-teste";

    @ParameterizedTest(name = "{0}")
    @CsvSource(delimiter = '|', nullValues = "-", value = {
            "padrão: nada do cabeçalho conta          | 0 | -              | 203.0.113.9                                        | 192.0.2.1",
            "1 proxy: vale a última entrada           | 1 | -              | 192.0.2.66, 203.0.113.9                               | 203.0.113.9",
            "3 proxies, direto na API                 | 3 | -              | 192.0.2.66, 203.0.113.9, 198.51.100.1, 10.0.0.1       | 203.0.113.9",
            "3 proxies, pelo front                    | 3 | front-de-teste | 203.0.113.9, 198.51.100.2, 198.51.100.1, 10.0.0.1  | 203.0.113.9",
            "3 proxies, front sem o segredo           | 3 | -              | 203.0.113.9, 198.51.100.2, 198.51.100.1, 10.0.0.1  | 198.51.100.2",
            "3 proxies, segredo errado                | 3 | outro          | 203.0.113.9, 198.51.100.2, 198.51.100.1, 10.0.0.1  | 198.51.100.2",
            "menos entradas que proxies               | 3 | -              | 192.0.2.66, 10.0.0.1                                  | 192.0.2.1",
            "entrada que não é IP                     | 1 | -              | 192.0.2.66, unknown                                   | 192.0.2.1",
            "entrada com porta                        | 1 | -              | 192.0.2.66, 203.0.113.9:5123                          | 192.0.2.1",
            "entrada vazia                            | 1 | -              | 192.0.2.66,                                           | 192.0.2.1",
            "IPv6 com zona, que aceita qualquer texto | 1 | -              | 192.0.2.66, fe80::1%<b>                               | 192.0.2.1",
            "IPv6                                     | 1 | -              | 192.0.2.66, 2001:db8::7                               | 2001:db8::7"})
    void address(String name, int hops, String secret, String header, String expected) throws Exception {
        MockHttpServletRequest request = request();
        request.addHeader("X-Forwarded-For", header);
        if (secret != null) request.addHeader(ClientAddressFilter.FRONT_SECRET, secret);
        HttpServletRequest seen = run(new ClientAddressFilter(hops, SECRET, false), request);
        assertThat(seen.getRemoteAddr()).isEqualTo(expected);
        assertThat(seen.getRemoteHost()).isEqualTo(expected);
    }

    @Test
    @DisplayName("cabeçalho em várias linhas é lido na ordem, e Forwarded nunca dá o endereço")
    void manyLinesAndForwarded() throws Exception {
        MockHttpServletRequest request = request();
        request.addHeader("X-Forwarded-For", "192.0.2.66");
        request.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.1");
        request.addHeader("Forwarded", "for=192.0.2.67");
        assertThat(run(new ClientAddressFilter(2, "", false), request).getRemoteAddr()).isEqualTo("203.0.113.9");
        MockHttpServletRequest only = request();
        only.addHeader("Forwarded", "for=192.0.2.67");
        assertThat(run(new ClientAddressFilter(2, "", false), only).getRemoteAddr()).isEqualTo("192.0.2.1");
    }

    @Test
    @DisplayName("sem segredo configurado, o cabeçalho do front não vale nem vazio")
    void blankSecret() throws Exception {
        MockHttpServletRequest request = request();
        request.addHeader("X-Forwarded-For", "192.0.2.66, 203.0.113.9");
        request.addHeader(ClientAddressFilter.FRONT_SECRET, "");
        assertThat(run(new ClientAddressFilter(1, " ", false), request).getRemoteAddr()).isEqualTo("203.0.113.9");
    }

    @Test
    @DisplayName("esquema, host e porta continuam vindo do proxy; o caminho não muda com o prefixo")
    void schemeHostAndPath() throws Exception {
        MockHttpServletRequest request = request();
        request.setRequestURI("/api/v1/students");
        request.addHeader("X-Forwarded-Proto", "https");
        request.addHeader("X-Forwarded-Host", "app.example");
        request.addHeader("X-Forwarded-Prefix", "/api/v1/auth");
        HttpServletRequest seen = run(new ClientAddressFilter(0, "", false), request);
        assertThat(seen.isSecure()).isTrue();
        assertThat(seen.getServerName()).isEqualTo("app.example");
        assertThat(seen.getServerPort()).isEqualTo(443);
        assertThat(seen.getRequestURI()).isEqualTo("/api/v1/students");
        assertThat(seen.getContextPath()).isEmpty();
        assertThat(seen.getRequestURL()).hasToString("https://app.example/api/v1/students");
    }

    @Test
    @DisplayName("quantidade negativa não sobe")
    void negative() {
        assertThatThrownBy(() -> new ClientAddressFilter(-1, "", false)).isInstanceOf(IllegalArgumentException.class);
    }

    private static MockHttpServletRequest request() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/x");
        request.setRemoteAddr("192.0.2.1");
        request.setRemoteHost("192.0.2.1");
        return request;
    }

    private static HttpServletRequest run(ClientAddressFilter filter, MockHttpServletRequest request) throws Exception {
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, new MockHttpServletResponse(), chain);
        return (HttpServletRequest) chain.getRequest();
    }
}
