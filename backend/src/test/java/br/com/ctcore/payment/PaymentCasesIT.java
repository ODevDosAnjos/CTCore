package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doReturn;

import br.com.ctcore.billing.Charges;
import br.com.ctcore.billing.ReminderJob;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.payment.PaymentConfirmations.Result;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-PAG-19, RN-COB-15 (issue 922): os casos de duplicidade e sem baixa, o aviso, o fechamento e o atraso (CA1 a CA5 e CA7). */
class PaymentCasesIT extends PaymentOnlineBase {
    @Autowired PaymentReconciliation reconciliation;
    @Autowired ReminderJob reminders;

    private Result apply(Tenant t, PaymentAttempts.Attempt a) {
        return confirmations.apply(t.orgId(), a.providerId());
    }

    /** Duas pessoas de gestão da unidade: cada caso novo gera uma notificação para cada. */
    private void managers(Tenant t) {
        linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        linked(t.orgId(), Role.COORDINATOR, "payon-", t.unitId());
    }

    private void payAtCounter(UUID charge) {
        adminJdbc().update("update charge set status = 'PAID' where id = ?", charge);
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "select gen_random_uuid(), organization_id, id, student_id, unit_id, amount_cents, 'CASH', 'MANAGEMENT', now() from charge where id = ?", charge);
    }

    private String caseOf(PaymentAttempts.Attempt a) {
        return adminJdbc().queryForList("select kind || ':' || status from payment_duplicate where attempt_id = ? order by kind", String.class, a.id()).toString();
    }

    private int notices(String type) {
        return count("select count(*) from notification where type = ?", type);
    }

    private enum Path { DIRECT, WEBHOOK, RECONCILIATION }

    private void deliver(Path path, Tenant t, PaymentAttempts.Attempt a) throws Exception {
        switch (path) {
            case DIRECT -> apply(t, a);
            case WEBHOOK -> assertThat(post("{\"id\":\"" + a.providerId() + "\"}").getStatus()).isEqualTo(200);
            case RECONCILIATION -> {
                adminJdbc().update("update payment_attempt set created_at = ?::timestamptz where id = ?", "2026-12-08T11:00:00Z", a.id());
                reconciliation.runHourly();
            }
        }
    }

    @Test
    @DisplayName("CA1: Pix de cobrança já paga no balcão: um caso de duplicidade, um pagamento e um aviso por pessoa da gestão, pelos três caminhos, sem repetir")
    void duplicate() throws Exception {
        for (Path path : Path.values()) {
            var t = connected();
            managers(t);
            UUID c = charge(t, "Maria Souza " + path, 10000, "OPEN");
            var a = start(t, "PIX", c);
            payAtCounter(c);
            sim().approve(a.providerId());
            int before = notices("PAYMENT_DUPLICATE");

            deliver(path, t, a);
            deliver(path, t, a);

            assertThat(caseOf(a)).as(path.name()).isEqualTo("[DUPLICATE:OPEN]");
            assertThat(count("select count(*) from payment where charge_id = ?", c)).isEqualTo(1);
            assertThat(notices("PAYMENT_DUPLICATE") - before).as(path.name()).isEqualTo(2);
        }
    }

    @Test
    @DisplayName("CA2: valor mudou, cancelada, renegociada, em conferência ou estornada: um caso sem baixa e um aviso por pessoa, pelos três caminhos")
    void unmatchedByChargeChange() throws Exception {
        String[] changes = {"amount_cents = 12000", "status = 'CANCELED'", "status = 'RENEGOTIATED'", "status = 'IN_REVIEW'", "status = 'REFUNDED'"};
        for (int i = 0; i < changes.length; i++) {
            Path path = Path.values()[i % 3];
            var t = connected();
            managers(t);
            UUID c = charge(t, "Aluno " + i, 10000, "OPEN");
            var a = start(t, "PIX", c);
            adminJdbc().update("update charge set " + changes[i] + " where id = ?", c);
            sim().approve(a.providerId());
            int before = notices("PAYMENT_UNMATCHED");

            deliver(path, t, a);
            deliver(path, t, a);

            assertThat(caseOf(a)).as(changes[i]).isEqualTo("[UNMATCHED:OPEN]");
            assertThat(notices("PAYMENT_UNMATCHED") - before).as(changes[i]).isEqualTo(2);
            assertThat(count("select count(*) from audit_log where action = 'payment_unmatched.detected' and entity_id = ?", c.toString())).isEqualTo(1);
        }
    }

    @Test
    @DisplayName("CA3: valor do provedor diferente, ou aprovação de tentativa expirada ou recusada: caso sem baixa; pendente e recusado, nenhum")
    void unmatchedByProvider() throws Exception {
        var t = connected();
        managers(t);
        var other = start(t, "PIX", charge(t, "Maria Souza", 10000, "OPEN"));
        doReturn(new PaymentCharge(other.providerId(), 9999, PaymentStatus.PENDING)).when(gateway).consult(other.providerId());
        apply(t, other);
        doReturn(new PaymentCharge(other.providerId(), 9999, PaymentStatus.REFUSED)).when(gateway).consult(other.providerId());
        apply(t, other);
        assertThat(count("select count(*) from payment_duplicate")).isZero();
        doReturn(new PaymentCharge(other.providerId(), 9999, PaymentStatus.APPROVED)).when(gateway).consult(other.providerId());
        deliver(Path.WEBHOOK, t, other);
        deliver(Path.RECONCILIATION, t, other);
        assertThat(caseOf(other)).isEqualTo("[UNMATCHED:OPEN]");

        for (String state : new String[] {"EXPIRED", "REFUSED"}) {
            var a = start(t, "PIX", charge(t, "João " + state, 5000, "OPEN"));
            doReturn(new PaymentCharge(a.providerId(), 5000, PaymentStatus.valueOf(state))).when(gateway).consult(a.providerId());
            apply(t, a);
            assertThat(caseOf(a)).isEqualTo("[]");
            doReturn(new PaymentCharge(a.providerId(), 5000, PaymentStatus.APPROVED)).when(gateway).consult(a.providerId());
            assertThat(apply(t, a)).isEqualTo(Result.IGNORED);
            apply(t, a);
            assertThat(caseOf(a)).isEqualTo("[UNMATCHED:OPEN]");
        }
        assertThat(notices("PAYMENT_UNMATCHED")).isEqualTo(6);
    }

    @Test
    @DisplayName("CA4: a baixa falha com o provedor aprovando: o erro segue, fica o caso e o aviso; a nova tentativa baixa e fecha o caso")
    void failedSettlement() {
        var t = connected();
        managers(t);
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        adminJdbc().execute("alter table payment add constraint payment_broken check (false) not valid");
        try {
            assertThatThrownBy(() -> apply(t, a)).hasMessageContaining("payment_broken");
            assertThatThrownBy(() -> apply(t, a)).hasMessageContaining("payment_broken");
        } finally {
            adminJdbc().execute("alter table payment drop constraint payment_broken");
        }
        assertThat(attemptStatus(a.id())).isEqualTo("CREATED");
        assertThat(caseOf(a)).isEqualTo("[UNMATCHED:OPEN]");
        assertThat(notices("PAYMENT_UNMATCHED")).isEqualTo(2);

        assertThat(apply(t, a)).isEqualTo(Result.APPLIED);
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(caseOf(a)).isEqualTo("[UNMATCHED:SETTLED]");
        assertThat(count("select count(*) from audit_log where action = 'payment_case.resolved' and actor_type = 'SYSTEM'")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA4: se o caso também não grava, o erro original da baixa é o que segue")
    void failedSettlementAndFailedCase() {
        var t = connected();
        var a = start(t, "PIX", charge(t, "Maria Souza", 10000, "OPEN"));
        sim().approve(a.providerId());
        adminJdbc().execute("alter table payment add constraint payment_broken check (false) not valid");
        adminJdbc().execute("alter table payment_duplicate add constraint case_broken check (false) not valid");
        try {
            assertThatThrownBy(() -> apply(t, a)).hasMessageContaining("payment_broken");
        } finally {
            adminJdbc().execute("alter table payment drop constraint payment_broken");
            adminJdbc().execute("alter table payment_duplicate drop constraint case_broken");
        }
        assertThat(caseOf(a)).isEqualTo("[]");
    }

    @Test
    @DisplayName("CA7: devolução total ou contestação perdida no provedor fecha os casos abertos da tentativa como devolvidos")
    void closedByProvider() {
        var t = connected();
        for (PaymentStatus back : new PaymentStatus[] {PaymentStatus.REFUNDED, PaymentStatus.CHARGED_BACK}) {
            UUID c = charge(t, "Aluno " + back, 10000, "OPEN");
            var a = start(t, "PIX", c);
            payAtCounter(c);
            sim().approve(a.providerId());
            apply(t, a);
            doReturn(new PaymentCharge(a.providerId(), 10000, back)).when(gateway).consult(a.providerId());
            if (back == PaymentStatus.CHARGED_BACK) adminJdbc().update("update payment_attempt set status = 'DISPUTED' where id = ?", a.id());
            apply(t, a);
            assertThat(caseOf(a)).as(back.name()).isEqualTo("[DUPLICATE:REFUNDED]");
        }
    }

    @Test
    @DisplayName("CA5: cobrança vencida com caso sem baixa aberto não conta como atraso nem recebe lembrete ou aviso de bloqueio; fechado o caso, volta")
    void notOverdueWhileOpen() throws Exception {
        var t = connected();
        adminJdbc().update("update unit_settings set reminders_enabled = true, reminders_hour = 0, reminder_after_first_enabled = true, "
                + "reminder_after_first_days = 10, reminder_after_second_days = 30 where unit_id = ?", t.unitId());
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        adminJdbc().update("update student set email = 'caso@example.com' where id = (select student_id from charge where id = ?)", c);
        var a = start(t, "PIX", c);
        // Vencida há 10 dias (dia do lembrete) e, com o prazo de bloqueio em 15, no dia do aviso de bloqueio.
        adminJdbc().update("update organization_settings set deactivation_days = 15 where organization_id = ?", t.orgId());
        adminJdbc().update("update charge set due_on = date '2026-11-28', tolerance_days = 0, notified_at = now(), type = 'INSTALLMENT', status = 'CANCELED' where id = ?", c);
        sim().approve(a.providerId());
        apply(t, a);
        adminJdbc().update("update charge set status = 'OPEN' where id = ?", c);
        AccountPrincipal coordinator = who(t, Role.COORDINATOR);
        String overdue = "select count(*) from charge c join unit u on u.id = c.unit_id where " + Charges.overdue("c", "u").replace(":now", "'2026-12-08T12:00:00Z'");

        assertThat(count(overdue)).isZero();
        assertThat(overdueList(coordinator)).isZero();
        assertThat(reminders.runOnce()).isZero();
        assertThat(count("select count(*) from charge_reminder where charge_id = ?", c)).isZero();

        UUID open = adminJdbc().queryForObject("select id from payment_duplicate where charge_id = ?", UUID.class, c);
        assertThat(call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/billing/payment-cases/" + open + "/resolve")
                .contentType("application/json").content("{\"resolution\":\"REFUNDED\"}"), linked(t.orgId(), Role.COORDINATOR, "payon-", t.unitId())).getResponse().getStatus()).isEqualTo(204);
        assertThat(count(overdue)).isEqualTo(1);
        assertThat(overdueList(coordinator)).isEqualTo(1);
        assertThat(reminders.runOnce()).isPositive();
        assertThat(count("select count(*) from charge_reminder where charge_id = ? and kind = 'BLOCK_WARNING'", c)).isPositive();
    }

    private int overdueList(AccountPrincipal who) throws Exception {
        var body = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/charges/overdue"), who).getResponse().getContentAsString();
        return new com.fasterxml.jackson.databind.ObjectMapper().readTree(body).get("total").asInt();
    }


    @Test
    @DisplayName("CA5: caso de duplicidade não muda a situação de nenhuma cobrança")
    void duplicateDoesNotHold() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        payAtCounter(c);
        sim().approve(a.providerId());
        apply(t, a);
        assertThat(adminJdbc().queryForObject("select " + Charges.heldByPayment("c") + " from charge c where c.id = ?", Boolean.class, c)).isFalse();
        assertThat(List.of(chargeStatus(c))).containsExactly("PAID");
    }
}
