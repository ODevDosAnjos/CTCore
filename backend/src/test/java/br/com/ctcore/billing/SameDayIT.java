package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.mail.EmailTemplate;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Issue 1289: a mesma cobrança não é avisada duas vezes no dia, em qualquer ordem das tarefas, e o aviso de bloqueio não é cortado. Hoje: 2026-10-05. */
class SameDayIT extends ReminderBase {
    private static final Clock CLOCK = Clock.fixed(Instant.parse(NOON), ZoneOffset.UTC);

    private int notices() {
        return new ChargeNoticeJob(transactions, jdbc, organizations, sender(email, CLOCK), CLOCK).runOnce();
    }

    /** Cobrança nascida hoje, ainda por avisar. */
    private UUID born(Tenant t, UUID student, String due) {
        UUID id = charge(t, student, due, "OPEN");
        adminJdbc().update("update charge set notified_at = null, created_at = timestamptz '2026-10-05 11:00Z' where id = ?", id);
        return id;
    }

    private void manual(Tenant t, UUID charge) {
        var sender = sender(email, CLOCK);
        transactions.provision(t.orgId(), () -> sender.send(t.orgId(), List.of(new ReminderSender.Item(charge, "MANUAL", null, EmailTemplate.REMINDER_DUE, null)), null));
    }

    private List<String> told(UUID charge) {
        return history(charge).stream().map(h -> h.get("kind") + ":" + h.get("channel")).sorted().toList();
    }

    @Test
    @DisplayName("CA: a cobrança nova foi por e-mail hoje: o lembrete dela não sai hoje")
    void noticeThenReminder() {
        var t = tenant();
        UUID c = born(t, adult(t, "dia-nova@example.com"), "2026-10-05");
        notices();
        assertThat(job().runOnce()).isZero();
        assertThat(told(c)).containsExactly("CHARGE_CREATED:EMAIL");
        assertThat(mails("dia-nova%")).hasSize(1);
    }

    @Test
    @DisplayName("CA: o lembrete saiu antes: a tarefa de cobrança nova grava só o portal")
    void reminderThenNotice() {
        var t = tenant();
        UUID c = born(t, adult(t, "dia-lembrete@example.com"), "2026-10-05");
        assertThat(job().runOnce()).isEqualTo(1);
        notices();
        assertThat(told(c)).containsExactly("CHARGE_CREATED:PORTAL", "SCHEDULED:EMAIL");
        assertThat(mails("dia-lembrete%")).hasSize(1);
    }

    @Test
    @DisplayName("CA: o manual da manhã substitui o automático do dia")
    void manualThenAutomatic() {
        var t = tenant();
        UUID c = charge(t, adult(t, "dia-manual@example.com"), "2026-10-05", "OPEN");
        manual(t, c);
        assertThat(job().runOnce()).isZero();
        assertThat(told(c)).containsExactly("MANUAL:EMAIL");
    }

    @Test
    @DisplayName("CA: o aviso de bloqueio sai mesmo com a cobrança já mandada por e-mail hoje")
    void warningIsNeverCut() {
        var t = tenant();
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
        br.com.ctcore.db.OverdueBlockFixtures.on(t.orgId());
        UUID c = born(t, adult(t, "dia-bloqueio@example.com"), "2026-09-10");
        BillingFixtures.monthly(adminJdbc(), c);
        notices();
        assertThat(job().runOnce()).isEqualTo(1);
        assertThat(told(c)).containsExactly("BLOCK_WARNING:EMAIL", "CHARGE_CREATED:EMAIL");
    }

    @Test
    @DisplayName("CA: modalidade bloqueada hoje não tem lembrete hoje; bloqueada antes, tem")
    void blockedToday() {
        var t = tenant();
        UUID today = charge(t, adult(t, "dia-hoje@example.com"), "2026-10-02", "OPEN"), before = charge(t, adult(t, "dia-antes@example.com"), "2026-10-02", "OPEN");
        BillingFixtures.monthly(adminJdbc(), today);
        BillingFixtures.monthly(adminJdbc(), before);
        for (var c : new Object[][] {{today, "2026-10-05 10:00Z"}, {before, "2026-10-04 10:00Z"}}) {
            adminJdbc().update("update enrollment_modality set status = 'BLOCKED_OVERDUE', blocked_at = ?::timestamptz "
                    + "where id = (select enrollment_modality_id from charge where id = ?)", c[1], c[0]);
        }
        assertThat(job().runOnce()).isEqualTo(1);
        assertThat(told(today)).isEmpty();
        assertThat(told(before)).containsExactly("SCHEDULED:EMAIL");
    }

    @Test
    @DisplayName("CA: outra cobrança que aparece mais tarde no mesmo dia sai: é outro assunto")
    void anotherChargeLater() {
        var t = tenant();
        UUID s = adult(t, "dia-outra@example.com");
        charge(t, s, "2026-10-05", "OPEN");
        assertThat(job().runOnce()).isEqualTo(1);
        UUID later = charge(t, s, "2026-10-08", "OPEN");
        assertThat(job().runOnce()).isEqualTo(1);
        assertThat(told(later)).containsExactly("SCHEDULED:EMAIL");
        assertThat(mails("dia-outra%")).hasSize(2);
    }

    @Test
    @DisplayName("RN-COB-17: o segundo lembrete depois só existe para quem não bloqueia; com o bloqueio ligado não sai nem com a conta caída")
    void secondAfterOnlyWithoutBlock() {
        var free = tenant();
        var blocking = tenant();
        br.com.ctcore.db.OverdueBlockFixtures.on(blocking.orgId());
        UUID sent = charge(free, adult(free, "dia-livre@example.com"), "2026-09-25", "OPEN");
        UUID silent = charge(blocking, adult(blocking, "dia-bloqueia@example.com"), "2026-09-25", "OPEN");

        job().runOnce();

        assertThat(told(sent)).containsExactly("SCHEDULED:EMAIL");
        assertThat(told(silent)).isEmpty();
        assertThat(adminJdbc().queryForObject("select reminder_after_second_enabled from unit_settings where unit_id = ?", Boolean.class, blocking.unitId())).isTrue();
    }
}
