package br.com.ctcore.identity;

import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.util.AopTestUtils;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PNL-12 (issue 1011): cupons criados, editados e desativados pelo Dono e usados no cadastro (RN-CAD-08, RN-CAD-09, RN-ASS-24). */
@Import({AuthBase.Config.class})
class PlatformCouponsIT extends PlatformNoticesBase {
    @Autowired PaymentGateway gateway;

    private static final String COUPONS = "/api/v1/platform/coupons";

    @BeforeEach
    void cleanStart() { // a base só limpa depois: sem isto, o primeiro caso herda os cupons da classe anterior (issue 1193)
        truncateAll();
    }

    private static Map<String, Object> coupon(String code, String kind, long value) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("kind", kind);
        m.put("value", value);
        m.put("cyclesTotal", 3);
        m.put("validUntil", null);
        m.put("maxUses", null);
        return m;
    }

    private static Map<String, Object> with(Map<String, Object> base, String key, Object value) {
        Map<String, Object> m = new LinkedHashMap<>(base);
        m.put(key, value);
        return m;
    }

    private UUID newCoupon(Cookie owner, Object body) throws Exception {
        MvcResult r = call(HttpMethod.POST, COUPONS, body, owner);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(201);
        return UUID.fromString(body(r).path("id").asText());
    }

    /** O campo do 400. */
    private String refused(HttpMethod method, String url, Object body, Cookie owner) throws Exception {
        MvcResult r = call(method, url, body, owner);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(400);
        return body(r).path("fields").get(0).path("field").asText();
    }

    private JsonNode only(Cookie owner) throws Exception {
        JsonNode list = read(COUPONS, owner);
        assertThat(list).hasSize(1);
        return list.get(0);
    }

    private MvcResult publicPost(String url, Object body, String key) throws Exception {
        var request = MockMvcRequestBuilders.post("/api/v1/public/signup" + url).secure(true).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body));
        return mvc.perform(key == null ? request : request.header("Idempotency-Key", key)).andReturn();
    }

    private JsonNode couponCheck(String code) throws Exception {
        return body(publicPost("/coupon-check", Map.of("code", code), null));
    }

    /** Cadastro pendente com o cupom e o e-mail confirmado. */
    private UUID signup(String couponCode) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("academyName", "Academia Fictícia");
        m.put("document", "11.222.333/0001-81");
        m.put("responsibleName", "Maria Teste");
        m.put("email", "maria@exemplo.test");
        m.put("phone", "(11) 91234-5678");
        m.put("password", "Aaaaaaaa1111");
        m.put("modalityIds", List.of(admin.queryForObject("select id from modality order by name limit 1", UUID.class)));
        m.put("city", "São Paulo");
        m.put("uf", "SP");
        m.put("source", "GOOGLE");
        m.put("challengeToken", "t");
        m.put("couponCode", couponCode);
        MvcResult r = publicPost("", m, null);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(201);
        UUID id = UUID.fromString(body(r).path("signupId").asText());
        admin.update("update signup set email_confirmed_at = ?::timestamptz where id = ?", clock.instant().toString(), id);
        return id;
    }

    private void pay(UUID signup, boolean card) throws Exception {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("accepted", Map.of("TERMS", true, "DPA", true, "PRIVACY", true));
        m.put("versions", Map.of("TERMS", 2, "DPA", 2, "PRIVACY", 1));
        JsonNode r = body(publicPost("/" + signup + "/payment", m, "k"));
        if (card) { // issue 1005: paga na página do provedor; o "Pagar" seguinte vê o pagamento
            String url = r.path("checkoutUrl").asText();
            ((SimulatedPaymentGateway) AopTestUtils.getUltimateTargetObject(gateway))
                    .pay(url.substring(url.lastIndexOf('/') + 1), PaymentMethod.CREDIT_CARD, PaymentStatus.APPROVED);
            r = body(publicPost("/" + signup + "/payment", m, "k"));
        }
        assertThat(r.path("status").asText()).as(r.toString()).isEqualTo("PAID");
    }

    @Test
    @DisplayName("CA1: sem sessão 401; Suporte, gestão, portal e Dono sem duas etapas 403 nas quatro rotas, sem gravar")
    void permission() throws Exception {
        Cookie owner = staff("OWNER");
        UUID id = newCoupon(owner, coupon("PROMO", "PERCENT", 10));
        UUID org = subscribed("Alfa");
        List<Cookie> denied = new java.util.ArrayList<>();
        denied.add(staff("SUPPORT"));
        for (String role : new String[] {"COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN"}) {
            denied.add(member(org, role, role.toLowerCase() + "@x.test"));
        }
        UUID plain = account("dono-sem-2fa@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", plain);
        denied.add(sessionOf("dono-sem-2fa@x.test"));
        denied.add(null);
        for (Cookie session : denied) {
            int expected = session == null ? 401 : 403;
            assertThat(status(HttpMethod.GET, COUPONS, null, session)).isEqualTo(expected);
            assertThat(status(HttpMethod.POST, COUPONS, coupon("OUTRO", "PERCENT", 10), session)).isEqualTo(expected);
            assertThat(status(HttpMethod.PUT, COUPONS + "/" + id, coupon("OUTRO", "PERCENT", 10), session)).isEqualTo(expected);
            assertThat(status(HttpMethod.POST, COUPONS + "/" + id + "/deactivation", null, session)).isEqualTo(expected);
        }
        JsonNode left = only(owner);
        assertThat(left.path("code").asText()).isEqualTo("PROMO");
        assertThat(left.path("status").asText()).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("CA2, CA8: grava em maiúsculas e cada escrita gera uma auditoria sem organização, com antes e depois")
    void createEditAudit() throws Exception {
        Cookie owner = staff("OWNER");
        UUID id = newCoupon(owner, coupon("BemVindo15", "PERCENT", 15));
        JsonNode c = only(owner);
        assertThat(c.path("code").asText()).isEqualTo("BEMVINDO15");
        assertThat(c.path("value").asLong()).isEqualTo(15);
        assertThat(c.path("cyclesTotal").asInt()).isEqualTo(3);
        assertThat(c.path("organizations")).isEmpty();
        assertThat(c.path("locked").asBoolean()).isFalse();

        assertThat(status(HttpMethod.PUT, COUPONS + "/" + id, coupon("NOVO", "FIXED", 5000), owner)).isEqualTo(204);
        assertThat(only(owner).path("code").asText()).isEqualTo("NOVO");
        assertThat(only(owner).path("kind").asText()).isEqualTo("FIXED");
        assertThat(audits("coupon.created", id.toString())).isEqualTo(1);
        assertThat(audits("coupon.updated", id.toString())).isEqualTo(1);
        var row = admin.queryForMap("select before_data::text b, after_data::text a from audit_log where action = 'coupon.updated'");
        assertThat((String) row.get("b")).contains("BEMVINDO15");
        assertThat((String) row.get("a")).contains("NOVO");
    }

    @Test
    @DisplayName("CA3: código repetido sem diferença de caixa, mesmo desativado, é 400 em code; duas criações juntas deixam um cupom")
    void duplicate() throws Exception {
        Cookie owner = staff("OWNER");
        UUID first = newCoupon(owner, coupon("BEMVINDO15", "PERCENT", 15));
        UUID second = newCoupon(owner, coupon("OUTRO", "PERCENT", 15));
        assertThat(status(HttpMethod.POST, COUPONS + "/" + first + "/deactivation", null, owner)).isEqualTo(204);
        assertThat(refused(HttpMethod.POST, COUPONS, coupon("bemvindo15", "PERCENT", 5), owner)).isEqualTo("code");
        assertThat(refused(HttpMethod.PUT, COUPONS + "/" + second, coupon("Bemvindo15", "PERCENT", 5), owner)).isEqualTo("code");

        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> task = () -> status(HttpMethod.POST, COUPONS, coupon("CORRIDA", "PERCENT", 5), owner);
            var a = pool.submit(task);
            var b = pool.submit(task);
            assertThat(List.of(a.get(), b.get())).containsExactlyInAnyOrder(201, 400);
        } finally {
            pool.shutdownNow();
        }
        assertThat(admin.queryForObject("select count(*) from coupon where code = 'CORRIDA'", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA4: campos inválidos dão 400 no campo; validade de hoje vale; a já vencida pode ficar como está")
    void validation() throws Exception {
        Cookie owner = staff("OWNER");
        Map<String, Object> ok = coupon("PROMO", "PERCENT", 10);
        for (String code : new String[] {"AB", "A".repeat(31), "COM ESPACO", "PROMOÇÃO", "PRO-MO"}) {
            assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "code", code), owner)).as(code).isEqualTo("code");
        }
        assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "kind", "OUTRO"), owner)).isEqualTo("kind");
        assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "value", 0), owner)).isEqualTo("value");
        assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "value", 101), owner)).isEqualTo("value");
        assertThat(refused(HttpMethod.POST, COUPONS, coupon("PROMO", "FIXED", 0), owner)).isEqualTo("value");
        assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "cyclesTotal", 0), owner)).isEqualTo("cyclesTotal");
        assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "cyclesTotal", 121), owner)).isEqualTo("cyclesTotal");
        assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "maxUses", 0), owner)).isEqualTo("maxUses");
        assertThat(refused(HttpMethod.POST, COUPONS, with(ok, "validUntil", "2026-10-16"), owner)).isEqualTo("validUntil");
        assertThat(admin.queryForObject("select count(*) from coupon", Integer.class)).isZero();

        UUID id = newCoupon(owner, with(ok, "validUntil", "2026-10-17"));
        admin.update("update coupon set valid_until = date '2026-01-01'");
        assertThat(only(owner).path("status").asText()).isEqualTo("EXPIRED");
        assertThat(status(HttpMethod.PUT, COUPONS + "/" + id, with(ok, "validUntil", "2026-01-01"), owner)).isEqualTo(204);
        assertThat(refused(HttpMethod.PUT, COUPONS + "/" + id, with(ok, "validUntil", "2026-01-02"), owner)).isEqualTo("validUntil");
    }

    @Test
    @DisplayName("CA5: com cadastro pendente, código, tipo, valor e ciclos travam; validade e limite mudam")
    void locked() throws Exception {
        Cookie owner = staff("OWNER");
        Map<String, Object> base = coupon("PROMO", "PERCENT", 50);
        UUID id = newCoupon(owner, base);
        signup("promo");
        assertThat(only(owner).path("locked").asBoolean()).isTrue();
        String url = COUPONS + "/" + id;
        assertThat(refused(HttpMethod.PUT, url, with(base, "code", "OUTRO"), owner)).isEqualTo("code");
        assertThat(refused(HttpMethod.PUT, url, with(base, "kind", "FIXED"), owner)).isEqualTo("kind");
        assertThat(refused(HttpMethod.PUT, url, with(base, "value", 40), owner)).isEqualTo("value");
        assertThat(refused(HttpMethod.PUT, url, with(base, "cyclesTotal", null), owner)).isEqualTo("cyclesTotal");
        Map<String, Object> free = with(with(base, "code", "promo"), "validUntil", "2026-12-31");
        assertThat(status(HttpMethod.PUT, url, with(free, "maxUses", 7), owner)).isEqualTo(204);
        assertThat(only(owner).path("maxUses").asInt()).isEqualTo(7);
    }

    @Test
    @DisplayName("CA6: desativado fica INACTIVE, o cadastro pendente mantém o desconto; de novo 204 sem auditoria; inexistente 404")
    void deactivate() throws Exception {
        Cookie owner = staff("OWNER");
        UUID id = newCoupon(owner, coupon("PROMO", "PERCENT", 50));
        UUID pending = signup("PROMO");
        String url = COUPONS + "/" + id + "/deactivation";
        assertThat(status(HttpMethod.POST, url, null, owner)).isEqualTo(204);
        assertThat(status(HttpMethod.POST, url, null, owner)).isEqualTo(204);
        assertThat(audits("coupon.deactivated", id.toString())).isEqualTo(1);
        assertThat(only(owner).path("status").asText()).isEqualTo("INACTIVE");
        assertThat(couponCheck("PROMO").path("reason").asText()).isEqualTo("INACTIVE");
        assertThat(status(HttpMethod.POST, COUPONS + "/" + UUID.randomUUID() + "/deactivation", null, owner)).isEqualTo(404);
        assertThat(status(HttpMethod.PUT, COUPONS + "/" + UUID.randomUUID(), coupon("X12", "PERCENT", 1), owner)).isEqualTo(404);

        pay(pending, true);
        assertThat(admin.queryForObject("select discount_cents from subscription_invoice", Long.class)).isEqualTo(7500);
        assertThat(admin.queryForObject("select source from subscription_discount", String.class)).isEqualTo("COUPON");
    }

    @Test
    @DisplayName("CA7: uso só conta após o pagamento, com id e nome da organização (nada mais); situação segue a ordem de coupon_check")
    void uses() throws Exception {
        Cookie owner = staff("OWNER");
        UUID id = newCoupon(owner, with(coupon("PROMO", "PERCENT", 50), "maxUses", 1));
        UUID pending = signup("PROMO");
        assertThat(only(owner).path("organizations")).isEmpty();
        pay(pending, true);
        JsonNode c = only(owner);
        assertThat(c.path("organizations")).hasSize(1);
        JsonNode org = c.path("organizations").get(0);
        assertThat(org.path("name").asText()).isEqualTo("Academia Fictícia");
        assertThat(org.size()).isEqualTo(2);
        assertThat(c.path("status").asText()).isEqualTo("EXHAUSTED");
        admin.update("update coupon set valid_until = date '2026-01-01'");
        assertThat(only(owner).path("status").asText()).isEqualTo("EXPIRED");
        assertThat(status(HttpMethod.POST, COUPONS + "/" + id + "/deactivation", null, owner)).isEqualTo(204);
        assertThat(only(owner).path("status").asText()).isEqualTo("INACTIVE");
    }

    @Test
    @DisplayName("CA9: cupom do painel vale no cadastro sem diferença de caixa; 100% gera fatura de R$ 0 quitada que conta o uso")
    void signupWithCoupon() throws Exception {
        Cookie owner = staff("OWNER");
        newCoupon(owner, coupon("TUDO", "PERCENT", 100));
        assertThat(couponCheck("tudo").path("valid").asBoolean()).isTrue();
        pay(signup("tudo"), false);
        var invoice = admin.queryForMap("select total_cents, status from subscription_invoice");
        assertThat(invoice).containsEntry("total_cents", 0L).containsEntry("status", "PAID");
        assertThat(only(owner).path("organizations")).hasSize(1);
    }

    @Test
    @DisplayName("RF-PNL-12: o papel de execução grava o cupom, mas não apaga")
    void noDelete() {
        var runtime = new org.springframework.jdbc.core.JdbcTemplate(new org.springframework.jdbc.datasource.DriverManagerDataSource(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"));
        assertThatThrownBy(() -> runtime.update("delete from coupon")).rootCause().hasMessageContaining("permission denied");
    }
}
