package br.com.ctcore.mail;

import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * RN-COM-10: who an e-mail is from: the name on top and as the sender, the address the answer goes to and, on money e-mails, the footer with the name,
 * the CNPJ (or the CPF of the holder), the address and the contact. What the academy did not fill does not show.
 */
record Letterhead(String name, String replyTo, List<String> footer) {
    /** Account e-mails and the ones from the platform to the academy. */
    static final Letterhead PLATFORM = new Letterhead("CTCore", null, List.of());

    /** Within the organization scope. The academy has one unit (RN-ORG-04). */
    static Letterhead of(JdbcClient jdbc, UUID organizationId, boolean billing) {
        return jdbc.sql("select o.name, o.holder_document, u.cnpj, u.address, u.city, u.phone, u.email from organization o "
                + "left join unit u on u.organization_id = o.id and u.active where o.id = :org order by u.name, u.id limit 1")
                .param("org", organizationId).query((rs, n) -> {
                    String name = oneLine(rs.getString("name"));
                    String email = present(rs.getString("email"));
                    if (!billing) return new Letterhead(name, email, List.of());
                    String document = document(rs.getString("cnpj"), rs.getString("holder_document"));
                    return new Letterhead(name, email, Stream.of(join(" · ", name, document),
                            join(", ", rs.getString("address"), rs.getString("city")), join(" · ", phone(rs.getString("phone")), email))
                            .filter(line -> !line.isEmpty()).toList());
                }).optional().orElse(PLATFORM);
    }

    /** No line break or control character: the name goes into the sender header. */
    private static String oneLine(String value) {
        return value.replaceAll("[\\p{Cntrl}\\u2028\\u2029]+", " ").strip();
    }

    private static String present(String value) {
        return value == null || value.isBlank() ? null : oneLine(value);
    }

    private static String join(String separator, String... parts) {
        return Stream.of(parts).map(Letterhead::present).filter(Objects::nonNull).collect(Collectors.joining(separator));
    }

    private static String document(String cnpj, String holder) {
        String digits = digits(cnpj).length() == 14 ? digits(cnpj) : digits(holder);
        if (digits.length() == 14) return "CNPJ " + digits.replaceFirst("(\\d{2})(\\d{3})(\\d{3})(\\d{4})(\\d{2})", "$1.$2.$3/$4-$5");
        if (digits.length() == 11) return "CPF " + digits.replaceFirst("(\\d{3})(\\d{3})(\\d{3})(\\d{2})", "$1.$2.$3-$4");
        return null;
    }

    private static String phone(String value) {
        String digits = digits(value);
        if (digits.length() < 10 || digits.length() > 11) return value;
        return digits.replaceFirst("(\\d{2})(\\d{4,5})(\\d{4})", "($1) $2-$3");
    }

    private static String digits(String value) {
        return value == null ? "" : value.replaceAll("\\D", "");
    }
}
