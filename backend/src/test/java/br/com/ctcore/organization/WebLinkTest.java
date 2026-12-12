package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class WebLinkTest {
    @Test
    @DisplayName("#627 D2: http e https com domínio passam aparados; vazio, espaços e nulo viram nulo")
    void accepts() {
        assertThat(WebLink.normalize("  https://instagram.com/academia  ")).isEqualTo("https://instagram.com/academia");
        assertThat(WebLink.normalize("http://academia.example")).isEqualTo("http://academia.example");
        assertThat(WebLink.normalize("HTTPS://www.academia.example/a?b=1")).isEqualTo("HTTPS://www.academia.example/a?b=1");
        for (String blank : new String[] {null, "", "   "}) assertThat(WebLink.normalize(blank)).isNull();
        String max = "https://a.example/" + "x".repeat(WebLink.MAX - 18);
        assertThat(WebLink.normalize(max)).hasSize(200);
    }

    @Test
    @DisplayName("#627 CA2: sem esquema, outro esquema, sem ponto no host, javascript: e acima de 200 caracteres são recusados")
    void refuses() {
        String[] bad = {"academia", "instagram.com/x", "ftp://x.example", "javascript:alert(1)", "https://localhost", "https://", "https://.example",
            "mailto:a@b.example", "https://a b.example", "https://a.example/" + "x".repeat(WebLink.MAX - 17)};
        for (String b : bad) assertThatThrownBy(() -> WebLink.normalize(b)).as(b).isInstanceOf(IllegalArgumentException.class);
    }
}
