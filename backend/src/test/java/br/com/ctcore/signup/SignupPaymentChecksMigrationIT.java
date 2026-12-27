package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1175 (CA7): a V135 ativa a conta sem senha de quem pagou o cadastro e ficou sem entrar, mesmo com dono sem BYPASSRLS, e dá ao papel da API só o que ela usa. */
class SignupPaymentChecksMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v135_check cascade");
        jdbc.execute("drop role if exists v135_owner");
    }

    /** Conta com um vínculo por situação dada, cada um numa academia. */
    private UUID account(String status, String hash, String... links) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v135_check.account (id, email, status, password_hash) values (?, ?, ?, ?)", id, id + "@exemplo.test", status, hash);
        for (String link : links) {
            UUID org = UUID.randomUUID();
            jdbc.update("insert into v135_check.organization (id, name) values (?, 'Academia Fictícia')", org);
            jdbc.update("insert into v135_check.account_link (account_id, organization_id, role, status) values (?, ?, 'COORDINATOR', ?)", id, org, link);
        }
        return id;
    }

    private String state(UUID account) {
        return jdbc.queryForObject("select concat_ws('|', status, password_hash) from v135_check.account where id = ?", String.class, account);
    }

    @Test
    @DisplayName("CA7: convidada sem senha e com vínculo ativo vira ativa; com vínculo pendente, encerrado ou nenhum, desativada e com senha não mudam")
    void activatesWhoPaid() throws Exception {
        jdbc.execute("drop schema if exists v135_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v135_check").createSchemas(true).locations("classpath:db/migration");
        config.target("133").load().migrate();
        UUID stuck = account("INVITED", null, "ACTIVE");
        UUID stuckWithInvite = account("INVITED", null, "PENDING", "ACTIVE");
        UUID pending = account("INVITED", null, "PENDING");
        UUID ended = account("INVITED", null, "ENDED");
        UUID alone = account("INVITED", null);
        UUID deactivated = account("DEACTIVATED", null, "ACTIVE");
        UUID regular = account("ACTIVE", "hash-antigo", "ACTIVE");

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v135_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v135_check owner to v135_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v135_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v135_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v135_check'::regnamespace loop
                        execute format('alter routine %s owner to v135_owner', r.name);
                    end loop;
                end $$""");
        try (Connection owner = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = owner.createStatement()) {
            sql.execute("set role v135_owner");
            var seen = sql.executeQuery("select count(*) from v135_check.account_link");
            seen.next();
            assertThat(seen.getLong(1)).isZero(); // com "force", nem o dono vê os vínculos: a correção precisa da liberação
        }
        config.initSql(SIDE_SCHEMA + "; set role v135_owner").target("135").load().migrate();

        assertThat(state(stuck)).isEqualTo("ACTIVE");
        assertThat(state(stuckWithInvite)).isEqualTo("ACTIVE");
        assertThat(state(pending)).isEqualTo("INVITED");
        assertThat(state(ended)).isEqualTo("INVITED");
        assertThat(state(alone)).isEqualTo("INVITED");
        assertThat(state(deactivated)).isEqualTo("DEACTIVATED");
        assertThat(state(regular)).isEqualTo("ACTIVE|hash-antigo");
        assertThat(jdbc.queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = 'v135_check.account_link'::regclass", Boolean.class)).isTrue();
    }

    private boolean update(String column) {
        return jdbc.queryForObject("select has_column_privilege('ctcore_app', 'public.signup', ?, 'update')", Boolean.class, column);
    }

    private boolean execute(String role) {
        return jdbc.queryForObject("select has_function_privilege(?, 'public.coupon_use_refusal(uuid, text)', 'execute')", Boolean.class, role);
    }

    @Test
    @DisplayName("CA7: o papel da API confere o cupom e grava só a confirmação do documento e o motivo mostrado; a função não é pública")
    void grants() {
        jdbc.execute("create role v135_owner nosuperuser nobypassrls"); // só o que é público
        assertThat(execute("ctcore_app")).isTrue();
        assertThat(execute("v135_owner")).isFalse();
        assertThat(update("duplicate_confirmed")).isTrue();
        assertThat(update("coupon_refused")).isTrue();
        for (String column : new String[] {"holder_document", "email", "coupon_id", "expires_at"}) assertThat(update(column)).as(column).isFalse();
    }
}
