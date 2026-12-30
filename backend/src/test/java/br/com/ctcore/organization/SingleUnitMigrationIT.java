package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1268: a V160 trava a segunda unidade, dá à unidade o nome da organização e publica os Termos e o acordo de dados com os nomes novos. */
class SingleUnitMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v160_check cascade");
    }

    /** O banco como estava antes desta issue, num schema à parte. */
    private FluentConfiguration before() {
        jdbc.execute("drop schema if exists v160_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v160_check").createSchemas(true).locations("classpath:db/migration");
        config.target("158").load().migrate();
        return config;
    }

    private UUID organization(String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v160_check.organization (id, name) values (?, ?)", id, name);
        return id;
    }

    private void unit(UUID org, String name, String shortName) {
        jdbc.update("insert into v160_check.unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", UUID.randomUUID(), org, name, shortName);
    }

    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    private int lock() {
        return count("select count(*) from pg_indexes where schemaname = 'v160_check' and indexname = 'unit_one_per_organization'");
    }

    @Test
    @DisplayName("A unidade leva o nome da organização sem mudar o endereço público, a segunda passa a ser recusada e os textos saem sem pedir aceite")
    void migrates() {
        var config = before();
        UUID org = organization("Academia Fictícia");
        unit(org, "Unidade Antiga", "unidade-antiga");
        int terms = count("select max(version) from v160_check.platform_document where kind = 'TERMS'");
        int dpa = count("select max(version) from v160_check.platform_document where kind = 'DPA'");

        config.target("160").load().migrate();

        assertThat(jdbc.queryForObject("select concat_ws('|', name, short_name) from v160_check.unit where organization_id = ?", String.class, org))
                .isEqualTo("Academia Fictícia|unidade-antiga");
        assertThat(lock()).isEqualTo(1);
        assertThatThrownBy(() -> unit(org, "Segunda", "segunda")).hasMessageContaining("unit_one_per_organization");

        var newTerms = jdbc.queryForMap("select body, requires_acceptance from v160_check.platform_document where kind = 'TERMS' and version = ?", terms + 1);
        assertThat((String) newTerms.get("body")).contains("um valor único por academia").doesNotContain("por organização");
        assertThat(newTerms.get("requires_acceptance")).isEqualTo(false);
        var newDpa = jdbc.queryForMap("select body, requires_acceptance from v160_check.platform_document where kind = 'DPA' and version = ?", dpa + 1);
        assertThat((String) newDpa.get("body")).contains("exige que o Dono libere").doesNotContain("Coordenador");
        assertThat(newDpa.get("requires_acceptance")).isEqualTo(false);
    }

    @Test
    @DisplayName("Com duas unidades numa organização a migração para, diz o motivo e não muda nada")
    void stopsWithTwoUnits() {
        var config = before();
        UUID org = organization("Academia Fictícia");
        unit(org, "Unidade Um", "unidade-um");
        unit(org, "Unidade Dois", "unidade-dois");
        int documents = count("select count(*) from v160_check.platform_document");

        assertThatThrownBy(() -> config.target("160").load().migrate())
                .isInstanceOf(FlywayException.class)
                .hasMessageContaining("1 organization(s) with more than one unit");

        assertThat(jdbc.queryForList("select name from v160_check.unit where organization_id = ? order by name", String.class, org))
                .containsExactly("Unidade Dois", "Unidade Um");
        assertThat(lock()).isZero();
        assertThat(count("select count(*) from v160_check.platform_document")).isEqualTo(documents);
    }
}
