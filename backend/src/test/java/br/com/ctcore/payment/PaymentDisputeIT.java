package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import br.com.ctcore.payment.PaymentConfirmations.Result;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PAG-16 (issue 104, CA13, CA14): contestação no cartão pelo aviso do provedor, alerta e sino; o banco decide a favor de quem pagou ou da academia. */
class PaymentDisputeIT extends PaymentOnlineBase {
    @Autowired ObjectMapper json;

    /** O painel da cobrança pela rota, com a sessão de quem pede. */
    private JsonNode panel(br.com.ctcore.identity.AccountPrincipal who, UUID charge) throws Exception {
        var r = call(MockMvcRequestBuilders.get("/api/v1/charges/" + charge), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private Paying paidByCard(Tenant t, UUID... charges) {
        var attempt = start(t, "CREDIT_CARD", SYSTEM, charges);
        sim().approve(attempt.providerId());
        assertThat(confirmations.apply(t.orgId(), attempt.id())).isEqualTo(Result.APPLIED);
        for (UUID c : charges) assertThat(chargeStatus(c)).isEqualTo("PAID");
        return attempt;
    }

    private int notice(String providerId) throws Exception {
        return post("{\"id\":\"" + providerId + "\"}").getStatus();
    }

    private int disputeNotes() {
        return count("select count(*) from notification where type = 'PAYMENT_DISPUTED'");
    }

    @Test
    @DisplayName("CA13: contestação aberta pelo aviso: tentativa DISPUTED, alerta DISPUTE, sino para o Administrador da unidade e o Coordenador, cobrança paga; aviso repetido não repete nada")
    void disputeOpens() throws Exception {
        var t = connected();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        var coordinator = linked(t.orgId(), Role.COORDINATOR, "payon-", t.unitId());
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = paidByCard(t, c);
        sim().dispute(attempt.providerId());
        assertThat(notice(attempt.providerId())).isEqualTo(200);
        assertThat(attemptStatus(attempt.id())).isEqualTo("DISPUTED");
        assertThat(count("select count(*) from payment_alert where attempt_id = ? and kind = 'DISPUTE' and resolved_at is null", attempt.id())).isEqualTo(1);
        assertThat(count("select count(*) from payment_alert where attempt_id = ? and kind = 'DIVERGENCE'", attempt.id())).isZero();
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(count("select count(*) from notification where type = 'PAYMENT_DISPUTED' and link_id = ?", admin.activeLinkId())).isEqualTo(1);
        assertThat(count("select count(*) from notification where type = 'PAYMENT_DISPUTED' and link_id = ?", coordinator.activeLinkId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select params::text from notification where type = 'PAYMENT_DISPUTED' and link_id = ?", String.class, admin.activeLinkId()))
                .contains("Maria Souza", "10000");
        int notes = disputeNotes();

        assertThat(notice(attempt.providerId())).isEqualTo(200);
        assertThat(confirmations.apply(t.orgId(), attempt.id())).isEqualTo(Result.DUPLICATE);
        assertThat(count("select count(*) from payment_alert where attempt_id = ?", attempt.id())).isEqualTo(1);
        assertThat(disputeNotes()).isEqualTo(notes);
    }

    @Test
    @DisplayName("CA14: o banco dá razão a quem pagou: pagamentos estornados, recibo cancelado, cobranças em aberto pela data (Em atraso e Pendente), auditoria do sistema e alerta resolvido")
    void payerWins() throws Exception {
        var t = connected();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        UUID late = charge(t, "Maria Souza", 10000, "OPEN");
        UUID later = charge(t, "João Lima", 5000, "OPEN");
        // Vencida em 01/12 com 5 dias de tolerância: em 08/12 (relógio fixo) já está em atraso; a outra vence em 2100.
        adminJdbc().update("update charge set due_on = date '2026-12-01', tolerance_days = 5, block_not_before = date '2026-12-20', block_pause_days = 7 where id = ?", late);
        var attempt = paidByCard(t, late, later);
        sim().dispute(attempt.providerId());
        confirmations.apply(t.orgId(), attempt.id());
        sim().resolveDispute(attempt.providerId(), true);
        assertThat(notice(attempt.providerId())).isEqualTo(200);

        assertThat(attemptStatus(attempt.id())).isEqualTo("CHARGED_BACK");
        for (UUID c : List.of(late, later)) {
            assertThat(chargeStatus(c)).isEqualTo("OPEN");
            // #1275: the date a late warning had pushed does not survive the reopening.
            assertThat(adminJdbc().queryForObject("select block_not_before::text from charge where id = ?", String.class, c)).isNull();
            // #1276: the block deadline starts again on the day the charge reopens.
            assertThat(adminJdbc().queryForMap("select block_from::text as from_day, block_pause_days as paused from charge where id = ?", c))
                    .containsEntry("from_day", "2026-12-08").containsEntry("paused", 0);
            assertThat(adminJdbc().queryForObject("select status from payment where charge_id = ?", String.class, c)).isEqualTo("REFUNDED");
            var refund = adminJdbc().queryForMap("select kind, origin, reason_code, refunded_by_account_id, amount_cents from payment_refund where charge_id = ?", c);
            assertThat(refund).containsEntry("kind", "TOTAL").containsEntry("origin", "CHARGEBACK").containsEntry("reason_code", null).containsEntry("refunded_by_account_id", null);
            JsonNode detail = panel(admin, c);
            assertThat(detail.get("payments").get(0).get("receipt").get("canceled").asBoolean()).isTrue();
            assertThat(detail.get("refunds")).hasSize(1);
            assertThat(detail.get("refunds").get(0).get("origin").asText()).isEqualTo("CHARGEBACK");
            assertThat(detail.get("refunds").get(0).get("refundedBy").isNull()).isTrue();
            assertThat(detail.get("actions").get("registerPayment").asBoolean()).isTrue();
            assertThat(detail.get("actions").get("refund").asBoolean()).isFalse();
        }
        assertThat(panel(admin, late).get("charge").get("status").asText()).isEqualTo("OVERDUE");
        assertThat(panel(admin, later).get("charge").get("status").asText()).isEqualTo("PENDING");
        assertThat(adminJdbc().queryForList("select actor_type from audit_log where action = 'payment.charged_back' and organization_id = ?", String.class, t.orgId()))
                .containsExactly("SYSTEM", "SYSTEM");
        assertThat(adminJdbc().queryForList("select after_data ->> 'blockFrom' from audit_log where action = 'payment.charged_back' and organization_id = ?", String.class,
                t.orgId())).containsExactly("2026-12-08", "2026-12-08");
        assertThat(count("select count(*) from payment_alert where attempt_id = ? and kind = 'DISPUTE' and resolved_at is not null", attempt.id())).isEqualTo(1);
        assertThat(count("select count(*) from payment_alert where attempt_id = ? and resolved_at is null", attempt.id())).isZero();
        // A cobrança em aberto pode ser paga de novo (o índice de um confirmado por cobrança foi liberado).
        assertThat(start(t, "PIX", SYSTEM, late).link().status()).isEqualTo("CREATED");
    }

    @Test
    @DisplayName("CA14: o banco dá razão à academia: tentativa volta a APPROVED, alerta resolvido, cobrança, pagamento e recibo sem mudança e sem nova baixa")
    void academyWins() throws Exception {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = paidByCard(t, c);
        sim().dispute(attempt.providerId());
        confirmations.apply(t.orgId(), attempt.id());
        sim().resolveDispute(attempt.providerId(), false);
        assertThat(notice(attempt.providerId())).isEqualTo(200);
        assertThat(attemptStatus(attempt.id())).isEqualTo("APPROVED");
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(count("select count(*) from payment where charge_id = ? and status = 'CONFIRMED'", c)).isEqualTo(1);
        assertThat(count("select count(*) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", c)).isEqualTo(1);
        assertThat(count("select count(*) from payment_refund")).isZero();
        assertThat(count("select count(*) from payment_duplicate")).isZero();
        assertThat(count("select count(*) from payment_alert where attempt_id = ? and resolved_at is null", attempt.id())).isZero();
        assertThat(count("select count(*) from audit_log where action = 'payment.registered' and organization_id = ?", t.orgId())).isEqualTo(1);
    }
}
