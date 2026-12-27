package br.com.ctcore.payment;

import static br.com.ctcore.integration.PaymentMethod.BOLETO;
import static br.com.ctcore.integration.PaymentMethod.PIX;
import static br.com.ctcore.integration.PaymentStatus.APPROVED;
import static br.com.ctcore.integration.PaymentStatus.PENDING;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1005 (CA11, CA12, mensalidade): boleto gerado não é pago; o relógio está em 08/12, terça, e ele vence em 11/12. */
@org.springframework.context.annotation.Import(PaymentOnlineBase.FixedClock.class)
class CheckoutBoletoIT extends PortalPaymentBase {
    @Autowired PaymentReconciliation reconciliation;

    private UUID boleto(Fx f) throws Exception {
        UUID id = UUID.randomUUID();
        assertThat(pay(f.who(), id, f.a()).getStatus()).isEqualTo(201);
        assertThat(notice(onPage(id, BOLETO, PENDING))).isEqualTo(200);
        return id;
    }

    private void expire(UUID attempt) {
        adminJdbc().update("update payment_attempt set expires_at = ? where id = ?", PaymentOnlineBase.NOW.minusSeconds(1).atOffset(ZoneOffset.UTC), attempt);
    }

    private int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    /** O "boleto" da cobrança na aba Financeiro. */
    private JsonNode onFinance(Fx f, UUID charge) throws Exception {
        var r = call(MockMvcRequestBuilders.get("/api/v1/portal/finance?scope=FAMILY"), f.who()).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        for (JsonNode open : json(r).get("open")) if (open.get("id").asText().equals(charge.toString())) return open.get("boleto");
        return null;
    }

    @Test
    @DisplayName("CA11: a dívida segue em aberto, sem recibo, com vencimento e link na situação, nas opções e no Financeiro; confirmado depois do link, há baixa e recibo")
    void pendingThenConfirmed() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = boleto(f);
        expire(id);
        reconciliation.runHourly();

        JsonNode s = json(status(f.who(), id));
        assertThat(s.get("result").asText()).isEqualTo("WAITING");
        assertThat(s.get("status").asText()).isEqualTo("CREATED");
        assertThat(s.get("boleto").get("dueOn").asText()).isEqualTo("2026-12-11");
        assertThat(s.get("boleto").get("url").asText()).isNotBlank();
        assertThat(s.get("boleto").get("outdated").asBoolean()).isFalse();
        assertThat(json(options(f.who(), ids(f.a()))).get("pendingBoleto").get("dueOn").asText()).isEqualTo("2026-12-11");
        assertThat(onFinance(f, f.a()).get("dueOn").asText()).isEqualTo("2026-12-11");
        assertThat(onFinance(f, f.b()).isNull()).isTrue();
        assertThat(count("select count(*) from receipt")).isZero();

        // Mais de 7 dias depois, o boleto aberto continua sendo consultado.
        adminJdbc().update("update payment_attempt set created_at = created_at - interval '20 days' where id = ?", id);
        sim().approve(providerId(id));
        reconciliation.runHourly();
        assertThat(count("select count(*) from payment where charge_id = ? and method = 'BOLETO'", f.a())).isEqualTo(1);
        assertThat(count("select count(*) from receipt")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA12: boleto vencido sem pagamento: o aviso some, sem alerta nem e-mail de recusa, e a tentativa fica EXPIRED")
    void overdue() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = boleto(f);
        expire(id);
        adminJdbc().update("update provider_payment set boleto_due_on = date '2026-12-07' where reference = ?", id);
        reconciliation.runHourly();
        assertThat(adminJdbc().queryForObject("select status from payment_attempt where id = ?", String.class, id)).isEqualTo("EXPIRED");
        assertThat(json(status(f.who(), id)).get("result").asText()).isEqualTo("NOT_COMPLETED");
        assertThat(json(options(f.who(), ids(f.a()))).get("pendingBoleto").isNull()).isTrue();
        assertThat(onFinance(f, f.a()).isNull()).isTrue();
        assertThat(count("select count(*) from payment_alert")).isZero();
        assertThat(count("select count(*) from email_message where template = 'PAYMENT_REFUSED'")).isZero();
    }

    /** O boleto que não vale mais: com o vencimento, sem o endereço. */
    private static void outdated(JsonNode boleto) {
        assertThat(boleto.get("outdated").asBoolean()).as(boleto.toString()).isTrue();
        assertThat(boleto.get("url").isNull()).isTrue();
        assertThat(boleto.get("dueOn").asText()).isEqualTo("2026-12-11");
    }

    @Test
    @DisplayName("#1187 CA5: a cobrança muda de valor: o boleto antigo não é oferecido na situação, nas opções nem no Financeiro; o boleto novo, sim")
    void repriced() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = boleto(f);
        adminJdbc().update("update charge set amount_cents = 12000 where id = ?", f.a());
        outdated(json(status(f.who(), id)).get("boleto"));
        outdated(json(options(f.who(), ids(f.a()))).get("pendingBoleto"));
        outdated(onFinance(f, f.a()));

        UUID next = boleto(f);
        assertThat(next).isNotEqualTo(id);
        for (JsonNode b : new JsonNode[] {json(status(f.who(), next)).get("boleto"), json(options(f.who(), ids(f.a()))).get("pendingBoleto"), onFinance(f, f.a())}) {
            assertThat(b.get("outdated").asBoolean()).isFalse();
            assertThat(b.get("url").asText()).isNotBlank();
        }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"PAID", "CANCELED", "RENEGOTIATED"})
    @DisplayName("#1187 CA7: boleto de duas cobranças em que uma saiu de aberta não vale mais para a outra; em conferência de comprovante, vale")
    void siblingChanged(String state) throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = UUID.randomUUID();
        assertThat(pay(f.who(), id, f.a(), f.b()).getStatus()).isEqualTo(201);
        assertThat(notice(onPage(id, BOLETO, PENDING))).isEqualTo(200);
        adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", f.a());
        assertThat(onFinance(f, f.b()).get("outdated").asBoolean()).isFalse();
        adminJdbc().update("update charge set status = ? where id = ?", state, f.a());
        outdated(onFinance(f, f.b()));
        outdated(json(options(f.who(), ids(f.b()))).get("pendingBoleto"));
        outdated(json(status(f.who(), id)).get("boleto"));
    }

    @Test
    @DisplayName("CA12: pago por outro meio e depois o boleto: duplicidade")
    void paidTwice() throws Exception {
        Fx f = family("resp@portal.example");
        UUID first = boleto(f);
        String slip = providerId(first);
        expire(first);
        UUID second = UUID.randomUUID();
        assertThat(pay(f.who(), second, f.a()).getStatus()).isEqualTo(201);
        assertThat(notice(onPage(second, PIX, APPROVED))).isEqualTo(200);
        sim().approve(slip);
        assertThat(notice(slip)).isEqualTo(200);
        assertThat(count("select count(*) from payment where charge_id = ?", f.a())).isEqualTo(1);
        assertThat(count("select count(*) from payment_duplicate where charge_id = ? and kind = 'DUPLICATE'", f.a())).isEqualTo(1);
    }
}
