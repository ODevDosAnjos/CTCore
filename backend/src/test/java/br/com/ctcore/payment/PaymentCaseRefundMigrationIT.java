package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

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

/** Issue 1173 (CA13): a V136 dá como devolvidos por inteiro os casos que o sistema já tinha fechado por devolução, mesmo com dono sem BYPASSRLS. */
class PaymentCaseRefundMigrationIT extends PostgresIT {
    private static final UUID ORG = UUID.randomUUID(), UNIT = UUID.randomUUID(), STUDENT = UUID.randomUUID(), CHARGE = UUID.randomUUID(), ATTEMPT = UUID.randomUUID(),
            ACCOUNT = UUID.randomUUID();

    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v136_check cascade");
        jdbc.execute("drop role if exists v136_owner");
    }

    private void row(String provider, String status, UUID resolvedBy) {
        jdbc.update("insert into v136_check.payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id, status, resolved_by_account_id) "
                + "values (gen_random_uuid(), ?, ?, ?, ?, 8000, 'PIX', ?, ?, ?)", ORG, CHARGE, ATTEMPT, UNIT, provider, status, resolvedBy);
    }

    private long refunded(String provider) {
        return jdbc.queryForObject("select refunded_cents from v136_check.payment_duplicate where provider_id = ?", Long.class, provider);
    }

    @Test
    @DisplayName("#1173 CA13: devolvido pelo sistema fica com o valor inteiro; aberto, fechado à mão, crédito e baixa dada ficam em zero; o banco recusa mais que o valor")
    void fillsWhatTheProviderReturned() throws Exception {
        jdbc.execute("drop schema if exists v136_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v136_check").createSchemas(true).locations("classpath:db/migration");
        // "?": até a 135, exista ela ou não neste ramo.
        config.target("135?").load().migrate();
        jdbc.update("insert into v136_check.organization (id, name) values (?, 'Academia Fictícia')", ORG);
        jdbc.update("insert into v136_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', 'u-1173')", UNIT, ORG);
        jdbc.update("insert into v136_check.student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Fictício', 'aluno ficticio', date '1990-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", STUDENT, ORG, UNIT);
        jdbc.update("insert into v136_check.charge (id, organization_id, unit_id, student_id, type, due_on, amount_cents, status) values (?, ?, ?, ?, 'ONE_OFF', date '2026-12-10', 8000, 'PAID')",
                CHARGE, ORG, UNIT, STUDENT);
        jdbc.update("insert into v136_check.payment_attempt (id, organization_id, unit_id, amount_cents, status) values (?, ?, ?, 8000, 'APPROVED')", ATTEMPT, ORG, UNIT);
        jdbc.update("insert into v136_check.account (id, email, status) values (?, 'gestao-1173@example.com', 'ACTIVE')", ACCOUNT);
        row("by-system", "REFUNDED", null);
        row("open", "OPEN", null);
        row("by-hand", "REFUNDED", ACCOUNT);
        row("credited", "CREDITED", ACCOUNT);
        row("settled", "SETTLED", null);

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v136_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v136_check owner to v136_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v136_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v136_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v136_check'::regnamespace loop
                        execute format('alter routine %s owner to v136_owner', r.name);
                    end loop;
                end $$""");
        try (Connection owner = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = owner.createStatement()) {
            sql.execute("set role v136_owner");
            var seen = sql.executeQuery("select count(*) from v136_check.payment_duplicate");
            seen.next();
            assertThat(seen.getLong(1)).isZero(); // com "force", nem o dono vê as linhas: o preenchimento precisa da liberação
        }
        config.initSql(SIDE_SCHEMA + "; set role v136_owner").target("136").load().migrate();

        assertThat(refunded("by-system")).isEqualTo(8000);
        for (String other : new String[] {"open", "by-hand", "credited", "settled"}) assertThat(refunded(other)).as(other).isZero();
        assertThatThrownBy(() -> jdbc.update("update v136_check.payment_duplicate set refunded_cents = 8001 where provider_id = 'open'"))
                .hasMessageContaining("payment_duplicate_refunded_check");
        assertThat(jdbc.queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = 'v136_check.payment_duplicate'::regclass", Boolean.class)).isTrue();
    }
}
