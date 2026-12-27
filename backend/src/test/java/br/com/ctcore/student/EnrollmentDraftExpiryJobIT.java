package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-LGP-14: o rascunho de matrícula sem gravação há mais de 30 dias é apagado. */
class EnrollmentDraftExpiryJobIT extends OrganizationBase {
    static final OffsetDateTime NOW = OffsetDateTime.of(2026, 12, 25, 12, 0, 0, 0, ZoneOffset.UTC);
    static final String CPF = "52998224725";

    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired AuditService audit;

    final ListAppender<ILoggingEvent> logs = new ListAppender<>();

    @BeforeEach
    void capture() {
        logs.start();
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).addAppender(logs);
    }

    @AfterEach
    void release() {
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).detachAppender(logs);
    }

    private int run(AuditService service) {
        return new EnrollmentDraftExpiryJob(transactions, service, jdbc, Clock.fixed(NOW.toInstant(), ZoneOffset.UTC)).runOnce();
    }

    private void draft(Tenant t, String cpf, Duration idle) {
        UUID author = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Coordenadora Sintética', 'ACTIVE')", author, author + "@example.com");
        adminJdbc().update("insert into enrollment_draft (organization_id, cpf, step, data, updated_at, updated_by) values (?, ?, 'SUMMARY', ?::jsonb, ?, ?)",
                t.orgId(), cpf, "{\"name\":\"Ana Sintética\"}", NOW.minus(idle), author);
    }

    private int drafts(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from enrollment_draft where organization_id = ?", Integer.class, t.orgId());
    }

    private int audited(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'student.enrollment_draft_purged'", Integer.class, t.orgId());
    }

    private String auditRow(Tenant t) {
        return adminJdbc().queryForObject("select actor_type || ' ' || after_data::text from audit_log where organization_id = ? and action = 'student.enrollment_draft_purged'",
                String.class, t.orgId());
    }

    @Test
    @DisplayName("CA1, CA3: sai o parado há 30 dias e 1 s, com auditoria de sistema só com a quantidade; a rodada seguinte não apaga nem grava")
    void removesExpired() {
        var t = tenant();
        draft(t, CPF, Duration.ofDays(30).plusSeconds(1));
        assertThat(run(audit)).isEqualTo(1);
        assertThat(drafts(t)).isZero();
        assertThat(run(audit)).isZero();
        assertThat(audited(t)).isEqualTo(1);
        assertThat(auditRow(t)).startsWith("SYSTEM ").contains("\"count\": 1").doesNotContain(CPF, "Ana");
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains(CPF));
    }

    @Test
    @DisplayName("CA2: fica o de exatamente 30 dias e o mais novo")
    void keepsRecent() {
        var t = tenant();
        draft(t, CPF, Duration.ofDays(30));
        draft(t, "11144477735", Duration.ofDays(1));
        assertThat(run(audit)).isZero();
        assertThat(drafts(t)).isEqualTo(2);
        assertThat(audited(t)).isZero();
    }

    @Test
    @DisplayName("CA4: a falha na primeira organização não impede a outra, e a que falhou é limpa na rodada seguinte")
    void failureIsolatedByOrganization() {
        var a = tenant();
        var b = tenant();
        draft(a, CPF, Duration.ofDays(31));
        draft(b, CPF, Duration.ofDays(31));
        draft(b, "11144477735", Duration.ofDays(31));
        AuditService flaky = Mockito.mock(AuditService.class);
        Mockito.doThrow(new IllegalStateException("falha " + CPF))
                .doAnswer(i -> {
                    audit.record(i.<AuditEntry>getArgument(0));
                    return null;
                }).when(flaky).record(Mockito.any());
        int first = run(flaky);
        Tenant failed = drafts(a) > 0 ? a : b;
        Tenant cleaned = failed == a ? b : a;
        int expected = cleaned == a ? 1 : 2;
        assertThat(first).isEqualTo(expected);
        assertThat(drafts(cleaned)).isZero();
        assertThat(auditRow(cleaned)).contains("\"count\": " + expected);
        assertThat(drafts(failed)).isEqualTo(3 - expected);
        assertThat(audited(failed)).isZero();
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("enrollment draft expiry failed").contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains(CPF) || e.getThrowableProxy() != null);

        assertThat(run(audit)).isEqualTo(3 - expected);
        assertThat(drafts(failed)).isZero();
        assertThat(audited(failed)).isEqualTo(1);
    }
}
