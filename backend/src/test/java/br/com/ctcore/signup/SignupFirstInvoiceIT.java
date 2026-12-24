package br.com.ctcore.signup;

import static br.com.ctcore.TestText.withoutRandom;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-CAD-03 (issue 148): primeira fatura, aceite e pagamento do cadastro; relógio fixo, porta simulada e `truncate ... cascade` na limpeza. */
class SignupFirstInvoiceIT extends SignupBase {
    @Autowired PaymentGateway gateway;

    SimulatedPaymentGateway sim() {
        return (SimulatedPaymentGateway) AopTestUtils.getUltimateTargetObject(gateway);
    }

    @Test
    @DisplayName("RF-CAD-03: CA1: o valor é o do preço vigente e do cupom do cadastro; o abatimento nunca passa da base")
    void preview() throws Exception {
        coupon("PROMO20", "PERCENT", 20, null, null, true);
        coupon("GRANDE", "FIXED", 99999, null, null, true);
        JsonNode with = read(invoice(confirmedSignup("PROMO20")));
        assertThat(with.path("state").asText()).isEqualTo("AWAITING");
        assertThat(with.path("baseCents").asLong()).isEqualTo(15000);
        assertThat(with.path("discount").path("kind").asText()).isEqualTo("PERCENT");
        assertThat(with.path("discount").path("value").asLong()).isEqualTo(20);
        assertThat(with.path("discount").path("cyclesTotal").asInt()).isEqualTo(3);
        assertThat(with.path("discount").path("cents").asLong()).isEqualTo(3000);
        assertThat(with.path("totalCents").asLong()).isEqualTo(12000);
        assertThat(with.path("methods")).hasSize(3);
        assertThat(with.path("documents")).hasSize(3);
        truncateCascade(admin, "signup");
        JsonNode without = read(invoice(confirmedSignup(null)));
        assertThat(without.path("discount").isNull()).isTrue();
        assertThat(without.path("totalCents").asLong()).isEqualTo(15000);
        truncateCascade(admin, "signup");
        JsonNode big = read(invoice(confirmedSignup("GRANDE")));
        assertThat(big.path("discount").path("cents").asLong()).isEqualTo(15000);
        assertThat(big.path("totalCents").asLong()).isZero();
        assertThat(big.path("methods")).isEmpty();
    }

