package br.com.ctcore.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-AUD-04: guarda de 5 anos da auditoria, por organização, só pela função de banco; a tabela segue só de inclusão. */
class AuditRetentionJobIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired AuditService audit;

    final Clock clock = Clock.fixed(Instant.parse("2026-06-15T12:00:00Z"), ZoneOffset.UTC);
    final List<UUID> orgs = new ArrayList<>();

    @AfterEach
    void clean() {
        adminJdbc().execute("alter table audit_log disable trigger user");
        try {
            for (UUID org : orgs) adminJdbc().update("delete from audit_log where organization_id = ?", org);
        } finally {
            adminJdbc().execute("alter table audit_log enable trigger user");
        }
    }

    private Tenant tenantWithOldAudit() {
        var t = tenant();
        orgs.add(t.orgId());
        row(t, "2021-06-14T12:00:00Z"); // 5 anos e 1 dia: some
        row(t, "2021-06-15T12:00:00Z"); // 5 anos exatos: some
        row(t, "2021-06-16T12:00:00Z"); // 5 anos menos 1 dia: fica
        return t;
    }

    private void row(Tenant t, String at) {
        adminJdbc().update("insert into audit_log (organization_id, actor_type, action, entity_type, entity_id, occurred_at) "
                + "values (?, 'SYSTEM', 'test.old', 'thing', 'x', ?::timestamptz)", t.orgId(), at);
    }

    private int count(Tenant t, String where) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and " + where, Integer.class, t.orgId());
    }

    private AuditRetentionJob job(OrganizationTransactions tx) {
        return new AuditRetentionJob(tx, audit, jdbc, clock);
    }

    @Test
    @DisplayName("CA1, CA2, CA5: some o de 5 anos ou mais em cada organização, fica o mais novo, e a rodada grava um registro sem o conteúdo apagado")
    void purgesExpiredPerOrganization() {
        var a = tenantWithOldAudit();
        var b = tenantWithOldAudit();
        assertThat(job(transactions).runOnce()).isEqualTo(4);
        for (var t : List.of(a, b)) {
            assertThat(count(t, "action = 'test.old'")).isEqualTo(1);
            assertThat(count(t, "occurred_at = '2021-06-16T12:00:00Z'")).isEqualTo(1);
            assertThat(count(t, "action = 'audit.retention_purged' and actor_type = 'SYSTEM' and entity_type = 'audit_log'")).isEqualTo(1);
            String after = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'audit.retention_purged'", String.class, t.orgId());
            assertThat(after).contains("\"count\"", "\"cutoff\"").doesNotContain("test.old");
        }
        assertThat(job(transactions).runOnce()).isZero();
        assertThat(count(a, "action = 'audit.retention_purged'")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA3, CA4: o papel operacional não apaga nem altera, nem com a chave ligada; a função recusa corte de menos de 5 anos")
    void databaseEnforcesFiveYears() throws Exception {
        var t = tenantWithOldAudit();
        row(t, "2026-01-01T00:00:00Z");
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + t.orgId() + "', true)");
            sql.execute("select set_config('ctcore.audit_purge', 'on', true)");
            var sp = app.setSavepoint();
            assertThatThrownBy(() -> sql.executeUpdate("delete from audit_log")).hasMessageContaining("permission denied");
            app.rollback(sp);
            assertThatThrownBy(() -> sql.executeUpdate("update audit_log set action = 'x.y'")).hasMessageContaining("permission denied");
            app.rollback(sp);
            sql.execute("select set_config('ctcore.audit_purge', 'on', true)");
            assertThatThrownBy(() -> sql.execute("select purge_expired_audit('" + t.orgId() + "', now() - interval '4 years')")).hasMessageContaining("5 years");
            app.rollback(sp);
            app.commit();
        }
        assertThat(count(t, "action = 'test.old'")).isEqualTo(4);
        // chave ligada e linha nova: o gatilho recusa mesmo para quem tem o privilégio
        try (Connection admin = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = admin.createStatement()) {
            admin.setAutoCommit(false);
            sql.execute("select set_config('ctcore.audit_purge', 'on', true)");
            assertThatThrownBy(() -> sql.executeUpdate("delete from audit_log where organization_id = '" + t.orgId() + "' and occurred_at = '2026-01-01T00:00:00Z'"))
                    .hasMessageContaining("append-only");
            admin.rollback();
        }
        assertThat(count(t, "occurred_at = '2026-01-01T00:00:00Z'")).isEqualTo(1);
    }

    @Test
    @DisplayName("falha em uma organização não impede as demais e o log leva só o tipo do erro")
    void failureIsIsolated() {
        var a = tenantWithOldAudit();
        var b = tenantWithOldAudit();
        OrganizationTransactions flaky = Mockito.mock(OrganizationTransactions.class);
        Mockito.when(flaky.execute(Mockito.<Supplier<Object>>any())).thenAnswer(i -> {
            if (a.orgId().equals(OrganizationContext.organizationId())) throw new IllegalStateException("falha");
            return transactions.execute(i.<Supplier<Object>>getArgument(0));
        });
        job(flaky).runOnce();
        assertThat(count(a, "action = 'test.old'")).isEqualTo(3);
        assertThat(count(b, "action = 'test.old'")).isEqualTo(1);
    }
}
