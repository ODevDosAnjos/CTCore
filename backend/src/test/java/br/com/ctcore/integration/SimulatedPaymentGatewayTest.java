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
        var link = sim.createCheckout(A, "ref", 500, methods, until);
        assertThat(sim.createCheckout(A, "ref", 500, methods, until)).isEqualTo(link);
        assertThatThrownBy(() -> sim.createCheckout(A, "ref", 501, methods, until)).isInstanceOf(IllegalArgumentException.class);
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

        sim.cancelCheckout(A, link.id());
        assertThatThrownBy(() -> sim.pay(link.id(), PaymentMethod.BOLETO, PaymentStatus.PENDING)).hasMessageContaining("canceled");
        var late = sim.createCheckout(A, "late", 500, methods, clock.instant());
        assertThatThrownBy(() -> sim.pay(late.id(), PaymentMethod.BOLETO, PaymentStatus.PENDING)).hasMessageContaining("expired");
    }

    @Test
    void approvalKeepsWhenItWasPaid() {
        var now = new java.util.concurrent.atomic.AtomicReference<>(java.time.Instant.parse("2026-12-10T12:00:00Z"));
        var paid = now.get();
        var sim = new SimulatedPaymentGateway(new java.time.Clock() {
            @Override public java.time.ZoneId getZone() { return java.time.ZoneOffset.UTC; }
            @Override public java.time.Clock withZone(java.time.ZoneId zone) { return this; }
            @Override public java.time.Instant instant() { return now.get(); }
        });
        var link = sim.createCheckout(A, "ref", 500, java.util.Set.of(PaymentMethod.PIX), null);
        assertThat(sim.pay(link.id(), PaymentMethod.PIX, PaymentStatus.REFUSED).paidAt()).isNull();
        var direct = sim.pay(link.id(), PaymentMethod.PIX, PaymentStatus.APPROVED);
        var later = sim.pay(link.id(), PaymentMethod.PIX, PaymentStatus.PENDING);
        assertThat(direct.paidAt()).isEqualTo(paid);
        assertThat(later.paidAt()).isNull();

        now.set(paid.plusSeconds(3600));
        assertThat(sim.approve(later.id()).paidAt()).isEqualTo(now.get());
        // Devolver e contestar depois não mudam quando foi pago.
        assertThat(sim.refund(direct.id(), 200, "r1").paidAt()).isEqualTo(paid);
        assertThat(sim.refund(direct.id(), 300, "r2").paidAt()).isEqualTo(paid);
        assertThat(sim.dispute(later.id()).paidAt()).isEqualTo(now.get());
        assertThat(sim.resolveDispute(later.id(), true).paidAt()).isEqualTo(now.get());
    }

    private static final br.com.ctcore.integration.PaymentGateway.Account A = br.com.ctcore.integration.PaymentGateway.Account.PLATFORM;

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
        PaymentCharge c = gw.consult(A, pending());
        assertThat(gw.resendNotice(c.id())).isEqualTo(c);
        PaymentCharge ok = gw.approve(c.id());
        assertThat(gw.resendNotice(c.id())).isEqualTo(ok);
        assertThat(gw.resendNotice(c.id())).isEqualTo(ok);
    }

    @Test
    void consultReturnsTheCurrentState() {
        PaymentCharge c = gw.consult(A, pending());
        assertThat(gw.consult(A, c.id())).isEqualTo(c);
        PaymentCharge ok = gw.approve(c.id());
        assertThat(gw.consult(A, c.id())).isEqualTo(ok);
        assertThatThrownBy(() -> gw.consult(A, "nope")).isInstanceOf(NoSuchElementException.class);
    }

    @Test
    void connectAccountReturnsAFreshReferenceAndNeedsTheUnit() {
        java.util.UUID unit = java.util.UUID.randomUUID();
        assertThat(gw.connectAccount(unit)).isNotBlank().isNotEqualTo(gw.connectAccount(unit));
        assertThatThrownBy(() -> gw.connectAccount(null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @org.junit.jupiter.api.DisplayName("issue 104, CA15: estorno parcial soma o devolvido, só vira REFUNDED no total, não repete pela chave e recusa valor acima do restante")
    void partialRefundIsIdempotentByKey() {
        String id = pending(15000);
        assertThatThrownBy(() -> gw.refund(id, 100, "r0")).isInstanceOf(IllegalStateException.class);
        gw.approve(id);
        assertThat(gw.refund(id, 5000, "r1").status()).isEqualTo(PaymentStatus.APPROVED);
        assertThat(gw.refund(id, 5000, "r1").status()).isEqualTo(PaymentStatus.APPROVED);
        assertThat(gw.refundedCents(id)).isEqualTo(5000);
        assertThatThrownBy(() -> gw.refund(id, 10001, "r2")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> gw.refund(id, 0, "r3")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> gw.refund(id, 1, " ")).isInstanceOf(IllegalArgumentException.class);
        String other = pending();
        gw.approve(other);
        assertThatThrownBy(() -> gw.refund(other, 1, "r1")).isInstanceOf(IllegalArgumentException.class);
        assertThat(gw.refund(id, 10000, "r4").status()).isEqualTo(PaymentStatus.REFUNDED);
        assertThat(gw.refundedCents(id)).isEqualTo(15000);
        assertThat(gw.consult(A, id).status()).isEqualTo(PaymentStatus.REFUNDED);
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
        return pending(100);
    }

    /** Um boleto gerado num link novo: o pagamento pendente que os controles do provedor movem. */
    private String pending(long amountCents) {
        var link = gw.createCheckout(A, java.util.UUID.randomUUID().toString(), amountCents, java.util.Set.of(PaymentMethod.BOLETO), java.time.Instant.now().plusSeconds(900));
        return gw.pay(link.id(), PaymentMethod.BOLETO, PaymentStatus.PENDING).id();
    }

    @Test
    @org.junit.jupiter.api.DisplayName("CA11: o link criado numa conta não é encontrado por outra; reconectar (outra referência) continua achando")
    void accountsDoNotSeeEachOther() {
        var sim = new br.com.ctcore.integration.simulated.SimulatedPaymentGateway();
        var mine = new br.com.ctcore.integration.PaymentGateway.Account(java.util.UUID.randomUUID(), "ref-1");
        var other = new br.com.ctcore.integration.PaymentGateway.Account(java.util.UUID.randomUUID(), "ref-2");
        var link = sim.createCheckout(mine, "r", 500, java.util.Set.of(PaymentMethod.PIX), java.time.Instant.now().plusSeconds(900));
        var paid = sim.pay(link.id(), PaymentMethod.PIX, PaymentStatus.APPROVED);
        assertThat(sim.paymentsOf(other, "r")).isEmpty();
        assertThatThrownBy(() -> sim.consult(other, paid.id())).isInstanceOf(NoSuchElementException.class);
        assertThatThrownBy(() -> sim.cancelCheckout(other, link.id())).isInstanceOf(NoSuchElementException.class);
        var reconnected = new br.com.ctcore.integration.PaymentGateway.Account(mine.id(), "ref-3");
        assertThat(sim.paymentsOf(reconnected, "r")).containsExactly(paid);
        assertThat(sim.consult(reconnected, paid.id())).isEqualTo(paid);
        sim.cancelCheckout(reconnected, link.id());
    }
}
