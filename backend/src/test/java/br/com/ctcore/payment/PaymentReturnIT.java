package br.com.ctcore.payment;

import static br.com.ctcore.integration.PaymentMethod.CREDIT_CARD;
import static br.com.ctcore.integration.PaymentMethod.PIX;
import static br.com.ctcore.integration.PaymentStatus.APPROVED;
import static br.com.ctcore.integration.PaymentStatus.EXPIRED;
import static br.com.ctcore.integration.PaymentStatus.PENDING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentStatus;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1187 (RF-PAG-04, RN-PAG-19): a volta diz o que aconteceu com o dinheiro, e a cobrança com pagamento em conferência avisa antes de pagar de novo. */
@org.springframework.context.annotation.Import(PaymentOnlineBase.FixedClock.class)
class PaymentReturnIT extends PortalPaymentBase {
    @Autowired PaymentConfirmations confirmations;

    private UUID started(Fx f, UUID... charges) throws Exception {
        var r = pay(f.who(), UUID.randomUUID(), charges);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return UUID.fromString(json(r).get("id").asText());
    }

    /** Paga o link e entrega o aviso; devolve o id do pagamento. */
    private String paid(UUID attempt) throws Exception {
        String payment = onPage(attempt, PIX, APPROVED);
        assertThat(notice(payment)).isEqualTo(200);
        return payment;
    }

    private void change(UUID charge, String set) {
        adminJdbc().update("update charge set " + set + " where id = ?", charge);
    }

    private void close(UUID attempt, String status) {
        assertThat(adminJdbc().update("update payment_duplicate set status = ?, resolved_at = now() where attempt_id = ? and status = 'OPEN'", status, attempt)).isPositive();
    }

    private JsonNode expect(Fx f, UUID attempt, String result, int receipts) throws Exception {
        JsonNode s = json(status(f.who(), attempt));
        assertThat(s.get("result").asText()).as(s.toString()).isEqualTo(result);
        assertThat(s.get("receipts")).as(s.toString()).hasSize(receipts);
        assertThat(s.get("paidAt").isNull()).as(s.toString()).isEqualTo(receipts == 0);
        return s;
    }

    /** O provedor passa a responder isto pelo pagamento. */
    private void says(UUID attempt, String payment, long cents, PaymentStatus status) {
        PaymentCharge real = sim().paymentsOf(attempt.toString()).stream().filter(p -> p.id().equals(payment)).findFirst().orElseThrow();
        doReturn(List.of(new PaymentCharge(payment, cents, status, real.reference(), real.method(), 0, null, null, real.paidAt()))).when(gateway).paymentsOf(any(), eq(attempt.toString()));
    }

    /** O aviso de cada cobrança em aberto no Financeiro; nulo se ela não está na lista. */
    private Boolean warned(AccountPrincipal who, UUID charge) throws Exception {
        var r = call(MockMvcRequestBuilders.get("/api/v1/portal/finance?scope=FAMILY"), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        for (JsonNode open : json(r).get("open")) if (open.get("id").asText().equals(charge.toString())) return open.get("paymentUnderReview").asBoolean();
        return null;
    }

    @ParameterizedTest
    @ValueSource(strings = {"status = 'CANCELED'", "status = 'RENEGOTIATED'", "amount_cents = 12000"})
    @DisplayName("CA1 (linhas 9 e 10): pago depois de a cobrança ser cancelada, renegociada ou mudar de valor: sem baixa, a volta não diz confirmado")
    void paidWithoutSettlement(String change) throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        change(f.a(), change);
        paid(id);
        JsonNode s = expect(f, id, "UNDER_REVIEW", 0);
        assertThat(s.get("status").asText()).isEqualTo("APPROVED");
        assertThat(s.get("amountCents").asLong()).isEqualTo(10000);
    }

