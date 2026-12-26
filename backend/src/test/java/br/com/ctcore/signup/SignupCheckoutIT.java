package br.com.ctcore.signup;

import static br.com.ctcore.integration.PaymentMethod.BOLETO;
import static br.com.ctcore.integration.PaymentMethod.PIX;
import static br.com.ctcore.integration.PaymentStatus.APPROVED;
import static br.com.ctcore.integration.PaymentStatus.PENDING;
import static br.com.ctcore.integration.PaymentStatus.REFUSED;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1005: a primeira fatura do cadastro na página do provedor (RN-PAG-06, RN-PAG-07, RN-CAD-04). */
class SignupCheckoutIT extends SignupBase {
    @Autowired SignupDailyJob job;
    @Autowired br.com.ctcore.payment.PaymentReconciliation reconciliation;

    private List<String> alerts() {
        return admin.queryForList("select organization_name from platform_alerts(now(), now(), 1000000) where kind = 'DIVERGENCE'", String.class);
    }

    @Test
    @DisplayName("CA3: o link válido é reaproveitado, outra chave inclusive; vencido, nasce outro; com o valor mudado, o antigo é cancelado")
    void reusesTheLink() throws Exception {
        UUID id = confirmedSignup(null);
        String first = read(pay(id, "k1", payBody())).path("checkoutUrl").asText();
        assertThat(read(pay(id, "k1", payBody())).path("checkoutUrl").asText()).isEqualTo(first);
        assertThat(read(pay(id, "k2", payBody())).path("checkoutUrl").asText()).isEqualTo(first);
        assertThat(count("signup_charge")).isEqualTo(1);
        clock.now = clock.now.plus(Duration.ofMinutes(16));
        String second = read(pay(id, "k3", payBody())).path("checkoutUrl").asText();
        assertThat(second).isNotEqualTo(first);
        coupon("METADE", "PERCENT", 50, null, null, true);
        admin.update("update signup set coupon_id = (select id from coupon) where id = ?", id);
        assertThat(read(pay(id, "k4", payBody())).path("checkoutUrl").asText()).isNotEqualTo(second);
        assertThat(admin.queryForObject("select status from signup_charge where idempotency_key = 'k3'", String.class)).isEqualTo("CANCELED");
    }

    @Test
    @DisplayName("CA18: a página simulada volta para o aceite do cadastro")
    void simulatorReturnsToSignup() throws Exception {
        UUID id = confirmedSignup(null);
        String url = read(pay(id, "k1", payBody())).path("checkoutUrl").asText();
        String view = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/v1/simulator/checkouts/" + url.substring(url.lastIndexOf('/') + 1)).secure(true)).andReturn().getResponse().getContentAsString();
        assertThat(view).contains("\"returnUrl\":\"/cadastro/aceite/" + id + "?retorno=\"");
    }

    @Test
    @DisplayName("CA9: recusa na página mostra 'não concluído'; vencido o link, a tentativa fica REFUSED, sem e-mail; sem pagar, EXPIRED")
    void refusedAndExpired() throws Exception {
        UUID id = confirmedSignup(null);
        notices.receive(onPage(id, "k1", PIX, REFUSED));
        JsonNode view = read(invoice(id));
        assertThat(view.path("result").asText()).isEqualTo("NOT_COMPLETED");
        assertThat(view.path("state").asText()).isEqualTo("PENDING");
        clock.now = clock.now.plus(Duration.ofMinutes(16));
        reconciliation.runHourly();
        assertThat(admin.queryForObject("select status from signup_charge", String.class)).isEqualTo("REFUSED");
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("AWAITING");
        pay(id, "k2", payBody());
        clock.now = clock.now.plus(Duration.ofMinutes(16));
        reconciliation.runHourly();
        assertThat(admin.queryForObject("select status from signup_charge where idempotency_key = 'k2'", String.class)).isEqualTo("EXPIRED");
        assertThat(count("organization")).isZero();
    }

