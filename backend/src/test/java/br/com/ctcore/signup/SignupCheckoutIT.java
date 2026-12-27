package br.com.ctcore.signup;

import static br.com.ctcore.integration.PaymentMethod.BOLETO;
import static br.com.ctcore.integration.PaymentMethod.PIX;
import static br.com.ctcore.integration.PaymentStatus.APPROVED;
import static br.com.ctcore.integration.PaymentStatus.PENDING;
import static br.com.ctcore.integration.PaymentStatus.REFUSED;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1005: a primeira fatura do cadastro na página do provedor (RN-PAG-06, RN-PAG-07, RN-CAD-04). */
class SignupCheckoutIT extends SignupBase {
    @Autowired SignupDailyJob job;
    @Autowired io.micrometer.core.instrument.MeterRegistry registry;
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
    @DisplayName("RNF-18 (issue 1191): CA13: o aviso do cadastro que falha conta na métrica; sem organização, não há registro do aviso")
    void failedNoticeIsCounted() throws Exception {
        String payment = onPage(confirmedSignup(null), "k1", PIX, APPROVED);
        double before = registry.counter("ctcore.webhook.failures").count();
        admin.execute("alter table provider_payment add constraint provider_broken check (false) not valid");
        try {
            assertThatThrownBy(() -> notices.receive(payment)).hasMessageContaining("provider_broken");
        } finally {
            admin.execute("alter table provider_payment drop constraint provider_broken");
        }
        assertThat(registry.counter("ctcore.webhook.failures").count() - before).isEqualTo(1);
        assertThat(count("payment_notice")).isZero();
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

    private UUID secondSignup() throws Exception {
        return confirmedSignup(DOCUMENT, "joana@exemplo.test", "Segunda Academia", null);
    }

    private Map<String, Object> confirming(Object value) {
        Map<String, Object> body = payBody();
        body.put("confirmDuplicate", value);
        return body;
    }

    private String charge(UUID signup) {
        return admin.queryForObject("select string_agg(status, ',' order by created_at, idempotency_key) from signup_charge where signup_id = ?", String.class, signup);
    }

    @Test
    @DisplayName("RN-CAD-02 (issue 1175): CA8: com a primeira academia paga, o segundo cadastro do mesmo documento recebe 409 ao pagar, sem cobrança nova; confirmado, segue")
    void sameDocumentNeedsConfirmation() throws Exception {
        UUID first = confirmedSignup(null);
        UUID second = secondSignup();
        UUID third = confirmedSignup(DOCUMENT, "clara@exemplo.test", "Terceira Academia", null);
        assertThat(pay(second, "k1", confirming(true)).getResponse().getStatus()).isEqualTo(200); // sem academia do documento ainda: não há o que confirmar
        assertThat(admin.queryForObject("select duplicate_confirmed from signup where id = ?", Boolean.class, second)).isFalse();
        paidByCard(first, "k1");

        for (Object notConfirmed : new Object[] {null, false}) {
            for (UUID signup : new UUID[] {second, third}) { // o segundo já tem link desta chave, o terceiro não
                var refused = pay(signup, "k1", confirming(notConfirmed));
                assertThat(refused.getResponse().getStatus()).isEqualTo(409);
                assertThat(read(refused).path("code").asText()).isEqualTo("SIGNUP_DOCUMENT_EXISTS");
            }
        }
        assertThat(charge(second)).isEqualTo("PENDING");
        assertThat(admin.queryForObject("select (select count(*) from signup_charge where signup_id = ?) + (select count(*) from signup_acceptance where signup_id = ?)", Long.class, third, third)).isZero();

        assertThat(read(pay(third, "k1", confirming(true))).path("checkoutUrl").asText()).startsWith("/simulador/pagamento/");
        assertThat(pay(third, "k1", payBody()).getResponse().getStatus()).isEqualTo(200); // confirmado uma vez, não pergunta de novo
        paidByCard(third, "k1");
        assertThat(admin.queryForList("select name from organization where holder_document = ? order by name", String.class, DOCUMENT)).containsExactly("Academia Fictícia", "Terceira Academia");
    }

    @Test
    @DisplayName("RN-CAD-02, RN-CAD-03 (issue 1175): confirmar o documento não passa por cima da conta recusada, e a fatura zerada também pede a confirmação")
    void confirmationOnlyAnswersTheDocument() throws Exception {
        coupon("TUDO", "PERCENT", 100, null, null, true);
        paidByCard(confirmedSignup(null), "k1");
        UUID second = secondSignupAfterFirst("TUDO");
        assertThat(read(pay(second, "k1", payBody())).path("code").asText()).isEqualTo("SIGNUP_DOCUMENT_EXISTS");
        admin.update("insert into account (email, name, password_hash, status) values ('joana@exemplo.test', 'Joana', 'hash-antigo', 'DEACTIVATED')");
        assertThat(read(pay(second, "k1", confirming(true))).path("code").asText()).isEqualTo("SIGNUP_ACCOUNT_UNAVAILABLE");
        assertThat(admin.queryForObject("select duplicate_confirmed from signup where id = ?", Boolean.class, second)).isFalse();
        assertThat(count("organization")).isEqualTo(1);
        admin.update("update account set status = 'ACTIVE' where email = 'joana@exemplo.test'");
        assertThat(read(pay(second, "k1", confirming(true))).path("status").asText()).isEqualTo("PAID");
        assertThat(count("organization")).isEqualTo(2);
    }

    /** Cadastro aberto antes de a primeira academia nascer: o formulário já pediria a confirmação. */
    private UUID secondSignupAfterFirst(String coupon) throws Exception {
        admin.update("update organization set holder_document = null");
        UUID id = confirmedSignup(DOCUMENT, "joana@exemplo.test", "Segunda Academia", coupon);
        admin.update("update organization set holder_document = ?", DOCUMENT);
        return id;
    }

    @Test
    @DisplayName("RN-CAD-02, RN-PAG-19 (issue 1175): CA10: dois links do mesmo documento pagos: nasce uma organização só e o segundo dinheiro fica a devolver; não ativa com aviso repetido nem depois de confirmar")
    void secondPaymentOfTheDocument() throws Exception {
        UUID first = confirmedSignup(null);
        UUID second = secondSignup();
        String winner = onPage(first, "k1", PIX, APPROVED);
        String refused = onPage(second, "k1", PIX, APPROVED);
        notices.receive(winner);
        notices.receive(refused);
        notices.receive(refused);
        assertThat(admin.queryForList("select name from organization", String.class)).containsExactly("Academia Fictícia");
        assertThat(count("account")).isEqualTo(1);
        assertThat(charge(first)).isEqualTo("PAID");
        assertThat(charge(second)).isEqualTo("CANCELED");
        assertThat(admin.queryForList("select provider_payment_id from provider_payment where duplicate", String.class)).containsExactly(refused);
        assertThat(alerts()).containsExactly("Segunda Academia");
        assertThat(admin.queryForObject("select count(*) from audit_log where action = 'subscription.invoice_duplicate'", Long.class)).isZero(); // nada na auditoria da outra academia

        // O processo que parou entre a marca e o cancelamento: a conciliação volta à cobrança.
        admin.update("update signup_charge set status = 'PENDING' where signup_id = ?", second);
        reconciliation.runHourly();
        assertThat(charge(second)).isEqualTo("CANCELED");

        assertThat(read(pay(second, "k2", confirming(true))).path("status").asText()).isEqualTo("PENDING"); // confirmar abre outra cobrança
        notices.receive(refused);
        reconciliation.runHourly();
        assertThat(count("organization")).isEqualTo(1);
        assertThat(charge(second)).isEqualTo("CANCELED,PENDING");
        sim().refund(refused);
        notices.receive(refused);
        assertThat(alerts()).isEmpty();
        paidByCard(second, "k2");
        assertThat(count("organization")).isEqualTo(2);
        assertThat(alerts()).isEmpty();
    }

    @Test
    @DisplayName("RN-CAD-02 (issue 1175): boleto gerado antes e pago depois que a primeira academia nasceu: a segunda não nasce e o dinheiro fica a devolver")
    void secondBoletoOfTheDocument() throws Exception {
        UUID first = confirmedSignup(null);
        UUID second = secondSignup();
        String boleto = onPage(second, "k1", BOLETO, PENDING);
        notices.receive(boleto);
        paidByCard(first, "k1");
        clock.now = clock.now.plus(Duration.ofMinutes(16));
        reconciliation.runHourly();
        assertThat(alerts()).isEmpty();
        sim().approve(boleto);
        reconciliation.runHourly(); // sem aviso: a conciliação acha
        assertThat(count("organization")).isEqualTo(1);
        assertThat(charge(second)).isEqualTo("CANCELED");
        assertThat(alerts()).containsExactly("Segunda Academia");
    }

    private String discounts() {
        return admin.queryForObject("select string_agg(o.name || ':' || i.discount_cents || ':' || i.total_cents, ',' order by o.name) from subscription_invoice i "
                + "join organization o on o.id = i.organization_id", String.class);
    }

    @Test
    @DisplayName("RN-CAD-08 (issue 1175): CA15: link aberto ou boleto a vencer já com desconto quando o limite acaba: vale o desconto; vencido o link sem pagar, não segura mais")
    void openLinkKeepsTheDiscount() throws Exception {
        coupon("UMAVEZ", "PERCENT", 20, null, 1, true);
        UUID first = confirmedSignup("UMAVEZ");
        UUID link = confirmedSignup("52998224725", "joana@exemplo.test", "Academia do Link", "UMAVEZ");
        UUID slip = confirmedSignup("39053344705", "clara@exemplo.test", "Academia do Boleto", "UMAVEZ");
        UUID idle = confirmedSignup("11444777000161", "rita@exemplo.test", "Academia Parada", "UMAVEZ");
        String url = read(pay(link, "k1", payBody())).path("checkoutUrl").asText();
        String boleto = onPage(slip, "k1", BOLETO, PENDING);
        notices.receive(boleto);
        pay(idle, "k1", payBody());
        paidByCard(first, "k1");

        for (UUID signup : new UUID[] {link, slip}) {
            JsonNode view = read(invoice(signup));
            assertThat(view.path("totalCents").asLong()).isEqualTo(12000);
            assertThat(view.path("couponReason").isNull()).isTrue();
        }
        assertThat(read(pay(link, "k2", payBody())).path("checkoutUrl").asText()).isEqualTo(url);
        notices.receive(sim().pay(url.substring(url.lastIndexOf('/') + 1), PIX, APPROVED).id());
        clock.now = clock.now.plus(Duration.ofMinutes(16)); // o link do boleto venceu, o boleto ainda não
        assertThat(read(invoice(slip)).path("totalCents").asLong()).isEqualTo(12000);
        sim().approve(boleto);
        notices.receive(boleto);
        assertThat(discounts()).isEqualTo("Academia Fictícia:3000:12000,Academia do Boleto:3000:12000,Academia do Link:3000:12000");
        assertThat(uses("UMAVEZ")).isEqualTo(3); // quem já estava pagando passa do limite (D6)
        assertThat(alerts()).isEmpty();

        assertThat(pay(idle, "k2", payBody()).getResponse().getStatus()).isEqualTo(422);
        assertThat(read(invoice(idle)).path("totalCents").asLong()).isEqualTo(15000);
    }

    @Test
    @DisplayName("RN-CAD-08 (issue 1175): quem pagou o valor cheio fica sem o desconto, mesmo que o limite aumente com o link aberto: a fatura é o que foi pago")
    void fullPriceLinkStaysFullPrice() throws Exception {
        coupon("UMAVEZ", "PERCENT", 20, null, 1, true);
        UUID first = confirmedSignup("UMAVEZ");
        UUID second = confirmedSignup("52998224725", "joana@exemplo.test", "Segunda Academia", "UMAVEZ");
        paidByCard(first, "k1");
        invoice(second);
        String url = read(pay(second, "k1", payBody())).path("checkoutUrl").asText();
        JsonNode open = read(invoice(second)); // o link aberto é o de valor cheio: ele não traz o desconto de volta
        assertThat(open.path("state").asText() + "|" + open.path("totalCents").asLong() + "|" + open.path("couponReason").asText()).isEqualTo("PENDING|15000|EXHAUSTED");
        assertThat(read(pay(second, "k2", payBody())).path("checkoutUrl").asText()).isEqualTo(url);
        String payment = onPage(second, "k1", PIX, APPROVED);
        admin.update("update coupon set max_uses = 5");
        notices.receive(payment);
        assertThat(discounts()).isEqualTo("Academia Fictícia:3000:12000,Segunda Academia:0:15000");
        assertThat(uses("UMAVEZ")).isEqualTo(1);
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

    private Instant instant(String column, String table) {
        return admin.queryForObject("select " + column + " from " + table, OffsetDateTime.class).toInstant();
    }

    @Test
    @DisplayName("Issue 1190 CA19 (RN-ASS-11, RN-PAG-10): paga em 16/12 e processada em 19/12, a primeira fatura guarda 16/12; a ativação e o início do ciclo são do dia 19")
    void paidAtIsTheProviderDate() throws Exception {
        UUID id = confirmedSignup(null);
        String payment = onPage(id, "k1", PIX, APPROVED);
        clock.now = clock.now.plus(Duration.ofDays(3));
        notices.receive(payment);
        assertThat(instant("paid_at", "subscription_invoice")).isEqualTo(Instant.parse("2026-12-16T15:00:00Z"));
        assertThat(instant("activated_at", "signup")).isEqualTo(clock.now);
        assertThat(instant("activated_at", "subscription")).isEqualTo(clock.now);
        assertThat(admin.queryForObject("select cycle_start::text from subscription", String.class)).isEqualTo("2026-12-19");
    }

    @Test
    @DisplayName("Issue 1190 CA19 (RN-PAG-10): data do provedor anterior ao link vale a criação do link")
    void paidAtIsNeverBeforeTheLink() throws Exception {
        UUID id = confirmedSignup(null);
        String payment = onPage(id, "k1", PIX, APPROVED);
        admin.update("update signup_charge set created_at = '2026-12-17T12:00:00Z'");
        clock.now = clock.now.plus(Duration.ofDays(3));
        notices.receive(payment);
        assertThat(instant("paid_at", "subscription_invoice")).isEqualTo(Instant.parse("2026-12-17T12:00:00Z"));
    }
}
