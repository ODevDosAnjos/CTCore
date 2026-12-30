package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1286: the V158 takes the open Professor sessions out of management even with an owner without BYPASSRLS, and leaves RLS forced. */
class LoginCodeMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v158_check cascade");
        jdbc.execute("drop role if exists v158_owner");
    }

    private UUID session(UUID organization, String role) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID();
        jdbc.update("insert into v158_check.account (id, email, status) values (?, ?, 'ACTIVE')", account, account + "@exemplo.test");
        jdbc.update("insert into v158_check.account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, 'ACTIVE')", link, account, organization, role);
        jdbc.update("insert into v158_check.account_session (account_id, token_hash, active_link_id, expires_at, area) values (?, ?, ?, now(), ?)",
                account, UUID.randomUUID().toString(), link, role.equals("STUDENT") ? "PORTAL" : "MANAGEMENT");
        return account;
    }

    private String area(UUID account) {
        return jdbc.queryForObject("select area from v158_check.account_session where account_id = ?", String.class, account);
    }

    @Test
    @DisplayName("RN-ACE-23: a área do Professor deixa de ser de gestão nas sessões abertas, e a RLS volta forçada")
    void teacherSessionsLeaveManagement() throws Exception {
        jdbc.execute("drop schema if exists v158_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v158_check").createSchemas(true).locations("classpath:db/migration");
        config.target("155").load().migrate();
        // As funções das vagas (V93) fixam search_path = public; aqui elas têm de olhar o schema à parte.
        jdbc.execute("alter function v158_check.admin_seat_count(uuid) set search_path = v158_check, pg_temp");
        jdbc.execute("alter function v158_check.admin_seat_log_record() set search_path = v158_check, pg_temp");

        UUID organization = UUID.randomUUID();
        jdbc.update("insert into v158_check.organization (id, name) values (?, 'Academia Fictícia')", organization);
        UUID teacher = session(organization, "TEACHER");
        UUID administrator = session(organization, "ADMINISTRATOR");
        UUID student = session(organization, "STUDENT");

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v158_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v158_check owner to v158_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v158_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v158_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v158_check'::regnamespace loop
                        execute format('alter routine %s owner to v158_owner', r.name);
                    end loop;
                end $$""");
        try (Connection owner = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = owner.createStatement()) {
            sql.execute("set role v158_owner");
            var seen = sql.executeQuery("select count(*) from v158_check.account_link");
            seen.next();
            assertThat(seen.getLong(1)).isZero(); // com "force", nem o dono vê os vínculos: a correção precisa da liberação
        }
        config.initSql(SIDE_SCHEMA + "; set role v158_owner").target("158").load().migrate();

        assertThat(area(teacher)).isEqualTo("PORTAL");
        assertThat(area(administrator)).isEqualTo("MANAGEMENT");
        assertThat(area(student)).isEqualTo("PORTAL");
        for (String table : List.of("account_link", "account_login_code")) {
            assertThat(jdbc.queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = ('v158_check.' || ?)::regclass", Boolean.class, table))
                    .as(table).isTrue();
        }
    }
}
