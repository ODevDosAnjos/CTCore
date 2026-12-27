package br.com.ctcore.db;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 112: o gerador da base de referência (infra/scripts/referencia.sql) roda em escala reduzida, duas vezes, para não envelhecer. */
class ReferenceDataIT extends PostgresIT {

    private final JdbcTemplate jdbc = adminJdbc();

    @BeforeEach
    @AfterEach
    void clean() {
        truncateAll();
        jdbc.execute("truncate table platform_staff");
    }

    @Test
    @DisplayName("CA1: organizações, unidades, alunos e meses de cobrança na escala pedida; rodar de novo não duplica")
    void generatesAndRepeats() throws IOException {
        String script = "set perf.orgs = '3'; set perf.units = '2'; set perf.students = '40'; set perf.months = '6';\n"
                + Files.readString(Path.of("..", "infra", "scripts", "referencia.sql"), StandardCharsets.UTF_8);
        jdbc.execute(script);
        int charges = count("select count(*) from charge");
        jdbc.execute(script);

        assertThat(count("select count(*) from organization")).isEqualTo(3);
        assertThat(count("select count(*) from unit where organization_id = md5('ctcore-perf-org-1')::uuid")).isEqualTo(2);
        assertThat(count("select count(*) from student where organization_id = md5('ctcore-perf-org-1')::uuid")).isEqualTo(40);
        assertThat(count("select count(distinct reference_month) from charge")).isEqualTo(6);
        assertThat(count("select count(*) from charge")).isEqualTo(charges).isEqualTo(50 * 6);
        assertThat(count("select count(*) from payment_proof where status = 'PENDING'")).isPositive();
    }

    private int count(String sql) {
        return jdbc.queryForObject(sql, Integer.class);
    }
}
