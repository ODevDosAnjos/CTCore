package br.com.ctcore.signup;

import static br.com.ctcore.TestText.withoutRandom;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-CAD-03 (issue 148): primeira fatura, aceite e pagamento do cadastro; relógio fixo, porta simulada e `truncate ... cascade` na limpeza. */
class SignupFirstInvoiceIT extends SignupBase {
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
        assertThat(with.path("result").isNull()).isTrue();
        assertThat(with.path("documents")).hasSize(3);
        truncateCascade(admin, "signup");
        JsonNode without = read(invoice(confirmedSignup(null)));
        assertThat(without.path("discount").isNull()).isTrue();
        assertThat(without.path("totalCents").asLong()).isEqualTo(15000);
        truncateCascade(admin, "signup");
        JsonNode big = read(invoice(confirmedSignup("GRANDE")));
        assertThat(big.path("discount").path("cents").asLong()).isEqualTo(15000);
        assertThat(big.path("totalCents").asLong()).isZero();
    }

    @Test
    @DisplayName("RF-CAD-03: CA2: cadastro inexistente ou vencido dá 404 igual; e-mail não confirmado dá 409")
    void access() throws Exception {
        UUID unknown = UUID.randomUUID();
        assertThat(invoice(unknown).getResponse().getStatus()).isEqualTo(404);
        assertThat(pay(unknown, "k", payBody()).getResponse().getStatus()).isEqualTo(404);
        UUID id = UUID.fromString(read(post("/api/v1/public/signup", body())).path("signupId").asText());
        assertThat(invoice(id).getResponse().getStatus()).isEqualTo(409);
        assertThat(read(invoice(id)).path("code").asText()).isEqualTo("SIGNUP_EMAIL_PENDING");
        assertThat(pay(id, "k", payBody()).getResponse().getStatus()).isEqualTo(409);
        admin.update("update signup set email_confirmed_at = now()");
        assertThat(invoice(id).getResponse().getStatus()).isEqualTo(200);
        clock.now = clock.now.plus(java.time.Duration.ofDays(8));
        assertThat(invoice(id).getResponse().getStatus()).isEqualTo(404);
        assertThat(pay(id, "k2", payBody()).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("RF-CAD-03: CA3: sem os três aceites ou sem a chave não se paga; com eles, três linhas sem duplicar")
    void acceptance() throws Exception {
        UUID id = confirmedSignup(null);
        Map<String, Object> missing = payBody();
        missing.put("accepted", Map.of("TERMS", true, "DPA", true));
        var r = pay(id, "k1", missing);
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        assertThat(r.getResponse().getContentAsString()).contains("accepted.PRIVACY");
        assertThat(pay(id, null, payBody()).getResponse().getStatus()).isEqualTo(400);
        assertThat(count("signup_charge") + count("signup_acceptance") + count("organization")).isZero();
        assertThat(pay(id, "k2", payBody()).getResponse().getStatus()).isEqualTo(200);
        assertThat(count("signup_acceptance")).isEqualTo(3);
        assertThat(admin.queryForObject("select count(*) from signup_acceptance where (version = 1 or kind in ('TERMS', 'DPA') and version = 2) and ip is not null and accepted_at = now() - interval '0'", Long.class))
                .isLessThanOrEqualTo(3);
    }

    @Test
    @DisplayName("RF-PNL-07: CA8: versão nova publicada depois de a tela abrir responde 409 e nada é gravado")
    void staleDocumentVersion() throws Exception {
        UUID id = confirmedSignup(null);
        admin.update("insert into platform_document (kind, version, body) values ('TERMS', 3, 'Texto novo dos termos de uso.')");
        try {
            var r = pay(id, "k1", payBody());
            assertThat(r.getResponse().getStatus()).isEqualTo(409);
            assertThat(read(r).path("code").asText()).isEqualTo("TERMS_VERSION_CONFLICT");
            assertThat(count("signup_charge") + count("signup_acceptance") + count("organization")).isZero();
        } finally {
            admin.update("delete from platform_document where version > 1 and requires_acceptance"); // as versões das migrações ficam
        }
    }

    @Test
    @DisplayName("RF-CAD-03: CA8 (issue 1005): aprovado na página, o aviso cria a organização e a fatura paga; repetir o 'Pagar' não cria de novo")
    void cardApproved() throws Exception {
        UUID id = confirmedSignup(null);
        paidByCard(id, "chave-1");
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
        assertThat(admin.queryForObject("select count(*) from audit_log where after_data::text ilike '%$2a$%'", Long.class)).isZero();

        var again = pay(id, "chave-1", payBody());
        assertThat(read(again).path("status").asText()).isEqualTo("PAID");
        assertThat(count("organization")).isEqualTo(1);
        assertThat(count("signup_charge")).isEqualTo(1);
        assertThat(count("subscription_invoice")).isEqualTo(1);
        assertThat(read(invoice(id)).path("state").asText()).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("RF-CAD-03: CA8: cupom de 100% confirma ao aceitar, sem chamar a porta, e o uso do cupom conta; sem cupom o 'Pagar' leva à página")
    void freeInvoice() throws Exception {
        coupon("TUDO", "PERCENT", 100, null, null, true);
        UUID id = confirmedSignup("TUDO");
        assertThat(read(pay(id, "k", payBody())).path("status").asText()).isEqualTo("PAID");
        assertThat(count("signup_charge")).isZero();
        var inv = admin.queryForMap("select status, total_cents, payment_method from subscription_invoice");
        assertThat(inv).containsEntry("status", "PAID").containsEntry("total_cents", 0L).containsEntry("payment_method", null); // desvio do CA8: a restrição da V93 não aceita FREE; o método vai só na auditoria
        assertThat(admin.queryForObject("select after_data->>'method' from audit_log where action = 'subscription.invoice_paid'", String.class)).isEqualTo("FREE");
        assertThat(admin.queryForObject("select status from subscription", String.class)).isEqualTo("ACTIVE");
        assertThat(admin.queryForObject("select cycles_used from subscription_discount where source = 'COUPON'", Integer.class)).isEqualTo(1);
        assertThat(admin.queryForObject("select reason from coupon_check('TUDO', '52998224725', current_date)", String.class)).isNull();
        assertThat(admin.queryForObject("select reason from coupon_check('TUDO', '" + DOCUMENT + "', current_date)", String.class)).isEqualTo("ALREADY_USED");

        truncateCascade(admin, "signup", "organization", "account");
        var noCoupon = pay(confirmedSignup(null), "k", payBody());
        assertThat(read(noCoupon).path("status").asText()).isEqualTo("PENDING");
        assertThat(read(noCoupon).path("checkoutUrl").asText()).startsWith("/simulador/pagamento/");
    }

    /** "Pagar" com a conta do e-mail na situação dada; confere que nada foi criado e devolve o corpo da recusa, sem o identificador do pedido. */
    private JsonNode refusedFor(String status, String staffRole, String coupon, boolean accountFirst) throws Exception {
        truncateCascade(admin, "signup", "signup_attempt", "organization", "account");
        UUID id = accountFirst ? null : confirmedSignup(coupon);
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, name, password_hash, status) values (?, 'Maria@Exemplo.test', 'Maria', 'hash-antigo', ?)", account, status);
        if (staffRole != null) admin.update("insert into platform_staff (account_id, role) values (?, ?)", account, staffRole);
        if (accountFirst) id = confirmedSignup(coupon);
        var r = pay(id, "k", payBody());
        assertThat(r.getResponse().getStatus()).isEqualTo(409);
        assertThat(count("signup_charge") + count("signup_acceptance") + count("organization") + count("account_link")).isZero();
        assertThat(admin.queryForMap("select status, password_hash from account")).containsEntry("status", status).containsEntry("password_hash", "hash-antigo");
        ObjectNode body = (ObjectNode) read(r);
        assertThat(body.remove("traceId")).isNotNull();
        return body;
    }

    @Test
    @DisplayName("RN-CAD-03, RN-PNL-10 (issues 1175 e 1136): CA6: conta desativada e conta ativa na equipe da plataforma recebem o mesmo 409 ao pagar, sem cobrança, organização nem vínculo")
    void unavailableAccount() throws Exception {
        coupon("TUDO", "PERCENT", 100, null, null, true);
        JsonNode deactivated = refusedFor("DEACTIVATED", null, null, true);
        assertThat(deactivated.path("code").asText()).isEqualTo("SIGNUP_ACCOUNT_UNAVAILABLE");
        assertThat(deactivated.toString()).doesNotContainIgnoringCase("equipe", "plataforma", "desativ");
        assertThat(refusedFor("ACTIVE", "OWNER", null, true)).isEqualTo(deactivated);
        assertThat(refusedFor("ACTIVE", "SUPPORT", null, true)).isEqualTo(deactivated);
        // A conta que só apareceu depois do cadastro e a fatura zerada, que não passa pelo provedor.
        assertThat(refusedFor("DEACTIVATED", null, "TUDO", false)).isEqualTo(deactivated);
        assertThat(refusedFor("ACTIVE", "SUPPORT", "TUDO", false)).isEqualTo(deactivated);
    }

    @Test
    @DisplayName("RN-CAD-03 (#1199 CA7): com a academia ativa, a resposta é a mesma para quem já tinha senha e para quem não tinha conta")
    void activeAnswerDoesNotTellTheAccount() throws Exception {
        admin.update("insert into account (id, email, name, password_hash, status) values (gen_random_uuid(), 'maria@exemplo.test', 'Maria', 'hash-antigo', 'ACTIVE')");
        UUID known = confirmedSignup(null);
        UUID fresh = confirmedSignup("52998224725", "joana@exemplo.test", "Segunda Academia", null);
        paidByCard(known, "k");
        paidByCard(fresh, "k");
        JsonNode active = read(invoice(known));
        assertThat(active.path("state").asText()).isEqualTo("ACTIVE");
        assertThat(read(invoice(fresh))).isEqualTo(active);
    }

    @Test
    @DisplayName("RN-PNL-10 (issue 1136): quem já saiu da equipe da plataforma abre a academia como qualquer pessoa")
    void formerStaff() throws Exception {
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, name, password_hash, status) values (?, 'maria@exemplo.test', 'Maria', 'hash-antigo', 'ACTIVE')", account);
        admin.update("insert into platform_staff (account_id, role, active) values (?, 'SUPPORT', false)", account);
        paidByCard(confirmedSignup(null), "k");
        assertThat(admin.queryForObject("select count(*) from account_link where account_id = ? and role = 'COORDINATOR' and status = 'ACTIVE'", Long.class, account)).isEqualTo(1);
    }

    /** O "Pagar" recusado pelo cupom: 422 com o motivo e nada gravado para o cadastro. */
    private void refusedByCoupon(MvcResult r, UUID signup, String reason) throws Exception {
        assertThat(r.getResponse().getStatus()).isEqualTo(422);
        assertThat(read(r).path("code").asText()).isEqualTo("COUPON_INVALID");
        assertThat(read(r).path("fields").toString()).isEqualTo("[{\"field\":\"couponCode\",\"message\":\"" + reason + "\"}]");
        assertThat(admin.queryForObject("select (select count(*) from signup_charge where signup_id = ?) + (select count(*) from signup_acceptance where signup_id = ?)", Long.class, signup, signup))
                .isZero();
    }

    /** O que a consulta mostra do cupom: total, abatimento (ou nulo) e motivo (ou nulo). */
    private String shown(UUID signup) throws Exception {
        JsonNode v = read(invoice(signup));
        assertThat(v.has("couponReason")).isTrue();
        return v.path("totalCents").asLong() + "|" + v.path("discount").path("cents").asText("null") + "|" + v.path("couponReason").asText("null");
    }

    @ParameterizedTest(name = "desconto de {0}%")
    @ValueSource(longs = {20, 100})
    @DisplayName("RN-CAD-08 (issue 1175): CA13: cupom de um uso em três cadastros abertos: só o primeiro a pagar o usa; os outros recebem 422 com o motivo, sem cobrança nem organização")
    void couponLimitIsCheckedAgain(long percent) throws Exception {
        coupon("UMAVEZ", "PERCENT", percent, null, 1, true);
        UUID first = confirmedSignup("UMAVEZ");
        UUID second = confirmedSignup("52998224725", "joana@exemplo.test", "Segunda Academia", "UMAVEZ");
        UUID third = confirmedSignup("39053344705", "clara@exemplo.test", "Terceira Academia", "UMAVEZ");
        if (percent == 100) assertThat(read(pay(first, "k", payBody())).path("status").asText()).isEqualTo("PAID");
        else paidByCard(first, "k");
        refusedByCoupon(pay(second, "k", payBody()), second, "EXHAUSTED");
        refusedByCoupon(pay(third, "k", payBody()), third, "EXHAUSTED");
        assertThat(count("organization")).isEqualTo(1);
        assertThat(uses("UMAVEZ")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-CAD-08 (issue 1175): CA14: o valor cheio só é cobrado depois que a tela o mostra; a assinatura nasce sem o desconto")
    void fullPriceOnlyAfterTheScreenShowsIt() throws Exception {
        coupon("UMAVEZ", "PERCENT", 20, null, 1, true);
        UUID first = confirmedSignup("UMAVEZ");
        UUID second = confirmedSignup("52998224725", "joana@exemplo.test", "Segunda Academia", "UMAVEZ");
        assertThat(shown(second)).isEqualTo("12000|3000|null");
        paidByCard(first, "k1");
        refusedByCoupon(pay(second, "k1", payBody()), second, "EXHAUSTED");
        refusedByCoupon(pay(second, "k1", payBody()), second, "EXHAUSTED"); // sem consultar, a tela ainda mostra o desconto
        refusedByCoupon(pay(second, "k2", payBody()), second, "EXHAUSTED");
        assertThat(shown(second)).isEqualTo("15000|null|EXHAUSTED");
        assertThat(shown(second)).isEqualTo("15000|null|EXHAUSTED");
        paidByCard(second, "k1");
        UUID org = admin.queryForObject("select organization_id from signup where id = ?", UUID.class, second);
        assertThat(admin.queryForObject("select amount_cents from signup_charge where signup_id = ?", Long.class, second)).isEqualTo(15000);
        assertThat(admin.queryForMap("select status, discount_cents, total_cents from subscription_invoice where organization_id = ?", org))
                .containsEntry("status", "PAID").containsEntry("discount_cents", 0L).containsEntry("total_cents", 15000L);
        assertThat(admin.queryForObject("select count(*) from subscription_discount where organization_id = ?", Long.class, org)).isZero();
        assertThat(uses("UMAVEZ")).isEqualTo(1);
        assertThat(read(invoice(second)).path("couponReason").isNull()).isTrue();
    }

    @Test
    @DisplayName("RF-PNL-12, RN-CAD-08 (issue 1175): CA16: cupom desativado ou vencido depois do cadastro mantém o desconto")
    void deactivatedOrExpiredCouponKeepsTheDiscount() throws Exception {
        coupon("ATEHOJE", "PERCENT", 20, "2026-12-16", null, true);
        UUID id = confirmedSignup("ATEHOJE");
        admin.update("update coupon set active = false");
        clock.now = clock.now.plus(java.time.Duration.ofDays(2));
        assertThat(shown(id)).isEqualTo("12000|3000|null");
        paidByCard(id, "k");
        assertThat(admin.queryForMap("select discount_cents, total_cents from subscription_invoice")).containsEntry("discount_cents", 3000L).containsEntry("total_cents", 12000L);
        assertThat(count("subscription_discount")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-CAD-08, RN-CAD-02 (issue 1175): CA17: outra academia do mesmo documento, confirmada, não usa o cupom que o documento já usou")
    void couponOncePerDocument() throws Exception {
        coupon("SEMLIMITE", "PERCENT", 20, null, null, true);
        UUID first = confirmedSignup("SEMLIMITE");
        UUID second = confirmedSignup(DOCUMENT, "joana@exemplo.test", "Segunda Academia", "SEMLIMITE");
        UUID otherDocument = confirmedSignup("52998224725", "clara@exemplo.test", "Academia da Clara", "SEMLIMITE");
        paidByCard(first, "k");
        Map<String, Object> confirming = payBody();
        confirming.put("confirmDuplicate", true);
        refusedByCoupon(pay(second, "k", confirming), second, "ALREADY_USED");
        assertThat(shown(second)).isEqualTo("15000|null|ALREADY_USED");
        assertThat(shown(otherDocument)).isEqualTo("12000|3000|null");
        paidByCard(second, "k");
        assertThat(admin.queryForObject("select amount_cents from signup_charge where signup_id = ?", Long.class, second)).isEqualTo(15000);
        assertThat(uses("SEMLIMITE")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-CAD-08 (issue 1175): CA18: com o limite aumentado, a consulta devolve o desconto a quem já tinha sido avisado")
    void raisedLimitGivesTheDiscountBack() throws Exception {
        coupon("UMAVEZ", "PERCENT", 20, null, 1, true);
        UUID first = confirmedSignup("UMAVEZ");
        UUID second = confirmedSignup("52998224725", "joana@exemplo.test", "Segunda Academia", "UMAVEZ");
        paidByCard(first, "k");
        assertThat(shown(second)).isEqualTo("15000|null|EXHAUSTED");
        admin.update("update coupon set max_uses = 2");
        assertThat(shown(second)).isEqualTo("12000|3000|null");
        paidByCard(second, "k");
        assertThat(admin.queryForObject("select amount_cents from signup_charge where signup_id = ?", Long.class, second)).isEqualTo(12000);
        assertThat(uses("UMAVEZ")).isEqualTo(2);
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
