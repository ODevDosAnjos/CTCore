package br.com.ctcore.signup;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.integration.ChallengeVerifier;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio da issue 146: servidor real, banco real, relógio fixo e dados fictícios; só `truncate ... cascade` na limpeza. */
@AutoConfigureMockMvc
@org.springframework.context.annotation.Import(SignupBase.Config.class)
abstract class SignupBase extends PostgresIT {
    static final String DOCUMENT = "11222333000181";
    static final String PASSWORD = "Zq7wertyuiop";

    static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-12-16T15:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        MutableClock signupClock() {
            return new MutableClock();
        }
    }

    @MockitoBean ChallengeVerifier challenge;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired MutableClock clock;
    final JdbcTemplate admin = adminJdbc();
    UUID modality;

    @BeforeEach
    void baseSetup() {
        clean();
        Mockito.when(challenge.verify(Mockito.any())).thenReturn(true);
        clock.now = Instant.parse("2026-12-16T15:00:00Z");
        modality = admin.queryForObject("select id from modality order by name limit 1", UUID.class);
    }

    @AfterEach
    void clean() {
        truncateCascade(admin, "signup", "signup_attempt", "login_attempt", "coupon", "organization", "account", "subscription_refund");
    }

    Map<String, Object> body() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("academyName", "Academia Fictícia");
        m.put("document", "11.222.333/0001-81");
        m.put("responsibleName", "Maria Teste");
        m.put("email", "maria@exemplo.test");
        m.put("phone", "(11) 91234-5678");
        m.put("password", PASSWORD);
        m.put("modalityIds", java.util.List.of(modality));
        m.put("city", "São Paulo");
        m.put("uf", "SP");
        m.put("source", "GOOGLE");
        m.put("challengeToken", "t");
        return m;
    }

    MvcResult post(String url, Object body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.post(url).secure(true).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(body instanceof String s ? s : json.writeValueAsString(body))).andReturn();
    }

    JsonNode read(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    /** Cadastro de e-mail confirmado (RF-CAD-02), com o cupom (ou sem). */
    UUID confirmedSignup(String couponCode) throws Exception {
        return confirmedSignup(DOCUMENT, "maria@exemplo.test", "Academia Fictícia", couponCode);
    }

    /** O mesmo, com outro documento, outro e-mail e outro nome de academia (issue 1175). */
    UUID confirmedSignup(String document, String email, String academyName, String couponCode) throws Exception {
        Map<String, Object> b = body();
        b.put("document", document);
        b.put("email", email);
        b.put("academyName", academyName);
        if (couponCode != null) b.put("couponCode", couponCode);
        UUID id = UUID.fromString(read(post("/api/v1/public/signup", b)).path("signupId").asText());
        admin.update("update signup set email_confirmed_at = now() where id = ?", id);
        return id;
    }

    /** Entra com e-mail e senha; devolve o status da resposta. */
    int login(String email, String password) throws Exception {
        return post("/api/v1/auth/login", Map.of("email", email, "password", password, "challengeToken", "t")).getResponse().getStatus();
    }

    Map<String, Object> accepted() {
        return Map.of("TERMS", true, "DPA", true, "PRIVACY", true);
    }

    Map<String, Object> payBody() {
        return new LinkedHashMap<>(Map.of("accepted", accepted(), "versions", Map.of("TERMS", 3, "DPA", 3, "PRIVACY", 1)));
    }

    @Autowired br.com.ctcore.integration.PaymentGateway gateway;
    @Autowired br.com.ctcore.payment.PaymentNotices notices;

    br.com.ctcore.integration.simulated.SimulatedPaymentGateway sim() {
        return (br.com.ctcore.integration.simulated.SimulatedPaymentGateway) org.springframework.test.util.AopTestUtils.getUltimateTargetObject(gateway);
    }

    /** "Pagar" e a pessoa na página do provedor; devolve o id do pagamento, sem aviso. */
    String onPage(UUID signupId, String key, br.com.ctcore.integration.PaymentMethod method, br.com.ctcore.integration.PaymentStatus outcome) throws Exception {
        String url = read(pay(signupId, key, payBody())).path("checkoutUrl").asText();
        return sim().pay(url.substring(url.lastIndexOf('/') + 1), method, outcome).id();
    }

    /** Paga por cartão na página e entrega o aviso. */
    void paidByCard(UUID signupId, String key) throws Exception {
        notices.receive(onPage(signupId, key, br.com.ctcore.integration.PaymentMethod.CREDIT_CARD, br.com.ctcore.integration.PaymentStatus.APPROVED));
    }

    MvcResult pay(UUID id, String key, Object body) throws Exception {
        var req = MockMvcRequestBuilders.post("/api/v1/public/signup/" + id + "/payment").secure(true).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body));
        return mvc.perform(key == null ? req : req.header("Idempotency-Key", key)).andReturn();
    }

    MvcResult invoice(UUID id) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/signup/" + id + "/first-invoice").secure(true)).andReturn();
    }

    long count(String table) {
        return admin.queryForObject("select count(*) from " + table, Long.class);
    }

    void coupon(String code, String kind, long value, String validUntil, Integer maxUses, boolean active) {
        admin.update("insert into coupon (code, kind, value, cycles_total, valid_until, max_uses, active) values (?, ?, ?, 3, ?::date, ?, ?)",
                code, kind, value, validUntil, maxUses, active);
    }

    /** Quantas organizações usaram o cupom, como o painel conta. */
    int uses(String code) {
        return admin.queryForObject("select jsonb_array_length(organizations) from platform_coupons() where code = ?", Integer.class, code);
    }

    /** Organização que usou o cupom; {@code paid} diz se a assinatura já teve o primeiro pagamento (RN-CAD-08 só conta depois dele). */
    void usage(String code, String document, boolean paid) {
        usage(admin, code, document, paid);
    }

    static void usage(JdbcTemplate jdbc, String code, String document, boolean paid) {
        UUID org = UUID.randomUUID();
        jdbc.update("insert into organization (id, name, holder_document) values (?, 'Usou', ?)", org, document);
        jdbc.update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at, activated_at) "
                + "values (?, 'ACTIVE', date '2026-12-01', date '2027-01-01', 1, now(), " + (paid ? "now()" : "null") + ")", org);
        jdbc.update("insert into subscription_discount (organization_id, kind, value, source, coupon_id) "
                + "select ?, 'PERCENT', 10, 'COUPON', id from coupon where lower(code) = lower(?)", org, code);
    }

    void refund(String document) {
        admin.execute((java.sql.Connection c) -> {
            try (var s = c.createStatement()) {
                s.execute("set session_replication_role = replica");
                s.execute("insert into subscription_refund (organization_id, invoice_id, holder_document_hash, refunded_at) values ('" + UUID.randomUUID()
                        + "', '" + UUID.randomUUID() + "', '" + Codes.hash(document) + "', now())");
                s.execute("set session_replication_role = origin");
            }
            return null;
        });
    }
}
