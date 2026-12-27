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
    private static final String GUARDIAN_PHONE = "11987654321";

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
        UUID notice = charge(t, student, "2026-10-10", "OPEN");
        adminJdbc().update("update charge set notified_at = null where id = ?", notice);
        UUID due = charge(t, student, "2026-10-05", "OPEN");
        UUID block = charge(t, student, "2026-09-10", "OPEN");
        adminJdbc().update("update charge set type = 'MONTHLY' where id = ?", block);
        UUID manual = charge(t, student, "2026-10-20", "OPEN");
        new ChargeNoticeJob(transactions, jdbc, organizations, email, CLOCK, "https://app.test/").runOnce();
        job().runOnce();
        var sender = new ReminderSender(jdbc, email, CLOCK, "https://app.test/");
        transactions.provision(t.orgId(), () -> sender.send(t.orgId(), manual, "MANUAL", null, EmailTemplate.REMINDER_BEFORE, null, null));
        return List.of(notice, due, block, manual);
    }

    @Test
    @DisplayName("CA1: menor sem pagador gravado: e-mails e SMS vão só ao responsável financeiro")
    void toGuardian() {
        var t = tenant();
        UUID s = minor(t, "menor-ca1@example.com");
        String to = emailOf(BillingFixtures.guardian(adminJdbc(), t.orgId(), s, true));
        everyPath(t, s);
        assertThat(mails("menor-ca1%")).isEmpty();
        assertThat(mails(to)).extracting(m -> m.get("template")).containsExactlyInAnyOrder("CHARGE_CREATED", "REMINDER_DUE", "BLOCK_WARNING", "REMINDER_BEFORE");
        assertThat(outbox.list()).filteredOn(m -> m.type() == Outbox.Type.SMS).extracting(Outbox.Message::recipient).containsExactly(GUARDIAN_PHONE);
    }

    @Test
    @DisplayName("CA2: menor sem responsável nenhum: nada sai e o histórico diz NO_ADDRESS e NO_PHONE")
    void nobody() {
        var t = tenant();
        List<UUID> charges = everyPath(t, minor(t, "menor-ca2@example.com"));
        assertThat(mails("menor-ca2%")).isEmpty();
        assertThat(outbox.list()).noneMatch(m -> m.recipient().equals("11911111111") || m.recipient().equals("menor-ca2@example.com"));
        for (UUID c : charges) {
            assertThat(history(c)).anySatisfy(h -> assertThat(h).containsEntry("channel", "EMAIL").containsEntry("status", "SKIPPED").containsEntry("reason", "NO_ADDRESS"));
        }
        assertThat(history(charges.get(2))).anySatisfy(h -> assertThat(h).containsEntry("channel", "SMS").containsEntry("status", "SKIPPED").containsEntry("reason", "NO_PHONE"));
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
