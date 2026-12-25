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
}
