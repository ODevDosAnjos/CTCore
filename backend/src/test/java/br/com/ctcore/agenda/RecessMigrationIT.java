package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 909 CA11: a V109 dá o aviso da véspera aos recessos futuros, não perde dado e aceita os dois avisos do dia (hora e véspera). */
class RecessMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @org.junit.jupiter.api.AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v108_check cascade");
    }

    @Test
    @DisplayName("CA11: recessos futuros ganham o aviso da véspera; passado e feriado ficam como estavam; o índice aceita MAIN e EVE")
    void v109() {
        jdbc.execute("drop schema if exists v108_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v108_check").createSchemas(true).locations("classpath:db/migration");
        config.target("108").load().migrate();
        UUID org = UUID.randomUUID(), unit = UUID.randomUUID(), account = UUID.randomUUID();
        UUID future = UUID.randomUUID(), past = UUID.randomUUID(), holiday = UUID.randomUUID(), soon = UUID.randomUUID();
        jdbc.update("insert into v108_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v108_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
        jdbc.update("insert into v108_check.account (id, email, status) values (?, ?, 'ACTIVE')", account, "m108-" + account + "@example.com");
        String insert = "insert into v108_check.no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, origin, created_by) "
                + "values (?, ?, ?, current_date + ?, current_date + ?, ?, ?, ?)";
        jdbc.update(insert, future, org, unit, 10, 12, "Recesso", "COORDINATOR", account);
        jdbc.update(insert, past, org, unit, -10, -8, "Passado", "UNIT", account);
        jdbc.update(insert, holiday, org, unit, 10, 10, "Feriado", "HOLIDAY", null);
        jdbc.update(insert, soon, org, unit, 0, 0, "Hoje", "UNIT", account);

        config.target("109").load().migrate();

        String eve = "select count(*) from v108_check.announcement where no_class_day_id = ? and no_class_day_phase = 'EVE'";
        assertThat(jdbc.queryForObject(eve, Integer.class, future)).isEqualTo(1);
        assertThat(jdbc.queryForObject(eve, Integer.class, past)).isZero();
        assertThat(jdbc.queryForObject(eve, Integer.class, holiday)).isZero();
        assertThat(jdbc.queryForObject(eve, Integer.class, soon)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from v108_check.no_class_day", Integer.class)).isEqualTo(4);
        assertThat(jdbc.queryForObject("select sent_at is null and scheduled_for > now() from v108_check.announcement where no_class_day_id = ?", Boolean.class, future)).isTrue();

        String main = "insert into v108_check.announcement (id, organization_id, unit_id, target_kind, type, title, body, scheduled_for, author_account_id, no_class_day_id) "
                + "values (?, ?, ?, 'UNIT', 'NO_CLASS_DAY', 'Recesso', 'x', now(), ?, ?)";
        jdbc.update(main, UUID.randomUUID(), org, unit, account, future);
        assertThatThrownBy(() -> jdbc.update(main, UUID.randomUUID(), org, unit, account, future)).isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }
}