    @Test
    @DisplayName("CA2 (linha 11): duas cobranças e uma cancelada: em conferência, com o recibo só da que recebeu a baixa")
    void partlySettled() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a(), f.b());
        change(f.a(), "status = 'CANCELED'");
        paid(id);
        assertThat(expect(f, id, "UNDER_REVIEW", 1).get("receipts").get(0).get("chargeId").asText()).isEqualTo(f.b().toString());
        close(id, "CREDITED");
        expect(f, id, "PAID", 1);
    }

    @Test
    @DisplayName("CA3 (linhas 12 e 13): em dobro por outro link, só a volta do segundo fica em conferência; em dobro no mesmo link, com o recibo do primeiro")
    void paidTwice() throws Exception {
        Fx f = family("resp@portal.example");
        UUID both = started(f, f.a(), f.b());
        UUID one = started(f, f.a());
        paid(one);
        expect(f, one, "PAID", 1);
        change(f.b(), "status = 'CANCELED'");
        paid(both);
        expect(f, both, "UNDER_REVIEW", 0);
        expect(f, one, "PAID", 1);

        Fx g = family("resp2@portal.example");
        UUID same = started(g, g.a());
        paid(same);
        assertThat(notice(onPage(same, CREDIT_CARD, APPROVED))).isEqualTo(200);
        expect(g, same, "UNDER_REVIEW", 1);
        close(same, "REFUNDED");
        expect(g, same, "PAID", 1);
    }

    @Test
    @DisplayName("CA4 (linha 14): valor do provedor diferente, ou aprovado depois de vencido: em conferência, mesmo com a tentativa fora de aprovada")
    void approvedOutOfPlace() throws Exception {
        Fx f = family("resp@portal.example");
        UUID other = started(f, f.a());
        says(other, onPage(other, PIX, PENDING), 9999, APPROVED);
        confirmations.apply(f.t().orgId(), other);
        assertThat(expect(f, other, "UNDER_REVIEW", 0).get("status").asText()).isEqualTo("CREATED");

        UUID late = started(f, f.b());
        String payment = onPage(late, PIX, PENDING);
        says(late, payment, 8000, EXPIRED);
        adminJdbc().update("update payment_attempt set expires_at = ? where id = ?", PaymentOnlineBase.NOW.minusSeconds(1).atOffset(java.time.ZoneOffset.UTC), late);
        confirmations.apply(f.t().orgId(), late);
        expect(f, late, "NOT_COMPLETED", 0);
        says(late, payment, 8000, APPROVED);
        confirmations.apply(f.t().orgId(), late);
        assertThat(expect(f, late, "UNDER_REVIEW", 0).get("status").asText()).isEqualTo("EXPIRED");
    }

    @Test
    @DisplayName("CA4 (linha 14): a gravação da baixa falha: em conferência; a nova tentativa dá certo e a volta passa a confirmado")
    void failedSettlement() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        onPage(id, PIX, APPROVED);
        adminJdbc().execute("alter table payment add constraint payment_broken check (false) not valid");
        try {
            assertThatThrownBy(() -> confirmations.apply(f.t().orgId(), id)).hasMessageContaining("payment_broken");
        } finally {
            adminJdbc().execute("alter table payment drop constraint payment_broken");
        }
        expect(f, id, "UNDER_REVIEW", 0);
        confirmations.apply(f.t().orgId(), id);
        expect(f, id, "PAID", 1);
    }

    @Test
    @DisplayName("CA8 (linha 8): link em aberto de cobrança que mudou não volta com o endereço da página; em conferência de comprovante, volta")
    void changedChargeHidesTheLink() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        assertThat(expect(f, id, "WAITING", 0).get("checkoutUrl").asText()).isNotBlank();
        change(f.a(), "status = 'IN_REVIEW'");
        assertThat(expect(f, id, "WAITING", 0).get("checkoutUrl").asText()).isNotBlank();
        change(f.a(), "status = 'OPEN', amount_cents = 12000");
        assertThat(expect(f, id, "WAITING", 0).get("checkoutUrl").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA9 (linhas 15, 17 e 19): devolvido todo, contestação perdida e caso devolvido: devolvido, sem recibo; com crédito ou baixa à mão, não")
    void givenBack() throws Exception {
        Fx f = family("resp@portal.example");
        UUID total = started(f, f.a());
        String payment = paid(total);
        sim().refund(payment);
        assertThat(notice(payment)).isEqualTo(200);
        expect(f, total, "REFUNDED", 0);

        UUID lost = started(f, f.b());
        String disputed = paid(lost);
        sim().dispute(disputed);
        assertThat(notice(disputed)).isEqualTo(200);
        sim().resolveDispute(disputed, true);
        assertThat(notice(disputed)).isEqualTo(200);
        expect(f, lost, "REFUNDED", 0);
        assertThat(adminJdbc().queryForObject("select status from charge where id = ?", String.class, f.b())).isEqualTo("OPEN");

        for (String[] end : new String[][] {{"REFUNDED", "REFUNDED"}, {"CREDITED", "UNDER_REVIEW"}, {"SETTLED", "UNDER_REVIEW"}}) {
            Fx g = family(end[0].toLowerCase(java.util.Locale.ROOT) + "@portal.example");
            UUID id = started(g, g.a());
            change(g.a(), "status = 'CANCELED'");
            paid(id);
            close(id, end[0]);
            expect(g, id, end[1], 0);
        }
    }

    @Test
    @DisplayName("CA9: o pagamento que quitou foi devolvido, mas o segundo do mesmo link ainda está com a academia: em conferência, não devolvido")
    void openCaseWinsOverRefund() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        String first = paid(id);
        assertThat(notice(onPage(id, CREDIT_CARD, APPROVED))).isEqualTo(200);
        sim().refund(first);
        assertThat(notice(first)).isEqualTo(200);
        assertThat(expect(f, id, "UNDER_REVIEW", 0).get("status").asText()).isEqualTo("REFUNDED");
    }

    @Test
    @DisplayName("CA10 (linhas 16, 18 e 20): devolvido em parte e contestado seguem confirmados, com o recibo vigente")
    void stillPaid() throws Exception {
        Fx f = family("resp@portal.example");
        UUID part = started(f, f.a());
        String payment = paid(part);
        sim().refund(payment, 3000, UUID.randomUUID().toString());
        assertThat(notice(payment)).isEqualTo(200);
        assertThat(expect(f, part, "PAID", 1).get("receipts").get(0).get("suffix").asText()).isEqualTo("A");

        UUID disputed = started(f, f.b());
        String card = paid(disputed);
        sim().dispute(card);
        assertThat(notice(card)).isEqualTo(200);
        assertThat(expect(f, disputed, "PAID", 1).get("status").asText()).isEqualTo("DISPUTED");
        sim().resolveDispute(card, false);
        assertThat(notice(card)).isEqualTo(200);
        assertThat(expect(f, disputed, "PAID", 1).get("status").asText()).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("D5: a cobrança em aberto com pagamento sem baixa avisa no Financeiro e em Pagar, sem impedir; fechado o caso, o aviso some")
    void warnsWhileTheCaseIsOpen() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        change(f.a(), "amount_cents = 12000");
        assertThat(warned(f.who(), f.a())).isFalse();
        paid(id);
        assertThat(warned(f.who(), f.a())).isTrue();
        assertThat(warned(f.who(), f.b())).isFalse();
        JsonNode charges = json(options(f.who(), ids(f.a(), f.b()))).get("charges");
        assertThat(charges).hasSize(2);
        for (JsonNode c : charges) assertThat(c.get("paymentUnderReview").asBoolean()).isEqualTo(c.get("chargeId").asText().equals(f.a().toString()));
        assertThat(pay(f.who(), UUID.randomUUID(), f.a()).getStatus()).isEqualTo(201);

        close(id, "CREDITED");
        assertThat(warned(f.who(), f.a())).isFalse();
        assertThat(json(options(f.who(), ids(f.a()))).get("charges").get(0).get("paymentUnderReview").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("D5, CA14: o aviso e a volta em conferência não chegam a quem não paga nem a outra organização")
    void reviewIsolation() throws Exception {
        Fx f = family("resp@portal.example");
        Fx other = family("resp2@portal.example");
        UUID id = started(f, f.a());
        change(f.a(), "amount_cents = 12000");
        paid(id);

        UUID acc = account("naofinanceiro@portal.example");
        guardian(f.t(), acc, "11144477735", false, f.kidA());
        accepted(f.t(), f.kidA(), acc);
        AccountPrincipal notFinancial = portal(f.t(), acc, Role.GUARDIAN);
        assertThat(warned(notFinancial, f.a())).isNull();
        assertThat(options(notFinancial, ids(f.a())).getStatus()).isEqualTo(403);
        assertThat(status(notFinancial, id).getStatus()).isEqualTo(403);

        assertThat(warned(other.who(), f.a())).isNull();
        assertThat(warned(other.who(), other.a())).isFalse();
        assertThat(options(other.who(), ids(f.a())).getStatus()).isEqualTo(404);
        assertThat(status(other.who(), id).getStatus()).isEqualTo(404);
    }
}
