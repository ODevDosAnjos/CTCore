package br.com.ctcore.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-LGP-08: arquivo de importação com 30 dias ou mais sai do armazenamento e do registro; falha repete na rodada seguinte. */
class ImportFileRetentionJobIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired AuditService audit;
    @Autowired FileStorage storage;

    final Clock clock = Clock.fixed(Instant.parse("2026-06-15T12:00:00Z"), ZoneOffset.UTC);
    final List<UUID> orgs = new ArrayList<>();

    @AfterEach
    void clean() {
        adminJdbc().execute("alter table audit_log disable trigger user");
        try {
            for (UUID org : orgs) {
                adminJdbc().update("delete from import_file where organization_id = ?", org);
                adminJdbc().update("delete from audit_log where organization_id = ?", org);
            }
        } finally {
            adminJdbc().execute("alter table audit_log enable trigger user");
        }
    }

    private Tenant tenant(String... filesAndDates) {
        var t = tenant();
        orgs.add(t.orgId());
        for (int i = 0; i < filesAndDates.length; i += 2) file(t, filesAndDates[i], filesAndDates[i + 1], true);
        return t;
    }

    private void file(Tenant t, String name, String createdAt, boolean inStorage) {
        if (inStorage) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
                storage.put(name, new byte[] {1, 2, 3}, "text/csv");
            }
        }
        adminJdbc().update("insert into import_file (id, organization_id, unit_id, storage_name, created_at) values (?, ?, ?, ?, ?::timestamptz)",
                UUID.randomUUID(), t.orgId(), t.unitId(), name, createdAt);
    }

    private boolean stored(Tenant t, String name) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            storage.get(name);
            return true;
        } catch (FileStorage.NotFound e) {
            return false;
        }
    }

    private int rows(Tenant t, String name) {
        return adminJdbc().queryForObject("select count(*) from import_file where organization_id = ? and storage_name = ?", Integer.class, t.orgId(), name);
    }

    private int purged(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'import_file.retention_purged'", Integer.class, t.orgId());
    }

    private ImportFileRetentionJob job(OrganizationTransactions tx, FileStorage fs) {
        return new ImportFileRetentionJob(tx, fs, audit, jdbc, clock);
    }

    private ListAppender<ILoggingEvent> capture() {
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).addAppender(logs);
        return logs;
    }

    private void release(ListAppender<ILoggingEvent> logs) {
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).detachAppender(logs);
    }

    @Test
    @DisplayName("CA6, CA9: saem os de 31 e 30 dias, fica o de 29, e a rodada grava a quantidade; sem arquivo apagado não grava")
    void purgesExpired() {
        var t = tenant("imp-31.csv", "2026-05-15T12:00:00Z", "imp-30.csv", "2026-05-16T12:00:00Z", "imp-29.csv", "2026-05-17T12:00:00Z");
        assertThat(job(transactions, storage).runOnce()).isEqualTo(2);
        assertThat(stored(t, "imp-31.csv")).isFalse();
        assertThat(stored(t, "imp-30.csv")).isFalse();
        assertThat(stored(t, "imp-29.csv")).isTrue();
        assertThat(rows(t, "imp-31.csv") + rows(t, "imp-30.csv")).isZero();
        assertThat(rows(t, "imp-29.csv")).isEqualTo(1);
        assertThat(purged(t)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select after_data->>'count' from audit_log where organization_id = ? and action = 'import_file.retention_purged'", String.class, t.orgId())).isEqualTo("2");
        assertThat(job(transactions, storage).runOnce()).isZero();
        assertThat(purged(t)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA7: o que falha ao apagar fica no registro e é tentado de novo; o que já não existe no armazenamento conta como apagado")
    void failureStaysAndRetries() {
        var t = tenant("imp-ok.csv", "2026-05-01T00:00:00Z", "imp-fail.csv", "2026-05-01T00:00:00Z");
        file(t, "imp-missing.csv", "2026-05-01T00:00:00Z", false);
        FileStorage flaky = Mockito.mock(FileStorage.class);
        Mockito.doAnswer(i -> {
            String name = i.getArgument(0);
            if (name.equals("imp-fail.csv")) throw new IllegalStateException("falha " + name);
            if (name.equals("imp-missing.csv")) throw new FileStorage.NotFound(name);
            storage.delete(name);
            return null;
        }).when(flaky).delete(Mockito.anyString());
        var logs = capture();
        try {
            assertThat(job(transactions, flaky).runOnce()).isEqualTo(2);
        } finally {
            release(logs);
        }
        assertThat(rows(t, "imp-ok.csv") + rows(t, "imp-missing.csv")).isZero();
        assertThat(rows(t, "imp-fail.csv")).isEqualTo(1);
        assertThat(stored(t, "imp-fail.csv")).isTrue();
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("import file retention failed").contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("imp-") || e.getThrowableProxy() != null);
        assertThat(job(transactions, storage).runOnce()).isEqualTo(1);
        assertThat(rows(t, "imp-fail.csv")).isZero();
        assertThat(stored(t, "imp-fail.csv")).isFalse();
    }

    @Test
    @DisplayName("CA8: organização com erro não impede as outras e o log traz só o tipo do erro")
    void organizationFailureIsIsolated() {
        var a = tenant("imp-a.csv", "2026-05-01T00:00:00Z");
        var b = tenant("imp-b.csv", "2026-05-01T00:00:00Z");
        OrganizationTransactions flaky = Mockito.mock(OrganizationTransactions.class);
        Mockito.when(flaky.execute(Mockito.<Supplier<Object>>any())).thenAnswer(i -> {
            if (a.orgId().equals(OrganizationContext.organizationId())) throw new IllegalStateException("falha imp-a.csv");
            return transactions.execute(i.<Supplier<Object>>getArgument(0));
        });
        var logs = capture();
        try {
            job(flaky, storage).runOnce();
        } finally {
            release(logs);
        }
        assertThat(rows(a, "imp-a.csv")).isEqualTo(1);
        assertThat(rows(b, "imp-b.csv")).isZero();
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("import file retention failed").contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("imp-") || e.getThrowableProxy() != null);
    }

    @Test
    @DisplayName("CA10: a outra organização não lê nem apaga o registro")
    void isolatedByOrganization() throws Exception {
        var a = tenant("imp-iso.csv", "2026-05-01T00:00:00Z");
        var b = tenant();
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + b.orgId() + "', true)");
            var rs = sql.executeQuery("select count(*) from import_file where organization_id = '" + a.orgId() + "'");
            rs.next();
            assertThat(rs.getInt(1)).isZero();
            assertThat(sql.executeUpdate("delete from import_file where organization_id = '" + a.orgId() + "'")).isZero();
            assertThatThrownBy(() -> sql.executeUpdate("insert into import_file (id, organization_id, storage_name) values (gen_random_uuid(), '" + a.orgId() + "', 'x')"))
                    .hasMessageContaining("row-level security");
            app.rollback();
        }
        assertThat(rows(a, "imp-iso.csv")).isEqualTo(1);
    }
}
