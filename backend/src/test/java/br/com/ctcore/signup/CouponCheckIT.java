package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CouponCheckIT extends SignupBase {
    private String check(String code, String document) throws Exception {
        var r = post("/api/v1/public/signup/coupon-check", Map.of("code", code, "document", document));
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        var body = read(r);
        return body.path("valid").asBoolean() ? "VALID" : body.path("reason").asText();
    }

    @Test
    @DisplayName("RN-CAD-08: CA9: cupom válido devolve tipo, valor e ciclos, sem diferenciar maiúsculas")
    void valid() throws Exception {
        coupon("BemVindo", "PERCENT", 10, "2026-12-16", null, true);
        var r = read(post("/api/v1/public/signup/coupon-check", Map.of("code", "bEMvINDO", "document", "")));
        assertThat(r.path("valid").asBoolean()).isTrue();
        assertThat(r.path("kind").asText()).isEqualTo("PERCENT");
        assertThat(r.path("value").asLong()).isEqualTo(10);
        assertThat(r.path("cyclesTotal").asInt()).isEqualTo(3);
        assertThat(r.toString()).doesNotContain(DOCUMENT);
    }

    @Test
    @DisplayName("RN-CAD-08: CA10: inexistente, desativado, vencido, esgotado e já usado pelo titular têm o motivo certo; uso sem pagamento não conta")
    void reasons() throws Exception {
        coupon("INATIVO", "PERCENT", 10, null, null, false);
        coupon("VENCIDO", "PERCENT", 10, "2026-12-15", null, true);
        coupon("LIMITE", "FIXED", 5000, null, 1, true);
        coupon("TITULAR", "PERCENT", 10, null, null, true);
        usage("LIMITE", "99999999000191", true);
        usage("TITULAR", DOCUMENT, true);
        usage("TITULAR", "88888888000191", false);
        assertThat(check("NADA", DOCUMENT)).isEqualTo("NOT_FOUND");
        assertThat(check("inativo", DOCUMENT)).isEqualTo("INACTIVE");
        assertThat(check("vencido", DOCUMENT)).isEqualTo("EXPIRED");
        assertThat(check("limite", DOCUMENT)).isEqualTo("EXHAUSTED");
        assertThat(check("titular", DOCUMENT)).isEqualTo("ALREADY_USED");
        assertThat(check("titular", "52998224725")).isEqualTo("VALID");
        assertThat(check("titular", "")).isEqualTo("VALID");
    }

    @Test
    @DisplayName("RN-CAD-08: uso sem pagamento não esgota o cupom")
    void unpaidUseDoesNotCount() throws Exception {
        coupon("LIMITE", "FIXED", 5000, null, 1, true);
        usage("LIMITE", "99999999000191", false);
        assertThat(check("limite", DOCUMENT)).isEqualTo("VALID");
    }

    @Test
    @DisplayName("RN-CAD-01: CA13: a 31ª conferência do mesmo IP na hora dá 429")
    void rateLimit() throws Exception {
        for (int i = 0; i < 30; i++) assertThat(check("NADA", "")).isEqualTo("NOT_FOUND");
        assertThat(post("/api/v1/public/signup/coupon-check", Map.of("code", "NADA", "document", "")).getResponse().getStatus()).isEqualTo(429);
    }
}
