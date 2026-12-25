package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import br.com.ctcore.payment.PaymentAttempts;
import br.com.ctcore.payment.PaymentConfirmations;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.AopTestUtils;

/** RF-PAG-08 (issue 104): estorno total e parcial pela rota, com o recibo cancelado e o sufixo, a idempotência pela chave e o provedor só no online. */
@Import(ChargeRefundIT.FixedClock.class)
class ChargeRefundIT extends ChargeActionsBase {
    /** 09:00 de 08/12/2026 em Brasília. */
    static final Instant NOW = Instant.parse("2026-12-08T12:00:00Z");
    static final LocalDate DUE = LocalDate.of(2026, 12, 13);

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock refundClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @MockitoSpyBean PaymentGateway gateway;
    @Autowired PaymentAttempts attempts;
    @Autowired PaymentConfirmations confirmations;

    /** Tentativas online ficam fora da limpeza da base (delete por tabela): truncate em cascata antes e depois. */
    @org.junit.jupiter.api.BeforeEach
    @org.junit.jupiter.api.AfterEach
    void truncate() {
        br.com.ctcore.db.SeedDataIT.cleanAll(adminJdbc());
    }

    private SimulatedPaymentGateway sim() {
        return (SimulatedPaymentGateway) AopTestUtils.getUltimateTargetObject(gateway);
    }

    static String body(UUID key, String kind, Object amount, String reason) {
        return "{" + (key == null ? "" : "\"key\":\"" + key + "\",") + "\"kind\":\"" + kind + "\"" + (amount == null ? "" : ",\"amountCents\":" + amount)
                + (reason == null ? "" : ",\"reason\":\"" + reason + "\"") + "}";
    }

    private UUID cashPaid(Tenant t, AccountPrincipal admin, long cents) throws Exception {
        UUID id = charge(t, t.unitId(), student(t), DUE, cents, "OPEN");
        ok(send(HttpMethod.POST, "/charges/" + id + "/payments", "{\"method\":\"CASH\"}", admin), 201);
        return id;
    }

    /** Cobrança paga por Pix online: tentativa, aprovação no simulador e o aviso aplicado. Devolve {cobrança, id do provedor}. */
    private Object[] pixPaid(Tenant t, long cents) {
        adminJdbc().update("update unit_settings set payment_account_reference = 'acct-test' where unit_id = ?", t.unitId());
        UUID id = charge(t, t.unitId(), student(t), DUE, cents, "OPEN");
        var attempt = attempts.start(t.orgId(), t.unitId(), List.of(id), UUID.randomUUID(), new AuditActor(AuditActor.Type.SYSTEM, null, null), null);
        String payment = sim().pay(attempt.providerId(), br.com.ctcore.integration.PaymentMethod.PIX, br.com.ctcore.integration.PaymentStatus.APPROVED).id();
        confirmations.apply(t.orgId(), attempt.id());
        assertThat(status(id)).isEqualTo("PAID");
        return new Object[] {id, payment};
    }

    private JsonNode refund(UUID charge, String body, AccountPrincipal who) throws Exception {
        return ok(send(HttpMethod.POST, "/charges/" + charge + "/refund", body, who), 200);
    }

    private String field(UUID charge, String body, AccountPrincipal who) throws Exception {
        var r = send(HttpMethod.POST, "/charges/" + charge + "/refund", body, who);
        assertThat(r.getStatus()).as(body + " " + r.getContentAsString()).isEqualTo(400);
        return json.readTree(r.getContentAsString()).get("fields").get(0).get("field").asText();
    }

    private int refunds(UUID charge) {
        return count("select count(*) from payment_refund where charge_id = ?", charge);
    }

