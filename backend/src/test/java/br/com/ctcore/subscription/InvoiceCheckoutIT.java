package br.com.ctcore.subscription;

import static br.com.ctcore.integration.PaymentMethod.BOLETO;
import static br.com.ctcore.integration.PaymentMethod.PIX;
import static br.com.ctcore.integration.PaymentStatus.APPROVED;
import static br.com.ctcore.integration.PaymentStatus.PENDING;
import static br.com.ctcore.integration.PaymentStatus.REFUSED;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1005: a fatura da assinatura na página do provedor, pelas rotas e pelo aviso (beans da aplicação, relógio real). */
class InvoiceCheckoutIT extends SubscriptionBase {
    @Autowired br.com.ctcore.payment.PaymentReconciliation reconciliation;

    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean br.com.ctcore.integration.PaymentGateway spy;

    private final ObjectMapper json = new ObjectMapper();

    private SimulatedPaymentGateway page() {
        return (SimulatedPaymentGateway) AopTestUtils.getUltimateTargetObject(gateway);
    }

    private MockHttpServletResponse send(String method, String path, AccountPrincipal who, String key) throws Exception {
        var request = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), path);
        if (key != null) request.header("Idempotency-Key", key);
        return call(request, who).getResponse();
    }

    private JsonNode start(AccountPrincipal who, UUID invoice, String key) throws Exception {
        var r = send("POST", "/api/v1/subscription/invoices/" + invoice + "/payments", who, key);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private String onBeanPage(JsonNode started, PaymentMethod method, PaymentStatus outcome) {
        String url = started.get("checkoutUrl").asText();
        return page().pay(url.substring(url.lastIndexOf('/') + 1), method, outcome).id();
    }

    private void notice(String payment) throws Exception {
        assertThat(mvc.perform(MockMvcRequestBuilders.post("/api/v1/webhooks/payments").secure(true).contentType("application/json")
                .content("{\"id\":\"" + payment + "\"}")).andReturn().getResponse().getStatus()).isEqualTo(200);
    }

    private JsonNode attempt(AccountPrincipal who, JsonNode started) throws Exception {
        var r = send("GET", "/api/v1/subscription/payments/" + started.get("attemptId").asText(), who, null);
        assertThat(r.getStatus()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private String invoiceStatus(UUID invoice) {
        return adminJdbc().queryForObject("select status from subscription_invoice where id = ?", String.class, invoice);
    }

    private List<String> alerts(Tenant t) {
        return adminJdbc().queryForList("select a.kind from platform_alerts(now(), now(), 1000000) a join organization o on o.name = a.organization_name where o.id = ?",
                String.class, t.orgId());
    }

    @Test
    @DisplayName("CA7: fatura atrasada em somente leitura paga por Pix: o aviso quita e o acesso volta sem a tarefa diária; só o Coordenador da organização lê a tentativa")
    void paidByNotice() throws Exception {
        var t = opened();
        var who = coordinator(t);
        UUID invoice = invoice(t, 0);
        clock.day("2026-07-10");
        job.runOnce();
        assertThat(status(t)).isEqualTo("READ_ONLY");
        JsonNode started = start(who, invoice, "k1");
        assertThat(start(who, invoice, "k1")).isEqualTo(started);
        assertThat(start(who, invoice, "k2")).isEqualTo(started);
        assertThat(attempt(who, started).get("result").asText()).isEqualTo("WAITING");

        String payment = onBeanPage(started, PIX, APPROVED);
        assertThat(invoiceStatus(invoice)).isEqualTo("OPEN");
        notice(payment);
        notice(payment);
        assertThat(invoiceStatus(invoice)).isEqualTo("PAID");
        assertThat(status(t)).isEqualTo("ACTIVE");
        JsonNode paid = attempt(who, started);
        assertThat(paid.get("result").asText()).isEqualTo("PAID");
        assertThat(paid.get("method").asText()).isEqualTo("PIX");
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.invoice_paid'", t.orgId())).isEqualTo(1);
        assertThat(alerts(t)).isEmpty();

        String path = "/api/v1/subscription/payments/" + started.get("attemptId").asText();
        assertThat(send("GET", path, coordinator(opened()), null).getStatus()).isEqualTo(404);
        assertThat(send("GET", path, member(t, Role.ADMINISTRATOR), null).getStatus()).isEqualTo(403);
    }

    @Test
    @DisplayName("CA10: segundo pagamento da mesma fatura vira alerta no painel da plataforma, que some quando o provedor devolve")
    void duplicate() throws Exception {
        var t = opened();
        var who = coordinator(t);
        JsonNode started = start(who, invoice(t, 0), "k1");
        notice(onBeanPage(started, PIX, APPROVED));
        String again = onBeanPage(started, PIX, APPROVED);
        notice(again);
        notice(again);
        assertThat(alerts(t)).containsExactly("DIVERGENCE");
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.invoice_duplicate'", t.orgId())).isEqualTo(1);
        page().refund(again);
        notice(again);
        assertThat(alerts(t)).isEmpty();
        assertThat(invoiceStatus(invoice(t, 0))).isEqualTo("PAID");
    }

    @Test
    @DisplayName("CA11: boleto não paga; a lista de faturas mostra vencimento e endereço; a conciliação quita quando ele é confirmado")
    void boleto() throws Exception {
        var t = opened();
        var who = coordinator(t);
        JsonNode started = start(who, invoice(t, 0), "k1");
        String payment = onBeanPage(started, BOLETO, PENDING);
        notice(payment);
        assertThat(invoiceStatus(invoice(t, 0))).isEqualTo("OPEN");
        String list = send("GET", "/api/v1/subscription/invoices", who, null).getContentAsString();
        assertThat(json.readTree(list).get(0).get("boleto").get("dueOn").asText()).isNotBlank();
        assertThat(attempt(who, started).get("boleto").get("url").asText()).isNotBlank();
        page().approve(payment);
        reconciliation.runHourly();
        assertThat(invoiceStatus(invoice(t, 0))).isEqualTo("PAID");
        assertThat(json.readTree(send("GET", "/api/v1/subscription/invoices", who, null).getContentAsString()).get(0).get("boleto").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA9: recusa e link vencido deixam a tentativa REFUSED e a fatura em aberto; a volta diz 'não concluído'")
    void refused() throws Exception {
        var t = opened();
        var who = coordinator(t);
        var refused = onPage(who, invoice(t, 0), PIX, REFUSED);
        UUID attempt = UUID.fromString(refused.reference());
        pay.apply(t.orgId(), attempt);
        assertThat(pay.status(who, attempt).result().name()).isEqualTo("NOT_COMPLETED");
        clock.now = clock.now.plusSeconds(16 * 60);
        pay.apply(t.orgId(), attempt);
        assertThat(pay.status(who, attempt).status()).isEqualTo("REFUSED");
        assertThat(invoiceStatus(invoice(t, 0))).isEqualTo("OPEN");
    }
    @Test
    @DisplayName("CA2: a falha do provedor numa fatura não derruba a conciliação; a fatura segue em aberto e a página volta para as faturas")
    void reconciliationSurvivesProviderFailure() throws Exception {
        var t = opened();
        var who = coordinator(t);
        JsonNode started = start(who, invoice(t, 0), "k1");
        String url = started.get("checkoutUrl").asText();
        String view = mvc.perform(MockMvcRequestBuilders.get("/api/v1/simulator/checkouts/" + url.substring(url.lastIndexOf('/') + 1)).secure(true))
                .andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(view).get("returnUrl").asText()).startsWith("/configuracoes/assinatura?aba=faturas&pagamento=");
        onBeanPage(started, PIX, APPROVED);
        org.mockito.Mockito.doThrow(new IllegalStateException("fora do ar")).when(spy).paymentsOf(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyString());
        reconciliation.runHourly();
        assertThat(invoiceStatus(invoice(t, 0))).isEqualTo("OPEN");
    }

}
