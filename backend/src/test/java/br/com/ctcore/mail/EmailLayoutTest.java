package br.com.ctcore.mail;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class EmailLayoutTest {
    private static final Letterhead ACADEMY = new Letterhead("Academia Leão", "contato@academia.example",
            List.of("Academia Leão · CNPJ 00.000.000/0001-91", "Rua das Palmeiras, 10, Rio de Janeiro", "(21) 90000-0000 · contato@academia.example"));
    private static final EmailContent.Button PAY = new EmailContent.Button("Pagar agora", "https://a/pagar/x");

    private static String html(String text, EmailContent.Button button) {
        return EmailLayout.html(Letterhead.PLATFORM, text, List.of(), null, button);
    }

    @Test
    void buttonOnlyWithLink() {
        assertThat(html("oi", PAY)).contains("max-width:600px", "font-size:18px", "width:100%", "href=\"https://a/pagar/x\"");
        assertThat(html("oi", null)).doesNotContain("<a ").contains("oi");
    }

    @Test
    @DisplayName("#754 CA4: o botão usa a cor da marca do ctcore, o rodapé traz feito com ctcore e o texto continua escapado pelo chamador")
    void brandColorAndFooter() {
        assertThat(html("&lt;b&gt;", PAY)).contains("background:#C8462C", "feito com ctcore", "&lt;b&gt;");
        assertThat(html("oi", null)).contains("feito com ctcore").doesNotContain("<a ", "background:");
    }

    @Test
    @DisplayName("RN-COM-10: o nome da academia no alto e o rodapé com os dados dela, iguais no HTML e no texto puro")
    void letterheadInBothVersions() {
        var items = List.of(new EmailContent.Item("Ana · Jiu-Jitsu: R$ 160,00, vence hoje", new EmailContent.Button("Pagar", "https://a/pagar/1")),
                new EmailContent.Item("Bruno · Jiu-Jitsu: R$ 160,00, vence hoje\nsegunda linha", null));
        String html = EmailLayout.html(ACADEMY, "Você tem 2 cobranças em aberto.", items, "Se já pagou, desconsidere este e-mail.", null);
        assertThat(html).containsSubsequence(">Academia Leão</p>", "Você tem 2 cobranças", "Ana · Jiu-Jitsu", "href=\"https://a/pagar/1\"", "Bruno · Jiu-Jitsu", "<br>segunda linha",
                "Se já pagou", "CNPJ 00.000.000/0001-91<br>Rua das Palmeiras", "feito com ctcore");
        assertThat(EmailLayout.text(ACADEMY, "Você tem 2 cobranças em aberto.", items, "Se já pagou, desconsidere este e-mail.", null)).isEqualTo("""
                Academia Leão

                Você tem 2 cobranças em aberto.

                - Ana · Jiu-Jitsu: R$ 160,00, vence hoje
                  Pagar: https://a/pagar/1
                - Bruno · Jiu-Jitsu: R$ 160,00, vence hoje
                  segunda linha

                Se já pagou, desconsidere este e-mail.

                Academia Leão · CNPJ 00.000.000/0001-91
                Rua das Palmeiras, 10, Rio de Janeiro
                (21) 90000-0000 · contato@academia.example
                feito com ctcore
                """);
    }

    @Test
    @DisplayName("RN-COM-10: texto de pessoa é escapado no HTML e fica como é no texto puro; o endereço já escrito não se repete")
    void escapedOnlyInHtml() {
        var head = new Letterhead("A <b> & \"C\"", null, List.of());
        var items = List.of(new EmailContent.Item("<script>", null));
        assertThat(EmailLayout.html(head, "oi", items, "<i>", new EmailContent.Button("Ver", "https://a/?x=1&y=\"2\"")))
                .contains("A &lt;b&gt; &amp; &quot;C&quot;", "&lt;script&gt;", "&lt;i&gt;", "href=\"https://a/?x=1&amp;y=&quot;2&quot;\"")
                .doesNotContain("<script>", "<i>", "<b>");
        assertThat(EmailLayout.text(head, "oi", items, "<i>", new EmailContent.Button("Ver", "https://a/x"))).contains("A <b> & \"C\"", "- <script>", "<i>", "Ver: https://a/x");
        assertThat(EmailLayout.text(head, "Use o link: https://a/x", List.of(), null, new EmailContent.Button("Ver", "https://a/x")))
                .doesNotContain("Ver:").contains("Use o link: https://a/x");
    }
}