    @Test
    @DisplayName("CA2: estorno total do pagamento no balcão: cobrança e pagamento estornados, recibo cancelado sem recibo novo, provedor não chamado, auditoria com o motivo")
    void totalCash() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID id = cashPaid(t, admin, 15000);
        JsonNode d = refund(id, body(UUID.randomUUID(), "TOTAL", 15000, "STUDENT_REQUEST"), admin);
        assertThat(status(id)).isEqualTo("REFUNDED");
        assertThat(d.get("charge").get("status").asText()).isEqualTo("REFUNDED");
        JsonNode p = d.get("payments").get(0);
        assertThat(p.get("status").asText()).isEqualTo("REFUNDED");
        assertThat(p.get("refundedCents").asLong()).isEqualTo(15000);
        assertThat(p.get("receipt").get("canceled").asBoolean()).isTrue();
        assertThat(p.get("receipt").get("suffix").asText()).isEmpty();
        assertThat(count("select count(*) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", id)).isEqualTo(1);
        assertThat(d.get("actions").get("refund").asBoolean()).isFalse();
        assertThat(d.get("refunds")).hasSize(1);
        assertThat(d.get("refunds").get(0).get("kind").asText()).isEqualTo("TOTAL");
        assertThat(d.get("refunds").get(0).get("reason").asText()).isEqualTo("STUDENT_REQUEST");
        assertThat(d.get("refunds").get(0).get("refundedBy").get("name").asText()).isEqualTo("Gestora Sintética");
        verify(gateway, never()).refund(anyString(), anyLong(), anyString());
        var audit = adminJdbc().queryForMap("select reason_code, after_data::text as after from audit_log where organization_id = ? and action = 'payment.refunded'", t.orgId());
        assertThat(audit.get("reason_code")).isEqualTo("STUDENT_REQUEST");
        assertThat((String) audit.get("after")).contains("\"kind\": \"TOTAL\"", "\"method\": \"CASH\"", "\"amountCents\": 15000", "\"canceledReceipt\": \"1\"");
        // O balcão volta a registrar pagamento? Não: a cobrança estornada é final (RN-COB-08).
        assertThat(send(HttpMethod.POST, "/charges/" + id + "/payments", "{\"method\":\"CASH\"}", admin).getStatus()).isEqualTo(409);
    }

    @Test
    @DisplayName("CA3, CA12: Pix online estornado em partes no provedor (0153-A, 0153-B) e depois no total; o histórico lista os três estornos; o aviso seguinte do provedor é repetido")
    void partialsOnline() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.COORDINATOR);
        Object[] paid = pixPaid(t, 15000);
        UUID id = (UUID) paid[0];
        String provider = (String) paid[1];
        UUID k1 = UUID.randomUUID();
        JsonNode d = refund(id, body(k1, "PARTIAL", 5000, "SERVICE_NOT_PROVIDED"), admin);
        assertThat(sim().refundedCents(provider)).isEqualTo(5000);
        verify(gateway).refund(provider, 5000, k1.toString());
        assertThat(status(id)).isEqualTo("PAID");
        JsonNode p = d.get("payments").get(0);
        assertThat(p.get("status").asText()).isEqualTo("CONFIRMED");
        assertThat(p.get("receipt").get("suffix").asText()).isEqualTo("A");
        assertThat(p.get("receipt").get("canceled").asBoolean()).isFalse();
        assertThat(d.get("actions").get("refund").asBoolean()).isTrue();
        var a = adminJdbc().queryForMap("select r.amount_cents, r.note, r.number from receipt r join payment p on p.id = r.payment_id where p.charge_id = ? and r.suffix = 'A'", id);
        assertThat(a).containsEntry("amount_cents", 10000L).containsEntry("note", "Estorno parcial de R$ 50,00 em 08/12/2026");
        int number = (Integer) a.get("number");
        assertThat(count("select count(*) from payment_refund f join receipt r on r.id = f.canceled_receipt_id where f.charge_id = ? and r.suffix = ''", id)).isEqualTo(1);

        refund(id, body(UUID.randomUUID(), "PARTIAL", 2000, "AGREEMENT"), admin);
        assertThat(adminJdbc().queryForObject("select r.amount_cents from receipt r join payment p on p.id = r.payment_id where p.charge_id = ? and r.suffix = 'B' and r.number = ?",
                Long.class, id, number)).isEqualTo(8000L);
        // O aviso do provedor depois do nosso estorno parcial não abre alerta: a tentativa continua aprovada lá e aqui.
        assertThat(confirmations.apply(t.orgId(), UUID.fromString(sim().consult(provider).reference()))).isEqualTo(PaymentConfirmations.Result.DUPLICATE);

        // Total com valor diferente do líquido: 409 e nada muda.
        assertThat(send(HttpMethod.POST, "/charges/" + id + "/refund", body(UUID.randomUUID(), "TOTAL", 15000, "STUDENT_REQUEST"), admin).getStatus()).isEqualTo(409);
        d = refund(id, body(UUID.randomUUID(), "TOTAL", 8000, "STUDENT_REQUEST"), admin);
        assertThat(status(id)).isEqualTo("REFUNDED");
        assertThat(sim().refundedCents(provider)).isEqualTo(15000);
        assertThat(adminJdbc().queryForObject("select status from payment_attempt where id = (select reference from provider_payment where provider_payment_id = ?)", String.class, provider)).isEqualTo("REFUNDED");
        assertThat(confirmations.apply(t.orgId(), UUID.fromString(sim().consult(provider).reference()))).isEqualTo(PaymentConfirmations.Result.DUPLICATE);
        assertThat(count("select count(*) from payment_alert")).isZero();
        p = d.get("payments").get(0);
        assertThat(p.get("receipt").get("suffix").asText()).isEqualTo("B");
        assertThat(p.get("receipt").get("canceled").asBoolean()).isTrue();
        assertThat(p.get("refundedCents").asLong()).isEqualTo(15000);
        JsonNode r = d.get("refunds");
        assertThat(r).hasSize(3);
        assertThat(r.get(0).get("amountCents").asLong()).isEqualTo(5000);
        assertThat(r.get(0).get("kind").asText()).isEqualTo("PARTIAL");
        assertThat(r.get(0).get("origin").asText()).isEqualTo("MANAGEMENT");
        assertThat(r.get(0).get("reason").asText()).isEqualTo("SERVICE_NOT_PROVIDED");
        assertThat(r.get(0).get("refundedAt").asText()).startsWith("2026-12-08");
        assertThat(r.get(2).get("kind").asText()).isEqualTo("TOTAL");
        assertThat(r.get(2).get("amountCents").asLong()).isEqualTo(8000);
        assertThat(audits(t, "payment.refunded")).isEqualTo(3);
        assertThat((String) adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'payment.refunded' and after_data->>'kind' = 'PARTIAL' "
                + "and (after_data->>'amountCents')::bigint = 2000", String.class, t.orgId())).contains("\"canceledReceipt\": \"" + number + "-A\"", "\"newReceipt\": \"" + number + "-B\"",
                "\"method\": \"PIX_MP\"");
    }

    @Test
    @DisplayName("CA4, CA5: valor, tipo, chave e motivo inválidos dão 400 no campo; total diferente do líquido dá 409; nada muda")
    void validation() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID id = cashPaid(t, admin, 15000);
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", 0, "STUDENT_REQUEST"), admin)).isEqualTo("amountCents");
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", -1, "STUDENT_REQUEST"), admin)).isEqualTo("amountCents");
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", 15000, "STUDENT_REQUEST"), admin)).isEqualTo("amountCents");
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", 15001, "STUDENT_REQUEST"), admin)).isEqualTo("amountCents");
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", null, "STUDENT_REQUEST"), admin)).isEqualTo("amountCents");
        assertThat(field(id, body(UUID.randomUUID(), "HALF", 100, "STUDENT_REQUEST"), admin)).isEqualTo("kind");
        assertThat(field(id, body(null, "PARTIAL", 100, "STUDENT_REQUEST"), admin)).isEqualTo("key");
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", 100, null), admin)).isEqualTo("reason");
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", 100, "HOLIDAY"), admin)).isEqualTo("reason");
        assertThat(field(id, body(UUID.randomUUID(), "PARTIAL", 100, "OTHER"), admin)).isEqualTo("reasonText");
        String other = "{\"key\":\"" + UUID.randomUUID() + "\",\"kind\":\"PARTIAL\",\"amountCents\":100,\"reason\":\"OTHER\",\"reasonText\":";
        assertThat(field(id, other + "\"ab\"}", admin)).isEqualTo("reasonText");
        assertThat(field(id, other + "\"" + "x".repeat(201) + "\"}", admin)).isEqualTo("reasonText");
        assertThat(send(HttpMethod.POST, "/charges/" + id + "/refund", body(UUID.randomUUID(), "TOTAL", 14999, "STUDENT_REQUEST"), admin).getStatus()).isEqualTo(409);
        assertThat(refunds(id)).isZero();
        assertThat(status(id)).isEqualTo("PAID");
        assertThat(audits(t, "payment.refunded")).isZero();
        JsonNode d = refund(id, other + "\"Combinado no balcão\"}", admin);
        assertThat(d.get("refunds").get(0).get("reason").asText()).isEqualTo("OTHER");
        assertThat(d.get("refunds").get(0).get("reasonText").asText()).isEqualTo("Combinado no balcão");
    }

    @Test
    @DisplayName("CA6: cobrança em aberto, cancelada, renegociada, em conferência ou já estornada dá 409 e nada muda")
    void notPaid() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t);
        for (String status : new String[] {"OPEN", "CANCELED", "RENEGOTIATED", "IN_REVIEW", "REFUNDED"}) {
            UUID id = charge(t, t.unitId(), s, DUE, 1000, status);
            assertThat(send(HttpMethod.POST, "/charges/" + id + "/refund", body(UUID.randomUUID(), "TOTAL", 1000, "STUDENT_REQUEST"), admin).getStatus()).as(status).isEqualTo(409);
            assertThat(status(id)).isEqualTo(status);
            assertThat(ok(send(HttpMethod.GET, "/charges/" + id, null, admin), 200).get("actions").get("refund").asBoolean()).as(status).isFalse();
        }
        assertThat(count("select count(*) from payment_refund")).isZero();
    }

    @Test
    @DisplayName("CA7: pagamento online com o provedor desligado ou falhando dá 503 PAYMENT_UNAVAILABLE e nada é gravado")
    void providerDown() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID id = (UUID) pixPaid(t, 15000)[0];
        doThrow(new IllegalStateException("fora do ar")).when(gateway).refund(anyString(), anyLong(), anyString());
        var r = send(HttpMethod.POST, "/charges/" + id + "/refund", body(UUID.randomUUID(), "PARTIAL", 100, "STUDENT_REQUEST"), admin);
        assertThat(r.getStatus()).isEqualTo(503);
        assertThat(r.getContentAsString()).contains("PAYMENT_UNAVAILABLE");
        doReturn(false).when(gateway).isEnabled();
        assertThat(send(HttpMethod.POST, "/charges/" + id + "/refund", body(UUID.randomUUID(), "TOTAL", 15000, "STUDENT_REQUEST"), admin).getStatus()).isEqualTo(503);
        assertThat(refunds(id)).isZero();
        assertThat(status(id)).isEqualTo("PAID");
        assertThat(count("select count(*) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", id)).isEqualTo(1);
        assertThat(audits(t, "payment.refunded")).isZero();
    }

    @Test
    @DisplayName("CA8: a mesma chave devolve o painel sem novo estorno nem auditoria; em outra cobrança dá 409; dois parciais simultâneos não passam do líquido")
    void idempotent() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Object[] paid = pixPaid(t, 15000);
        UUID id = (UUID) paid[0];
        UUID key = UUID.randomUUID();
        String once = body(key, "PARTIAL", 5000, "STUDENT_REQUEST");
        JsonNode first = refund(id, once, admin);
        JsonNode again = refund(id, once, admin);
        assertThat(again.get("refunds")).hasSize(1);
        assertThat(again.get("payments")).isEqualTo(first.get("payments"));
        verify(gateway, times(1)).refund(anyString(), anyLong(), anyString());
        assertThat(sim().refundedCents((String) paid[1])).isEqualTo(5000);
        assertThat(audits(t, "payment.refunded")).isEqualTo(1);
        UUID other = cashPaid(t, admin, 3000);
        assertThat(send(HttpMethod.POST, "/charges/" + other + "/refund", body(key, "PARTIAL", 100, "STUDENT_REQUEST"), admin).getStatus()).isEqualTo(409);
        assertThat(refunds(other)).isZero();

        UUID race = cashPaid(t, admin, 15000);
        var x = CompletableFuture.supplyAsync(() -> post(race, body(UUID.randomUUID(), "PARTIAL", 10000, "STUDENT_REQUEST"), admin));
        var y = CompletableFuture.supplyAsync(() -> post(race, body(UUID.randomUUID(), "PARTIAL", 10000, "STUDENT_REQUEST"), admin));
        assertThat(List.of(x.get(), y.get())).containsExactlyInAnyOrder(200, 400);
        assertThat(refunds(race)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select sum(amount_cents) from payment_refund where charge_id = ?", Long.class, race)).isEqualTo(10000L);
    }

    private static String pdfText(byte[] pdf) throws Exception {
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            return new org.apache.pdfbox.text.PDFTextStripper().getText(doc).replaceAll("[ \\r\\n]+", " ");
        }
    }

    @Test
    @DisplayName("CA10, CA11: depois do parcial, a página pública e o PDF do 1-A mostram sufixo, líquido e observação; o original diz 'Recibo cancelado'; Recebimentos do dia tem uma linha só, com o recibo vigente")
    void receiptsAfterPartial() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID id = cashPaid(t, admin, 15000);
        String original = adminJdbc().queryForObject("select r.code from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", String.class, id);
        refund(id, body(UUID.randomUUID(), "PARTIAL", 5000, "STUDENT_REQUEST"), admin);
        String suffixed = adminJdbc().queryForObject("select r.code from receipt r join payment p on p.id = r.payment_id where p.charge_id = ? and r.suffix = 'A'", String.class, id);

        JsonNode a = ok(send(HttpMethod.GET, "/public/receipts/" + suffixed, null, null), 200);
        assertThat(a.get("number").asInt()).isEqualTo(1);
        assertThat(a.get("suffix").asText()).isEqualTo("A");
        assertThat(a.get("amountCents").asLong()).isEqualTo(10000);
        assertThat(a.get("note").asText()).isEqualTo("Estorno parcial de R$ 50,00 em 08/12/2026");
        assertThat(a.get("canceled").asBoolean()).isFalse();
        assertThat(a.get("canceledAt").isNull()).isTrue();
        JsonNode o = ok(send(HttpMethod.GET, "/public/receipts/" + original, null, null), 200);
        assertThat(o.get("suffix").asText()).isEmpty();
        assertThat(o.get("amountCents").asLong()).isEqualTo(15000);
        assertThat(o.get("canceled").asBoolean()).isTrue();
        assertThat(o.get("canceledAt").asText()).startsWith("2026-12-08");
        assertThat(o.get("note").isNull()).isTrue();

        var pdfA = send(HttpMethod.GET, "/public/receipts/" + suffixed + "/pdf", null, null);
        assertThat(pdfA.getHeader("Content-Disposition")).contains("recibo-1-A.pdf");
        assertThat(pdfText(pdfA.getContentAsByteArray())).contains("Recibo nº 1-A", "Valor: R$ 100,00", "Observação: Estorno parcial de R$ 50,00 em 08/12/2026")
                .doesNotContain("cancelado");
        assertThat(pdfText(send(HttpMethod.GET, "/public/receipts/" + original + "/pdf", null, null).getContentAsByteArray()))
                .contains("Recibo nº 1 ", "Recibo cancelado em 08/12/2026", "Valor: R$ 150,00");

        JsonNode day = ok(send(HttpMethod.GET, "/billing/daily-receipts?unitId=" + t.unitId() + "&from=2026-12-08", null, admin), 200);
        assertThat(day.get("payments")).hasSize(1);
        assertThat(day.get("payments").get(0).get("receiptNumber").asInt()).isEqualTo(1);
        assertThat(day.get("payments").get(0).get("receiptSuffix").asText()).isEqualTo("A");
        assertThat(day.get("payments").get(0).get("amountCents").asLong()).isEqualTo(15000); // D13: sem descontar o estorno
        JsonNode panel = ok(send(HttpMethod.GET, "/charges/" + id, null, admin), 200);
        assertThat(panel.get("payments")).hasSize(1);
        assertThat(panel.get("payments").get(0).get("receipt").get("code").asText()).isEqualTo(suffixed);
    }

    private int post(UUID charge, String body, AccountPrincipal who) {
        try {
            return send(HttpMethod.POST, "/charges/" + charge + "/refund", body, who).getStatus();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    @DisplayName("Pagamento online sem o formato provedor:cobrança é tratado como manual (não chama o provedor)")
    void oldOnlineWithoutProvider() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID id = cashPaid(t, admin, 4000);
        adminJdbc().update("update payment set external_id = 'antigo-sem-formato' where charge_id = ?", id);
        refund(id, body(UUID.randomUUID(), "TOTAL", 4000, "WRONG_VALUE"), admin);
        verify(gateway, never()).refund(any(), anyLong(), any());
        assertThat(status(id)).isEqualTo("REFUNDED");
    }
}
