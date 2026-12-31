package br.com.ctcore.billing;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;

/** RN-COB-17 a RN-COB-19 (#79): lembretes automáticos, pelo relógio fixo de 2026-10-05 (9h na unidade, que é a hora padrão). */
class ReminderJobIT extends ReminderBase {
    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.integration.Outbox outbox;

    @Test
    @DisplayName("CA1, CA24: vence em 3 dias: REMINDER_BEFORE ao aluno e uma linha SCHEDULED; rodar de novo não repete; log sem endereço")
    void before() {
        var t = tenant();
        UUID c = charge(t, adult(t, "rem-antes@example.com"), "2026-10-08", "OPEN");
        var logs = captureLogs();
        try {
            assertThat(job().runOnce()).isEqualTo(1);
            assertThat(job().runOnce()).isZero();
            job().run(); // entrada agendada: também não repete
        } finally {
            release(logs);
        }
        assertThat(mails("rem-antes%")).singleElement().satisfies(m -> assertThat(m).containsEntry("template", "REMINDER_BEFORE").containsEntry("organization_id", t.orgId()));
        assertThat(history(c)).singleElement().satisfies(h -> assertThat(h).containsEntry("kind", "SCHEDULED").containsEntry("offset_days", -3)
                .containsEntry("channel", "EMAIL").containsEntry("status", "SENT").containsEntry("reason", null).containsEntry("sent_by_account_id", null));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("rem-antes"));
    }

    @Test
    @DisplayName("CA2: no dia, 3 e 10 dias depois, um e-mail só com as três e o modelo da mais séria; 2 dias antes (sem dia configurado) não envia")
    void defaultDays() {
        var t = tenant();
        UUID s = adult(t, "rem-dias@example.com");
        UUID due = charge(t, s, "2026-10-05", "OPEN"), three = charge(t, s, "2026-10-02", "OPEN"), ten = charge(t, s, "2026-09-25", "OPEN"), none = charge(t, s, "2026-10-07", "OPEN");
        outbox.clear();
        assertThat(job().runOnce()).isEqualTo(1);
        flush();
        assertThat(mails("rem-dias%")).singleElement().satisfies(m -> assertThat(m).containsEntry("template", "REMINDER_OVERDUE")
                .containsEntry("subject", "Lembrete: você tem cobranças em aberto"));
        assertThat(history(due)).hasSize(1);
        assertThat(history(three)).singleElement().satisfies(h -> assertThat(h).containsEntry("offset_days", 3));
        assertThat(history(ten)).singleElement().satisfies(h -> assertThat(h).containsEntry("offset_days", 10));
        assertThat(history(none)).isEmpty();
        // RN-COB-21 (issue 98, CA8; issue 1290): no dia e depois do vencimento, o botão "Pagar agora" leva ao pagamento da cobrança.
        var contents = outbox.list().stream().filter(m -> m.recipient().equals("rem-dias@example.com")).map(m -> m.content()).toList();
        assertThat(contents).singleElement().satisfies(x -> assertThat(x).contains("Você tem 3 cobranças em aberto.", PayLinkFixtures.link(due), PayLinkFixtures.link(three),
                PayLinkFixtures.link(ten), "Pagar", "/portal/financeiro", "Se já pagou, desconsidere este e-mail.").doesNotContain(PayLinkFixtures.link(none))
                .doesNotContainIgnoringCase("taxa").doesNotContainIgnoringCase("whatsapp"));
    }

    @Test
    @DisplayName("#638 CA2: desligado não sai e o dia fica guardado; religado, sai no dia configurado")
    void switchedOff() {
        var t = tenant();
        UUID five = charge(t, adult(t, "rem-chave@example.com"), "2026-09-30", "OPEN");
        adminJdbc().update("update unit_settings set reminder_after_first_days = 5, reminder_after_first_enabled = false where unit_id = ?", t.unitId());
        assertThat(job().runOnce()).isZero();
        assertThat(history(five)).isEmpty();
        assertThat(adminJdbc().queryForObject("select reminder_after_first_days from unit_settings where unit_id = ?", Integer.class, t.unitId())).isEqualTo(5);
        adminJdbc().update("update unit_settings set reminder_after_first_enabled = true where unit_id = ?", t.unitId());
        assertThat(job().runOnce()).isEqualTo(1);
        assertThat(history(five)).singleElement().satisfies(h -> assertThat(h).containsEntry("kind", "SCHEDULED").containsEntry("offset_days", 5));
    }

    @Test
    @DisplayName("#638 CA3: dias ajustados valem no lugar dos padrões; com o do dia desligado, nada sai no vencimento")
    void customDays() {
        var t = tenant();
        UUID s = adult(t, "rem-custom@example.com");
        adminJdbc().update("update unit_settings set reminder_before_days = 1, reminder_after_first_days = 5, reminder_due_enabled = false where unit_id = ?",
                t.unitId());
        UUID minusOne = charge(t, s, "2026-10-06", "OPEN"), five = charge(t, s, "2026-09-30", "OPEN"), due = charge(t, s, "2026-10-05", "OPEN");
        UUID standardBefore = charge(t, s, "2026-10-08", "OPEN"), standardAfter = charge(t, s, "2026-10-02", "OPEN");
        assertThat(job().runOnce()).isEqualTo(1); // as duas, do mesmo aluno, num e-mail só
        assertThat(history(minusOne)).hasSize(1);
        assertThat(history(five)).hasSize(1);
        for (UUID none : new UUID[] {due, standardBefore, standardAfter}) assertThat(history(none)).isEmpty();
    }

    @Test
    @DisplayName("CA4: antes da hora da unidade nada sai; na hora sai; com hora 18 só a partir das 21:00 UTC")
    void hour() {
        var t = tenant();
        UUID c = charge(t, adult(t, "rem-hora@example.com"), "2026-10-08", "OPEN");
        assertThat(job("2026-10-05T11:59:00Z").runOnce()).isZero();
        assertThat(history(c)).isEmpty();
        assertThat(job("2026-10-05T12:00:00Z").runOnce()).isEqualTo(1);

        UUID late = charge(t, adult(t, "rem-hora2@example.com"), "2026-10-08", "OPEN");
        adminJdbc().update("delete from charge_reminder where charge_id = ?", c);
        adminJdbc().update("update charge set status = 'CANCELED' where id = ?", c);
        adminJdbc().update("update unit_settings set reminders_hour = 18 where unit_id = ?", t.unitId());
        assertThat(job("2026-10-05T20:59:00Z").runOnce()).isZero();
        assertThat(job("2026-10-05T21:00:00Z").runOnce()).isEqualTo(1);
        assertThat(history(late)).hasSize(1);
    }

    @Test
    @DisplayName("CA5: reminders_enabled falso: nenhum automático sai")
    void disabled() {
        var t = tenant();
        UUID c = charge(t, adult(t, "rem-off@example.com"), "2026-10-08", "OPEN");
        adminJdbc().update("update unit_settings set reminders_enabled = false where unit_id = ?", t.unitId());
        assertThat(job().runOnce()).isZero();
        assertThat(history(c)).isEmpty();
        assertThat(mails("rem-off%")).isEmpty();
    }

    @Test
    @DisplayName("CA6: menor com responsável financeiro: vai ao responsável e não ao aluno")
    void minor() {
        var t = tenant();
        UUID minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2018-01-01");
        adminJdbc().update("update student set email = 'rem-menor@example.com' where id = ?", minor);
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        UUID c = charge(t, minor, "2026-10-08", "OPEN");
        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", guardian, c);
        job().runOnce();
        assertThat(mails("rem-menor%")).isEmpty();
        assertThat(mails("gen-%")).singleElement().satisfies(m -> assertThat(m).containsEntry("template", "REMINDER_BEFORE"));
    }

    @Test
    @DisplayName("Issue 1147 CA1, CA2: adulto com cobrança que guarda responsável que não é mais o financeiro (desligado ou trocado): vai ao aluno")
    void adultFormerPayer() {
        var t = tenant();
        UUID unlinked = adult(t, "rem-desligado@example.com"), swapped = adult(t, "rem-trocado@example.com");
        UUID gone = BillingFixtures.guardian(adminJdbc(), t.orgId(), unlinked, true);
        UUID former = BillingFixtures.guardian(adminJdbc(), t.orgId(), swapped, false);
        BillingFixtures.guardian(adminJdbc(), t.orgId(), swapped, true);
        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", gone, charge(t, unlinked, "2026-10-08", "OPEN"));
        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", former, charge(t, swapped, "2026-10-08", "OPEN"));
        adminJdbc().update("delete from student_guardian where student_id = ?", unlinked);
        assertThat(job().runOnce()).isEqualTo(2);
        assertThat(mails("rem-desligado%")).hasSize(1);
        assertThat(mails("rem-trocado%")).hasSize(1);
        assertThat(mails("gen-%")).isEmpty();
    }

    @Test
    @DisplayName("CA6: sem endereço registra NO_ADDRESS sem mensagem; com endereço marcado Com problema a mensagem fica SKIPPED e o histórico EMAIL_PROBLEM")
    void noAddressAndProblem() {
        var t = tenant();
        UUID none = charge(t, BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Sem Email"), "2026-10-08", "OPEN");
        UUID s = adult(t, "rem-problema@example.com");
        adminJdbc().update("update student set email_problem_at = now() where id = ?", s);
        UUID problem = charge(t, s, "2026-10-08", "OPEN");
        assertThat(job().runOnce()).isZero();
        assertThat(history(none)).singleElement().satisfies(h -> assertThat(h).containsEntry("status", "SKIPPED").containsEntry("reason", "NO_ADDRESS"));
        assertThat(history(problem)).singleElement().satisfies(h -> assertThat(h).containsEntry("status", "SKIPPED").containsEntry("reason", "EMAIL_PROBLEM"));
        assertThat(mails("rem-problema%")).singleElement().satisfies(m -> assertThat(m).containsEntry("status", "SKIPPED"));
    }

    @Test
    @DisplayName("CA7: paga, cancelada, renegociada, estornada ou em conferência não recebe")
    void notOpen() {
        var t = tenant();
        UUID s = adult(t, "rem-fechada@example.com");
        for (String status : new String[] {"PAID", "CANCELED", "RENEGOTIATED", "REFUNDED", "IN_REVIEW"}) charge(t, s, "2026-10-08", status);
        assertThat(job().runOnce()).isZero();
        assertThat(mails("rem-fechada%")).isEmpty();
        assertThat(adminJdbc().queryForObject("select count(*) from charge_reminder", Integer.class)).isZero();
    }

    @Test
    @DisplayName("Erro em uma cobrança vai ao log só com a classe, sem endereço, e não impede as outras")
    void errorIsolated() {
        var t = tenant();
        UUID bad = charge(t, adult(t, "rem-erro@example.com"), "2026-10-08", "OPEN");
        UUID good = charge(t, adult(t, "rem-boa@example.com"), "2026-10-08", "OPEN");
        var clock = java.time.Clock.fixed(java.time.Instant.parse(NOON), java.time.ZoneOffset.UTC);
        var failing = Mockito.spy(sender(email, clock));
        Mockito.doThrow(new IllegalStateException("rem-erro@example.com")).when(failing).send(ArgumentMatchers.any(),
                ArgumentMatchers.argThat(items -> items != null && items.stream().anyMatch(i -> i.charge().equals(bad))), ArgumentMatchers.any());
        var logs = captureLogs();
        try {
            new ReminderJob(transactions, jdbc, organizations, failing, clock).runOnce();
        } finally {
            release(logs);
        }
        assertThat(history(bad)).isEmpty();
        assertThat(history(good)).hasSize(1);
        assertThat(logs.list).anyMatch(e -> e.getFormattedMessage().contains("IllegalStateException")).noneMatch(e -> e.getFormattedMessage().contains("rem-erro"));
    }

    @Test
    @DisplayName("#1196 CA13: data que o banco não sabe calcular numa organização vai ao log só com a classe e não para os lembretes das outras")
    void searchErrorIsolated() {
        var broken = tenant();
        var fine = tenant();
        charge(broken, adult(broken, "rem-infinita@example.com"), "infinity", "OPEN");
        UUID good = charge(fine, adult(fine, "rem-vizinha@example.com"), "2026-10-08", "OPEN");
        var logs = captureLogs();
        try {
            assertThat(job().runOnce()).isEqualTo(1);
        } finally {
            release(logs);
        }
        assertThat(history(good)).hasSize(1);
        assertThat(logs.list).filteredOn(e -> e.getFormattedMessage().contains(broken.orgId().toString())).singleElement()
                .satisfies(e -> assertThat(e.getFormattedMessage()).startsWith("charge reminders failed").doesNotContain("infinit", "@"));
    }

    @Test
    @DisplayName("#1288: cada lembrete vira um aviso no portal de quem paga, também sem e-mail; rodar de novo não repete")
    void portalNotices() {
        var t = tenant();
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Sem Endereço");
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        UUID before = charge(t, s, "2026-10-08", "OPEN"), due = charge(t, s, "2026-10-05", "OPEN"), late = charge(t, s, "2026-10-02", "OPEN");
        job().runOnce();
        job().runOnce();
        var cases = new Object[][] {{"REMINDER_BEFORE", before, "Cobrança perto do vencimento", "150,00, vence em 08/10/2026."},
                {"REMINDER_DUE", due, "Cobrança no dia do vencimento", "150,00, vence em 05/10/2026."},
                {"REMINDER_OVERDUE", late, "Cobrança em atraso", "150,00, venceu em 02/10/2026."}};
        for (Object[] expected : cases) {
            assertThat(PortalNoticeFixtures.rows(adminJdbc(), (String) expected[0])).singleElement().satisfies(n -> {
                assertThat(n.get("account_id")).isEqualTo(account);
                assertThat(n.get("ref_id")).isEqualTo(expected[1]);
                assertThat(n.get("title")).isEqualTo(expected[2]);
                assertThat((String) n.get("body")).startsWith("Kimono, de R$").endsWith((String) expected[3]).doesNotContain("Sem Endereço");
            });
        }
    }
}
