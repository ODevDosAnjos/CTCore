package br.com.ctcore.db;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** RN-COB-05 (#1269): a V161 dá período às mensalidades que já existem, sem cruzar, e data a próxima de quem já está matriculado. */
class PeriodBackfillMigrationIT extends PostgresIT {
    private final JdbcTemplate jdbc = adminJdbc();

    @Test
    @DisplayName("D6: o aluno segue com o dia da academia; cada mensalidade cobre um mês, cortado no vencimento seguinte; a próxima é a do mês ainda não cobrado")
    void backfill() {
        jdbc.execute("drop schema if exists v161_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v161_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("159").load().migrate();
        UUID org = UUID.randomUUID(), unit = UUID.randomUUID(), student = UUID.randomUUID(), enrollment = UUID.randomUUID(), row = UUID.randomUUID();
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                // Só para montar o cenário: sem as chaves estrangeiras de aluno, turma e plano, que não importam aqui.
                st.execute("set session_replication_role = replica");
                st.execute("insert into v161_check.organization (id, name) values ('" + org + "', 'Academia Fictícia')");
                st.execute("insert into v161_check.unit (id, organization_id, name, short_name) values ('" + unit + "', '" + org + "', 'Unidade', 'u-" + unit + "')");
                st.execute("insert into v161_check.unit_settings (organization_id, unit_id, due_day) values ('" + org + "', '" + unit + "', 15)");
                st.execute("insert into v161_check.enrollment (id, organization_id, student_id, enrolled_at) values ('" + enrollment + "', '" + org + "', '" + student
                        + "', now())");
                st.execute("insert into v161_check.enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, "
                        + "status, started_at) values ('" + row + "', '" + org + "', '" + enrollment + "', '" + student + "', '" + unit
                        + "', gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'ACTIVE', now())");
                // 2100: longe de "hoje", para o mês já cobrado mandar na data da próxima. A segunda venceu cinco dias antes do dia da primeira.
                for (String[] charge : new String[][] {{"2100-01-01", "2100-01-10", "PAID"}, {"2100-02-01", "2100-02-05", "OPEN"}, {"2100-03-01", "2100-03-05", "CANCELED"}}) {
                    st.execute("insert into v161_check.charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, reference_month, due_on, amount_cents, status) "
                            + "values (gen_random_uuid(), '" + org + "', '" + unit + "', '" + student + "', 'MONTHLY', '" + row + "', date '" + charge[0] + "', date '"
                            + charge[1] + "', 15000, '" + charge[2] + "')");
                }
                st.execute("set session_replication_role = origin");
            }
            return null;
        });

        config.target("161").load().migrate();

        assertThat(jdbc.queryForObject("select due_day from v161_check.enrollment where id = ?", Integer.class, enrollment)).isEqualTo(15);
        assertThat(jdbc.queryForObject("select next_period_start || ' ' || next_due_on from v161_check.enrollment_modality where id = ?", String.class, row))
                .isEqualTo("2100-04-15 2100-04-15");
        assertThat(jdbc.queryForList("select due_on || ' ' || period_start || ' ' || period_end || ' ' || full_months || ' ' || prorated_days from v161_check.charge order by due_on",
                String.class)).containsExactly("2100-01-10 2100-01-10 2100-02-05 1 0", "2100-02-05 2100-02-05 2100-03-05 1 0", "2100-03-05 2100-03-05 2100-04-05 1 0");
        jdbc.execute("drop schema v161_check cascade");
    }
}
