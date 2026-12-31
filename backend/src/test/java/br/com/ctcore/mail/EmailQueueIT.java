package br.com.ctcore.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.integration.EmailSender;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.integration.OutgoingEmail;
import br.com.ctcore.integration.SendResult;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailServiceIT.TestClock;
import br.com.ctcore.monitoring.OperationalMetrics;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Issue 1183: a fila gravada junto com o fato e a tarefa que a esvazia, com banco real e relógio fixo. */
class EmailQueueIT extends PostgresIT {
    /** Guarda quem recebeu; falha para os endereços marcados. */
    static class Sender implements EmailSender {
        final List<String> received = new ArrayList<>();
        final List<String> failing = new ArrayList<>();
        boolean enabled = true;
        int calls;

        @Override public boolean isEnabled() { return enabled; }

        @Override
        public SendResult send(OutgoingEmail mail) {
            calls++;
            if (failing.contains(mail.to())) return SendResult.NOT_SENT;
            received.add(mail.to());
            return SendResult.SENT;
        }
    }

    @Autowired JdbcClient jdbc;
    @Autowired MessageSource messages;
    @Autowired OrganizationTransactions transactions;
    JdbcTemplate admin = adminJdbc();
    TestClock clock = new TestClock();
    Sender sender = new Sender();
    EmailService service;
    EmailRetryJob job;

    @BeforeEach
    void setup() {
        truncateAll();
        service = new EmailService(jdbc, sender, messages, clock, new OperationalMetrics(new SimpleMeterRegistry()), 5, EmailServiceIT.BACKOFF, transactions);
        job = new EmailRetryJob(service, jdbc, transactions, clock);
    }

    @AfterEach
    void clean() {
        truncateAll();
    }

