package br.com.ctcore.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import java.util.NoSuchElementException;
import java.util.function.BiFunction;
import org.junit.jupiter.api.Test;

class SimulatedPaymentGatewayTest {

    private final SimulatedPaymentGateway gw = new SimulatedPaymentGateway();

    @Test
    void checkoutIsIdempotentByReferenceAndTakesSeveralPayments() {
        var clock = java.time.Clock.fixed(java.time.Instant.parse("2026-12-10T12:00:00Z"), java.time.ZoneOffset.UTC); // quinta-feira
        var sim = new SimulatedPaymentGateway(clock);
        var methods = java.util.Set.of(PaymentMethod.BOLETO, PaymentMethod.MP_BALANCE);
        var until = clock.instant().plusSeconds(900);
        var link = sim.createCheckout("ref", 500, methods, until);
        assertThat(sim.createCheckout("ref", 500, methods, until)).isEqualTo(link);
        assertThatThrownBy(() -> sim.createCheckout("ref", 501, methods, until)).isInstanceOf(IllegalArgumentException.class);
        assertThat(sim.paymentsOf("ref")).isEmpty();
        assertThatThrownBy(() -> sim.pay(link.id(), PaymentMethod.PIX, PaymentStatus.APPROVED)).hasMessageContaining("not offered");

        var boleto = sim.pay(link.id(), PaymentMethod.BOLETO, PaymentStatus.PENDING);
        assertThat(boleto.boletoDueOn()).isEqualTo(java.time.LocalDate.parse("2026-12-15")); // 3 dias úteis: sex, seg, ter
        assertThat(boleto.boletoUrl()).contains(link.id());
        var balance = sim.pay(link.id(), PaymentMethod.MP_BALANCE, PaymentStatus.APPROVED);
        assertThat(sim.paymentsOf("ref")).containsExactly(boleto, balance);
        assertThat(balance.reference()).isEqualTo("ref");
        assertThat(sim.refund(balance.id(), 200, "r1").refundedCents()).isEqualTo(200);
        assertThat(sim.refund(balance.id(), 300, "r2").status()).isEqualTo(PaymentStatus.REFUNDED);

        sim.cancelCheckout(link.id());
        assertThatThrownBy(() -> sim.pay(link.id(), PaymentMethod.BOLETO, PaymentStatus.PENDING)).hasMessageContaining("canceled");
        var late = sim.createCheckout("late", 500, methods, clock.instant());
        assertThatThrownBy(() -> sim.pay(late.id(), PaymentMethod.BOLETO, PaymentStatus.PENDING)).hasMessageContaining("expired");
    }

