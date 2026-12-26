package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1005 (CA22): a V127 não perde o vínculo entre o pagamento antigo e a tentativa, mesmo com dono sem BYPASSRLS. */
class CheckoutMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v124_check cascade");
        jdbc.execute("drop role if exists v124_owner");
    }

    @Test
    @DisplayName("CA22: cada tentativa antiga vira um pagamento do provedor com o mesmo id, que o external_id do pagamento segue apontando")
    void keepsTheLink() {
        jdbc.execute("drop schema if exists v124_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v124_check").createSchemas(true).locations("classpath:db/migration");
        config.target("124").load().migrate();
        UUID org = UUID.randomUUID(), unit = UUID.randomUUID(), approved = UUID.randomUUID(), pending = UUID.randomUUID(), refunded = UUID.randomUUID();
        jdbc.update("insert into v124_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v124_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
        String insert = "insert into v124_check.payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, status) values (?, ?, ?, 'CREDIT_CARD', 100, ?, ?)";
        jdbc.update(insert, approved, org, unit, "old-approved", "APPROVED");
        jdbc.update(insert, pending, org, unit, "old-pending", "CREATED");
        jdbc.update(insert, refunded, org, unit, "old-refunded", "REFUNDED");

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        config.target("126").load().migrate();
        jdbc.execute("create role v124_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v124_check owner to v124_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v124_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v124_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v124_check'::regnamespace loop
                        execute format('alter routine %s owner to v124_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v124_owner").target("127").load().migrate();

        String row = "select reference, status, refunded_cents, organization_id from v124_check.provider_payment where provider_payment_id = ?";
        assertThat(jdbc.queryForMap(row, "old-approved")).containsEntry("reference", approved).containsEntry("status", "APPROVED").containsEntry("organization_id", org)
                .containsEntry("refunded_cents", 0L);
        assertThat(jdbc.queryForMap(row, "old-pending")).containsEntry("reference", pending).containsEntry("status", "PENDING");
        assertThat(jdbc.queryForMap(row, "old-refunded")).containsEntry("reference", refunded).containsEntry("refunded_cents", 100L);
    }
}