    private UUID org() {
        UUID id = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Org')", id);
        admin.update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'U', ?)", UUID.randomUUID(), id, "u-" + id);
        return id;
    }

    private void optOut(UUID org, String email) {
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, email);
        admin.update("insert into account_link (account_id, organization_id, role, status, announcement_email) values (?, ?, 'STUDENT', 'ACTIVE', false)", account, org);
    }

    private void problem(UUID org, String email) {
        UUID unit = admin.queryForObject("select id from unit where organization_id = ?", UUID.class, org);
        UUID student = BillingFixtures.student(admin, org, unit, "Aluno Teste");
        admin.update("update student set email = ?, email_problem_at = now() where id = ?", email, student);
    }

    private List<String> rows() {
        return admin.queryForList("select to_email || '|' || status || '|' || coalesce(last_error, '-') from email_message order by to_email", String.class);
    }

    private static List<String> addresses(int n) {
        return IntStream.range(0, n).mapToObj(i -> "fila-%03d@example.test".formatted(i)).toList();
    }

    @Test
    @DisplayName("CA3, CA4, CA14: a fila só grava, separa quem desligou e quem está com problema, e o aviso de sempre ignora o desligamento")
    void enqueuesWithoutSending() {
        UUID org = org();
        optOut(org, "Desligou@example.test");
        problem(org, "Problema@example.test");
        var to = List.of("desligou@example.test", "normal@example.test", "problema@example.test");
        service.enqueue(org, to, EmailTemplate.ANNOUNCEMENT, "Assunto\nem duas", "Linha 1 <b>\nLinha 2", null, false);
        assertThat(rows()).containsExactly("desligou@example.test|SKIPPED|OPT_OUT", "normal@example.test|PENDING|-", "problema@example.test|SKIPPED|EMAIL_PROBLEM");
        assertThat(sender.calls).isZero();
        assertThat(admin.queryForObject("select subject from email_message where status = 'PENDING'", String.class)).isEqualTo("Assunto em duas");
        assertThat(admin.queryForObject("select body from email_message where status = 'PENDING'", String.class)).contains("Linha 1 &lt;b&gt;<br>Linha 2");
        assertThat(admin.queryForObject("select count(*) from email_message where status = 'SKIPPED' and body is not null", Integer.class)).isZero();

        admin.update("delete from email_message");
        service.enqueue(org, to, EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, true);
        assertThat(rows()).containsExactly("desligou@example.test|PENDING|-", "normal@example.test|PENDING|-", "problema@example.test|SKIPPED|EMAIL_PROBLEM");
        admin.update("delete from email_message");
        service.enqueue(org, List.of(), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, true);
        assertThat(rows()).isEmpty();
    }

    @Test
    @DisplayName("CA14: com a conexão desligada a linha fica Desligada, sem texto e sem envio")
    void disabled() {
        sender.enabled = false;
        service.enqueue(org(), List.of("a@example.test"), EmailTemplate.PASSWORD_CHANGED, "Assunto", "Texto", null, true);
        job.runOnce();
        assertThat(rows()).containsExactly("a@example.test|DISABLED|-");
        assertThat(sender.calls).isZero();
    }

    @Test
    @DisplayName("CA15: o que a transação desfaz não vira e-mail; o endereço de outra academia não interfere (CA21)")
    void sameTransaction() {
        UUID org = org(), other = org();
        optOut(other, "a@example.test");
        assertThatThrownBy(() -> transactions.provision(org, () -> {
            service.enqueue(org, List.of("a@example.test"), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
            throw new IllegalStateException("desfaz");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(rows()).isEmpty();
        service.enqueue(org, List.of("a@example.test"), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
        assertThat(rows()).containsExactly("a@example.test|PENDING|-");
        assertThat(admin.queryForList("select organization_id from email_message", UUID.class)).containsExactly(org);
    }

    @Test
    @DisplayName("CA15, CA16: quem já recebeu não recebe de novo quando outro endereço falha e a tarefa repete")
    void noDuplicates() {
        sender.failing.add("b@example.test");
        service.enqueue(org(), List.of("a@example.test", "b@example.test"), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
        job.runOnce();
        job.runOnce();
        assertThat(sender.received).containsExactly("a@example.test");
        sender.failing.clear();
        clock.now = clock.now.plus(Duration.ofMinutes(1));
        job.runOnce();
        job.runOnce();
        assertThat(sender.received).containsExactly("a@example.test", "b@example.test");
    }

    @Test
    @DisplayName("CA17: 120 mensagens saem numa execução só, uma vez cada")
    void drainsTheQueue() {
        service.enqueue(org(), addresses(120), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
        job.runOnce();
        assertThat(sender.received).containsExactlyInAnyOrderElementsOf(addresses(120));
    }

    @Test
    @DisplayName("Ajuste 2: lote inteiro que lança exceção para a execução; com alguma saída, a fila segue")
    void stopsWithoutProgress() {
        List<UUID> tried = new ArrayList<>();
        List<String> poisoned = addresses(50);
        var breaking = new EmailService(jdbc, sender, messages, clock, new OperationalMetrics(new SimpleMeterRegistry()), 5, EmailServiceIT.BACKOFF, transactions) {
            @Override
            void attempt(UUID id, UUID organizationId) {
                tried.add(id);
                if (poisoned.contains(admin.queryForObject("select to_email from email_message where id = ?", String.class, id))) throw new IllegalStateException("linha ruim");
                super.attempt(id, organizationId);
            }
        };
        job = new EmailRetryJob(breaking, jdbc, transactions, clock);
        UUID org = org();
        service.enqueue(org, poisoned, EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
        job.runOnce();
        assertThat(tried).as("o mesmo lote não é relido").hasSize(50);

        // 49 ruins e as boas depois delas: cada lote leva uma boa, então avança até o limite de lotes.
        tried.clear();
        admin.update("delete from email_message where to_email = ?", poisoned.get(0));
        clock.now = clock.now.plusSeconds(1);
        service.enqueue(org, List.of("boa-1@example.test"), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
        clock.now = clock.now.plusSeconds(1);
        service.enqueue(org, List.of("boa-2@example.test"), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
        job.runOnce();
        assertThat(sender.received).containsExactly("boa-1@example.test", "boa-2@example.test");
        assertThat(tried).hasSizeLessThanOrEqualTo(150);
    }
}
