package br.com.ctcore.platform;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1191 (CA7): a V146 preenche só o último acesso que dá para provar e fecha os alertas já decididos, mesmo com dono sem BYPASSRLS, e devolve a RLS forçada. */
class PlatformPanelMigrationIT extends PostgresIT {
    static final String LOGIN = "2026-12-10T12:00:00Z";
    static final String USED = "2026-12-12T12:00:00Z";
    static final String OLD = "2026-12-01T12:00:00Z";

    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v146_check cascade");
        jdbc.execute("drop role if exists v146_owner");
    }

    private UUID account(String lastLogin) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v146_check.account (id, email, status, last_access_at) values (?, ?, 'ACTIVE', ?::timestamptz)", id, id + "@exemplo.test", lastLogin);
        return id;
    }

    private UUID link(UUID account, String status, String startsOn, String lastAccess) {
        UUID id = UUID.randomUUID(), org = UUID.randomUUID();
        jdbc.update("insert into v146_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v146_check.account_link (id, account_id, organization_id, role, status, starts_on, last_access_at) values (?, ?, ?, 'COORDINATOR', ?, ?::date, ?::timestamptz)",
                id, account, org, status, startsOn, lastAccess);
        return id;
    }

    private void session(UUID account, UUID link, String used) {
        jdbc.update("insert into v146_check.account_session (account_id, token_hash, active_link_id, last_used_at, expires_at) values (?, ?, ?, ?::timestamptz, now())",
                account, UUID.randomUUID().toString(), link, used);
    }

    private Instant at(UUID link) {
        var t = jdbc.queryForObject("select last_access_at from v146_check.account_link where id = ?", java.sql.Timestamp.class, link);
        return t == null ? null : t.toInstant();
    }

    /** Insere sem conferir chave estrangeira: a migração só olha as colunas preenchidas. */
    private void raw(String sql, Object... args) {
        jdbc.execute((Connection c) -> {
            try (var s = c.createStatement(); var p = c.prepareStatement(sql)) {
                s.execute("set session_replication_role = replica");
                for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
                p.executeUpdate();
                s.execute("set session_replication_role = origin");
            }
            return null;
        });
    }

    /** Tentativa com um alerta aberto e um caso por situação dada; {@code recorded}: o pagamento chegou a ser gravado. */
    private UUID alert(String kind, boolean recorded, String... cases) {
        UUID attempt = UUID.randomUUID(), org = UUID.randomUUID(), unit = UUID.randomUUID();
        String payment = "pay-" + attempt;
        raw("insert into v146_check.payment_alert (id, organization_id, unit_id, attempt_id, kind, detail) values (?, ?, ?, ?, ?, 'x')", UUID.randomUUID(), org, unit, attempt, kind);
        for (String status : cases) {
            raw("insert into v146_check.payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id, status, kind) "
                    + "values (?, ?, ?, ?, ?, 100, 'PIX', ?, ?, 'UNMATCHED')", UUID.randomUUID(), org, UUID.randomUUID(), attempt, unit, payment, status);
        }
        if (recorded) {
            raw("insert into v146_check.provider_payment (provider_payment_id, reference, organization_id, unit_id, method, status, amount_cents) values (?, ?, ?, ?, 'PIX', 'APPROVED', 100)",
                    payment, attempt, org, unit);
        }
        return attempt;
    }

    private boolean open(UUID attempt) {
        return jdbc.queryForObject("select resolved_at is null from v146_check.payment_alert where attempt_id = ?", Boolean.class, attempt);
    }

    @Test
    @DisplayName("CA7: preenche pela sessão do vínculo ou pelo login de quem só tem um vínculo; o que não dá para provar fica vazio; data maior não recua")
    void backfillsOnlyWhatIsTrue() throws Exception {
        jdbc.execute("drop schema if exists v146_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v146_check").createSchemas(true).locations("classpath:db/migration");
        config.target("143").load().migrate();
        // As funções das vagas (V93) fixam search_path = public; aqui elas têm de olhar o schema à parte.
        jdbc.execute("alter function v146_check.admin_seat_count(uuid) set search_path = v146_check, pg_temp");
        jdbc.execute("alter function v146_check.admin_seat_log_record() set search_path = v146_check, pg_temp");

        UUID single = link(account(LOGIN), "ACTIVE", "2026-10-01", null);
        UUID startedAfter = link(account(LOGIN), "ACTIVE", "2026-12-11", null);
        UUID never = link(account(null), "ACTIVE", null, null);
        UUID pending = link(account(LOGIN), "PENDING", null, null);
        UUID usedAccount = account(LOGIN), used = link(usedAccount, "ACTIVE", null, null);
        session(usedAccount, used, USED);
        UUID movedAccount = account(LOGIN), ended = link(movedAccount, "ENDED", null, null), moved = link(movedAccount, "ACTIVE", null, null);
        UUID twoAccount = account(LOGIN), first = link(twoAccount, "ACTIVE", null, null), second = link(twoAccount, "ACTIVE", null, OLD);
        session(twoAccount, second, USED);
        UUID newer = link(account(LOGIN), "ACTIVE", null, USED);

        UUID decided = alert("WEBHOOK_FAILURE", false, "REFUNDED", "CREDITED");
        UUID waiting = alert("DIVERGENCE", false, "REFUNDED", "OPEN");
        UUID recorded = alert("DIVERGENCE", true, "SETTLED");
        UUID noCase = alert("WEBHOOK_FAILURE", false);
        UUID dispute = alert("DISPUTE", false, "REFUNDED");

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v146_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v146_check owner to v146_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v146_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v146_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v146_check'::regnamespace loop
                        execute format('alter routine %s owner to v146_owner', r.name);
                    end loop;
                end $$""");
        try (Connection owner = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = owner.createStatement()) {
            sql.execute("set role v146_owner");
            var seen = sql.executeQuery("select count(*) from v146_check.account_link");
            seen.next();
            assertThat(seen.getLong(1)).isZero(); // com "force", nem o dono vê os vínculos: a correção precisa da liberação
        }
        config.initSql(SIDE_SCHEMA + "; set role v146_owner").target("146").load().migrate();

        assertThat(at(single)).as("único vínculo: o login só pode ter sido nele").isEqualTo(Instant.parse(LOGIN));
        assertThat(at(used)).as("sessão mais nova que o login").isEqualTo(Instant.parse(USED));
        assertThat(at(second)).as("dois vínculos: a sessão diz qual").isEqualTo(Instant.parse(USED));
        assertThat(at(newer)).as("não recua").isEqualTo(Instant.parse(USED));
        for (UUID unknown : List.of(startedAfter, never, pending, ended, moved, first)) assertThat(at(unknown)).isNull();

        assertThat(open(decided)).isFalse();
        for (UUID kept : List.of(waiting, recorded, noCase, dispute)) assertThat(open(kept)).isTrue();

        for (String table : List.of("account_link", "payment_alert", "payment_duplicate", "provider_payment")) {
            assertThat(jdbc.queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = ('v146_check.' || ?)::regclass", Boolean.class, table)).as(table).isTrue();
        }
    }
}
