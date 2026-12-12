package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.integration.PaymentMethod;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-PAG-03, RN-PAG-04: criação da tentativa de pagamento online (CA2, CA3, CA4). */
class PaymentAttemptsIT extends PaymentOnlineBase {

    private void refused(Tenant t, ErrorCode code, UUID... charges) {
        int before = count("select count(*) from payment_attempt");
        assertThatThrownBy(() -> start(t, "PIX", charges)).isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(code));
        assertThat(count("select count(*) from payment_attempt")).isEqualTo(before);
        verify(gateway, never()).createCharge(any(), org.mockito.ArgumentMatchers.anyLong(), any(), any());
    }

    @Test
    @DisplayName("CA3: duas cobranças abertas viram uma tentativa de Pix de 18000 centavos com duas ligações; a mesma chave não cria outra")
    void createsAndIsIdempotent() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        UUID b = charge(t, "João Lima", 8000, "OPEN");
        UUID key = UUID.randomUUID();
        var first = attempts.start(t.orgId(), t.unitId(), List.of(a, b), "PIX", key, SYSTEM, null);
        assertThat(first.status()).isEqualTo("CREATED");
        assertThat(first.amountCents()).isEqualTo(18000);
        assertThat(first.providerId()).isNotBlank();
        assertThat(count("select count(*) from payment_attempt_charge where attempt_id = ?", key)).isEqualTo(2);
        assertThat(attempts.start(t.orgId(), t.unitId(), List.of(a, b), "PIX", key, SYSTEM, null)).isEqualTo(first);
        assertThat(count("select count(*) from payment_attempt where organization_id = ?", t.orgId())).isEqualTo(1);
        assertThat(gateway.consult(first.providerId()).amountCents()).isEqualTo(18000);
        var audits = adminJdbc().queryForList("select actor_type, after_data::text as after from audit_log where action = 'payment_attempt.created' and entity_id = ?", key.toString());
        assertThat(audits).singleElement().satisfies(r -> {
            assertThat(r).containsEntry("actor_type", "SYSTEM");
            assertThat(r.get("after").toString()).contains("18000").doesNotContain("card");
        });
        assertThat(start(t, "BOLETO", a).method()).isEqualTo("BOLETO");
    }

    @Test
    @DisplayName("Issue 102 (D1): a tentativa guarda a conta que iniciou o pagamento; sem conta (sistema), fica nula")
    void storesPayerAccount() {
        var t = connected();
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pagador Sintético', 'ACTIVE')", account, "att-" + account + "@example.com");
        UUID key = UUID.randomUUID();
        attempts.start(t.orgId(), t.unitId(), List.of(charge(t, "Maria Souza", 10000, "OPEN")), "PIX", key,
                new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.ACCOUNT, account, "STUDENT"), null);
        assertThat(adminJdbc().queryForObject("select created_by_account_id from payment_attempt where id = ?", UUID.class, key)).isEqualTo(account);
        UUID system = start(t, "PIX", charge(t, "João Lima", 8000, "OPEN")).id();
        assertThat(adminJdbc().queryForObject("select created_by_account_id from payment_attempt where id = ?", UUID.class, system)).isNull();
    }

    @Test
    @DisplayName("RF-PAG-01 CA8: meio desligado na unidade é recusado com PAYMENT_METHOD_DISABLED sem gravar nem chamar o provedor; os outros seguem; tentativa já criada continua confirmada")
    void disabledMethod() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        var kept = start(t, "CREDIT_CARD", a);
        adminJdbc().update("update unit_settings set online_credit_card_enabled = false, online_debit_card_enabled = false, online_bank_slip_enabled = false where unit_id = ?", t.unitId());
        org.mockito.Mockito.clearInvocations(gateway);
        for (String method : new String[] {"CREDIT_CARD", "DEBIT_CARD", "BOLETO"}) {
            assertThatThrownBy(() -> attempts.start(t.orgId(), t.unitId(), List.of(a), method, UUID.randomUUID(), SYSTEM, null))
                    .as(method).isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(ErrorCode.PAYMENT_METHOD_DISABLED));
        }
        verify(gateway, never()).createCharge(any(), org.mockito.ArgumentMatchers.anyLong(), any(), any());
        assertThat(count("select count(*) from payment_attempt where organization_id = ?", t.orgId())).isEqualTo(1);
        assertThat(start(t, "PIX", a).method()).isEqualTo("PIX");
        sim().approve(kept.providerId());
        assertThat(confirmations.apply(t.orgId(), kept.providerId())).isEqualTo(PaymentConfirmations.Result.APPLIED);
        assertThat(attemptStatus(kept.id())).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("CA2: meio fora da lista, sem cobranças ou repetidas é recusado como entrada inválida e nada é gravado")
    void invalidInput() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        for (String method : new String[] {"CASH", null}) {
            assertThatThrownBy(() -> start(t, method, a)).isInstanceOf(ApiValidationException.class);
        }
        assertThatThrownBy(() -> attempts.start(t.orgId(), t.unitId(), List.of(), "PIX", UUID.randomUUID(), SYSTEM, null)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> attempts.start(t.orgId(), t.unitId(), null, "PIX", UUID.randomUUID(), SYSTEM, null)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> start(t, "PIX", a, a)).isInstanceOf(ApiValidationException.class);
        assertThat(count("select count(*) from payment_attempt")).isZero();
        verify(gateway, never()).createCharge(any(), org.mockito.ArgumentMatchers.anyLong(), any(PaymentMethod.class), any());
    }

    @Test
    @DisplayName("CA2: o mês gerado e o aviso de vencimento não criam tentativa de boleto")
    void noBoletoByItself() {
        var t = connected();
        charge(t, "Maria Souza", 10000, "OPEN");
        assertThat(count("select count(*) from payment_attempt where method = 'BOLETO'")).isZero();
    }

    @Test
    @DisplayName("CA4: cobrança paga, em conferência, cancelada ou renegociada não é pagável")
    void notPayable() {
        var t = connected();
        for (String status : new String[] {"PAID", "IN_REVIEW", "CANCELED", "RENEGOTIATED"}) {
            refused(t, ErrorCode.CHARGE_NOT_PAYABLE, charge(t, "Maria " + status, 10000, status));
        }
    }

    @Test
    @DisplayName("CA4: inexistente, de outra organização, de outra unidade, valor zero, sem conta conectada ou conexão desligada")
    void otherRefusals() {
        var t = connected();
        UUID open = charge(t, "Maria Souza", 10000, "OPEN");
        refused(t, ErrorCode.NOT_FOUND, UUID.randomUUID());
        refused(t, ErrorCode.NOT_FOUND, charge(connected(), "Outra Org", 10000, "OPEN"));
        refused(t, ErrorCode.UNPROCESSABLE, charge(t, "Gratuito", 0, "OPEN"));
        UUID second = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Unidade B', ?)", second, t.orgId(), "b-" + second);
        UUID elsewhere = br.com.ctcore.billing.BillingFixtures.oneOff(adminJdbc(), t.orgId(), second,
                br.com.ctcore.billing.BillingFixtures.student(adminJdbc(), t.orgId(), second, "Outra Unidade"), 10000, "OPEN");
        refused(t, ErrorCode.CONFLICT, open, elsewhere);
        refused(t, ErrorCode.NOT_FOUND, open, UUID.randomUUID());
        assertThatThrownBy(() -> attempts.start(t.orgId(), UUID.randomUUID(), List.of(open), "PIX", UUID.randomUUID(), SYSTEM, null))
                .isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(ErrorCode.NOT_FOUND));
        adminJdbc().update("update unit_settings set payment_account_reference = null where unit_id = ?", t.unitId());
        refused(t, ErrorCode.PAYMENT_ACCOUNT_NOT_CONNECTED, open);
        adminJdbc().update("update unit_settings set payment_account_reference = ' ' where unit_id = ?", t.unitId());
        refused(t, ErrorCode.PAYMENT_ACCOUNT_NOT_CONNECTED, open);
        adminJdbc().update("update unit_settings set payment_account_reference = 'acct-test' where unit_id = ?", t.unitId());
        org.mockito.Mockito.doReturn(false).when(gateway).isEnabled();
        refused(t, ErrorCode.PAYMENT_UNAVAILABLE, open);
    }
}
