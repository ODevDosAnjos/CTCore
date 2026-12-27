package br.com.ctcore.subscription;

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

/** Issue 1190 (CA17): a V137 acerta o registro de vagas de quem já tinha unidade desativada, mesmo com dono sem BYPASSRLS, e devolve a RLS forçada. */
class AdminSeatActiveUnitMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v137_check cascade");
        jdbc.execute("drop role if exists v137_owner");
    }

    private UUID unit(UUID org, boolean active) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v137_check.unit (id, organization_id, name, short_name, active) values (?, ?, 'Unidade', ?, ?)", id, org, "u-" + id, active);
        return id;
    }

    /** Academia com um Administrador nas unidades dadas (verdadeiro: ativa). */
    private UUID organization(boolean... units) {
        UUID org = UUID.randomUUID(), account = UUID.randomUUID(), link = UUID.randomUUID();
        jdbc.update("insert into v137_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v137_check.account (id, email, status) values (?, ?, 'ACTIVE')", account, account + "@exemplo.test");
        jdbc.update("insert into v137_check.account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', 'ACTIVE')", link, account, org);
        for (boolean active : units) {
            jdbc.update("insert into v137_check.account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, org, unit(org, active));
        }
        return org;
    }

    private List<Integer> log(UUID org) {
        return jdbc.queryForList("select seats from v137_check.admin_seat_log where organization_id = ? order by id", Integer.class, org);
    }

    @Test
    @DisplayName("CA17: a organização com unidade desativada ganha o total certo; a que não tem, ou cuja unidade desativada não tinha Administrador, não ganha linha")
    void correctsTheLog() throws Exception {
        jdbc.execute("drop schema if exists v137_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v137_check").createSchemas(true).locations("classpath:db/migration");
        config.target("136").load().migrate();
        // As funções da V93 fixam search_path = public; aqui elas têm de olhar o schema à parte.
        jdbc.execute("alter function v137_check.admin_seat_count(uuid) set search_path = v137_check, pg_temp");
        jdbc.execute("alter function v137_check.admin_seat_log_record() set search_path = v137_check, pg_temp");
        UUID one = organization(true, false);
        UUID all = organization(false);
        UUID regular = organization(true, true);
        UUID empty = organization(true);
        unit(empty, false);
        assertThat(log(one)).containsExactly(1, 2);
        assertThat(log(all)).containsExactly(1);

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v137_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v137_check owner to v137_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v137_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v137_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v137_check'::regnamespace loop
                        execute format('alter routine %s owner to v137_owner', r.name);
                    end loop;
                end $$""");
        try (Connection owner = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = owner.createStatement()) {
            sql.execute("set role v137_owner");
            var seen = sql.executeQuery("select count(*) from v137_check.admin_seat");
            seen.next();
            assertThat(seen.getLong(1)).isZero(); // com "force", nem o dono vê as vagas: a correção precisa da liberação
        }
        config.initSql(SIDE_SCHEMA + "; set role v137_owner").target("137").load().migrate();

        assertThat(log(one)).containsExactly(1, 2, 1);
        assertThat(log(all)).containsExactly(1, 0);
        assertThat(log(regular)).containsExactly(1, 2);
        assertThat(log(empty)).containsExactly(1);
        for (String table : List.of("unit", "account_link", "account_link_unit")) {
            assertThat(jdbc.queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = ('v137_check.' || ?)::regclass", Boolean.class, table)).as(table).isTrue();
        }
    }
}
