package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import br.com.ctcore.notification.PortalNoticeFixtures;
import java.sql.Connection;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1289 (RN-COM-11): tudo o que a mesma pessoa seria lembrada no dia sai num e-mail só. Hoje: 2026-10-05, 9h na unidade. */
class ReminderGroupIT extends ReminderBase {
    @Autowired Outbox outbox;

    @BeforeEach
    void clear() {
        outbox.clear();
    }

    /** Menor com o responsável financeiro dado (o mesmo para os irmãos). */
    private UUID child(Tenant t, String name, UUID guardian) {
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), name, "2018-01-01");
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, true)", t.orgId(), s, guardian);
        return s;
    }

    private UUID parent(Tenant t, UUID first) {
        return BillingFixtures.guardian(adminJdbc(), t.orgId(), first, true);
    }

    private String emailOf(UUID guardian) {
        return adminJdbc().queryForObject("select a.email from guardian g join account a on a.id = g.account_id where g.id = ?", String.class, guardian);
    }

    private List<Outbox.Message> sentTo(String address) {
        return outbox.list().stream().filter(m -> m.recipient().equalsIgnoreCase(address)).toList();
    }

    @Test
    @DisplayName("CA: três filhos, um e-mail, três linhas, três avisos e três registros com a mesma mensagem; rodar de novo não repete")
    void threeChildren() {
        var t = tenant();
        UUID ana = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Ana Lima", "2018-01-01");
        UUID parent = parent(t, ana);
        UUID bruno = child(t, "Bruno Lima", parent), caio = child(t, "Caio Lima", parent);
        UUID account = adminJdbc().queryForObject("select account_id from guardian where id = ?", UUID.class, parent);
        for (UUID s : new UUID[] {ana, bruno, caio}) PortalNoticeFixtures.guardianLinks(adminJdbc(), s);
        List<UUID> charges = List.of(charge(t, ana, "2026-10-08", "OPEN"), charge(t, bruno, "2026-10-05", "OPEN"), charge(t, caio, "2026-10-02", "OPEN"));

        assertThat(job().runOnce()).isEqualTo(1);
        assertThat(job().runOnce()).isZero();
        flush();

        assertThat(sentTo(emailOf(parent))).singleElement().satisfies(m -> {
            assertThat(m.subject()).isEqualTo("Lembrete: você tem cobranças em aberto");
            assertThat(m.text()).containsSubsequence("Você tem 3 cobranças em aberto.", "- Caio · Kimono:", "venceu em 02/10/2026 e segue em aberto",
                    "- Bruno · Kimono:", "vence hoje", "- Ana · Kimono:", "vence em 08/10/2026").doesNotContain("Lima");
        });
        assertThat(adminJdbc().queryForObject("select count(*) from charge_reminder where status = 'SENT' and organization_id = ?", Integer.class, t.orgId())).isEqualTo(3);
        assertThat(adminJdbc().queryForObject("select count(distinct email_message_id) from charge_reminder where organization_id = ?", Integer.class, t.orgId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from portal_notice_recipient where account_id = ?", Integer.class, account)).isEqualTo(3);
        assertThat(charges).allSatisfy(c -> assertThat(history(c)).hasSize(1));
    }

    @Test
    @DisplayName("CA: o mesmo endereço com outra caixa é a mesma pessoa; quem não tem endereço segue sozinho, no portal")
    void caseAndNoAddress() {
        var t = tenant();
        UUID upper = charge(t, adult(t, "Junto@Example.com"), "2026-10-08", "OPEN");
        UUID lower = charge(t, adult(t, "junto@example.com"), "2026-10-08", "OPEN");
        UUID none = charge(t, BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Sem Email"), "2026-10-08", "OPEN");
        UUID other = charge(t, BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Outro Sem"), "2026-10-08", "OPEN");

        assertThat(job().runOnce()).isEqualTo(1);
        flush();

        assertThat(outbox.list()).singleElement().satisfies(m -> assertThat(m.text()).contains(PayLinkFixtures.link(upper), PayLinkFixtures.link(lower)));
        for (UUID c : new UUID[] {none, other}) {
            assertThat(history(c)).singleElement().satisfies(h -> assertThat(h).containsEntry("status", "SKIPPED").containsEntry("reason", "NO_ADDRESS"));
        }
    }

    @Test
    @DisplayName("CA: com mais de 10 cobranças o e-mail lista 10 e diz quantas ficaram no portal; todas ficam registradas")
    void manyCharges() {
        var t = tenant();
        UUID s = adult(t, "muitas@example.com");
        List<UUID> charges = new ArrayList<>();
        for (int i = 0; i < 12; i++) charges.add(charge(t, s, "2026-10-08", "OPEN"));

        assertThat(job().runOnce()).isEqualTo(1);
        flush();

        assertThat(outbox.list()).singleElement().satisfies(m -> {
            assertThat(m.text()).contains("Você tem 12 cobranças em aberto.", "E mais 2 no portal.");
            assertThat(m.text().split("\n- ", -1)).hasSize(11);
        });
        assertThat(charges).allSatisfy(c -> assertThat(history(c)).hasSize(1));
    }

    @Test
    @DisplayName("CA: pagamento e troca de pagador entre a busca e a trava: sai só o que continua valendo, ao endereço certo")
    void rereadsUnderTheLock() throws Exception {
        var t = tenant();
        UUID stays = adult(t, "fica@example.com"), moves = adult(t, "fica@example.com");
        UUID kept = charge(t, stays, "2026-10-08", "OPEN"), paid = charge(t, stays, "2026-10-08", "OPEN"), moved = charge(t, moves, "2026-10-08", "OPEN");
        var executor = Executors.newSingleThreadExecutor();
        // Conexão à parte: o conjunto de conexões dos testes tem uma só, e é a da tarefa.
        try (Connection holder = java.sql.DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime")) {
            holder.setAutoCommit(false);
            try (var st = holder.createStatement()) {
                st.execute("select set_config('app.organization_id', '" + t.orgId() + "', true), set_config('app.scope_initialized', 'true', true)");
                st.execute("select id from student where id = '" + stays + "' for update");
                st.execute("select id from student where id = '" + moves + "' for update");
                var running = executor.submit(() -> job().runOnce());
                org.awaitility.Awaitility.await().atMost(java.time.Duration.ofSeconds(20)).until(() -> adminJdbc().queryForObject(
                        "select count(*) from pg_stat_activity where wait_event_type = 'Lock' and query like '%for no key update%'", Integer.class) > 0);
                st.execute("update charge set status = 'PAID' where id = '" + paid + "'");
                st.execute("update student set email = 'novo@example.com' where id = '" + moves + "'");
                holder.commit();
                assertThat(running.get(30, TimeUnit.SECONDS)).isEqualTo(1);
            }
        } finally {
            executor.shutdownNow();
        }
        flush();
        assertThat(outbox.list()).singleElement().satisfies(m -> assertThat(m.text()).contains(PayLinkFixtures.link(kept))
                .doesNotContain(PayLinkFixtures.link(paid), PayLinkFixtures.link(moved)));
        assertThat(history(paid)).isEmpty();
        assertThat(history(moved)).isEmpty();
        assertThat(job().runOnce()).isEqualTo(1); // a que mudou de pagador sai na rodada seguinte
        flush();
        assertThat(sentTo("novo@example.com")).singleElement().satisfies(m -> assertThat(m.text()).contains(PayLinkFixtures.link(moved)));
    }

    @Test
    @DisplayName("CA: falha numa cobrança do grupo não cala as outras; o log não leva endereço")
    void oneFailsTheOthersGo() {
        var t = tenant();
        UUID s = adult(t, "grupo-erro@example.com");
        UUID good = charge(t, s, "2026-10-08", "OPEN"), bad = charge(t, s, "2026-10-08", "OPEN"), last = charge(t, s, "2026-10-08", "OPEN");
        var clock = Clock.fixed(Instant.parse(NOON), ZoneOffset.UTC);
        var failing = Mockito.spy(sender(email, clock));
        Mockito.doThrow(new IllegalStateException("grupo-erro@example.com")).when(failing).send(ArgumentMatchers.any(),
                ArgumentMatchers.argThat(items -> items != null && items.stream().anyMatch(i -> i.charge().equals(bad))), ArgumentMatchers.any());
        var logs = captureLogs();
        try {
            assertThat(new ReminderJob(transactions, jdbc, organizations, failing, clock).runOnce()).isEqualTo(2);
        } finally {
            release(logs);
        }
        assertThat(history(good)).hasSize(1);
        assertThat(history(last)).hasSize(1);
        assertThat(history(bad)).isEmpty();
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("grupo-erro"));
    }

    @Test
    @DisplayName("CA: duas rodadas ao mesmo tempo mandam um e-mail só")
    void twoRunsAtOnce() throws Exception {
        var t = tenant();
        UUID s = adult(t, "duas@example.com");
        charge(t, s, "2026-10-08", "OPEN");
        charge(t, s, "2026-10-05", "OPEN");
        var executor = Executors.newFixedThreadPool(2);
        try {
            var first = executor.submit(() -> job().runOnce());
            var second = executor.submit(() -> job().runOnce());
            assertThat(first.get(30, TimeUnit.SECONDS) + second.get(30, TimeUnit.SECONDS)).isEqualTo(1);
        } finally {
            executor.shutdownNow();
        }
        assertThat(mails("duas%")).hasSize(1);
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "REMINDER_DUE")).isEmpty(); // aluno sem conta no portal
        assertThat(adminJdbc().queryForObject("select count(*) from charge_reminder where organization_id = ?", Integer.class, t.orgId())).isEqualTo(2);
    }
}
