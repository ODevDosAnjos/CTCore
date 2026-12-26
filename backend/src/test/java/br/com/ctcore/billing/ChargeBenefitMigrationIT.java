package br.com.ctcore.billing;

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

/** Issue 1174 (CA16): a V134 dá às cobranças que já existem o tipo e o valor do benefício e cancela as zeradas, mesmo com dono sem BYPASSRLS. */
class ChargeBenefitMigrationIT extends PostgresIT {
    private static final UUID ORG = UUID.randomUUID(), UNIT = UUID.randomUUID(), STUDENT = UUID.randomUUID();

    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v134_check cascade");
        jdbc.execute("drop role if exists v134_owner");
    }

    /** Sem as chaves estrangeiras, só na conexão desta escrita: a cadeia da matrícula e de quem concedeu não faz parte da prova. */
    private UUID benefit(String type, long value) {
        UUID id = UUID.randomUUID();
        jdbc.update("set session_replication_role = replica; insert into v134_check.benefit (id, organization_id, enrollment_modality_id, student_id, unit_id, type, value, "
                + "granted_by_account_id, status) values (?, ?, gen_random_uuid(), ?, ?, ?, ?, gen_random_uuid(), 'ACTIVE')", id, ORG, STUDENT, UNIT, type, value);
        return id;
    }

    private UUID charge(String type, String status, UUID benefit, long plan, long discount, UUID origin) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v134_check.charge (id, organization_id, unit_id, student_id, type, status, benefit_id, reference_month, due_on, plan_cents, benefit_cents, "
                + "amount_cents, origin_charge_id) values (?, ?, ?, ?, ?, ?, ?, date '2026-10-01', date '2026-10-28', ?, ?, ?, ?)", id, ORG, UNIT, STUDENT, type, status, benefit,
                plan, discount, plan - discount, origin);
        return id;
    }

    private String terms(UUID charge) {
        return jdbc.queryForObject("select concat_ws('|', status, benefit_type, benefit_value) from v134_check.charge where id = ?", String.class, charge);
    }

    @Test
    @DisplayName("CA16: benefício intacto fica como é; editado vira o desconto fixo que foi dado; a diferença copia a origem; mensalidade aberta em zero é cancelada")
    void fillsTheTerms() throws Exception {
        jdbc.execute("drop schema if exists v134_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v134_check").createSchemas(true).locations("classpath:db/migration");
        config.target("133").load().migrate();
        jdbc.update("insert into v134_check.organization (id, name) values (?, 'Academia Fictícia')", ORG);
        jdbc.update("insert into v134_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', 'u-1174')", UNIT, ORG);
        jdbc.update("insert into v134_check.student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Fictício', 'aluno ficticio', date '1990-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", STUDENT, ORG, UNIT);
        UUID percent = charge("MONTHLY", "OPEN", benefit("PERCENT", 10), 20000, 2000, null);
        UUID rounded = charge("MONTHLY", "PAID", benefit("PERCENT", 33), 9999, 3300, null);
        UUID fixed = charge("MONTHLY", "OPEN", benefit("AMOUNT", 5000), 20000, 5000, null);
        UUID nowFull = benefit("PERCENT", 100);
        UUID edited = charge("MONTHLY", "PAID", nowFull, 20000, 2000, null);
        UUID difference = charge("READJUSTMENT_DIFF", "OPEN", nowFull, 4500, 0, edited);
        UUID zeroed = charge("MONTHLY", "OPEN", benefit("AMOUNT", 30000), 25000, 25000, null);
        UUID plain = charge("MONTHLY", "OPEN", null, 20000, 0, null);

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v134_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v134_check owner to v134_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v134_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v134_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v134_check'::regnamespace loop
                        execute format('alter routine %s owner to v134_owner', r.name);
                    end loop;
                end $$""");
        try (Connection owner = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = owner.createStatement()) {
            sql.execute("set role v134_owner");
            var seen = sql.executeQuery("select count(*) from v134_check.charge");
            seen.next();
            assertThat(seen.getLong(1)).isZero(); // com "force", nem o dono vê as linhas: o preenchimento precisa da liberação
        }
        config.initSql(SIDE_SCHEMA + "; set role v134_owner").target("134").load().migrate();

        assertThat(terms(percent)).isEqualTo("OPEN|PERCENT|10");
        assertThat(terms(rounded)).isEqualTo("PAID|PERCENT|33");
        assertThat(terms(fixed)).isEqualTo("OPEN|AMOUNT|5000");
        assertThat(terms(edited)).isEqualTo("PAID|AMOUNT|2000");
        assertThat(terms(difference)).isEqualTo("OPEN|AMOUNT|2000");
        assertThat(terms(plain)).isEqualTo("OPEN");
        assertThat(terms(zeroed)).isEqualTo("CANCELED|AMOUNT|30000");
        assertThat(jdbc.queryForMap("select reason_code, reason, canceled_at is not null as dated, canceled_by_account_id from v134_check.charge where id = ?", zeroed))
                .containsEntry("reason_code", "OTHER").containsEntry("reason", "Valor zerado pelo reajuste do plano").containsEntry("dated", true).containsEntry("canceled_by_account_id", null);
        assertThat(jdbc.queryForObject("select count(*) from pg_class where oid in ('v134_check.charge'::regclass, 'v134_check.benefit'::regclass) and relrowsecurity and relforcerowsecurity",
                Long.class)).isEqualTo(2);
    }
}
