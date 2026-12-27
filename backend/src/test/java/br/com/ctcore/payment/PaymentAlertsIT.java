package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PNL-05 (issue 1191): quando os alertas de pagamento saem do painel, e o que nunca pode acontecer ao consultar de novo um pagamento antigo. */
class PaymentAlertsIT extends PaymentOnlineBase {
    @Autowired PaymentReconciliation reconciliation;
    @Autowired PaymentNotices notices;
    @Autowired MeterRegistry registry;

    private int open(Paying a, String kind) {
        return count("select count(*) from payment_alert where attempt_id = ? and kind = ? and resolved_at is null", a.id(), kind);
    }

    private int everOpened(Paying a, String kind) {
        return count("select count(*) from payment_alert where attempt_id = ? and kind = ?", a.id(), kind);
    }

    private int notice(Paying a) throws Exception {
        return post("{\"id\":\"" + a.providerId() + "\"}").getStatus();
    }

    /** O aviso chega e a gravação falha: fica o alerta e, com o dinheiro aprovado, o caso "sem baixa". */
    private void failingNotice(Paying a) throws Exception {
        adminJdbc().execute("alter table payment add constraint payment_broken check (false) not valid");
        try {
            assertThat(notice(a)).isEqualTo(409); // recusa do banco: fora do 2xx, o provedor repete o aviso
        } finally {
            adminJdbc().execute("alter table payment drop constraint payment_broken");
        }
        assertThat(open(a, "WEBHOOK_FAILURE")).isEqualTo(1);
    }

    /** Fora do alcance da conciliação comum: criada e resolvida há mais de um mês. */
    private void old(Paying a) {
        adminJdbc().update("update payment_attempt set created_at = ?, resolved_at = case when resolved_at is null then null else cast(? as timestamptz) end where id = ?",
                Instant.parse("2026-10-20T12:00:00Z").atOffset(ZoneOffset.UTC), Instant.parse("2026-10-20T12:00:00Z").atOffset(ZoneOffset.UTC), a.id());
    }

    private void resolve(AccountPrincipal who, UUID attempt, UUID charge, String resolution) throws Exception {
        UUID id = adminJdbc().queryForObject("select id from payment_duplicate where attempt_id = ? and charge_id = ?", UUID.class, attempt, charge);
        assertThat(call(MockMvcRequestBuilders.post("/api/v1/billing/payment-cases/" + id + "/resolve").contentType("application/json")
                .content("{\"resolution\":\"" + resolution + "\"}"), who).getResponse().getStatus()).isEqualTo(204);
    }

    private AccountPrincipal manager(Tenant t) {
        return linked(t.orgId(), Role.ADMINISTRATOR, "payalert-", t.unitId());
    }

    /** Um pagamento só e um recibo só, por mais vezes que se consulte. */
    private void expectSettledOnce(UUID charge) {
        assertThat(chargeStatus(charge)).isEqualTo("PAID");
        assertThat(count("select count(*) from payment where charge_id = ?", charge)).isEqualTo(1);
        assertThat(count("select count(*) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", charge)).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-PNL-05: CA9: o provedor repete o aviso, o pagamento entra e o alerta sai")
    void repeatedNotice() throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        failingNotice(a);
        assertThat(notice(a)).isEqualTo(200);
        expectSettledOnce(c);
        assertThat(open(a, "WEBHOOK_FAILURE")).isZero();
    }

    @Test
    @DisplayName("RN-PNL-05, RN-PAG-12: CA9: falha antiga, que a conciliação comum não alcança, é consultada de madrugada: uma baixa, um recibo, e o alerta sai")
    void nightlyReachesOldAlerts() throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        failingNotice(a);
        old(a);
        var silent = start(t, "PIX", charge(t, "João Lima", 10000, "OPEN"));
        old(silent);
        clearInvocations(gateway);

        reconciliation.runNightly();
        reconciliation.runNightly();

