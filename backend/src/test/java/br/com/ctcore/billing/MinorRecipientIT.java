package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import br.com.ctcore.mail.EmailTemplate;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-COB-18, RN-RSP-02 (issue 1057): cobrança de menor nunca sai para o e-mail ou telefone dele, mesmo sem pagador gravado nela. Hoje: 2026-10-05. */
class MinorRecipientIT extends ReminderBase {
    private static final Clock CLOCK = Clock.fixed(Instant.parse(NOON), ZoneOffset.UTC);

    @Autowired Outbox outbox;

    @BeforeEach
    void clear() {
        outbox.clear();
    }

    private UUID minor(Tenant t, String address) {
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2018-01-01");
        adminJdbc().update("update student set email = ?, phone = '11911111111' where id = ?", address, s);
        return s;
    }

    private String emailOf(UUID guardian) {
        return adminJdbc().queryForObject("select a.email from guardian g join account a on a.id = g.account_id where g.id = ?", String.class, guardian);
    }

    /** Uma cobrança por caminho: aviso de cobrança nova, lembrete do dia, aviso de bloqueio e envio manual; nenhuma com pagador gravado. */
    private List<UUID> everyPath(Tenant t, UUID student) {
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
        br.com.ctcore.db.OverdueBlockFixtures.on(t.orgId());
        UUID notice = charge(t, student, "2026-10-10", "OPEN");
        adminJdbc().update("update charge set notified_at = null where id = ?", notice);
        UUID due = charge(t, student, "2026-10-05", "OPEN");
        UUID block = charge(t, student, "2026-09-10", "OPEN");
        BillingFixtures.monthly(adminJdbc(), block);
        UUID manual = charge(t, student, "2026-10-20", "OPEN");
        new ChargeNoticeJob(transactions, jdbc, organizations, sender(email, CLOCK), CLOCK).runOnce();
        job().runOnce();
        var sender = sender(email, CLOCK);
        transactions.provision(t.orgId(), () -> sender.send(t.orgId(), List.of(new ReminderSender.Item(manual, "MANUAL", null, EmailTemplate.REMINDER_BEFORE, null)), null));
        return List.of(notice, due, block, manual);
    }

    @Test
    @DisplayName("CA1: menor sem pagador gravado: os e-mails vão só ao responsável financeiro")
    void toGuardian() {
        var t = tenant();
        UUID s = minor(t, "menor-ca1@example.com");
        String to = emailOf(BillingFixtures.guardian(adminJdbc(), t.orgId(), s, true));
        everyPath(t, s);
        assertThat(mails("menor-ca1%")).isEmpty();
        // O lembrete do dia e o aviso de bloqueio saem juntos, com o assunto do aviso (issue 1289).
        assertThat(mails(to)).extracting(m -> m.get("template")).containsExactlyInAnyOrder("CHARGE_CREATED", "BLOCK_WARNING", "REMINDER_BEFORE");
    }

    @Test
    @DisplayName("CA2: menor sem responsável nenhum: nada sai e o histórico diz NO_ADDRESS")
    void nobody() {
        var t = tenant();
        List<UUID> charges = everyPath(t, minor(t, "menor-ca2@example.com"));
        assertThat(mails("menor-ca2%")).isEmpty();
        assertThat(outbox.list()).noneMatch(m -> m.recipient().equals("menor-ca2@example.com"));
        for (UUID c : charges) {
            assertThat(history(c)).anySatisfy(h -> assertThat(h).containsEntry("channel", "EMAIL").containsEntry("status", "SKIPPED").containsEntry("reason", "NO_ADDRESS"));
        }
    }

    @Test
    @DisplayName("CA4: a cobrança guarda o responsável A e o financeiro hoje é B: vai para B")
    void currentGuardian() {
        var t = tenant();
        UUID s = minor(t, "menor-ca4@example.com");
        UUID old = BillingFixtures.guardian(adminJdbc(), t.orgId(), s, false);
        UUID current = BillingFixtures.guardian(adminJdbc(), t.orgId(), s, true);
        UUID c = charge(t, s, "2026-10-05", "OPEN");
        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", old, c);
        job().runOnce();
        assertThat(mails(emailOf(current))).extracting(m -> m.get("template")).containsExactly("REMINDER_DUE");
        assertThat(mails(emailOf(old))).isEmpty();
        assertThat(mails("menor-ca4%")).isEmpty();
    }
}
