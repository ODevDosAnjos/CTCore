package br.com.ctcore.organization;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/** RF-ORG-01 / RF-ORG-04 (D2): site ou rede social; só http ou https, com host que tenha ponto, até 200 caracteres. */
final class WebLink {
    static final int MAX = 200;

    private WebLink() {}

    /** Apara; vazio ou nulo vira nulo; fora da regra lança IllegalArgumentException com a mensagem do campo. */
    static String normalize(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String value = raw.strip();
        if (value.length() > MAX) throw new IllegalArgumentException("no máximo " + MAX + " caracteres");
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            String host = uri.getHost();
            if ((scheme.equals("http") || scheme.equals("https")) && host != null && host.contains(".") && !host.startsWith(".") && !host.endsWith(".")) {
                return value;
            }
        } catch (URISyntaxException e) {
            // cai na mensagem abaixo
        }
        throw new IllegalArgumentException("URL inválida (use http:// ou https://)");
    }
}
