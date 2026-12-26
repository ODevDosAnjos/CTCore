package br.com.ctcore.payment;

import static org.mockito.ArgumentMatchers.eq;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/** RN-PAG-12: conciliação da hora e da madrugada (CA1, CA15 a CA18), com o relógio fixo às 09:00 de 08/12 em Brasília. */
@ExtendWith(OutputCaptureExtension.class)
class PaymentReconciliationIT extends PaymentOnlineBase {
    @Autowired PaymentReconciliation reconciliation;

    private Paying attempt(Tenant t, String createdAt) {
        var a = start(t, "PIX", charge(t, "Aluno " + UUID.randomUUID(), 10000, "OPEN"));
        at(a, "created_at", createdAt);
        return a;
    }

    private void at(Paying a, String column, String instant) {
        adminJdbc().update("update payment_attempt set " + column + " = ? where id = ?", Instant.parse(instant).atOffset(ZoneOffset.UTC), a.id());
    }

    @Test
    @DisplayName("CA15, CA1: a da hora baixa a aprovada sem aviso; não consulta a velha, a de unidade sem conta nem a resolvida; repetir não paga de novo")
    void hourly() {
        var t = connected();
        var missed = attempt(t, "2026-12-01T12:00:00Z");
        var old = attempt(t, "2026-12-01T11:59:00Z");
        var resolved = attempt(t, "2026-12-08T10:00:00Z");
        adminJdbc().update("update payment_attempt set status = 'EXPIRED' where id = ?", resolved.id());
        var other = connected();
        var disconnected = attempt(other, "2026-12-08T10:00:00Z");
        br.com.ctcore.db.AccountFixtures.lose(other.unitId(), "DISCONNECTED");
        sim().approve(missed.providerId());
        sim().approve(old.providerId());

        reconciliation.hourly();
        reconciliation.runHourly();

        assertThat(attemptStatus(missed.id())).isEqualTo("APPROVED");
        assertThat(attemptStatus(old.id())).isEqualTo("CREATED");
        assertThat(count("select count(*) from payment")).isEqualTo(1);
        verify(gateway, times(1)).paymentsOf(any(), eq(missed.id().toString()));
        verify(gateway, never()).paymentsOf(any(), eq(old.id().toString()));
        verify(gateway, never()).paymentsOf(any(), eq(resolved.id().toString()));
        verify(gateway, never()).paymentsOf(any(), eq(disconnected.id().toString()));
    }

    @Test
    @DisplayName("CA15: conexão desligada não consulta nada, nem na hora nem na madrugada")
    void connectionOff() {
        attempt(connected(), "2026-12-07T12:00:00Z");
        doReturn(false).when(gateway).isEnabled();
        reconciliation.runHourly();
        reconciliation.runNightly();
        verify(gateway, never()).paymentsOf(any(), any());
    }

    @Test
    @DisplayName("CA16: o erro de uma tentativa não impede as outras e vai ao log sem dado pessoal")
    void oneFailureDoesNotStopTheOthers(CapturedOutput output) {
        var t = connected();
        var broken = attempt(t, "2026-12-07T10:00:00Z");
        var fine = attempt(t, "2026-12-07T11:00:00Z");
        sim().approve(fine.providerId());
        doThrow(new IllegalStateException("Maria 4111111111111111")).when(gateway).paymentsOf(any(), eq(broken.id().toString()));

        reconciliation.runHourly();

        assertThat(attemptStatus(fine.id())).isEqualTo("APPROVED");
        assertThat(attemptStatus(broken.id())).isEqualTo("CREATED");
        assertThat(output.getAll()).contains("payment reconciliation failed").contains(broken.id().toString()).doesNotContain("4111111111111111");
    }

    @Test
    @DisplayName("CA17: a da madrugada consulta o criado ou resolvido ontem na data da unidade, e estado igual não gera alerta")
    void nightly() {
        var t = connected();
        var lateYesterday = attempt(t, "2026-12-08T02:30:00Z"); // 23:30 de 07/12 em Brasília
        var approvedYesterday = attempt(t, "2026-12-05T12:00:00Z");
        sim().approve(approvedYesterday.providerId());
        confirmations.apply(t.orgId(), approvedYesterday.id());
        at(approvedYesterday, "resolved_at", "2026-12-07T12:00:00Z");
        var dayBefore = attempt(t, "2026-12-06T12:00:00Z");
        var today = attempt(t, "2026-12-08T11:00:00Z");
        clearInvocations(gateway);

        reconciliation.nightly();

        verify(gateway).paymentsOf(any(), eq(lateYesterday.id().toString()));
        verify(gateway).paymentsOf(any(), eq(approvedYesterday.id().toString()));
        verify(gateway, never()).paymentsOf(any(), eq(dayBefore.id().toString()));
        verify(gateway, never()).paymentsOf(any(), eq(today.id().toString()));
        assertThat(count("select count(*) from payment_alert")).isZero();
    }

    @Test
    @DisplayName("Issue 885 CA4: recusada no provedor sem aviso: a conciliação da hora manda um e-mail à conta que iniciou; rodar de novo não manda outro")
    void hourlyRefusedMail() {
        var t = connected();
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, "concilia-" + account + "@example.com");
        var a = start(t, "CREDIT_CARD", new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.ACCOUNT, account, "STUDENT"), charge(t, "Maria Souza", 10000, "OPEN"));
        at(a, "created_at", "2026-12-08T11:00:00Z");
        sim().refuse(a.providerId());
        expireLink(a.id());

        reconciliation.runHourly();
        reconciliation.runHourly();

        assertThat(attemptStatus(a.id())).isEqualTo("REFUSED");
        assertThat(adminJdbc().queryForList("select to_email from email_message where template = 'PAYMENT_REFUSED'", String.class))
                .containsExactly("concilia-" + account + "@example.com");
    }

    @Test
    @DisplayName("CA15 (issue 1005): estornada no provedor, a conciliação reflete o estorno uma vez, sem alerta de divergência")
    void divergence() {
        var t = connected();
        var a = attempt(t, "2026-12-07T12:00:00Z");
        sim().approve(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        sim().refund(a.providerId());

        reconciliation.runNightly();
        reconciliation.runNightly();

        assertThat(adminJdbc().queryForList("select kind from payment_alert where attempt_id = ?", String.class, a.id())).isEmpty();
        assertThat(adminJdbc().queryForList("select origin from payment_refund", String.class)).containsExactly("PROVIDER");
    }
}
