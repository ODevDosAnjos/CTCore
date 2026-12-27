package br.com.ctcore.integration;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-PAG-10 (issue 1190, CA18): os limites da data que o provedor informa, os mesmos na cobrança, na fatura e no cadastro. */
class PaymentChargeTest {
    private static final OffsetDateTime LINK = OffsetDateTime.parse("2026-06-20T12:00:00Z"), NOW = OffsetDateTime.parse("2026-06-23T15:00:00Z");

    private static OffsetDateTime paid(String at) {
        return new PaymentCharge("p", 15000, PaymentStatus.APPROVED, "r", PaymentMethod.PIX, 0, null, null, at == null ? null : Instant.parse(at)).paidBetween(LINK, NOW);
    }

    @Test
    @DisplayName("vale a data informada; sem ela ou no futuro, agora; antes do link, a criação do link")
    void limits() {
        assertThat(paid("2026-06-21T10:00:00Z")).isEqualTo(OffsetDateTime.parse("2026-06-21T10:00:00Z"));
        assertThat(paid("2026-06-23T15:00:00Z")).isEqualTo(NOW);
        assertThat(paid(null)).isEqualTo(NOW);
        assertThat(paid("2026-06-23T15:00:01Z")).isEqualTo(NOW);
        assertThat(paid("2026-06-20T11:59:59Z")).isEqualTo(LINK);
    }
}
