package br.com.ctcore.db;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.TreeSet;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.utility.MountableFile;

/**
 * Issue 1195: infra/scripts/prepare-runtime-db.sql, run by psql as the script does. Each case has its own database and its own role: a role is
 * shared by the whole server, and preparing ctcore_app here would change the password the other tests use.
 */
class RuntimeRoleIT extends PostgresIT {
    private static final String SCRIPT = "/tmp/prepare-runtime-db.sql";

    private static String url(String db) {
        return POSTGRES.getJdbcUrl().replaceFirst("/[^/?]+(\\?|$)", "/" + db + "$1");
    }

    private static JdbcTemplate newDb(String db) {
        adminJdbc().execute("create database " + db);
        return new JdbcTemplate(new DriverManagerDataSource(url(db), POSTGRES.getUsername(), POSTGRES.getPassword()));
    }

    private static void migrate(String db) {
        Flyway.configure().dataSource(url(db), POSTGRES.getUsername(), POSTGRES.getPassword()).locations("classpath:db/migration").load().migrate();
    }

    private static ExecResult prepare(String db, String role, String password) throws Exception {
        POSTGRES.copyFileToContainer(MountableFile.forHostPath("../infra/scripts/prepare-runtime-db.sql"), SCRIPT);
        return POSTGRES.execInContainer("psql", "-X", "-q", "-U", POSTGRES.getUsername(), "-d", db, "-v", "ON_ERROR_STOP=1",
                "-v", "runtime_user=" + role, "-v", "runtime_password=" + password, "-f", SCRIPT);
    }

    private static void prepared(String db, String role, String password) throws Exception {
        ExecResult result = prepare(db, role, password);
        assertThat(result.getExitCode()).as(result.getStderr()).isZero();
    }

    /** The permissions of the database plus the attributes and memberships of the role. */
    private static TreeSet<String> state(JdbcTemplate jdbc, String role) {
        TreeSet<String> all = Privileges.snapshot(jdbc);
        all.addAll(jdbc.queryForList("select 'role ' || concat_ws(' ', rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls) "
                + "from pg_roles where rolname = ?", String.class, role));
        all.addAll(jdbc.queryForList("select 'member of ' || pg_get_userbyid(roleid) from pg_auth_members where pg_get_userbyid(member) = ?", String.class, role));
        return all;
    }

    @Test
    @DisplayName("CA9: preparar de novo o banco migrado não muda permissão nenhuma, nem a de uma migração futura; só a senha muda")
    void runningAgainChangesNothing() throws Exception {
        String db = "prepare_it", role = "prepare_it_app";
        JdbcTemplate jdbc = newDb(db);
        prepared(db, role, "synthetic_first");
        migrate(db);
        // o que uma migração nova faria: tabela só de inserção, com uma coluna que pode mudar
        jdbc.execute("create table future_table (id int, status text)");
        jdbc.execute("revoke update, delete on future_table from " + role);
        jdbc.execute("grant update (status) on future_table to " + role);
        TreeSet<String> before = state(jdbc, role);
        assertThat(before).contains("relation modality: " + role + " INSERT", "column payment.status: " + role + " UPDATE",
                        "column future_table.status: " + role + " UPDATE", "role " + role + " f f f f t f f")
                .doesNotContain("relation modality: " + role + " UPDATE", "relation payable: " + role + " DELETE", "relation future_table: " + role + " DELETE");

        prepared(db, role, "synthetic_second");
        prepared(db, role, "synthetic_second");

        assertThat(state(jdbc, role)).isEqualTo(before);
        try (Connection c = DriverManager.getConnection(url(db), role, "synthetic_second")) {
            assertThat(c.isValid(5)).isTrue();
        }
    }

    @Test
    @DisplayName("CA10: banco migrado sem o papel é recusado com o motivo, e o papel não é criado")
    void refusesDatabaseMigratedWithoutTheRole() throws Exception {
        String db = "prepare_it_late", role = "prepare_it_late_app";
        JdbcTemplate jdbc = newDb(db);
        migrate(db);
        TreeSet<String> before = state(jdbc, role);

        ExecResult result = prepare(db, role, "synthetic_first");

        assertThat(result.getExitCode()).isNotZero();
        assertThat(result.getStderr()).contains("antes da primeira migração");
        assertThat(state(jdbc, role)).isEqualTo(before);
        assertThat(jdbc.queryForObject("select count(*) from pg_roles where rolname = ?", Integer.class, role)).isZero();
    }
}
