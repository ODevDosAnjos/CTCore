package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.identity.Codes;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Issue 1290 (RN-COB-21): o segredo e o código do link, sem banco. */
class PayLinksTest {

    @Test
    @DisplayName("T1: o código é o HMAC-SHA256 do vetor fixo, com 43 caracteres de base64url")
    void fixedVector() {
        assertThat(Codes.derived(PayLinks.key(PayLinkFixtures.KEY), "pay-link:v1|00000000-0000-0000-0000-000000000001|student"))
                .isEqualTo("vBIW4RZB_5CGcH9WO48wecvmPZ9BYNzAtb5ZE5kvmrg").hasSize(43);
    }

    @ParameterizedTest
    @ValueSource(strings = {"c2VncmVkby1jdXJ0bw==", "isto não é base64"})
    @DisplayName("T1: segredo curto ou que não é base64 impede a subida, sem repetir o valor no erro")
    void badSecret(String secret) {
        assertThatThrownBy(() -> new PayLinks(null, PayLinkFixtures.BASE, secret)).isInstanceOf(IllegalStateException.class)
                .hasMessage("PAYMENT_LINK_KEY inválida: use base64 de 32 bytes ou mais").hasNoCause();
    }

    @Test
    @DisplayName("T1: sem o segredo, o e-mail leva o link do portal e não há código para a volta do simulador")
    void withoutSecret() {
        UUID org = UUID.randomUUID(), charge = UUID.randomUUID();
        var links = new PayLinks(null, PayLinkFixtures.BASE, " ");
        assertThat(links.issue(org, charge, OffsetDateTime.parse("2026-12-08T12:00:00Z"))).isEqualTo("https://app.test/portal/financeiro?cobranca=" + charge);
        assertThat(links.current(org, charge)).isEmpty();
    }
}
