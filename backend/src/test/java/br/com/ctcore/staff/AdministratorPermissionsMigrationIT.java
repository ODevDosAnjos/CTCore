package br.com.ctcore.staff;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1287: a V157 libera as três a quem já é Administrador ativo, mesmo com dono das tabelas sem BYPASSRLS, e a ninguém mais. */
class AdministratorPermissionsMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v157_check cascade");
        jdbc.execute("drop role if exists v157_owner");
    }

    private UUID link(UUID org, String role, String status) {
        UUID account = UUID.randomUUID(), id = UUID.randomUUID();
        jdbc.update("insert into v157_check.account (id, email, name, status) values (?, ?, 'Pessoa Fictícia', 'ACTIVE')", account, "p-" + account + "@synthetic.example");
        jdbc.update("insert into v157_check.account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", id, account, org, role, status);
        return id;
    }

    private List<Boolean> keys(UUID link) {
        return jdbc.queryForObject("select can_refund, can_cancel_charge, can_see_revenue from v157_check.account_link where id = ?",
                (rs, n) -> List.of(rs.getBoolean(1), rs.getBoolean(2), rs.getBoolean(3)), link);
    }

    @Test
    @DisplayName("Ativo fica com as três; pendente, encerrado, Professor e Aluno não; a RLS forçada volta")
    void migrates() {
        jdbc.execute("drop schema if exists v157_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v157_check").createSchemas(true).locations("classpath:db/migration");
        config.target("154").load().migrate();
        UUID org = UUID.randomUUID();
        jdbc.update("insert into v157_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        UUID active = link(org, "ADMINISTRATOR", "ACTIVE");
        UUID pending = link(org, "ADMINISTRATOR", "PENDING");
        UUID ended = link(org, "ADMINISTRATOR", "ENDED");
        UUID teacher = link(org, "TEACHER", "ACTIVE");
        UUID student = link(org, "STUDENT", "ACTIVE");

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v157_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v157_check owner to v157_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v157_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v157_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v157_check'::regnamespace loop
                        execute format('alter routine %s owner to v157_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v157_owner").target("157").load().migrate();

        assertThat(keys(active)).containsExactly(true, true, true);
        for (UUID other : new UUID[] {pending, ended, teacher, student}) assertThat(keys(other)).containsExactly(false, false, false);
        assertThat(jdbc.queryForObject("select relforcerowsecurity from pg_class where oid = 'v157_check.account_link'::regclass", Boolean.class)).isTrue();
    }
}
