package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.AccountFixtures;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Banco: padrões das chaves por meio e da chave 17a (issue 97) e a conta de recebimento da organização (issue 1006, CA1). */
class PaymentAccountSchemaIT extends PaymentOnlineBase {
    private static final String ROW = "select online_pix_enabled, online_credit_card_enabled, online_debit_card_enabled, online_bank_slip_enabled, "
            + "pix_key_fallback_enabled from unit_settings where unit_id = ?";

    private UUID unit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", id, t.orgId(), "u-" + id);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    private String state(UUID unit) {
        return adminJdbc().queryForObject("select state from unit_payment_account where unit_id = ?", String.class, unit);
    }

    @Test
    @DisplayName("unidade nova: quatro meios e a chave 17a ligados, sem escolha de conta e não conectada sem conta na organização")
    void defaults() {
        var t = tenant();
        assertThat(adminJdbc().queryForMap(ROW, t.unitId())).containsOnlyKeys("online_pix_enabled", "online_credit_card_enabled",
                "online_debit_card_enabled", "online_bank_slip_enabled", "pix_key_fallback_enabled")
                .containsValues(true);
        assertThat(state(t.unitId())).isEqualTo("NOT_CONNECTED");
    }

    @Test
    @DisplayName("CA1: a conta padrão vale para toda unidade sem escolha, inclusive a criada depois; sem pagamento online não usa conta")
    void defaultAccount() {
        var t = tenant();
        UUID own = AccountFixtures.connect(t.unitId(), "acct-test");
        adminJdbc().update("update payment_account set is_default = true where id = ?", own);
        AccountFixtures.forget(t.unitId());
        UUID later = unit(t);
        assertThat(state(t.unitId())).isEqualTo("CONNECTED");
        assertThat(state(later)).isEqualTo("CONNECTED");
        adminJdbc().update("update unit_settings set payment_online_disabled = true where unit_id = ?", later);
        assertThat(state(later)).isEqualTo("NOT_USED");
        assertThatThrownBy(() -> adminJdbc().update("update unit_settings set payment_account_id = ? where unit_id = ?", own, later))
                .hasMessageContaining("unit_settings_payment_choice_check");
    }

    @Test
    @DisplayName("o banco recusa os quatro meios desligados, motivo desconhecido, conta alheia e apelido repetido sem distinguir maiúsculas")
    void checks() {
        var t = tenant();
        String off = "update unit_settings set online_pix_enabled = false, online_credit_card_enabled = false, online_debit_card_enabled = false, "
                + "online_bank_slip_enabled = false where unit_id = ?";
        assertThatThrownBy(() -> adminJdbc().update(off, t.unitId())).hasMessageContaining("unit_settings_online_methods_check");
        adminJdbc().update(off.replace("online_bank_slip_enabled = false", "online_bank_slip_enabled = true"), t.unitId());
        assertThatThrownBy(() -> AccountFixtures.lose(t.unitId(), "OTHER")).hasMessageContaining("lost_reason");
        String insert = "insert into payment_account (id, organization_id, nickname, reference, status_at) values (gen_random_uuid(), ?, ?, 'x', now())";
        adminJdbc().update(insert, t.orgId(), "Matriz");
        assertThatThrownBy(() -> adminJdbc().update(insert, t.orgId(), "MATRIZ")).hasMessageContaining("payment_account_nickname");
        var other = tenant();
        UUID foreign = AccountFixtures.connect(other.unitId(), "acct-test");
        assertThatThrownBy(() -> adminJdbc().update("update unit_settings set payment_account_id = ? where unit_id = ?", foreign, t.unitId()))
                .hasMessageContaining("unit_settings_payment_account_fk");
    }
}