    @Test
    @DisplayName("CA8, CA10: sem aviso a conciliação ativa; um segundo pagamento vira alerta no painel, que some quando o provedor devolve")
    void reconciliationAndDuplicate() throws Exception {
        UUID id = confirmedSignup(null);
        onPage(id, "k1", PIX, APPROVED);
        String status = read(pay(id, "k1", payBody())).path("status").asText();
        reconciliation.runHourly();
        assertThat(count("organization")).isEqualTo(1);
        assertThat(alerts()).isEmpty();
        assertThat(status).isEqualTo("PAID"); // o Pagar acima já viu o pagamento
        String again = sim().pay(admin.queryForObject("select checkout_id from signup_charge", String.class), PIX, APPROVED).id();
        notices.receive(again);
        notices.receive(again);
        assertThat(alerts()).containsExactly("Academia Fictícia");
        assertThat(count("subscription_invoice")).isEqualTo(1);
        assertThat(admin.queryForObject("select count(*) from audit_log where action = 'subscription.invoice_duplicate'", Long.class)).isEqualTo(1);
        sim().refund(again);
        notices.receive(again);
        assertThat(alerts()).isEmpty();
    }

    @Test
    @DisplayName("RN-CAD-03, RN-PAG-19 (issue 1175): conta recusada com o link já pago: nada nasce, a cobrança é cancelada e o dinheiro fica a devolver; aviso repetido não ativa, nem quando a recusa acaba")
    void paidWithAnUnavailableAccount() throws Exception {
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, name, password_hash, status) values (?, 'maria@exemplo.test', 'Maria', 'hash-antigo', 'ACTIVE')", account);
        UUID id = confirmedSignup(null);
        String payment = onPage(id, "k1", PIX, APPROVED);
        admin.update("insert into platform_staff (account_id, role) values (?, 'SUPPORT')", account);
        notices.receive(payment);
        notices.receive(payment);
        assertThat(count("organization") + count("account_link")).isZero();
        assertThat(admin.queryForObject("select status from signup_charge", String.class)).isEqualTo("CANCELED");
        assertThat(admin.queryForObject("select duplicate and status = 'APPROVED' from provider_payment", Boolean.class)).isTrue();
        assertThat(alerts()).containsExactly("Academia Fictícia");
        assertThat(read(pay(id, "k1", payBody())).path("code").asText()).isEqualTo("SIGNUP_ACCOUNT_UNAVAILABLE");

        admin.update("update platform_staff set active = false"); // a recusa acabou, mas a devolução pode estar em curso
        notices.receive(payment);
        reconciliation.runHourly();
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("AWAITING");
        assertThat(count("organization")).isZero();
        sim().refund(payment);
        notices.receive(payment);
        assertThat(alerts()).isEmpty();
        paidByCard(id, "k2");
        assertThat(count("organization")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA11, CA13: o boleto não paga; a tela mostra o vencimento; o cadastro vencido não é apagado antes dele; confirmado, a organização nasce")
    void boleto() throws Exception {
        UUID id = confirmedSignup(null);
        clock.now = clock.now.plus(Duration.ofDays(7)).minus(Duration.ofHours(1));
        String payment = onPage(id, "k1", BOLETO, PENDING);
        notices.receive(payment);
        JsonNode view = read(invoice(id));
        assertThat(view.path("state").asText()).isEqualTo("PENDING");
        assertThat(view.path("boleto").path("dueOn").asText()).isNotBlank();
        assertThat(view.path("boleto").path("url").asText()).isNotBlank();
        assertThat(count("organization")).isZero();
        clock.now = clock.now.plus(Duration.ofDays(1));
        assertThat(job.runOnce()).isZero();
        assertThat(count("signup")).isEqualTo(1);
        // Passado o 7º dia, a tela ainda mostra o boleto.
        assertThat(read(invoice(id)).path("boleto").path("url").asText()).isNotBlank();
        sim().approve(payment);
        notices.receive(payment);
        assertThat(count("organization")).isEqualTo(1);
        assertThat(admin.queryForObject("select payment_method from subscription_invoice", String.class)).isEqualTo("BOLETO");
    }

    @Test
    @DisplayName("CA12, CA13: boleto vencido sem pagamento volta ao normal e o cadastro vencido é apagado")
    void expiredBoleto() throws Exception {
        UUID id = confirmedSignup(null);
        onPage(id, "k1", BOLETO, PENDING);
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(count("signup")).isZero();
    }
}
