package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1005 (CA18): as rotas da página simulada mudam o pagamento e disparam o aviso, sem sessão e sem CSRF. */
@org.springframework.context.annotation.Import(PaymentOnlineBase.FixedClock.class)
class SimulatorIT extends PortalPaymentBase {
    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.billing.PayLinks payLinks;
    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    @org.springframework.beans.factory.annotation.Autowired java.time.Clock clock;

    private MockHttpServletResponse send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.secure(true)).andReturn().getResponse();
    }

    private JsonNode act(String checkout, String body) throws Exception {
        var r = send(MockMvcRequestBuilders.post("/api/v1/simulator/checkouts/" + checkout + "/actions").contentType("application/json").content(body));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json(r);
    }

    private String chargeStatus(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }

    @Test
    @DisplayName("CA18: recusar, gerar boleto, confirmar e estornar mudam o pagamento e o aviso chega ao ctcore")
    void actions() throws Exception {
        Fx f = family("sim@portal.example");
        UUID id = UUID.randomUUID();
        assertThat(pay(f.who(), id, f.a()).getStatus()).isEqualTo(201);
        String checkout = checkoutId(id);

        JsonNode view = json(send(MockMvcRequestBuilders.get("/api/v1/simulator/checkouts/" + checkout)));
        assertThat(view.get("amountCents").asLong()).isEqualTo(10000);
        assertThat(view.get("returnUrl").asText()).isEqualTo("/portal/financeiro?pagamento=" + id + "&resultado=");

        act(checkout, "{\"action\":\"REFUSE\",\"method\":\"CREDIT_CARD\"}");
        assertThat(chargeStatus(f.a())).isEqualTo("OPEN");
        String boleto = act(checkout, "{\"action\":\"BOLETO\"}").get("payments").get(1).get("id").asText();
        assertThat(chargeStatus(f.a())).isEqualTo("OPEN");
        act(checkout, "{\"action\":\"APPROVE\",\"paymentId\":\"" + boleto + "\"}");
        assertThat(chargeStatus(f.a())).isEqualTo("PAID");
        act(checkout, "{\"action\":\"REFUND\",\"paymentId\":\"" + boleto + "\"}");
        assertThat(chargeStatus(f.a())).isEqualTo("REFUNDED");

        var again = send(MockMvcRequestBuilders.post("/api/v1/simulator/checkouts/" + checkout + "/actions").contentType("application/json")
                .content("{\"action\":\"REFUND\",\"paymentId\":\"" + boleto + "\",\"amountCents\":1}"));
        assertThat(again.getStatus()).isEqualTo(409);
        assertThat(send(MockMvcRequestBuilders.get("/api/v1/simulator/checkouts/" + UUID.randomUUID())).getStatus()).isEqualTo(404);
    }
    @Test
    @DisplayName("CA18: contestar e resolver para os dois lados mudam o pagamento; estorno maior que o que resta dá 400")
    void disputes() throws Exception {
        Fx f = family("disputa@portal.example");
        UUID id = UUID.randomUUID();
        assertThat(pay(f.who(), id, f.a()).getStatus()).isEqualTo(201);
        String checkout = checkoutId(id);
        String payment = act(checkout, "{\"action\":\"APPROVE\",\"method\":\"CREDIT_CARD\"}").get("payments").get(0).get("id").asText();
        String target = "\",\"paymentId\":\"" + payment + "\"";

        var invalid = send(MockMvcRequestBuilders.post("/api/v1/simulator/checkouts/" + checkout + "/actions").contentType("application/json")
                .content("{\"action\":\"REFUND" + target + ",\"amountCents\":999999}"));
        assertThat(invalid.getStatus()).isEqualTo(400);

        assertThat(state(act(checkout, "{\"action\":\"DISPUTE" + target + "}"))).isEqualTo("DISPUTED");
        assertThat(state(act(checkout, "{\"action\":\"RESOLVE_RECEIVER" + target + "}"))).isEqualTo("APPROVED");
        act(checkout, "{\"action\":\"DISPUTE" + target + "}");
        assertThat(state(act(checkout, "{\"action\":\"RESOLVE_PAYER" + target + "}"))).isEqualTo("CHARGED_BACK");
    }

    @Test
    @DisplayName("Issue 1290 (RN-COB-21): a tentativa aberta pelo link sem login volta para a página do link")
    void returnsToThePayLink() throws Exception {
        Fx f = family("link@portal.example");
        String link = transactions.provision(f.t().orgId(), () -> payLinks.issue(f.t().orgId(), f.a(), java.time.OffsetDateTime.now(clock)));
        String code = link.substring(link.lastIndexOf('/') + 1);
        var started = send(MockMvcRequestBuilders.post("/api/v1/public/charges/" + code + "/payments")
                .with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf()));
        assertThat(started.getStatus()).as(started.getContentAsString()).isEqualTo(201);
        String checkout = checkoutId(adminJdbc().queryForObject("select id from payment_attempt", UUID.class));

        JsonNode view = json(send(MockMvcRequestBuilders.get("/api/v1/simulator/checkouts/" + checkout)));

        assertThat(view.get("returnUrl").asText()).isEqualTo("/pagar/" + code + "?resultado=");
    }

    private static String state(JsonNode view) {
        return view.get("payments").get(0).get("status").asText();
    }

}
