package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** CA7 / CA10 (banco): padrões das chaves por meio e da chave 17a, o check de ao menos um meio ligado e o motivo da perda da conexão. */
class PaymentConnectionSchemaIT extends PaymentOnlineBase {
    private static final String ROW = "select online_pix_enabled, online_credit_card_enabled, online_debit_card_enabled, online_bank_slip_enabled, "
            + "online_automatic_debit_enabled, pix_key_fallback_enabled from unit_settings where unit_id = ?";

    @Test
    @DisplayName("unidade nova: cinco meios e a chave 17a ligados, sem situação gravada")
    void defaults() {
        var t = tenant();
        assertThat(adminJdbc().queryForMap(ROW, t.unitId())).containsOnlyKeys("online_pix_enabled", "online_credit_card_enabled",
                "online_debit_card_enabled", "online_bank_slip_enabled", "online_automatic_debit_enabled", "pix_key_fallback_enabled")
                .containsValues(true);
        assertThat(adminJdbc().queryForMap("select payment_lost_reason, payment_status_at from unit_settings where unit_id = ?", t.unitId()))
                .containsEntry("payment_lost_reason", null).containsEntry("payment_status_at", null);
    }

    @Test
    @DisplayName("o banco recusa os cinco meios desligados e motivo desconhecido; um meio ligado basta")
    void checks() {
        var t = tenant();
        String off = "update unit_settings set online_pix_enabled = false, online_credit_card_enabled = false, online_debit_card_enabled = false, "
                + "online_bank_slip_enabled = false, online_automatic_debit_enabled = false where unit_id = ?";
        assertThatThrownBy(() -> adminJdbc().update(off, t.unitId())).hasMessageContaining("unit_settings_online_methods_check");
        adminJdbc().update(off.replace("online_bank_slip_enabled = false", "online_bank_slip_enabled = true"), t.unitId());
        assertThat(adminJdbc().queryForObject("select online_bank_slip_enabled from unit_settings where unit_id = ?", Boolean.class, t.unitId())).isTrue();
        assertThatThrownBy(() -> adminJdbc().update("update unit_settings set payment_lost_reason = 'OTHER' where unit_id = ?", t.unitId()))
                .hasMessageContaining("payment_lost_reason");
        adminJdbc().update("update unit_settings set payment_lost_reason = 'TOKEN_EXPIRED' where unit_id = ?", t.unitId());
    }
}