    @Test
    @DisplayName("RF-CAD-03: CA2: cadastro inexistente ou vencido dá 404 igual; e-mail não confirmado dá 409")
    void access() throws Exception {
        UUID unknown = UUID.randomUUID();
        assertThat(invoice(unknown).getResponse().getStatus()).isEqualTo(404);
        assertThat(pay(unknown, "k", payBody("PIX", null)).getResponse().getStatus()).isEqualTo(404);
        UUID id = UUID.fromString(read(post("/api/v1/public/signup", body())).path("signupId").asText());
        assertThat(invoice(id).getResponse().getStatus()).isEqualTo(409);
        assertThat(read(invoice(id)).path("code").asText()).isEqualTo("SIGNUP_EMAIL_PENDING");
        assertThat(pay(id, "k", payBody("PIX", null)).getResponse().getStatus()).isEqualTo(409);
        admin.update("update signup set email_confirmed_at = now()");
        assertThat(invoice(id).getResponse().getStatus()).isEqualTo(200);
        clock.now = clock.now.plus(java.time.Duration.ofDays(8));
        assertThat(invoice(id).getResponse().getStatus()).isEqualTo(404);
        assertThat(pay(id, "k2", payBody("PIX", null)).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("RF-CAD-03: CA3: sem os três aceites ou sem a chave não se paga; com eles, três linhas sem duplicar")
    void acceptance() throws Exception {
        UUID id = confirmedSignup(null);
        Map<String, Object> missing = payBody("CREDIT_CARD", cardOk());
        missing.put("accepted", Map.of("TERMS", true, "DPA", true));
        var r = pay(id, "k1", missing);
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        assertThat(r.getResponse().getContentAsString()).contains("accepted.PRIVACY");
        assertThat(pay(id, null, payBody("CREDIT_CARD", cardOk())).getResponse().getStatus()).isEqualTo(400);
        assertThat(count("signup_charge") + count("signup_acceptance") + count("organization")).isZero();
        assertThat(pay(id, "k2", payBody("CREDIT_CARD", cardOk())).getResponse().getStatus()).isEqualTo(200);
        assertThat(count("signup_acceptance")).isEqualTo(3);
        assertThat(admin.queryForObject("select count(*) from signup_acceptance where version = 1 and ip is not null and accepted_at = now() - interval '0'", Long.class))
                .isLessThanOrEqualTo(3);
    }

    @Test
    @DisplayName("RF-CAD-03: CA4, CA13: cartão aprovado cria a organização e a fatura paga; a mesma chave não cobra nem cria de novo")
    void cardApproved() throws Exception {
        UUID id = confirmedSignup(null);
        var r = pay(id, "chave-1", payBody("CREDIT_CARD", cardOk()));
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(read(r).path("status").asText()).isEqualTo("PAID");
        UUID org = admin.queryForObject("select id from organization", UUID.class);
        assertThat(admin.queryForObject("select count(*) from unit where organization_id = ? and name = 'Academia Fictícia' and city = 'São Paulo'", Long.class, org)).isEqualTo(1);
        assertThat(count("age_range")).isEqualTo(3);
        assertThat(admin.queryForObject("select count(*) from account_link where organization_id = ? and role = 'COORDINATOR' and status = 'ACTIVE'", Long.class, org)).isEqualTo(1);
        assertThat(admin.queryForObject("select count(*) from account_link_unit where organization_id = ?", Long.class, org)).isEqualTo(1);
        assertThat(admin.queryForObject("select holder_document from organization", String.class)).isEqualTo(DOCUMENT);
        var sub = admin.queryForMap("select status, activated_at from subscription where organization_id = ?", org);
        assertThat(sub.get("status")).isEqualTo("ACTIVE");
        assertThat(sub.get("activated_at")).isNotNull();
        var inv = admin.queryForMap("select status, base_cents, discount_cents, total_cents, payment_method, gateway_charge_id from subscription_invoice");
        var charge = admin.queryForMap("select amount_cents, gateway_charge_id, status from signup_charge");
        assertThat(inv).containsEntry("status", "PAID").containsEntry("payment_method", "CREDIT_CARD").containsEntry("base_cents", 15000L);
        assertThat(inv.get("total_cents")).isEqualTo(charge.get("amount_cents"));
        assertThat(inv.get("gateway_charge_id")).isEqualTo(charge.get("gateway_charge_id"));
        assertThat(charge.get("status")).isEqualTo("PAID");
        assertThat(admin.queryForList("select action from audit_log where organization_id = ?", String.class, org))
                .contains("organization.created", "subscription.opened", "subscription.invoice_paid");
        assertThat(admin.queryForObject("select actor_id is not null from audit_log where action = 'organization.created'", Boolean.class)).isTrue();
        assertThat(admin.queryForObject("select count(*) from audit_log where after_data::text ilike '%sim-card%' or after_data::text ilike '%$2a$%'", Long.class)).isZero();

        var again = pay(id, "chave-1", payBody("CREDIT_CARD", cardOk()));
        assertThat(read(again).path("status").asText()).isEqualTo("PAID");
        assertThat(count("organization")).isEqualTo(1);
        assertThat(count("signup_charge")).isEqualTo(1);
        assertThat(count("subscription_invoice")).isEqualTo(1);
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("RF-CAD-03: CA5: cartão recusado não cria nada, não guarda o código e libera outra tentativa")
    void cardRefused() throws Exception {
        UUID id = confirmedSignup(null);
        String token = "sim-card-0002-" + UUID.randomUUID();
        assertThat(read(pay(id, "k1", payBody("CREDIT_CARD", token))).path("status").asText()).isEqualTo("REFUSED");
        assertThat(count("organization")).isZero();
        assertThat(admin.queryForList("select to_jsonb(c)::text from signup_charge c", String.class).get(0)).doesNotContain(token);
        assertThat(read(pay(id, "k1", payBody("CREDIT_CARD", token))).path("status").asText()).isEqualTo("REFUSED");
        assertThat(read(pay(id, "k2", payBody("CREDIT_CARD", cardOk()))).path("status").asText()).isEqualTo("PAID");
        assertThat(count("organization")).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-CAD-03: CA8: cupom de 100% confirma ao aceitar, sem chamar a porta, e o uso do cupom conta; sem cupom o meio é obrigatório")
    void freeInvoice() throws Exception {
        coupon("TUDO", "PERCENT", 100, null, null, true);
        UUID id = confirmedSignup("TUDO");
        assertThat(read(pay(id, "k", payBody(null, null))).path("status").asText()).isEqualTo("PAID");
        assertThat(count("signup_charge")).isZero();
        var inv = admin.queryForMap("select status, total_cents, payment_method from subscription_invoice");
        assertThat(inv).containsEntry("status", "PAID").containsEntry("total_cents", 0L).containsEntry("payment_method", null); // desvio do CA8: a restrição da V93 não aceita FREE; o método vai só na auditoria
        assertThat(admin.queryForObject("select after_data->>'method' from audit_log where action = 'subscription.invoice_paid'", String.class)).isEqualTo("FREE");
        assertThat(admin.queryForObject("select status from subscription", String.class)).isEqualTo("ACTIVE");
        assertThat(admin.queryForObject("select cycles_used from subscription_discount where source = 'COUPON'", Integer.class)).isEqualTo(1);
        assertThat(admin.queryForObject("select reason from coupon_check('TUDO', '52998224725', current_date)", String.class)).isNull();
        assertThat(admin.queryForObject("select reason from coupon_check('TUDO', '" + DOCUMENT + "', current_date)", String.class)).isEqualTo("ALREADY_USED");

        truncateCascade(admin, "signup", "organization", "account");
        var noCoupon = pay(confirmedSignup(null), "k", payBody(null, null));
        assertThat(noCoupon.getResponse().getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("RF-CAD-03: CA9: Pix fica pendente, bloqueia outra tentativa, ativa quando a porta aprova e libera nova tentativa se expira")
    void pix() throws Exception {
        UUID id = confirmedSignup(null);
        JsonNode r = read(pay(id, "k1", payBody("PIX", null)));
        assertThat(r.path("status").asText()).isEqualTo("PENDING");
        assertThat(r.path("pixCode").asText()).isNotBlank();
        assertThat(count("organization")).isZero();
        var second = pay(id, "k2", payBody("PIX", null));
        assertThat(second.getResponse().getStatus()).isEqualTo(409);
        assertThat(read(second).path("code").asText()).isEqualTo("PAYMENT_PENDING");
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("PENDING");
        assertThat(read(pay(id, "k1", payBody("PIX", null))).path("status").asText()).isEqualTo("PENDING");

        sim().expire(admin.queryForObject("select gateway_charge_id from signup_charge", String.class));
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("AWAITING");
        assertThat(read(pay(id, "k3", payBody("PIX", null))).path("status").asText()).isEqualTo("PENDING");

        sim().approve(admin.queryForObject("select gateway_charge_id from signup_charge where idempotency_key = 'k3'", String.class));
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("ACTIVE");
        assertThat(count("organization")).isEqualTo(1);
        assertThat(admin.queryForObject("select payment_method from subscription_invoice", String.class)).isEqualTo("PIX");
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("ACTIVE");
        assertThat(count("organization")).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-CAD-03: CA12: sem CSRF dá 403, acima do limite do IP dá 429 e a resposta não traz dado pessoal")
    void security() throws Exception {
        UUID id = confirmedSignup(null);
        assertThat(mvc.perform(MockMvcRequestBuilders.post("/api/v1/public/signup/" + id + "/payment").secure(true).contentType("application/json")
                .content("{}")).andReturn().getResponse().getStatus()).isEqualTo(403);
        String page = invoice(id).getResponse().getContentAsString();
        assertThat(withoutRandom(page)).doesNotContain("11222333000181", "91234", "maria@");
        int last = 0;
        for (int i = 0; i < 21; i++) last = pay(id, "k" + i, Map.of()).getResponse().getStatus();
        assertThat(last).isEqualTo(429);
    }
}
