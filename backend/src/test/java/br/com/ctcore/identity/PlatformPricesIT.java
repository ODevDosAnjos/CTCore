package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MvcResult;

/** RF-PNL-06 (issue 140): o Dono consulta, programa e cancela o preço da assinatura. Hoje nos testes: 2026-10-17 (Brasília). */
@Import({AuthBase.Config.class})
class PlatformPricesIT extends PlatformNoticesBase {
    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.integration.Outbox outbox;

    private static final String PRICES = "/api/v1/platform/prices";
    private static final String START = "2026-11-16"; // exatos 30 dias

    /** A tabela é da plataforma: o truncate das organizações não a limpa. */
    @BeforeEach
    @AfterEach
    void onlyInitialPrice() {
        admin.update("delete from subscription_price where effective_from > date '2000-01-01'");
    }

    private static Map<String, Object> price(Object base, String from) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("baseCents", base);
        m.put("effectiveFrom", from);
        return m;
    }

    private UUID newPrice(Cookie owner, Object body) throws Exception {
        MvcResult r = call(HttpMethod.POST, PRICES, body, owner);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(201);
        return UUID.fromString(body(r).path("id").asText());
    }

    private int rows() {
        return admin.queryForObject("select count(*) from subscription_price", Integer.class);
    }

    private int notifications(UUID org, String type) {
        return admin.queryForObject("select count(*) from notification where organization_id = ? and type = ?", Integer.class, org, type);
    }

    private int emails(String subjectStart) {
        return admin.queryForObject("select count(*) from email_message where subject like ?", Integer.class, subjectStart + "%");
    }

    @Test
    @DisplayName("CA1: sem sessão 401; Suporte, gestão, portal e Dono sem duas etapas 403 nas três rotas, sem gravar")
    void permission() throws Exception {
        Cookie owner = staff("OWNER");
        UUID id = newPrice(owner, price(20000, START));
        UUID org = subscribed("Alfa");
        List<Cookie> denied = new ArrayList<>();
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
            assertThat(status(HttpMethod.GET, PRICES, null, session)).isEqualTo(expected);
            assertThat(status(HttpMethod.POST, PRICES, price(30000, "2027-01-01"), session)).isEqualTo(expected);
            assertThat(status(HttpMethod.DELETE, PRICES + "/" + id, null, session)).isEqualTo(expected);
        }
        assertThat(rows()).isEqualTo(2);
    }

    @Test
    @DisplayName("CA2, CA8: preço de lançamento sem data; o programado não vale antes do início e depois vira o em vigor")
    void readAndStart() throws Exception {
        Cookie owner = staff("OWNER");
        JsonNode first = read(PRICES, owner);
        assertThat(first.path("current").path("baseCents").asLong()).isEqualTo(15000);
        assertThat(first.path("current").has("seatCents")).isFalse();
        assertThat(first.path("current").path("effectiveFrom").isNull()).isTrue();
        assertThat(first.path("scheduled").isNull()).isTrue();

        Map<String, Object> fromOldClient = price(20000, START);
        fromOldClient.put("seatCents", 6000); // o campo que não existe mais é ignorado
        newPrice(owner, fromOldClient);
        assertThat(read(PRICES, owner).path("scheduled").path("effectiveFrom").asText()).isEqualTo(START);
        assertThat(read(PRICES, owner).path("scheduled").has("seatCents")).isFalse();
        assertThat(read(PRICES, owner).path("current").path("baseCents").asLong()).isEqualTo(15000);

        clock.now = java.time.Instant.parse("2026-11-16T12:00:00Z");
        JsonNode after = read(PRICES, staff("OWNER"));
        assertThat(after.path("current").path("baseCents").asLong()).isEqualTo(20000);
        assertThat(after.path("current").path("effectiveFrom").asText()).isEqualTo(START);
        assertThat(after.path("scheduled").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA3: campo inválido é 400 no campo, sem gravar nem avisar; 30 dias e o teto são aceitos")
    void validation() throws Exception {
        Cookie owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        unit(org); // active_organization_ids só traz organização com unidade ativa
        member(org, "COORDINATOR", "coord@x.test");
        Object[][] bad = {{0, START, "baseCents"}, {null, START, "baseCents"}, {1_000_001, START, "baseCents"}, {100, "2026-11-15", "effectiveFrom"},
                {100, null, "effectiveFrom"}};
        for (Object[] b : bad) {
            MvcResult r = call(HttpMethod.POST, PRICES, price(b[0], (String) b[1]), owner);
            assertThat(r.getResponse().getStatus()).isEqualTo(400);
            assertThat(body(r).path("fields").get(0).path("field").asText()).isEqualTo(b[2]);
        }
        assertThat(rows()).isEqualTo(1);
        assertThat(notifications(org, "SUBSCRIPTION_PRICE_CHANGE")).isZero();
        newPrice(owner, price(1_000_000, START));
    }

    @Test
    @DisplayName("CA4: um programado por vez, também em duas programações juntas")
    void onlyOne() throws Exception {
        Cookie owner = staff("OWNER");
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> a = () -> status(HttpMethod.POST, PRICES, price(20000, START), owner);
            Callable<Integer> b = () -> status(HttpMethod.POST, PRICES, price(30000, "2027-01-01"), owner);
            var first = pool.submit(a);
            var second = pool.submit(b);
            assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdownNow();
        }
        assertThat(status(HttpMethod.POST, PRICES, price(40000, "2027-02-01"), owner)).isEqualTo(409);
        assertThat(rows()).isEqualTo(2);
    }

    @Test
    @DisplayName("CA5, CA6, CA9: programar e cancelar avisam só quem tem assinatura e gravam as duas auditorias; começado 409, inexistente 404")
    void noticeCancelAudit() throws Exception {
        outbox.clear();
        Cookie owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        unit(org); // active_organization_ids só traz organização com unidade ativa
        member(org, "COORDINATOR", "coord@x.test");
        UUID without = org("Beta");
        unit(without);
        member(without, "COORDINATOR", "beta@x.test");

        UUID id = newPrice(owner, price(20000, START));
        assertThat(notifications(org, "SUBSCRIPTION_PRICE_CHANGE")).isEqualTo(1);
        assertThat(notifications(without, "SUBSCRIPTION_PRICE_CHANGE")).isZero();
        assertThat(emails("Reajuste de preço da assinatura a partir de 16/11/2026")).isEqualTo(1);
        String params = admin.queryForObject("select params::text from notification where organization_id = ?", String.class, org);
        assertThat(params).contains("R$ 200,00", "16/11/2026").doesNotContain("seatCents");
        // O corpo sai de email_message depois do envio (RNF-11): o texto enviado fica só na caixa de saída simulada.
        assertThat(outbox.list()).filteredOn(m -> m.recipient().equals("coord@x.test") && m.subject().startsWith("Reajuste de preço da assinatura a partir"))
                .singleElement().satisfies(m -> assertThat(m.content()).contains("passa a custar R$ 200,00").doesNotContain("vaga"));
        assertThat(admin.queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'subscription.price_scheduled'", String.class, org))
                .contains("baseCents", "effectiveFrom").doesNotContain("seatCents");
        assertThat(audits("subscription.price_scheduled", id.toString())).isEqualTo(1);
        assertThat(audits(org, "subscription.price_scheduled")).isEqualTo(1);
        assertThat(audits(without, "subscription.price_scheduled")).isZero();

        assertThat(status(HttpMethod.DELETE, PRICES + "/" + id, null, owner)).isEqualTo(204);
        assertThat(rows()).isEqualTo(1);
        assertThat(notifications(org, "SUBSCRIPTION_PRICE_CANCELED")).isEqualTo(1);
        assertThat(notifications(without, "SUBSCRIPTION_PRICE_CANCELED")).isZero();
        assertThat(emails("Reajuste de preço da assinatura cancelado")).isEqualTo(1);
        assertThat(audits("subscription.price_canceled", id.toString())).isEqualTo(1);
        assertThat(audits(org, "subscription.price_canceled")).isEqualTo(1);
        assertThat(auditActor(org, "subscription.price_canceled")).isEqualTo("PLATFORM_OWNER");

        UUID initial = admin.queryForObject("select id from subscription_price", UUID.class);
        assertThat(status(HttpMethod.DELETE, PRICES + "/" + initial, null, owner)).isEqualTo(409);
        assertThat(status(HttpMethod.DELETE, PRICES + "/" + id, null, owner)).isEqualTo(404);
    }
}
