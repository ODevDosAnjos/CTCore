package br.com.ctcore.billing;

import br.com.ctcore.identity.Codes;
import java.sql.Types;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-COB-21 (issue 1290): the payment link of a charge that opens without login. The code is an HMAC, with a server secret, of the charge and of who pays
 * it, so every e-mail of the charge carries the same link and the database keeps only its SHA-256. Without the secret (staging only: production does not
 * start) the e-mails keep the portal link, which asks for the login. The code never goes to logs, audit or error messages. Call inside the organization's
 * transaction.
 */
@Component
public class PayLinks {
    private final JdbcClient jdbc;
    private final String baseUrl;
    private final SecretKeySpec key;

    public PayLinks(@Lazy JdbcClient jdbc, @Value("${ctcore.app.base-url}") String baseUrl, @Value("${ctcore.security.payment-link-key:}") String secret) {
        this.jdbc = jdbc;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.key = secret.isBlank() ? null : key(secret);
    }

    /** The secret as a key: base64 of at least 32 bytes. The error names only the variable, never the value nor anything about it. */
    public static SecretKeySpec key(String secret) {
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(secret.strip());
        } catch (IllegalArgumentException e) {
            bytes = new byte[0];
        }
        if (bytes.length < 32) throw new IllegalStateException("PAYMENT_LINK_KEY inválida: use base64 de 32 bytes ou mais");
        return new SecretKeySpec(bytes, "HmacSHA256");
    }

    /**
     * The address that goes in the e-mail, storing the hash of its code; without the secret, the portal address. {@code now}: the instant that says who
     * pays, the same used to choose the recipient.
     */
    public String issue(UUID org, UUID chargeId, OffsetDateTime now) {
        if (key == null) return baseUrl + "/portal/financeiro?cobranca=" + chargeId;
        UUID payer = jdbc.sql("select " + Charges.payerGuardian("c", "s") + " from charge c join student s on s.organization_id = c.organization_id "
                + "and s.id = c.student_id where c.organization_id = :org and c.id = :id").param("now", now).param("org", org).param("id", chargeId)
                .query((rs, n) -> rs.getObject(1, UUID.class)).list().get(0);
        String code = code(chargeId, payer);
        jdbc.sql("insert into charge_pay_link (organization_id, charge_id, code_hash, payer_guardian_id, created_at) values (:org, :id, :hash, :payer, :now) "
                + "on conflict (organization_id, charge_id) do update set code_hash = excluded.code_hash, payer_guardian_id = excluded.payer_guardian_id")
                .param("org", org).param("id", chargeId).param("hash", Codes.hash(code)).param("payer", payer, Types.OTHER).param("now", now).update();
        return baseUrl + "/pagar/" + code;
    }

    /** The portal page where several charges are paid at once, after the login. */
    public String portal() {
        return baseUrl + "/portal/financeiro";
    }

    /** The code of the link already sent for the charge, only while the current secret still gives it. */
    public Optional<String> current(UUID org, UUID chargeId) {
        if (key == null) return Optional.empty();
        return jdbc.sql("select code_hash, payer_guardian_id from charge_pay_link where organization_id = :org and charge_id = :id")
                .param("org", org).param("id", chargeId)
                .query((rs, n) -> Map.entry(rs.getString(1), code(chargeId, rs.getObject(2, UUID.class)))).list().stream()
                .filter(e -> Codes.hash(e.getValue()).equals(e.getKey())).map(Map.Entry::getValue).findFirst();
    }

    /** RN-LGP-06: the links of the charges of an anonymized student stop opening. */
    public void revokeStudent(UUID org, UUID studentId) {
        jdbc.sql("delete from charge_pay_link where organization_id = :org and charge_id in (select id from charge where organization_id = :org "
                + "and student_id = :student)").param("org", org).param("student", studentId).update();
    }

    private String code(UUID chargeId, UUID payer) {
        return Codes.derived(key, "pay-link:v1|" + chargeId + "|" + (payer == null ? "student" : payer));
    }
}
