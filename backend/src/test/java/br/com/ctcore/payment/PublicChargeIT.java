package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.PayLinks;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1290 (RN-COB-21): a página de pagamento do link do e-mail, sem login, com banco real, RLS, relógio fixo e o simulador como provedor. */
@org.springframework.context.annotation.Import(PaymentOnlineBase.FixedClock.class)
class PublicChargeIT extends PortalPaymentBase {
    private static final String IP = "203.0.113.20";
    private static final List<String> KEYS = List.of("status", "academyName", "studentFirstName", "reference", "dueOn", "amountCents", "online",
            "paymentUnderReview", "pendingBoleto", "paidAt", "timezone", "receipt");
    /** 43 caracteres no formato do código, que não são de cobrança nenhuma. */
    private static final String INVENTED = "A".repeat(43);

    @Autowired PayLinks payLinks;
    @Autowired OrganizationTransactions transactions;
    @Autowired Clock clock;

    private record Debt(Tenant t, UUID student, UUID charge, String code) {}

    /** Aluno adulto com sobrenome, CPF e contato preenchidos, numa unidade conectada, com uma cobrança e o link dela. */
    private Debt debt() {
        Tenant t = connectedUnit();
        UUID student = adultStudent(t);
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 15000, "OPEN");
        return new Debt(t, student, charge, code(t, charge));
    }

    private Tenant connectedUnit() {
        Tenant t = tenant();
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "acct-test");
        return t;
    }

    private UUID adultStudent(Tenant t) {
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Joaquina Sobrenomeficticio");
        adminJdbc().update("update student set cpf = '52998224725', email = 'joaquina@pay.example', phone = '11912340000' where id = ?", student);
        return student;
    }

    private String code(Tenant t, UUID charge) {
        String link = transactions.provision(t.orgId(), () -> payLinks.issue(t.orgId(), charge, OffsetDateTime.now(clock)));
        assertThat(link).contains("/pagar/");
        return link.substring(link.lastIndexOf('/') + 1);
    }

    private MockHttpServletResponse send(MockHttpServletRequestBuilder request, AccountPrincipal who, String ip) throws Exception {
        request.with(r -> {
            r.setRemoteAddr(ip);
            return r;
        });
        return call(request, who).getResponse();
    }

    private MockHttpServletResponse see(String code, AccountPrincipal who, String ip) throws Exception {
        return send(MockMvcRequestBuilders.get("/api/v1/public/charges/{code}", code), who, ip);
    }

    private MockHttpServletResponse see(String code) throws Exception {
        return see(code, null, IP);
    }

    private MockHttpServletResponse start(String code, AccountPrincipal who, String ip) throws Exception {
        return send(MockMvcRequestBuilders.post("/api/v1/public/charges/{code}/payments", code), who, ip);
    }

    private MockHttpServletResponse start(String code) throws Exception {
        return start(code, null, IP);
    }

    private JsonNode view(String code) throws Exception {
        var response = see(code);
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        return json(response);
    }

    private static List<String> keys(JsonNode node) {
        List<String> names = new ArrayList<>();
        node.fieldNames().forEachRemaining(names::add);
        return names;
    }

    /** O erro sem o identificador de rastreio, que muda a cada pedido. */
    private String error(MockHttpServletResponse response) throws Exception {
        var body = (com.fasterxml.jackson.databind.node.ObjectNode) json(response);
        body.remove("traceId");
        return response.getStatus() + " " + body;
    }

    private UUID attemptId() {
        return adminJdbc().queryForObject("select id from payment_attempt", UUID.class);
    }

    private int rows(String table) {
        return adminJdbc().queryForObject("select count(*) from " + table, Integer.class);
    }

    @Test
    @DisplayName("T2: em aberto, só o mínimo, com o primeiro nome; sem cache, sem sessão e sem criar tentativa")
    void minimum() throws Exception {
        Debt d = debt();
        UUID other = BillingFixtures.oneOff(adminJdbc(), d.t.orgId(), d.t.unitId(), d.student, 7777777, "OPEN");

        var response = see(d.code);

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        assertThat(response.getHeader("Cache-Control")).contains("no-store");
        JsonNode body = json(response);
        assertThat(keys(body)).containsExactlyInAnyOrderElementsOf(KEYS);
        assertThat(body.path("status").asText()).isEqualTo("OPEN");
        assertThat(body.path("studentFirstName").asText()).isEqualTo("Joaquina");
        assertThat(body.path("academyName").asText()).isEqualTo("Synthetic " + d.t.orgId());
        assertThat(body.path("reference").asText()).isEqualTo("Kimono");
        assertThat(body.path("amountCents").asLong()).isEqualTo(15000);
        assertThat(body.path("dueOn").asText()).matches("\\d{4}-\\d{2}-\\d{2}");
        assertThat(body.path("online").asBoolean()).isTrue();
        assertThat(body.path("paymentUnderReview").asBoolean()).isFalse();
        for (String nothing : new String[] {"pendingBoleto", "paidAt", "receipt"}) assertThat(body.path(nothing).isNull()).as(nothing).isTrue();
        assertThat(response.getContentAsString()).doesNotContain("Sobrenomeficticio", "52998224725", "joaquina@pay", "11912340000", "7777777",
                d.charge.toString(), other.toString(), d.student.toString(), d.t.unitId().toString());
        assertThat(rows("payment_attempt")).isZero();
        assertThat(adminJdbc().queryForObject("select status from charge where id = ?", String.class, d.charge)).isEqualTo("OPEN");
    }

    @Test
    @DisplayName("T3: código inventado, malformado e de quem já não paga: a mesma resposta 404")
    void sameNotFound() throws Exception {
        Debt d = debt();
        UUID guardian = BillingFixtures.guardian(adminJdbc(), d.t.orgId(), d.student, true);
        String invented = error(see(INVENTED));
        assertThat(invented).startsWith("404 ").contains("NOT_FOUND");
        assertThat(error(see("abc"))).isEqualTo(invented);
        assertThat(error(see(UUID.randomUUID().toString()))).isEqualTo(invented);
        assertThat(see(d.code).getStatus()).isEqualTo(200);

        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", guardian, d.charge);

        assertThat(error(see(d.code))).isEqualTo(invented);
        assertThat(error(start(d.code))).isEqualTo(error(start(INVENTED)));
        assertThat(rows("payment_attempt")).isZero();
    }

    @Test
    @DisplayName("T4: o menor que completa 18 anos tira o link do responsável; a cobrança paga antes continua abrindo")
    void comingOfAge() throws Exception {
        Tenant t = connectedUnit();
        UUID kid = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Criança Sintética", "2016-01-01");
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), kid, true);
        UUID open = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), kid, 10000, "OPEN");
        UUID paid = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), kid, 8000, "OPEN");
        String openCode = code(t, open), paidCode = code(t, paid);
        adminJdbc().update("update charge set status = 'PAID', payer_guardian_id = ? where id = ?", guardian, paid);
        assertThat(see(openCode).getStatus()).isEqualTo(200);

        adminJdbc().update("update student set birth_date = date '1990-01-01' where id = ?", kid);

        assertThat(see(openCode).getStatus()).isEqualTo(404);
        assertThat(view(paidCode).path("status").asText()).isEqualTo("PAID");
    }

    @Test
    @DisplayName("T2, T3: cancelada, renegociada e estornada mostram só a situação, e não iniciam pagamento; em análise também não")
    void closed() throws Exception {
        Debt d = debt();
        for (String status : new String[] {"CANCELED", "RENEGOTIATED", "REFUNDED"}) {
            adminJdbc().update("update charge set status = ? where id = ?", status, d.charge);
            JsonNode body = view(d.code);
            assertThat(keys(body)).as(status).containsExactlyInAnyOrderElementsOf(KEYS);
            assertThat(body.path("status").asText()).as(status).isEqualTo("CLOSED");
            for (String key : KEYS) {
                if (!"status".equals(key)) assertThat(body.path(key).isNull() || !body.path(key).asBoolean(true)).as(status + " " + key).isTrue();
            }
            assertThat(error(start(d.code))).as(status).startsWith("409 ").contains("CHARGE_NOT_PAYABLE");
        }
        adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", d.charge);
        JsonNode review = view(d.code);
        assertThat(review.path("status").asText()).isEqualTo("IN_REVIEW");
        assertThat(review.path("studentFirstName").asText()).isEqualTo("Joaquina");
        assertThat(review.path("online").asBoolean()).isFalse();
        assertThat(error(start(d.code))).startsWith("409 ");
        assertThat(rows("payment_attempt")).isZero();
    }

    @Test
    @DisplayName("T5: sem sessão, com cada perfil e com sessão de outra organização, a resposta é a mesma nas duas rotas")
    void sessionDoesNotCount() throws Exception {
        Debt d = debt();
        Tenant other = tenant();
        List<AccountPrincipal> sessions = new ArrayList<>();
        for (Role role : Role.values()) sessions.add(who(d.t, role));
        sessions.add(manager(other, Role.ADMINISTRATOR, other.unitId()));
        String seen = see(d.code).getContentAsString();
        var first = start(d.code);
        assertThat(first.getStatus()).as(first.getContentAsString()).isEqualTo(201);

        for (AccountPrincipal session : sessions) {
            assertThat(see(d.code, session, IP).getContentAsString()).as(String.valueOf(session.role())).isEqualTo(seen);
            var again = start(d.code, session, IP);
            assertThat(again.getStatus()).as(String.valueOf(session.role())).isEqualTo(201);
            assertThat(again.getContentAsString()).isEqualTo(first.getContentAsString());
        }
        assertThat(rows("payment_attempt")).isEqualTo(1);
    }

    @Test
    @DisplayName("T7: o POST sem CSRF é recusado; o corpo é ignorado; a auditoria grava o ator do site com o IP e sem o código")
    void startsOnTheServer() throws Exception {
        Debt d = debt();
        UUID other = BillingFixtures.oneOff(adminJdbc(), d.t.orgId(), d.t.unitId(), d.student, 7777777, "OPEN");
        String path = "/api/v1/public/charges/" + d.code + "/payments";
        assertThat(mvc.perform(MockMvcRequestBuilders.post(path).secure(true)).andReturn().getResponse().getStatus()).isEqualTo(403);
        assertThat(rows("payment_attempt")).isZero();
        UUID asked = UUID.randomUUID();

        var response = send(MockMvcRequestBuilders.post(path).contentType("application/json")
                .content("{\"id\":\"" + asked + "\",\"chargeIds\":[\"" + other + "\"],\"amountCents\":1}"), null, IP);

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        assertThat(response.getHeader("Cache-Control")).contains("no-store");
        assertThat(keys(json(response))).containsExactlyInAnyOrder("checkoutUrl", "expiresAt");
        assertThat(attemptId()).isNotEqualTo(asked);
        assertThat(adminJdbc().queryForList("select charge_id from payment_attempt_charge", UUID.class)).containsExactly(d.charge);
        assertThat(adminJdbc().queryForObject("select amount_cents from payment_attempt", Long.class)).isEqualTo(15000);
        assertThat(adminJdbc().queryForObject("select created_by_account_id is null from payment_attempt", Boolean.class)).isTrue();
        var audit = adminJdbc().queryForMap("select actor_type, actor_id, ip, entity_id || coalesce(before_data::text, '') || coalesce(after_data::text, '') "
                + "|| coalesce(reason, '') as written from audit_log where action = 'payment_attempt.created'");
        assertThat(audit).containsEntry("actor_type", "SITE").containsEntry("actor_id", null).containsEntry("ip", IP);
        assertThat((String) audit.get("written")).doesNotContain(d.code);
    }

    @Test
    @DisplayName("T8: o 31º código errado do IP dá 429 nas duas rotas; a consulta certa não conta, e outro IP não é afetado")
    void wrongCodesLimit() throws Exception {
        Debt d = debt();
        for (int i = 0; i < 40; i++) assertThat(see(d.code).getStatus()).isEqualTo(200);
        for (int i = 0; i < 30; i++) assertThat(see(INVENTED).getStatus()).as("errado " + i).isEqualTo(404);

        assertThat(error(see(INVENTED))).startsWith("429 ").contains("TOO_MANY_REQUESTS");
        assertThat(see(d.code).getStatus()).isEqualTo(429);
        assertThat(start(d.code).getStatus()).isEqualTo(429);
        assertThat(see(d.code, null, "203.0.113.21").getStatus()).isEqualTo(200);
        assertThat(rows("payment_attempt")).isZero();
    }

    @Test
    @DisplayName("T8: o 21º pagamento iniciado do IP na hora dá 429; outro IP não é afetado")
    void startsLimit() throws Exception {
        Debt d = debt();
        for (int i = 0; i < 20; i++) assertThat(start(d.code).getStatus()).as("início " + i).isEqualTo(201);

        assertThat(start(d.code).getStatus()).isEqualTo(429);
        assertThat(see(d.code).getStatus()).isEqualTo(200);
        assertThat(start(d.code, null, "203.0.113.21").getStatus()).isEqualTo(201);
        assertThat(rows("payment_attempt")).isEqualTo(1);
    }

    @Test
    @DisplayName("T9: o link e o portal ao mesmo tempo dividem a tentativa: um pagamento e um recibo")
    void linkAndPortalTogether() throws Exception {
        Fx f = family("junto@pay.example");
        String code = code(f.t(), f.a());
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> byLink = () -> start(code).getStatus();
            Callable<Integer> byPortal = () -> pay(f.who(), UUID.randomUUID(), f.a()).getStatus();
            for (Future<Integer> status : pool.invokeAll(List.of(byLink, byPortal))) assertThat(status.get()).isEqualTo(201);
        } finally {
            pool.shutdownNow();
        }
        assertThat(rows("payment_attempt")).isEqualTo(1);

        String payment = onPage(attemptId(), PaymentMethod.PIX, PaymentStatus.APPROVED);
        assertThat(notice(payment)).isEqualTo(200);
        assertThat(notice(payment)).isEqualTo(200);

        assertThat(rows("payment")).isEqualTo(1);
        assertThat(rows("receipt")).isEqualTo(1);
    }

    @Test
    @DisplayName("T10: dois pagamentos aprovados do mesmo link viram uma baixa e uma duplicidade")
    void paidTwice() throws Exception {
        Debt d = debt();
        assertThat(start(d.code).getStatus()).isEqualTo(201);
        UUID attempt = attemptId();

        assertThat(notice(onPage(attempt, PaymentMethod.PIX, PaymentStatus.APPROVED))).isEqualTo(200);
        assertThat(notice(onPage(attempt, PaymentMethod.PIX, PaymentStatus.APPROVED))).isEqualTo(200);

        assertThat(rows("payment")).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select kind from payment_duplicate where charge_id = ?", String.class, d.charge)).containsExactly("DUPLICATE");
    }

    @Test
    @DisplayName("T2: paga, com a data, o recibo vigente, que abre na página pública do recibo")
    void paid() throws Exception {
        Debt d = debt();
        assertThat(start(d.code).getStatus()).isEqualTo(201);
        assertThat(notice(onPage(attemptId(), PaymentMethod.PIX, PaymentStatus.APPROVED))).isEqualTo(200);

        JsonNode body = view(d.code);

        assertThat(keys(body)).containsExactlyInAnyOrderElementsOf(KEYS);
        assertThat(body.path("status").asText()).isEqualTo("PAID");
        assertThat(body.path("online").asBoolean()).isFalse();
        assertThat(body.path("paidAt").asText()).isNotEmpty();
        assertThat(body.path("timezone").asText()).isNotEmpty();
        assertThat(keys(body.path("receipt"))).containsExactlyInAnyOrder("number", "suffix", "code");
        assertThat(body.path("receipt").path("number").asInt()).isEqualTo(1);
        String receipt = body.path("receipt").path("code").asText();
        assertThat(send(MockMvcRequestBuilders.get("/api/v1/public/receipts/{code}", receipt), null, IP).getStatus()).isEqualTo(200);
        assertThat(error(start(d.code))).startsWith("409 ");
    }

    @Test
    @DisplayName("T2: boleto gerado aparece só com o vencimento, sem o endereço; dinheiro sem baixa aparece como em conferência")
    void boletoAndUnderReview() throws Exception {
        Debt d = debt();
        assertThat(start(d.code).getStatus()).isEqualTo(201);
        UUID attempt = attemptId();
        assertThat(notice(onPage(attempt, PaymentMethod.BOLETO, PaymentStatus.PENDING))).isEqualTo(200);

        var response = see(d.code);
        JsonNode body = json(response);

        assertThat(body.path("status").asText()).isEqualTo("OPEN");
        assertThat(keys(body.path("pendingBoleto"))).containsExactly("dueOn");
        assertThat(response.getContentAsString()).doesNotContain("url", "http");

        adminJdbc().update("insert into payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id, kind) "
                + "values (?, ?, ?, ?, ?, 15000, 'PIX_MP', 'synthetic-unmatched', 'UNMATCHED')", UUID.randomUUID(), d.t.orgId(), d.charge, attempt, d.t.unitId());
        JsonNode held = view(d.code);
        assertThat(held.path("status").asText()).isEqualTo("OPEN");
        assertThat(held.path("paymentUnderReview").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("T14: academia suspensa não mostra dado nem inicia; em somente leitura, paga; sem conta conectada, sem pagamento online")
    void academySituation() throws Exception {
        Debt d = debt();
        adminJdbc().update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at) "
                + "values (?, 'SUSPENDED', date '2026-12-01', date '2027-01-01', 1, now())", d.t.orgId());
        JsonNode suspended = view(d.code);
        assertThat(suspended.path("status").asText()).isEqualTo("UNAVAILABLE");
        for (String key : Set.of("academyName", "studentFirstName", "reference", "dueOn", "amountCents", "pendingBoleto", "paidAt", "timezone", "receipt")) {
            assertThat(suspended.path(key).isNull()).as(key).isTrue();
        }
        assertThat(error(start(d.code))).startsWith("503 ").contains("PAYMENT_UNAVAILABLE");
        assertThat(rows("payment_attempt")).isZero();

        adminJdbc().update("update subscription set status = 'READ_ONLY' where organization_id = ?", d.t.orgId());
        assertThat(view(d.code).path("status").asText()).isEqualTo("OPEN");
        assertThat(start(d.code).getStatus()).isEqualTo(201);

        Tenant offline = tenant();
        UUID charge = BillingFixtures.oneOff(adminJdbc(), offline.orgId(), offline.unitId(), adultStudent(offline), 5000, "OPEN");
        String code = code(offline, charge);
        assertThat(view(code).path("online").asBoolean()).isFalse();
        assertThat(error(start(code))).startsWith("422 ").contains("PAYMENT_ACCOUNT_NOT_CONNECTED");
    }
}