        expectSettledOnce(c);
        assertThat(open(a, "WEBHOOK_FAILURE")).isZero();
        verify(gateway, org.mockito.Mockito.times(1)).paymentsOf(any(), eq(a.id().toString()));
        verify(gateway, never()).paymentsOf(any(), eq(silent.id().toString()));
    }

    @Test
    @DisplayName("RN-PAG-14: CA9: aviso de devolução tardia que falhou: a madrugada estorna uma vez e o alerta sai")
    void lateRefund() throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        assertThat(notice(a)).isEqualTo(200);
        old(a);
        sim().refund(a.providerId());
        adminJdbc().execute("alter table payment_refund add constraint refund_broken check (false) not valid");
        try {
            assertThat(notice(a)).isEqualTo(409); // recusa do banco: fora do 2xx, o provedor repete o aviso
        } finally {
            adminJdbc().execute("alter table payment_refund drop constraint refund_broken");
        }
        assertThat(open(a, "WEBHOOK_FAILURE")).isEqualTo(1);

        reconciliation.runNightly();
        reconciliation.runNightly();

        assertThat(chargeStatus(c)).isEqualTo("REFUNDED");
        assertThat(count("select count(*) from payment_refund")).isEqualTo(1);
        assertThat(open(a, "WEBHOOK_FAILURE")).isZero();
    }

    @Test
    @DisplayName("RN-PNL-05: preso num alerta antigo e já com baixa manual: a madrugada não dá segunda baixa nem recibo; fica a duplicidade para a gestão, e o alerta da falha sai")
    void alreadyPaidAtTheCounter() throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        failingNotice(a);
        old(a);
        payAtCounter(c);

        reconciliation.runNightly();
        reconciliation.runNightly();

        assertThat(adminJdbc().queryForList("select method from payment where charge_id = ?", String.class, c)).containsExactly("CASH");
        assertThat(count("select count(*) from receipt")).isZero(); // a baixa de balcão deste apoio não emite recibo
        assertThat(count("select count(*) from email_message where template = 'PAYMENT_CONFIRMED'")).isZero();
        assertThat(count("select count(*) from payment_duplicate where attempt_id = ? and status = 'OPEN'", a.id())).isEqualTo(1);
        assertThat(open(a, "WEBHOOK_FAILURE")).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"REFUNDED", "CREDITED"})
    @DisplayName("RN-PNL-05, RN-PAG-19: já devolvido ou usado como crédito pela gestão: o alerta sai ao fechar o caso, e a madrugada não consulta nem dá baixa")
    void alreadyDecidedByManagement(String resolution) throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        failingNotice(a);
        old(a);
        resolve(manager(t), a.id(), c, resolution);
        assertThat(open(a, "WEBHOOK_FAILURE")).isZero();
        // Mesmo que um alerta sobre: a tentativa decidida não é consultada por causa dele.
        adminJdbc().update("update payment_alert set resolved_at = null where attempt_id = ?", a.id());
        clearInvocations(gateway);

        reconciliation.runNightly();

        verify(gateway, never()).paymentsOf(any(), eq(a.id().toString()));
        assertThat(chargeStatus(c)).isEqualTo("OPEN");
        assertThat(count("select count(*) from payment")).isZero();
        assertThat(count("select count(*) from receipt")).isZero();
    }

    @Test
    @DisplayName("RN-PNL-05, RN-PAG-14: já devolvido no provedor: a madrugada não dá baixa, fecha o caso e tira o alerta")
    void alreadyRefundedAtTheProvider() throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        failingNotice(a);
        old(a);
        sim().refund(a.providerId());

        reconciliation.runNightly();
        reconciliation.runNightly();

        assertThat(chargeStatus(c)).isEqualTo("OPEN");
        assertThat(count("select count(*) from payment")).isZero();
        assertThat(count("select count(*) from receipt")).isZero();
        assertThat(count("select count(*) from payment_duplicate where attempt_id = ? and status = 'REFUNDED'", a.id())).isEqualTo(1);
        assertThat(open(a, "WEBHOOK_FAILURE")).isZero();
    }

    @Test
    @DisplayName("RN-PNL-05: CA10: com dois casos na tentativa, a divergência só sai quando o segundo fecha")
    void leavesWithTheLastCase() throws Exception {
        var t = connected();
        UUID c1 = charge(t, "Maria Souza", 10000, "OPEN"), c2 = charge(t, "João Lima", 5000, "OPEN");
        var a = start(t, "PIX", c1, c2);
        adminJdbc().update("update charge set status = 'CANCELED' where id in (?, ?)", c1, c2);
        sim().approve(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        confirmations.apply(t.orgId(), a.id());
        assertThat(open(a, "DIVERGENCE")).isEqualTo(1);
        var who = manager(t);
        resolve(who, a.id(), c1, "REFUNDED");
        assertThat(open(a, "DIVERGENCE")).isEqualTo(1);
        resolve(who, a.id(), c2, "CREDITED");
        assertThat(open(a, "DIVERGENCE")).isZero();
        assertThat(everOpened(a, "DIVERGENCE")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-PNL-05: CA10: a devolução pelo provedor fecha o caso e tira a divergência")
    void leavesWhenTheProviderGivesBack() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        adminJdbc().update("update charge set status = 'CANCELED' where id = ?", c);
        sim().approve(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        assertThat(open(a, "DIVERGENCE")).isEqualTo(1);
        sim().refund(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        assertThat(open(a, "DIVERGENCE")).isZero();
    }

    @Test
    @DisplayName("RN-PNL-05: CA11: valor diferente já decidido pela gestão não alerta de novo, embora o provedor continue dizendo o mesmo")
    void decidedDoesNotComeBack() throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        says(a, 9999, PaymentStatus.APPROVED);
        confirmations.apply(t.orgId(), a.id());
        assertThat(open(a, "DIVERGENCE")).isEqualTo(1);
        resolve(manager(t), a.id(), c, "SETTLED");
        confirmations.apply(t.orgId(), a.id());
        confirmations.apply(t.orgId(), a.id());
        assertThat(open(a, "DIVERGENCE")).isZero();
        assertThat(everOpened(a, "DIVERGENCE")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-PNL-05: CA12: divergência sem caso sai quando a consulta volta a bater; valor diferente recusado não deixa alerta")
    void leavesWhenItMatchesAgain() {
        var t = connected();
        var a = start(t, "PIX", charge(t, "Maria Souza", 10000, "OPEN"));
        says(a, 10000, PaymentStatus.APPROVED);
        confirmations.apply(t.orgId(), a.id());
        says(a, 10000, PaymentStatus.EXPIRED);
        confirmations.apply(t.orgId(), a.id());
        assertThat(open(a, "DIVERGENCE")).isEqualTo(1);
        old(a);
        says(a, 10000, PaymentStatus.APPROVED);
        reconciliation.runNightly();
        assertThat(open(a, "DIVERGENCE")).isZero();

        var b = start(t, "PIX", charge(t, "João Lima", 5000, "OPEN"));
        says(b, 4999, PaymentStatus.PENDING);
        confirmations.apply(t.orgId(), b.id());
        assertThat(open(b, "DIVERGENCE")).isEqualTo(1);
        says(b, 4999, PaymentStatus.REFUSED);
        confirmations.apply(t.orgId(), b.id());
        assertThat(open(b, "DIVERGENCE")).isZero();
    }

    private double failures() {
        return registry.counter("ctcore.webhook.failures").count();
    }

    @Test
    @DisplayName("RNF-18: CA13: cada aviso de cobrança que falha conta no registro e na métrica, com um alerta só; corpo inválido e id desconhecido não contam")
    void countsEveryFailure() throws Exception {
        var t = connected();
        var a = start(t, "PIX", charge(t, "Maria Souza", 10000, "OPEN"));
        double before = failures();
        doThrow(new IllegalStateException("provider down")).when(gateway).paymentsOf(any(), eq(a.id().toString()));
        assertThat(notice(a)).isEqualTo(500);
        assertThat(notice(a)).isEqualTo(500);
        assertThat(count("select count(*) from payment_notice where result = 'FAILED'")).isEqualTo(2);
        assertThat(open(a, "WEBHOOK_FAILURE")).isEqualTo(1);
        assertThat(failures() - before).isEqualTo(2);

        assertThat(post("{\"id\":\"\"}").getStatus()).isEqualTo(400);
        assertThat(post("{\"id\":\"desconhecido\"}").getStatus()).isEqualTo(200);
        assertThat(failures() - before).isEqualTo(2);
    }

    @Test
    @DisplayName("RNF-18: CA13: a falha do aviso de fatura da assinatura também fica registrada e conta na métrica, sem alerta de cobrança")
    void countsInvoiceFailures() {
        var t = tenant();
        UUID attempt = UUID.randomUUID(), invoice = UUID.randomUUID();
        adminJdbc().update("insert into subscription_invoice (id, organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, total_cents, status) "
                + "values (?, ?, date '2026-12-01', date '2027-01-01', date '2026-12-11', 15000, 0, 0, 0, 15000, 'OPEN')", invoice, t.orgId());
        adminJdbc().update("insert into invoice_attempt (id, organization_id, invoice_id, amount_cents, idempotency_key, expires_at, created_at) values (?, ?, ?, 15000, 'k', now(), now())",
                attempt, t.orgId(), invoice);
        doReturn(new PaymentCharge("fatura-1", 15000, PaymentStatus.APPROVED, attempt.toString(), PaymentMethod.PIX, 0, null, null, null)).when(gateway).consult(any(), eq("fatura-1"));
        doThrow(new IllegalStateException("provider down")).when(gateway).paymentsOf(any(), eq(attempt.toString()));
        double before = failures();
        assertThatThrownBy(() -> notices.receive("fatura-1")).hasMessage("provider down");
        assertThat(adminJdbc().queryForList("select result from payment_notice where organization_id = ?", String.class, t.orgId())).isEqualTo(List.of("FAILED"));
        assertThat(count("select count(*) from payment_alert")).isZero();
        assertThat(failures() - before).isEqualTo(1);
    }
}
