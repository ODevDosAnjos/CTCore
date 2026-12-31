package br.com.ctcore.billing;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-COB-17 e RN-INA-03 (#79, #1291): aviso de bloqueio 5 dias antes (prazo de 30 dias), só por e-mail. Hoje: 2026-10-05. */
class BlockWarningIT extends ReminderBase {
    @Autowired Outbox outbox;

    @BeforeEach
    void clear() {
        outbox.clear();
    }

    /** Mensalidade vencida em 2026-09-10 (bloqueio em 2026-10-10) de unidade com conta conectada. */
    private UUID monthly(Tenant t, UUID student) {
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
        br.com.ctcore.db.OverdueBlockFixtures.on(t.orgId());
        UUID c = charge(t, student, "2026-09-10", "OPEN");
        BillingFixtures.monthly(adminJdbc(), c);
        return c;
    }

    @Test
    @DisplayName("CA9, CA24: BLOCK_WARNING por e-mail ao pagador; não repete; sai com os lembretes desligados; log sem endereço, telefone nem texto")
    void warns() {
        var t = tenant();
        UUID s = adult(t, "rem-bloqueio@example.com");
        UUID c = monthly(t, s);
        adminJdbc().update("update unit_settings set reminders_enabled = false where unit_id = ?", t.unitId());
        var logs = captureLogs();
        try {
            assertThat(job().runOnce()).isEqualTo(1);
            assertThat(job().runOnce()).isZero();
        } finally {
            release(logs);
        }
        flush();
        assertThat(mails("rem-bloqueio%")).singleElement().satisfies(m -> assertThat(m).containsEntry("template", "BLOCK_WARNING")
                .containsEntry("subject", "Boxe de Maria pode ser bloqueado em 10/10"));
        assertThat(history(c)).singleElement().satisfies(h -> assertThat(h).containsEntry("kind", "BLOCK_WARNING").containsEntry("channel", "EMAIL").containsEntry("status", "SENT"));
        assertThat(adminJdbc().queryForObject("select count(*) from sms_log where student_id = ?", Integer.class, s)).isZero();
        // RN-COB-21 (issue 98, CA8): o aviso de bloqueio por e-mail traz o botão "Pagar agora" com o link da cobrança.
        assertThat(outbox.list()).filteredOn(m -> m.type() == Outbox.Type.EMAIL).singleElement().satisfies(m -> assertThat(m.content())
                .contains("Pagar agora", PayLinkFixtures.link(c), "A partir de 10/10/2026").doesNotContainIgnoringCase("taxa").doesNotContainIgnoringCase("whatsapp"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("rem-bloqueio") || e.getFormattedMessage().contains("11912345678")
                || e.getFormattedMessage().contains("bloqueado"));
    }

    @Test
    @DisplayName("#1291 RN-INA-03: o aviso de bloqueio sai só por e-mail, uma vez, com ou sem telefone e com ou sem e-mail anterior aberto")
    void emailOnlyOnce() {
        var t = tenant();
        UUID withPhone = monthly(t, adult(t, "rem-comfone@example.com"));
        UUID student = adult(t, "rem-semfone@example.com");
        adminJdbc().update("update student set phone = null where id = ?", student);
        UUID noPhone = monthly(t, student);
        UUID opened = monthly(t, adult(t, "rem-aberto@example.com"));
        UUID message = UUID.randomUUID();
        adminJdbc().update("insert into email_message (id, to_email, template, subject, status, created_at, opened_at) values (?, 'rem-aberto@example.com', 'REMINDER_OVERDUE', 's', 'SENT', now(), now())", message);
        adminJdbc().update("insert into charge_reminder (id, organization_id, charge_id, kind, offset_days, channel, status, email_message_id, created_at) "
                + "values (?, ?, ?, 'SCHEDULED', 3, 'EMAIL', 'SENT', ?, '2026-09-13T12:00:00Z')", UUID.randomUUID(), t.orgId(), opened, message);

        assertThat(job().runOnce()).isEqualTo(3);
        assertThat(job().runOnce()).isZero();
        flush();

        for (UUID c : new UUID[] {withPhone, noPhone, opened}) {
            assertThat(outbox.list()).filteredOn(m -> m.type() == Outbox.Type.EMAIL && m.content().contains(PayLinkFixtures.link(c))).singleElement()
                    .satisfies(m -> assertThat(m.content()).contains("Pagar agora", PayLinkFixtures.link(c), "A partir de 10/10/2026"));
        }
        assertThat(outbox.list()).hasSize(3).allMatch(m -> m.type() == Outbox.Type.EMAIL);
        for (UUID c : new UUID[] {withPhone, noPhone}) {
            assertThat(history(c)).singleElement().satisfies(h -> assertThat(h).containsEntry("kind", "BLOCK_WARNING").containsEntry("channel", "EMAIL").containsEntry("status", "SENT"));
        }
        assertThat(history(opened)).extracting(h -> h.get("kind") + ":" + h.get("channel")).containsExactly("SCHEDULED:EMAIL", "BLOCK_WARNING:EMAIL");
        assertThat(adminJdbc().queryForObject("select count(*) from sms_log where organization_id = ?", Integer.class, t.orgId())).isZero();
    }

    @Test
    @DisplayName("CA9: avulsa, taxa de matrícula e unidade sem conta conectada não recebem")
    void notCovered() {
        var t = tenant();
        br.com.ctcore.db.OverdueBlockFixtures.on(t.orgId());
        UUID s = adult(t, "rem-fora@example.com");
        UUID oneOff = charge(t, s, "2026-09-10", "OPEN"), fee = charge(t, s, "2026-09-10", "OPEN");
        adminJdbc().update("update charge set type = 'ENROLLMENT_FEE' where id = ?", fee);
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
        assertThat(job().runOnce()).isZero();
        assertThat(history(oneOff)).isEmpty();
        assertThat(history(fee)).isEmpty();

        UUID disconnected = charge(t, s, "2026-09-10", "OPEN");
        BillingFixtures.monthly(adminJdbc(), disconnected);
        br.com.ctcore.db.AccountFixtures.forget(t.unitId());
        assertThat(job().runOnce()).isZero();
        assertThat(history(disconnected)).isEmpty();
    }

    @Test
    @DisplayName("RN-INA-03 #1198 CA16: modalidade encerrada ou já bloqueada não recebe aviso de bloqueio; o lembrete comum continua")
    void onlyActiveModality() {
        var t = tenant();
        for (String status : new String[] {"ENDED", "BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT"}) {
            UUID s = adult(t, "rem-" + status.toLowerCase().replace('_', '-') + "@example.com");
            UUID warned = monthly(t, s), late = charge(t, s, "2026-10-02", "OPEN");
            BillingFixtures.monthly(adminJdbc(), late);
            adminJdbc().update("update enrollment_modality set status = ?, ended_at = case when ? = 'ENDED' then now() end where student_id = ?", status, status, s);
            job().runOnce();
            assertThat(history(warned)).as(status).isEmpty();
            assertThat(history(late)).as(status).singleElement().satisfies(h -> assertThat(h).containsEntry("kind", "SCHEDULED").containsEntry("channel", "EMAIL"));
        }
    }

    @Test
    @DisplayName("#1186 CA5: parcela de avulsa ou de taxa (sem modalidade) não recebe aviso de bloqueio; a de mensalidade recebe")
    void installmentWithoutModality() {
        var t = tenant();
        UUID loose = monthly(t, adult(t, "rem-parcela-avulsa@example.com")), kept = monthly(t, adult(t, "rem-parcela-mensal@example.com"));
        adminJdbc().update("update charge set type = 'INSTALLMENT' where id in (?, ?)", loose, kept);
        adminJdbc().update("update charge set enrollment_modality_id = null where id = ?", loose);
        assertThat(job().runOnce()).isEqualTo(1);
        assertThat(history(loose)).isEmpty();
        assertThat(history(kept)).extracting(h -> h.get("kind") + ":" + h.get("channel")).containsExactly("BLOCK_WARNING:EMAIL");
    }

    @Test
    @DisplayName("#1288: o aviso de bloqueio entra no portal de quem paga com a data a partir da qual o bloqueio pode acontecer")
    void portalNotice() {
        var t = tenant();
        UUID s = adult(t, "rem-portal@example.com");
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        UUID c = monthly(t, s);
        job().runOnce();
        job().runOnce();
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "BLOCK_WARNING")).singleElement().satisfies(n -> {
            assertThat(n.get("account_id")).isEqualTo(account);
            assertThat(n.get("ref_id")).isEqualTo(c);
            assertThat(n.get("title")).isEqualTo("Aviso de bloqueio");
            assertThat((String) n.get("body")).endsWith("venceu em 10/09/2026 e segue em aberto. O bloqueio pode acontecer a partir de 10/10/2026.")
                    .doesNotContain("Maria");
        });
    }
}
