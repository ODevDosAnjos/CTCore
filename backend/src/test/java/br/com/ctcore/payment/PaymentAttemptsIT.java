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
        verify(gateway, never()).createCheckout(any(), org.mockito.ArgumentMatchers.anyLong(), any(), any());
    }

    private PaymentAttempts.Attempt link(Tenant t, UUID key, UUID... charges) {
        return attempts.start(t.orgId(), t.unitId(), List.of(charges), key, SYSTEM, null);
    }

    @Test
    @DisplayName("CA1: duas cobranças abertas viram uma tentativa de 18000 centavos com o link gravado, id enviado ao provedor como referência; a mesma chave não cria outra")
    void createsAndIsIdempotent() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        UUID b = charge(t, "João Lima", 8000, "OPEN");
        UUID key = UUID.randomUUID();
        var first = link(t, key, a, b);
        assertThat(first.id()).isEqualTo(key);
        assertThat(first.status()).isEqualTo("CREATED");
        assertThat(first.amountCents()).isEqualTo(18000);
        assertThat(first.checkoutUrl()).isEqualTo("/simulador/pagamento/" + first.providerId());
        assertThat(first.expiresAt().toInstant()).isEqualTo(NOW.plus(java.time.Duration.ofMinutes(15)));
        assertThat(count("select count(*) from payment_attempt_charge where attempt_id = ?", key)).isEqualTo(2);
        var again = link(t, key, a, b);
        assertThat(again.providerId()).isEqualTo(first.providerId());
        assertThat(again.checkoutUrl()).isEqualTo(first.checkoutUrl());
        assertThat(count("select count(*) from payment_attempt where organization_id = ?", t.orgId())).isEqualTo(1);
        verify(gateway, org.mockito.Mockito.times(1)).createCheckout(org.mockito.ArgumentMatchers.eq(key.toString()), org.mockito.ArgumentMatchers.eq(18000L), any(), any());
        var audits = adminJdbc().queryForList("select actor_type, after_data::text as after from audit_log where action = \u0027payment_attempt.created\u0027 and entity_id = ?", key.toString());
        assertThat(audits).singleElement().satisfies(r -> {
            assertThat(r).containsEntry("actor_type", "SYSTEM");
            assertThat(r.get("after").toString()).contains("18000").doesNotContain("card");
        });
    }

    @Test
    @DisplayName("CA3: o link válido das mesmas cobranças e do mesmo valor é reaproveitado; vencido, nasce outro; valor mudado cancela o antigo, também no provedor")
    void reusesOrCancels() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        var first = link(t, UUID.randomUUID(), a);
        assertThat(link(t, UUID.randomUUID(), a).id()).isEqualTo(first.id());
        expireLink(first.id());
        var second = link(t, UUID.randomUUID(), a);
        assertThat(second.id()).isNotEqualTo(first.id());
        adminJdbc().update("update charge set amount_cents = 12000 where id = ?", a);
        var third = link(t, UUID.randomUUID(), a);
        assertThat(third.id()).isNotEqualTo(second.id());
        assertThat(third.amountCents()).isEqualTo(12000);
        assertThat(attemptStatus(second.id())).isEqualTo("CANCELED");
        verify(gateway).cancelCheckout(second.providerId());
        assertThat(count("select count(*) from audit_log where action = \u0027payment_attempt.canceled\u0027 and entity_id = ?", second.id().toString())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA3: o provedor não consegue cancelar o link antigo: o novo sai assim mesmo")
    void cancelFails() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        var first = link(t, UUID.randomUUID(), a);
        org.mockito.Mockito.doThrow(new IllegalStateException("fora do ar")).when(gateway).cancelCheckout(first.providerId());
        adminJdbc().update("update charge set amount_cents = 12000 where id = ?", a);
        assertThat(link(t, UUID.randomUUID(), a).checkoutUrl()).isNotNull();
        assertThat(attemptStatus(first.id())).isEqualTo("CANCELED");
    }

    @Test
    @DisplayName("CA2: o provedor não responde: 503 e a tentativa fica gravada sem link; repetir a chave cria o link uma vez")
    void providerFails() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        UUID key = UUID.randomUUID();
        org.mockito.Mockito.doThrow(new IllegalStateException("fora do ar")).when(gateway).createCheckout(any(), org.mockito.ArgumentMatchers.anyLong(), any(), any());
        assertThatThrownBy(() -> link(t, key, a)).isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(ErrorCode.PAYMENT_UNAVAILABLE));
        assertThat(count("select count(*) from payment_attempt where id = ? and provider_id is null and status = \u0027CREATED\u0027", key)).isEqualTo(1);
        org.mockito.Mockito.reset(gateway);
        assertThat(link(t, key, a).checkoutUrl()).isNotBlank();
        assertThat(count("select count(*) from payment_attempt where organization_id = ?", t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA4: a página recebe os meios ligados na unidade mais o saldo; o desligado fica fora; pago com saldo, a baixa e o recibo levam o meio")
    void methodsOfTheUnit() {
        var t = connected();
        adminJdbc().update("update unit_settings set online_bank_slip_enabled = false where unit_id = ?", t.unitId());
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = link(t, UUID.randomUUID(), a);
        assertThat(sim().checkoutMethods(attempt.providerId())).containsExactlyInAnyOrder(PaymentMethod.PIX, PaymentMethod.CREDIT_CARD, PaymentMethod.DEBIT_CARD,
                PaymentMethod.MP_BALANCE);
        sim().pay(attempt.providerId(), PaymentMethod.MP_BALANCE, br.com.ctcore.integration.PaymentStatus.APPROVED);
        assertThat(confirmations.apply(t.orgId(), attempt.id())).isEqualTo(PaymentConfirmations.Result.APPLIED);
        assertThat(adminJdbc().queryForObject("select method from payment where charge_id = ?", String.class, a)).isEqualTo("MP_BALANCE");
        assertThat(ReceiptPdf.method("MP_BALANCE")).isEqualTo("Saldo do Mercado Pago");
    }

    @Test
    @DisplayName("RF-PAG-01 CA8: desligar o meio na unidade não derruba o link já criado, que continua confirmado")
    void switchedOffLaterStillConfirms() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        var kept = start(t, "CREDIT_CARD", a);
        adminJdbc().update("update unit_settings set online_credit_card_enabled = false where unit_id = ?", t.unitId());
        sim().approve(kept.providerId());
        assertThat(confirmations.apply(t.orgId(), kept.id())).isEqualTo(PaymentConfirmations.Result.APPLIED);
        assertThat(attemptStatus(kept.id())).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("CA2: sem cobranças ou repetidas é recusado como entrada inválida e nada é gravado")
    void invalidInput() {
        var t = connected();
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        assertThatThrownBy(() -> link(t, UUID.randomUUID())).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> attempts.start(t.orgId(), t.unitId(), null, UUID.randomUUID(), SYSTEM, null)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> link(t, UUID.randomUUID(), a, a)).isInstanceOf(ApiValidationException.class);
        assertThat(count("select count(*) from payment_attempt")).isZero();
        verify(gateway, never()).createCheckout(any(), org.mockito.ArgumentMatchers.anyLong(), any(), any());
    }

    @Test
    @DisplayName("Issue 102 (D1): a tentativa guarda a conta que iniciou o pagamento; sem conta (sistema), fica nula")
    void storesPayerAccount() {
        var t = connected();
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pagador Sintético', 'ACTIVE')", account, "att-" + account + "@example.com");
        UUID key = UUID.randomUUID();
        attempts.start(t.orgId(), t.unitId(), List.of(charge(t, "Maria Souza", 10000, "OPEN")), key,
                new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.ACCOUNT, account, "STUDENT"), null);
        assertThat(adminJdbc().queryForObject("select created_by_account_id from payment_attempt where id = ?", UUID.class, key)).isEqualTo(account);
        UUID system = start(t, "PIX", charge(t, "João Lima", 8000, "OPEN")).id();
        assertThat(adminJdbc().queryForObject("select created_by_account_id from payment_attempt where id = ?", UUID.class, system)).isNull();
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
        assertThatThrownBy(() -> attempts.start(t.orgId(), UUID.randomUUID(), List.of(open), UUID.randomUUID(), SYSTEM, null))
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
