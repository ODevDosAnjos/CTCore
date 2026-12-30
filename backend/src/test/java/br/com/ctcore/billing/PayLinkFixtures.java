package br.com.ctcore.billing;

import br.com.ctcore.identity.Codes;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Issue 1290: o segredo fictício dos testes (32 letras "a", o mesmo de {@code application.properties}) e o link que ele dá. */
final class PayLinkFixtures {
    static final String KEY = "YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE=";
    static final String BASE = "https://app.test/";

    private PayLinkFixtures() {}

    static PayLinks links(JdbcClient jdbc) {
        return new PayLinks(jdbc, BASE, KEY);
    }

    /** O link de uma cobrança paga pelo próprio aluno. */
    static String link(UUID charge) {
        return "https://app.test/pagar/" + Codes.derived(PayLinks.key(KEY), "pay-link:v1|" + charge + "|student");
    }
}
