package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1266: a V154 desliga o registro de vagas, mantém o que já foi gravado e publica a versão 2 dos Termos de uso sem pedir novo aceite. */
class SinglePriceMigrationIT extends PostgresIT {
    private static final String NEW_SENTENCE = "Cobrada todo mês: um valor único por organização, com toda a equipe incluída, conforme a página de preços.";

    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v154_check cascade");
    }

    /** O banco como estava antes desta issue, num schema à parte. */
    private FluentConfiguration before() {
        jdbc.execute("drop schema if exists v154_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v154_check").createSchemas(true).locations("classpath:db/migration");
        config.target("150").load().migrate();
        // As funções da V93 fixam search_path = public; aqui elas têm de olhar o schema à parte.
        jdbc.execute("alter function v154_check.admin_seat_count(uuid) set search_path = v154_check, pg_temp");
        jdbc.execute("alter function v154_check.admin_seat_log_record() set search_path = v154_check, pg_temp");
        return config;
    }

    /** Academia com um Administrador numa unidade. */
    private UUID administrator(UUID org) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID(), unit = UUID.randomUUID();
        jdbc.update("insert into v154_check.account (id, email, status) values (?, ?, 'ACTIVE')", account, account + "@exemplo.test");
        jdbc.update("insert into v154_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
        jdbc.update("insert into v154_check.account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', 'ACTIVE')", link, account, org);
        jdbc.update("insert into v154_check.account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, org, unit);
        return link;
    }

    private int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    @Test
    @DisplayName("Os gatilhos somem; o registro, as colunas e as faturas ficam; as colunas de vaga ganham o padrão 0; os Termos vão para a versão 2 sem pedir aceite")
    void migrates() {
        var config = before();
        UUID org = UUID.randomUUID();
        jdbc.update("insert into v154_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        administrator(org);
        jdbc.update("insert into v154_check.subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, "
                + "total_cents, status) values (?, date '2026-05-15', date '2026-06-15', date '2026-05-25', 15000, 1, 5000, 5000, 20000, 'OPEN')", org);
        assertThat(count("select count(*) from v154_check.admin_seat_log where organization_id = ?", org)).isEqualTo(1);

        config.target("154").load().migrate();

        administrator(org);
        assertThat(count("select count(*) from v154_check.admin_seat_log where organization_id = ?", org)).as("o registro fica e não cresce mais").isEqualTo(1);
        assertThat(count("select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid "
                + "where c.relnamespace = 'v154_check'::regnamespace and t.tgname like 'admin\\_seat\\_%'")).isZero();
        assertThat(jdbc.queryForObject("select concat_ws('|', base_cents, seats, seat_unit_cents, seats_cents, total_cents) from v154_check.subscription_invoice "
                + "where organization_id = ?", String.class, org)).isEqualTo("15000|1|5000|5000|20000");
        jdbc.update("insert into v154_check.subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, total_cents, status) "
                + "values (?, date '2026-06-15', date '2026-07-15', date '2026-06-25', 15000, 15000, 'OPEN')", org);
        assertThat(count("select seats + seat_unit_cents + seats_cents from v154_check.subscription_invoice where organization_id = ? and cycle_start = date '2026-06-15'", org)).isZero();
        jdbc.update("insert into v154_check.subscription_price (base_cents, effective_from) values (16000, date '2027-01-01')");
        assertThat(count("select seat_cents from v154_check.subscription_price where effective_from = date '2027-01-01'")).isZero();

        assertThat(count("select count(*) from v154_check.platform_document where kind = 'TERMS'")).isEqualTo(2);
        var terms = jdbc.queryForMap("select body, requires_acceptance, published_by_account_id from v154_check.platform_document where kind = 'TERMS' and version = 2");
        assertThat((String) terms.get("body")).contains(NEW_SENTENCE, "## 3. Reembolso").doesNotContain("vaga");
        assertThat(terms.get("requires_acceptance")).isEqualTo(false);
        assertThat(terms.get("published_by_account_id")).isNull();
    }

    @Test
    @DisplayName("Se o texto atual dos Termos não tem a frase antiga, nenhuma versão nova é criada")
    void keepsTermsAlreadyRewritten() {
        var config = before();
        jdbc.update("update v154_check.platform_document set body = 'Texto publicado pelo painel, sem a frase antiga.' where kind = 'TERMS'");

        config.target("154").load().migrate();

        assertThat(count("select count(*) from v154_check.platform_document where kind = 'TERMS'")).isEqualTo(1);
    }
}
