package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1006: a tentativa guarda a conta em que foi criada; trocar a conta da unidade vale só para os próximos pagamentos. */
class PaymentAccountSwitchIT extends PaymentOnlineBase {
    @Autowired PaymentReconciliation reconciliation;

    private UUID secondAccount(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into payment_account (id, organization_id, nickname, reference, status_at) values (?, ?, 'Outra', 'acct-b', now())", id, t.orgId());
        return id;
    }

    private void use(Tenant t, UUID account) {
        adminJdbc().update("update unit_settings set payment_account_id = ? where unit_id = ?", account, t.unitId());
    }

    private UUID accountOf(UUID attempt) {
        return adminJdbc().queryForObject("select payment_account_id from payment_attempt where id = ?", UUID.class, attempt);
    }

    @Test
    @DisplayName("CA10: o boleto criado na conta A é conciliado em A depois que a unidade passa para a B")
    void pendingStaysOnItsAccount() {
        var t = connected();
        var boleto = start(t, "BOLETO", charge(t, "Maria Souza", 10000, "OPEN"));
        use(t, secondAccount(t));
        sim().approve(boleto.providerId());

        reconciliation.runHourly();

        assertThat(attemptStatus(boleto.id())).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("CA2, CA10: os próximos pagamentos nascem na conta escolhida e o link vivo da conta antiga é cancelado nela")
    void liveLinkIsReplaced() {
        var t = connected();
        UUID charge = charge(t, "Maria Souza", 10000, "OPEN");
        var first = attempts.start(t.orgId(), t.unitId(), List.of(charge), UUID.randomUUID(), SYSTEM, null);
        UUID b = secondAccount(t);
        use(t, b);

        var second = attempts.start(t.orgId(), t.unitId(), List.of(charge), UUID.randomUUID(), SYSTEM, null);

        assertThat(second.id()).isNotEqualTo(first.id());
        assertThat(accountOf(second.id())).isEqualTo(b);
        assertThat(sim().checkout(second.providerId()).accountId()).isEqualTo(b);
        assertThat(attemptStatus(first.id())).isEqualTo("CANCELED");
        assertThat(sim().checkout(first.providerId()).open()).isFalse();
    }

    @Test
    @DisplayName("CA3: sem pagamento online não há link")
    void notUsed() {
        var t = connected();
        UUID charge = charge(t, "Maria Souza", 10000, "OPEN");
        adminJdbc().update("update unit_settings set payment_account_id = null, payment_online_disabled = true where unit_id = ?", t.unitId());

        assertThatThrownBy(() -> attempts.start(t.orgId(), t.unitId(), List.of(charge), UUID.randomUUID(), SYSTEM, null))
                .isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(ErrorCode.PAYMENT_ACCOUNT_NOT_CONNECTED));
    }
}
