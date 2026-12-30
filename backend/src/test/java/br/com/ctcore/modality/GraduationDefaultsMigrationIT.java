package br.com.ctcore.modality;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1318: a V164 só completa o padrão que falta, não mexe no que o painel editou nem nas cópias e graduações das academias. */
class GraduationDefaultsMigrationIT extends PostgresIT {
    private static final String BJJ = "(select id from v164_check.modality where name = 'Jiu-Jitsu')";
    private final JdbcTemplate jdbc = adminJdbc();

    private FluentConfiguration flyway() {
        return Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v164_check").createSchemas(true).locations("classpath:db/migration");
    }

    @BeforeEach
    void previousVersion() {
        jdbc.execute("drop schema if exists v164_check cascade");
        flyway().target("160").load().migrate();
    }

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v164_check cascade");
    }

    private void migrate() {
        flyway().load().migrate();
    }

    private List<String> names(String modality) {
        return jdbc.queryForList("select d.name from v164_check.modality_default_level d join v164_check.modality m on m.id = d.modality_id "
                + "where m.name = ? order by d.position", String.class, modality);
    }

    private List<String> jiuJitsu() {
        return jdbc.queryForList("select concat_ws('|', position, name, color, secondary_color, max_degree, min_age, max_age, kids) "
                + "from v164_check.modality_default_level where modality_id = " + BJJ + " order by position", String.class);
    }

    @Test
    @DisplayName("RN-GRA-01: padrão criado pelo painel não muda; as modalidades sem padrão recebem o seu e o Jiu-Jitsu ganha o topo novo")
    void keepsThePanelDefault() {
        jdbc.update("insert into v164_check.modality_default_level (modality_id, position, name, color, max_degree, kids) "
                + "select id, 0, 'Faixa do Painel', '#112233', 0, false from v164_check.modality where name = 'Judô'");
        migrate();
        assertThat(names("Judô")).containsExactly("Faixa do Painel");
        assertThat(names("Karatê")).hasSize(8).startsWith("Branca").endsWith("Preta");
        assertThat(names("Boxe")).isEmpty();
        assertThat(names("Jiu-Jitsu")).hasSize(20).doesNotContain("Coral").endsWith("Preta", "Vermelha e preta", "Vermelha e branca", "Vermelha");
    }

    @ParameterizedTest
    @ValueSource(strings = {"set min_age = 32 where name = 'Coral'", "set min_age = 42 where name = 'Vermelha'"})
    @DisplayName("RN-GRA-01: topo do Jiu-Jitsu editado pelo painel fica como está")
    void keepsTheEditedTop(String edit) {
        jdbc.update("update v164_check.modality_default_level " + edit + " and modality_id = " + BJJ);
        List<String> before = jiuJitsu();
        migrate();
        assertThat(jiuJitsu()).containsExactlyElementsOf(before);
    }

    @Test
    @DisplayName("RN-GRA-01: nível acrescentado depois da Vermelha continua no fim, sem buraco nas posições")
    void keepsTheExtraLevelAtTheEnd() {
        jdbc.update("insert into v164_check.modality_default_level (modality_id, position, name, color, max_degree, kids) values (" + BJJ
                + ", 19, 'Grande Mestre', '#112233', 0, false)");
        migrate();
        assertThat(names("Jiu-Jitsu")).endsWith("Vermelha e preta", "Vermelha e branca", "Vermelha", "Grande Mestre");
        assertThat(jdbc.queryForList("select position from v164_check.modality_default_level where modality_id = " + BJJ + " order by position", Integer.class))
                .containsExactlyElementsOf(IntStream.range(0, 21).boxed().toList());
    }

    @Test
    @DisplayName("RN-GRA-01, RN-GRA-12: a cópia da academia e a graduação registrada em \"Coral\" ficam intactas")
    void keepsCopiesAndRecords() {
        UUID org = UUID.randomUUID(), unit = UUID.randomUUID(), account = UUID.randomUUID(), student = UUID.randomUUID(), record = UUID.randomUUID();
        jdbc.update("insert into v164_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v164_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', 'u-1318')", unit, org);
        jdbc.update("insert into v164_check.account (id, email, name, status) values (?, 'gestao-1318@example.com', 'Gestão', 'ACTIVE')", account);
        jdbc.update("insert into v164_check.student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Fictício', 'aluno ficticio', date '1980-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", student, org, unit);
        jdbc.update("insert into v164_check.graduation_level (id, organization_id, modality_id, position, name, color, secondary_color, max_degree, min_age, max_age, kids) "
                + "select gen_random_uuid(), ?, modality_id, position, name, color, secondary_color, max_degree, min_age, max_age, kids "
                + "from v164_check.modality_default_level where modality_id = " + BJJ, org);
        jdbc.update("insert into v164_check.student_graduation (id, organization_id, student_id, modality_id, level_id, degree, origin, has_proof, registered_by_account_id) "
                + "select ?, ?, ?, modality_id, id, 0, false, false, ? from v164_check.graduation_level where organization_id = ? and name = 'Coral'",
                record, org, student, account, org);
        String copy = "select concat_ws('|', id, position, name, color, secondary_color, min_age) from v164_check.graduation_level where organization_id = ? order by position";
        String registered = "select concat_ws('|', level_id, degree, student_id) from v164_check.student_graduation where id = ?";
        List<String> levels = jdbc.queryForList(copy, String.class, org);
        String before = jdbc.queryForObject(registered, String.class, record);
        migrate();
        assertThat(jdbc.queryForList(copy, String.class, org)).hasSize(19).containsExactlyElementsOf(levels);
        assertThat(jdbc.queryForObject(registered, String.class, record)).isEqualTo(before);
        assertThat(jdbc.queryForObject("select l.name from v164_check.student_graduation g join v164_check.graduation_level l on l.id = g.level_id where g.id = ?",
                String.class, record)).isEqualTo("Coral");
    }
}
