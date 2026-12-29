package br.com.ctcore.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.student.EmailBounces;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-ORG-02, RNF-14 (#1196): e-mail de organização só no contexto dela, e o que percorre todas as organizações continua funcionando. */
@Import(EmailScopeIT.FixedClock.class)
class EmailScopeIT extends PostgresIT {
    static final Instant NOW = Instant.parse("2026-12-10T12:00:00Z");

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock emailScopeClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Autowired EmailService service;
    @Autowired EmailRetryJob job;
    @Autowired EmailOpens opens;
    @Autowired EmailBounces bounces;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient runtime;
    @Autowired MeterRegistry registry;
    final JdbcTemplate admin = adminJdbc();
    UUID a;
    UUID b;

    @BeforeEach
    void setup() {
        truncateAll();
        admin.execute("truncate email_message cascade");
        a = org();
        b = org();
    }

    @AfterEach
    void clean() {
        admin.execute("drop trigger if exists email_scope_fail on email_message");
        admin.execute("drop function if exists email_scope_fail()");
        admin.execute("truncate email_message cascade");
        truncateAll();
    }

    private UUID org() {
        UUID id = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Org')", id);
        return id;
    }

    private UUID mail(UUID org, String to, String status, String at) {
        UUID id = UUID.randomUUID();
        admin.update("insert into email_message (id, organization_id, to_email, template, subject, body, status, next_attempt_at, created_at) "
                + "values (?, ?, ?, 'PASSWORD_CHANGED', 's', 'b', ?, case when ? = 'PENDING' then ?::timestamptz end, ?::timestamptz)", id, org, to, status, status, at, at);
        return id;
    }

    private String status(UUID id) {
        return admin.queryForObject("select status from email_message where id = ?", String.class, id);
    }

    private List<String> all() {
        return admin.queryForList("select to_email from email_message order by 1", String.class);
    }

    private List<String> visible() {
        return runtime.sql("select to_email from email_message order by 1").query(String.class).list();
    }

    private int insert(UUID org) {
        return runtime.sql("insert into email_message (organization_id, to_email, template, subject, status) values (:o, 'novo@escopo.example', 'PASSWORD_CHANGED', 's', 'DISABLED')")
                .param("o", org).update();
    }

    @Test
    @DisplayName("RN-ORG-02: CA1: sem contexto só o e-mail sem organização aparece; apagar não atinge os outros e gravar em nome de uma organização é recusado")
    void withoutContext() {
        mail(a, "a@escopo.example", "SENT", "2026-12-01T12:00:00Z");
        mail(b, "b@escopo.example", "SENT", "2026-12-01T12:00:00Z");
        mail(null, "conta@escopo.example", "SENT", "2026-12-01T12:00:00Z");

        assertThat(visible()).containsExactly("conta@escopo.example");
        assertThatThrownBy(() -> insert(a)).isInstanceOf(DataAccessException.class);
        assertThat(runtime.sql("delete from email_message").update()).isEqualTo(1);
        assertThat(all()).containsExactly("a@escopo.example", "b@escopo.example");
    }

    @Test
    @DisplayName("RN-ORG-02: CA2: no contexto de A, as mensagens de B não aparecem, não mudam, não somem e ninguém grava em nome de B")
    void insideContext() {
        mail(a, "a@escopo.example", "SENT", "2026-12-01T12:00:00Z");
        UUID other = mail(b, "b@escopo.example", "SENT", "2026-12-01T12:00:00Z");
        mail(null, "conta@escopo.example", "SENT", "2026-12-01T12:00:00Z");

        assertThat(transactions.provision(a, this::visible)).containsExactly("a@escopo.example", "conta@escopo.example");
        assertThat(transactions.provision(a, () -> runtime.sql("update email_message set status = 'FAILED' where id = :id").param("id", other).update())).isZero();
        assertThat(transactions.provision(a, () -> runtime.sql("delete from email_message where id = :id").param("id", other).update())).isZero();
        assertThatThrownBy(() -> transactions.provision(a, () -> insert(b))).isInstanceOf(DataAccessException.class);
        assertThat(transactions.provision(a, () -> insert(a))).isEqualTo(1);
        assertThat(status(other)).isEqualTo("SENT");
    }

    @Test
    @DisplayName("RNF-14: CA3: o reenvio entrega as pendentes de todas as organizações e as de conta; a que falha ao gravar não segura as outras")
    void retryEveryOrganization() {
        UUID ofA = mail(a, "a@escopo.example", "PENDING", "2026-12-10T11:00:00Z");
        UUID bad = mail(a, "ruim@escopo.example", "PENDING", "2026-12-10T11:01:00Z");
        UUID ofB = mail(b, "b@escopo.example", "PENDING", "2026-12-10T11:02:00Z");
        UUID account = mail(null, "conta@escopo.example", "PENDING", "2026-12-10T11:03:00Z");
        UUID later = mail(b, "depois@escopo.example", "PENDING", "2026-12-10T13:00:00Z");
        admin.execute("create function email_scope_fail() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$");
        admin.execute("create trigger email_scope_fail before update on email_message for each row when (old.to_email = 'ruim@escopo.example') execute function email_scope_fail()");

        job.runOnce();

        assertThat(List.of(status(ofA), status(ofB), status(account))).containsOnly("SENT");
        assertThat(List.of(status(bad), status(later))).containsOnly("PENDING");
        assertThat(registry.get("ctcore.email.queue.pending").gauge().value()).isEqualTo(2);
    }

    @Test
    @DisplayName("RNF-14: mensagem pendente de um modelo já retirado (diferença de reajuste) ainda é entregue")
    void retiredTemplateStillLeaves() {
        UUID old = mail(a, "antiga@escopo.example", "PENDING", "2026-12-10T11:00:00Z");
        admin.update("update email_message set template = 'READJUSTMENT_DIFF' where id = ?", old);

        job.runOnce();

        assertThat(status(old)).isEqualTo("SENT");
    }

    @Test
    @DisplayName("RF-COM-04: CA4: a limpeza apaga a de organização com mais de 12 meses e a de conta com mais de 30 dias; as novas e as pendentes ficam")
    void purge() {
        mail(a, "a-velha@escopo.example", "SENT", "2025-12-09T12:00:00Z");
        mail(a, "a-nova@escopo.example", "SENT", "2025-12-11T12:00:00Z");
        mail(b, "b-velha@escopo.example", "FAILED", "2025-01-01T12:00:00Z");
        mail(null, "conta-velha@escopo.example", "SENT", "2026-11-09T12:00:00Z");
        mail(null, "conta-nova@escopo.example", "SENT", "2026-11-11T12:00:00Z");
        UUID pending = mail(b, "pendente@escopo.example", "PENDING", "2025-01-01T12:00:00Z");
        admin.update("update email_message set next_attempt_at = timestamptz '2027-01-01 12:00:00Z' where id = ?", pending);

        job.runOnce();

        assertThat(all()).containsExactly("a-nova@escopo.example", "conta-nova@escopo.example", "pendente@escopo.example");
    }

    @Test
    @DisplayName("RNF-14: CA5: envio fora de transação grava a organização e fica SENT nas três formas de envio")
    void sendsOutsideTransaction() {
        for (UUID id : List.of(service.send(a, "um@escopo.example", EmailTemplate.PASSWORD_CHANGED),
                service.sendUnfiltered(a, "dois@escopo.example", EmailTemplate.PASSWORD_CHANGED),
                service.sendText(a, "tres@escopo.example", EmailTemplate.PASSWORD_CHANGED, "Assunto", "Texto"))) {
            assertThat(admin.queryForMap("select organization_id, status, body from email_message where id = ?", id))
                    .containsEntry("organization_id", a).containsEntry("status", "SENT").containsEntry("body", null);
        }
    }

    @Test
    @DisplayName("RNF-14: CA6: envio dentro da transação de uma organização não esconde do medidor as pendentes das outras")
    void queueGaugeCountsEveryOrganization() {
        mail(a, "a@escopo.example", "PENDING", "2026-12-10T13:00:00Z");
        mail(b, "b@escopo.example", "PENDING", "2026-12-10T13:00:00Z");
        transactions.provision(a, () -> service.send(a, "agora@escopo.example", EmailTemplate.PASSWORD_CHANGED));
        assertThat(registry.get("ctcore.email.queue.pending").gauge().value()).isEqualTo(2);
    }

    @Test
    @DisplayName("RN-COM-14, RN-COB-17: CA7: devolução, abertura e reenvio manual, só com o id e sem contexto, atualizam a mensagem da organização")
    void registersById() {
        UUID opened = mail(a, "abriu@escopo.example", "SENT", "2026-12-10T11:00:00Z");
        UUID bounced = mail(b, "voltou@escopo.example", "SENT", "2026-12-10T11:00:00Z");
        UUID account = mail(null, "conta@escopo.example", "SENT", "2026-12-10T11:00:00Z");
        UUID failed = mail(a, "falhou@escopo.example", "FAILED", "2026-12-10T11:00:00Z");
        opens.register(opened);
        opens.register(account);
        bounces.register(bounced);
        service.requeue(failed);
        assertThat(admin.queryForList("select to_email from email_message where opened_at is not null order by 1", String.class))
                .containsExactly("abriu@escopo.example", "conta@escopo.example");
        assertThat(status(bounced)).isEqualTo("BOUNCED");
        assertThat(status(failed)).isEqualTo("SENT");
    }
}