    @Test
    void createIsIdempotentByKey() {
        PaymentCharge a = gw.createCharge("k1", 12345, PaymentMethod.PIX);
        PaymentCharge b = gw.createCharge("k1", 12345, PaymentMethod.PIX);
        assertThat(b.id()).isEqualTo(a.id());
        assertThat(a.amountCents()).isEqualTo(12345);
        assertThat(a.status()).isEqualTo(PaymentStatus.PENDING);
        assertThat(gw.createCharge("k2", 12345, PaymentMethod.PIX).id()).isNotEqualTo(a.id());
        assertThatThrownBy(() -> gw.createCharge("k1", 999, PaymentMethod.PIX)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> gw.createCharge("k3", 0, PaymentMethod.PIX)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void validTransitions() {
        assertThat(gw.approve(pending()).status()).isEqualTo(PaymentStatus.APPROVED);
        assertThat(gw.refuse(pending()).status()).isEqualTo(PaymentStatus.REFUSED);
        assertThat(gw.expire(pending()).status()).isEqualTo(PaymentStatus.EXPIRED);
        String r = pending();
        gw.approve(r);
        assertThat(gw.refund(r).status()).isEqualTo(PaymentStatus.REFUNDED);
        String d = pending();
        gw.approve(d);
        assertThat(gw.dispute(d).status()).isEqualTo(PaymentStatus.DISPUTED);
    }

    @Test
    void invalidTransitionsKeepTheState() {
        // refund/dispute from PENDING; approve/refuse/expire/refund/dispute from a final state
        String p = pending();
        assertThatThrownBy(() -> gw.refund(p)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> gw.dispute(p)).isInstanceOf(IllegalStateException.class);
        assertThat(gw.resendNotice(p).status()).isEqualTo(PaymentStatus.PENDING);

        String a = pending();
        gw.approve(a);
        for (BiFunction<SimulatedPaymentGateway, String, PaymentCharge> op : java.util.List.<BiFunction<SimulatedPaymentGateway, String, PaymentCharge>>of(
                (g, i) -> g.approve(i), (g, i) -> g.refuse(i), (g, i) -> g.expire(i))) {
            assertThatThrownBy(() -> op.apply(gw, a)).isInstanceOf(IllegalStateException.class);
        }
        gw.refund(a);
        assertThatThrownBy(() -> gw.refund(a)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> gw.dispute(a)).isInstanceOf(IllegalStateException.class);
        assertThat(gw.resendNotice(a).status()).isEqualTo(PaymentStatus.REFUNDED);
    }

    @Test
    void unknownChargeThrowsNoSuchElement() {
        assertThatThrownBy(() -> gw.approve("nope")).isInstanceOf(NoSuchElementException.class);
        assertThatThrownBy(() -> gw.resendNotice("nope")).isInstanceOf(NoSuchElementException.class);
    }

    @Test
    void resendReturnsTheSameEventWithoutChangingState() {
        PaymentCharge c = gw.createCharge("k", 500, PaymentMethod.PIX);
        assertThat(gw.resendNotice(c.id())).isEqualTo(c);
        PaymentCharge ok = gw.approve(c.id());
        assertThat(gw.resendNotice(c.id())).isEqualTo(ok);
        assertThat(gw.resendNotice(c.id())).isEqualTo(ok);
    }

    @Test
    void consultReturnsTheCurrentStateAndMethodIsRequired() {
        PaymentCharge c = gw.createCharge("kc", 700, PaymentMethod.BOLETO);
        assertThat(gw.consult(c.id())).isEqualTo(c);
        PaymentCharge ok = gw.approve(c.id());
        assertThat(gw.consult(c.id())).isEqualTo(ok);
        assertThatThrownBy(() -> gw.consult("nope")).isInstanceOf(NoSuchElementException.class);
        assertThatThrownBy(() -> gw.createCharge("kn", 700, null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void connectAccountReturnsAFreshReferenceAndNeedsTheUnit() {
        java.util.UUID unit = java.util.UUID.randomUUID();
        assertThat(gw.connectAccount(unit)).isNotBlank().isNotEqualTo(gw.connectAccount(unit));
        assertThatThrownBy(() -> gw.connectAccount(null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void pixHasACodeKeptByKeyAndTransitionsOtherMethodsHaveNone() {
        PaymentCharge pix = gw.createCharge("kp", 900, PaymentMethod.PIX);
        assertThat(pix.pixCode()).startsWith("SIMULADOR-PIX-").doesNotContain(pix.id());
        assertThat(gw.createCharge("kp", 900, PaymentMethod.PIX).pixCode()).isEqualTo(pix.pixCode());
        assertThat(gw.approve(pix.id()).pixCode()).isEqualTo(pix.pixCode());
        PaymentCharge other = gw.createCharge("kx", 900, PaymentMethod.PIX);
        assertThat(gw.expire(other.id()).pixCode()).isEqualTo(other.pixCode()).isNotEqualTo(pix.pixCode());
        assertThat(gw.createCharge("kcard", 900, PaymentMethod.CREDIT_CARD).pixCode()).isNull();
        assertThat(new PaymentCharge("id", 1, PaymentStatus.PENDING).pixCode()).isNull();
    }

    @Test
    void cardWithTokenAnswersAtOnceAndEndingIn0002IsRefused() {
        PaymentCharge ok = gw.createCharge("kok", 900, PaymentMethod.CREDIT_CARD, "sim-card-4242-" + java.util.UUID.randomUUID());
        assertThat(ok.status()).isEqualTo(PaymentStatus.APPROVED);
        assertThat(gw.consult(ok.id())).isEqualTo(ok);
        assertThat(gw.createCharge("kok", 900, PaymentMethod.CREDIT_CARD, "sim-card-0002-x")).isEqualTo(ok);
        assertThat(gw.createCharge("kno", 900, PaymentMethod.DEBIT_CARD, "sim-card-0002-" + java.util.UUID.randomUUID()).status()).isEqualTo(PaymentStatus.REFUSED);
        assertThat(gw.createCharge("kdeb", 900, PaymentMethod.DEBIT_CARD, "sim-card-1111-y").status()).isEqualTo(PaymentStatus.APPROVED);
        assertThat(gw.createCharge("kpend", 900, PaymentMethod.CREDIT_CARD).status()).isEqualTo(PaymentStatus.PENDING);
        assertThat(gw.createCharge("kpix", 900, PaymentMethod.PIX, "sim-card-4242-z").status()).isEqualTo(PaymentStatus.PENDING);
    }

    @Test
    @org.junit.jupiter.api.DisplayName("issue 104, CA15: estorno parcial soma o devolvido, só vira REFUNDED no total, não repete pela chave e recusa valor acima do restante")
    void partialRefundIsIdempotentByKey() {
        String id = gw.createCharge("kr", 15000, PaymentMethod.PIX).id();
        assertThatThrownBy(() -> gw.refund(id, 100, "r0")).isInstanceOf(IllegalStateException.class);
        gw.approve(id);
        assertThat(gw.refund(id, 5000, "r1").status()).isEqualTo(PaymentStatus.APPROVED);
        assertThat(gw.refund(id, 5000, "r1").status()).isEqualTo(PaymentStatus.APPROVED);
        assertThat(gw.refundedCents(id)).isEqualTo(5000);
        assertThatThrownBy(() -> gw.refund(id, 10001, "r2")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> gw.refund(id, 0, "r3")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> gw.refund(id, 1, " ")).isInstanceOf(IllegalArgumentException.class);
        String other = gw.createCharge("kr2", 100, PaymentMethod.PIX).id();
        gw.approve(other);
        assertThatThrownBy(() -> gw.refund(other, 1, "r1")).isInstanceOf(IllegalArgumentException.class);
        assertThat(gw.refund(id, 10000, "r4").status()).isEqualTo(PaymentStatus.REFUNDED);
        assertThat(gw.refundedCents(id)).isEqualTo(15000);
        assertThat(gw.consult(id).status()).isEqualTo(PaymentStatus.REFUNDED);
        assertThatThrownBy(() -> gw.refund(id, 1, "r5")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> gw.refundedCents("nope")).isInstanceOf(NoSuchElementException.class);
    }

    @Test
    @org.junit.jupiter.api.DisplayName("issue 104, CA15: contestação só sai de DISPUTED, para CHARGED_BACK (quem pagou ganha) ou de volta a APPROVED")
    void resolveDispute() {
        String lost = pending();
        assertThatThrownBy(() -> gw.resolveDispute(lost, true)).isInstanceOf(IllegalStateException.class);
        gw.approve(lost);
        gw.dispute(lost);
        assertThat(gw.resolveDispute(lost, true).status()).isEqualTo(PaymentStatus.CHARGED_BACK);
        assertThatThrownBy(() -> gw.resolveDispute(lost, false)).isInstanceOf(IllegalStateException.class);
        String won = pending();
        gw.approve(won);
        gw.dispute(won);
        assertThat(gw.resolveDispute(won, false).status()).isEqualTo(PaymentStatus.APPROVED);
    }

    private String pending() {
        return gw.createCharge(java.util.UUID.randomUUID().toString(), 100, PaymentMethod.PIX).id();
    }
}
