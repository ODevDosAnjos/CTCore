package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import br.com.ctcore.notification.PortalNoticeFixtures;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1289 (RN-COM-11): a cobrança nova só vai por e-mail quando nasce faltando menos de 3 dias; as demais ficam no portal. Unidade em São Paulo (UTC-3). */
class ChargeNoticeRuleIT extends ReminderBase {
    @Autowired Outbox outbox;

    @BeforeEach
    void clear() {
        outbox.clear();
    }

    private ChargeNoticeJob notices(String instant) {
        Clock clock = Clock.fixed(Instant.parse(instant), ZoneOffset.UTC);
        return new ChargeNoticeJob(transactions, jdbc, organizations, sender(email, clock), clock);
    }

    private UUID born(Tenant t, UUID student, String created, String due) {
        UUID id = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 16000, "OPEN");
        adminJdbc().update("update charge set due_on = ?::date, created_at = ?::timestamptz where id = ?", due, created, id);
        return id;
    }

    private static Object[] row(String channel, String status) {
        return new Object[] {channel, status};
    }

    private java.util.List<Object[]> channels(UUID charge) {
        return history(charge).stream().map(h -> row((String) h.get("channel"), (String) h.get("status"))).toList();
    }

    @Test
    @DisplayName("CA: 0 e 2 dias para vencer e vencida vão por e-mail; 3 e 10 ficam só no portal; todas viram aviso")
    void byDaysLeft() {
        var t = tenant();
        UUID today = born(t, adult(t, "regra-0@example.com"), "2026-10-05T12:00Z", "2026-10-05");
        UUID two = born(t, adult(t, "regra-2@example.com"), "2026-10-05T12:00Z", "2026-10-07");
        UUID late = born(t, adult(t, "regra-vencida@example.com"), "2026-10-05T12:00Z", "2026-10-01");
        UUID three = born(t, adult(t, "regra-3@example.com"), "2026-10-05T12:00Z", "2026-10-08");
        UUID ten = born(t, adult(t, "regra-10@example.com"), "2026-10-05T12:00Z", "2026-10-15");

        assertThat(notices("2026-10-05T13:00:00Z").runOnce()).isEqualTo(5);
        flush();

        for (UUID c : new UUID[] {today, two, late}) assertThat(channels(c)).containsExactly(row("EMAIL", "SENT"));
        for (UUID c : new UUID[] {three, ten}) assertThat(channels(c)).containsExactly(row("PORTAL", "SENT"));
        assertThat(mails("regra-%")).hasSize(3).allSatisfy(m -> assertThat(m).containsEntry("template", "CHARGE_CREATED"));
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CHARGE_CREATED")).isEmpty(); // nenhum destes alunos tem conta no portal
        assertThat(outbox.list()).extracting(Outbox.Message::recipient)
                .containsExactlyInAnyOrder("regra-0@example.com", "regra-2@example.com", "regra-vencida@example.com");
    }

    @Test
    @DisplayName("CA: os dias contam da criação, no fuso da academia: atraso da tarefa não muda o resultado")
    void countsFromCreationInTheAcademyZone() {
        var t = tenant();
        // 02:00 UTC do dia 6 ainda é dia 5 em São Paulo: faltam 3 dias para o dia 8.
        UUID stays = born(t, adult(t, "regra-fuso@example.com"), "2026-10-06T02:00Z", "2026-10-08");
        UUID goes = born(t, adult(t, "regra-fuso2@example.com"), "2026-10-06T04:00Z", "2026-10-08");

        notices("2026-10-07T23:00:00Z").runOnce();

        assertThat(channels(stays)).containsExactly(row("PORTAL", "SENT"));
        assertThat(channels(goes)).containsExactly(row("EMAIL", "SENT"));
    }

    @Test
    @DisplayName("CA: as cobranças novas da mesma pessoa vão num e-mail só, com uma linha e um link por cobrança")
    void samePersonOneEmail() {
        var t = tenant();
        UUID s = adult(t, "regra-junto@example.com");
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        UUID first = born(t, s, "2026-10-05T12:00Z", "2026-10-05"), second = born(t, s, "2026-10-05T12:00Z", "2026-10-07");

        assertThat(notices("2026-10-05T13:00:00Z").runOnce()).isEqualTo(2);
        flush();

        assertThat(outbox.list()).singleElement().satisfies(m -> {
            assertThat(m.subject()).isEqualTo("Você tem 2 cobranças em aberto");
            assertThat(m.text()).contains("Você tem 2 cobranças em aberto.", "- Maria · Kimono: R$", "160,00, vence hoje\n  Pagar: " + PayLinkFixtures.link(first),
                    "160,00, vence em 07/10/2026\n  Pagar: " + PayLinkFixtures.link(second), "Para pagar tudo de uma vez, entre no portal: https://app.test/portal/financeiro",
                    "Se já pagou, desconsidere este e-mail.");
        });
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CHARGE_CREATED")).extracting(n -> n.get("account_id")).containsExactly(account, account);
        assertThat(adminJdbc().queryForObject("select count(distinct email_message_id) from charge_reminder where charge_id in (?, ?)", Integer.class, first, second)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA: o grupo que falha é tentado cobrança por cobrança, e só a que falha fica por avisar")
    void groupFailureFallsBackOneByOne() {
        var t = tenant();
        UUID s = adult(t, "regra-falha@example.com");
        UUID bad = born(t, s, "2026-10-05T12:00Z", "2026-10-05"), good = born(t, s, "2026-10-05T12:00Z", "2026-10-06");
        Clock clock = Clock.fixed(Instant.parse("2026-10-05T13:00:00Z"), ZoneOffset.UTC);
        var failing = Mockito.spy(sender(email, clock));
        Mockito.doThrow(new IllegalStateException("x")).when(failing).announce(ArgumentMatchers.any(), ArgumentMatchers.argThat(ids -> ids != null && ids.contains(bad)));

        assertThat(new ChargeNoticeJob(transactions, jdbc, organizations, failing, clock).runOnce()).isEqualTo(1);

        assertThat(adminJdbc().queryForList("select id from charge where notified_at is null", UUID.class)).containsExactly(bad);
        assertThat(history(good)).hasSize(1);
    }
}
