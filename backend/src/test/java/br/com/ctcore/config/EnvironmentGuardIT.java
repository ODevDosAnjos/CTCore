package br.com.ctcore.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.CtcoreApplication;
import br.com.ctcore.db.PostgresIT;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Issue 1195: the check that {@code main} installs, against a real database. */
class EnvironmentGuardIT extends PostgresIT {

    @Test
    @DisplayName("CA14: só o papel sem superusuário e sem BYPASSRLS passa")
    void readsTheRole() throws Exception {
        adminJdbc().execute("create role guard_it_bypass login password 'synthetic_bypass' nosuperuser bypassrls");
        assertThat(EnvironmentGuard.ignoresRls(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime")).isFalse();
        assertThat(EnvironmentGuard.ignoresRls(POSTGRES.getJdbcUrl(), "guard_it_bypass", "synthetic_bypass")).isTrue();
        assertThat(EnvironmentGuard.ignoresRls(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())).isTrue();
    }

    @Test
    @DisplayName("CA12: a aplicação que o main monta recusa antes de migrar")
    void refusesBeforeMigrating() {
        adminJdbc().execute("create database guard_it");
        String url = POSTGRES.getJdbcUrl().replaceFirst("/[^/?]+(\\?|$)", "/guard_it$1");
        assertThatThrownBy(() -> CtcoreApplication.application().run("--server.port=0", "--management.server.port=0", "--spring.datasource.url=" + url,
                "--spring.datasource.username=ctcore_app", "--spring.datasource.password=synthetic_runtime",
                "--spring.flyway.user=" + POSTGRES.getUsername(), "--spring.flyway.password=" + POSTGRES.getPassword()))
                .isInstanceOf(IllegalStateException.class).hasMessageContainingAll("DB_HOST", "APP_BASE_URL", "STORAGE_ENDPOINT");
        Integer tables = new JdbcTemplate(new DriverManagerDataSource(url, POSTGRES.getUsername(), POSTGRES.getPassword()))
                .queryForObject("select count(*) from pg_tables where schemaname = 'public'", Integer.class);
        assertThat(tables).isZero();
    }
}
