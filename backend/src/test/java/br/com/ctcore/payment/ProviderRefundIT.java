package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.payment.PaymentConfirmations.Result;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Issue 1005 (RN-PAG-14, D8): o estorno feito no provedor é refletido nas cobranças e nos recibos, sem alerta. */
class ProviderRefundIT extends PaymentOnlineBase {
    private List<String> receipts(UUID charge) {
        return adminJdbc().queryForList("select coalesce(r.suffix, '') || ':' || coalesce(r.amount_cents, p.amount_cents) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ? order by r.suffix",
                String.class, charge);
    }

    private Paying approved(Tenant t, UUID... charges) {
        var a = start(t, "PIX", charges);
        sim().approve(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        return a;
    }

    @Test
    @DisplayName("CA15: total deixa a cobrança Estornada e o recibo cancelado; repetir o aviso não estorna de novo")
    void total() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = approved(t, c);
        sim().refund(a.providerId());
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.APPLIED);
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.DUPLICATE);
        assertThat(chargeStatus(c)).isEqualTo("REFUNDED");
        assertThat(attemptStatus(a.id())).isEqualTo("REFUNDED");
        assertThat(count("select count(*) from payment_refund where origin = 'PROVIDER' and kind = 'TOTAL' and reason_code is null and refunded_by_account_id is null")).isEqualTo(1);
        assertThat(receipts(c)).containsExactly(":10000");
        assertThat(count("select count(*) from payment_alert")).isZero();
    }

    @Test
    @DisplayName("CA15: parcial em tentativa de duas cobranças abate em ordem de vencimento, com recibo de sufixo no líquido; o aviso repetido não estorna de novo")
    void partial() {
        var t = connected();
        UUID later = charge(t, "Maria Souza", 10000, "OPEN");
        UUID sooner = charge(t, "João Lima", 5000, "OPEN");
        adminJdbc().update("update charge set due_on = date '2026-12-20' where id = ?", later);
        adminJdbc().update("update charge set due_on = date '2026-12-10' where id = ?", sooner);
        var a = approved(t, later, sooner);
        sim().refund(a.providerId(), 7000, UUID.randomUUID().toString());
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.APPLIED);
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.DUPLICATE);
        assertThat(chargeStatus(sooner)).isEqualTo("REFUNDED");
        assertThat(chargeStatus(later)).isEqualTo("PAID");
        assertThat(receipts(later)).containsExactly(":10000", "A:8000");
        assertThat(attemptStatus(a.id())).isEqualTo("APPROVED");
        sim().refund(a.providerId(), 1000, UUID.randomUUID().toString());
        confirmations.apply(t.orgId(), a.id());
        assertThat(receipts(later)).containsExactly(":10000", "A:8000", "B:7000");
        assertThat(count("select count(*) from payment_alert")).isZero();
    }

    @Test
    @DisplayName("CA15: aprovação e estorno parcial vistos na mesma consulta: baixa e estorno de uma vez")
    void refundedBeforeFirstSight() {
        var t = connected();
        UUID c = charge(t, "Ana Reis", 9000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        sim().refund(a.providerId(), 4000, UUID.randomUUID().toString());
        confirmations.apply(t.orgId(), a.id());
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(receipts(c)).containsExactly(":9000", "A:5000");
    }

    @Test
    @DisplayName("CA10, CA15: o segundo pagamento devolvido fecha o caso e não mexe na cobrança nem na tentativa")
    void refundOfTheDuplicate() {
        var t = connected();
        UUID c = charge(t, "Pedro Luz", 6000, "OPEN");
        var a = approved(t, c);
        String second = sim().pay(a.link().providerId(), PaymentMethod.PIX, PaymentStatus.APPROVED).id();
        confirmations.apply(t.orgId(), a.id());
        sim().refund(second);
        confirmations.apply(t.orgId(), a.id());
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(attemptStatus(a.id())).isEqualTo("APPROVED");
        assertThat(count("select count(*) from payment_refund")).isZero();
        assertThat(count("select count(*) from payment_duplicate where status = 'REFUNDED'")).isEqualTo(1);
    }
}
