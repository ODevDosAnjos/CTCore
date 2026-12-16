package br.com.ctcore.platform;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.monitoring.OperationalMetrics;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Apoio da issue 135: dados de várias organizações gravados pelo administrador do banco (sem FK onde o teste não precisa dela) e a leitura pelo papel do servidor. */
abstract class PlatformBase extends PostgresIT {
    /** 2026-12-16, meio-dia em Brasília. */
    static final String NOW = "2026-12-16T15:00:00Z";

    @Autowired JdbcClient jdbc;
    @Autowired PlatformStaff staff;
    @Autowired OperationalMetrics metrics;
    final JdbcTemplate admin = adminJdbc();
    UUID owner;

    @BeforeEach
    void platformSetup() {
        clean();
        owner = UUID.randomUUID();
        admin.update("insert into account (id, email, name, status) values (?, 'dono@ctcore.test', 'Dono', 'ACTIVE')", owner);
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", owner);
    }

    @AfterEach
    void clean() {
        truncateCascade(admin, "organization", "account", "funnel_event", "admin_seat_log", "subscription_refund", "email_message");
    }

    PlatformOverview.View read(String instant) {
        return new PlatformOverview(jdbc, Clock.fixed(Instant.parse(instant), ZoneOffset.UTC), staff, metrics).read(principal(owner));
    }

    PlatformOverview.View read() {
        return read(NOW);
    }

    static AccountPrincipal principal(UUID account) {
        return new AccountPrincipal(account, UUID.randomUUID(), null, null, null, Set.of());
    }

    UUID org(String name, String joinedAt) {
        UUID id = UUID.randomUUID();
        admin.update("insert into organization (id, name, joined_at) values (?, ?, ?::timestamptz)", id, name, joinedAt);
        return id;
    }

    void subscription(UUID org, String status, String canceledAt) {
        admin.update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at, canceled_at) "
                + "values (?, ?, date '2026-12-01', date '2027-01-01', 1, now(), ?::timestamptz)", org, status, canceledAt);
    }

    void invoice(UUID org, String due, long cents, String status, String paidAt) {
        admin.update("insert into subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, total_cents, status, paid_at) "
                + "values (?, ?::date, ?::date + 28, ?::date, ?, 0, 0, 0, ?, ?, ?::timestamptz)", org, due, due, due, cents, cents, status, paidAt);
    }

    /** Insere sem conferir chave estrangeira (a função só olha as colunas que o teste preenche). */
    void raw(String sql, Object... args) {
        admin.execute((java.sql.Connection c) -> {
            try (var s = c.createStatement()) {
                s.execute("set session_replication_role = replica");
            }
            try (var p = c.prepareStatement(sql)) {
                for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
                p.executeUpdate();
            } finally {
                try (var s = c.createStatement()) {
                    s.execute("set session_replication_role = origin");
                }
            }
            return null;
        });
    }
}
