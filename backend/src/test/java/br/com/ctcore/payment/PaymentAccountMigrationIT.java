package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1006 (CA15): a V128 leva a conexão de cada unidade para uma conta, mesmo com dono sem BYPASSRLS. */
class PaymentAccountMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v128_check cascade");
        jdbc.execute("drop role if exists v128_owner");
    }

    private UUID unit(UUID org, String name, String reference, String lostReason, String at, String by) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v128_check.unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, org, name, "u-" + id);
        jdbc.update("insert into v128_check.unit_settings (organization_id, unit_id, payment_account_reference, payment_lost_reason, payment_status_at, payment_connected_by) "
                + "values (?, ?, ?, ?, ?::timestamptz, ?)", org, id, reference, lostReason, at, by);
        jdbc.update("insert into v128_check.payment_attempt (id, organization_id, unit_id, amount_cents, status) values (gen_random_uuid(), ?, ?, 100, 'CREATED')", org, id);
        return id;
    }

    private Map<String, Object> account(UUID unit) {
        return jdbc.queryForMap("select a.nickname, a.reference, a.lost_reason, a.status_at = s.status_at as same_at, a.connected_by, a.is_default, s.choice "
                + "from (select choice, account_id, status_at from v128_check.unit_payment_account where unit_id = ?) s "
                + "join v128_check.payment_account a on a.id = s.account_id", unit);
    }

    @Test
    @DisplayName("CA15: conectada, desconectada e expirada viram contas próprias; a conectada mais antiga é a padrão; a nunca conectada a segue")
    void migrates() {
        jdbc.execute("drop schema if exists v128_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v128_check").createSchemas(true).locations("classpath:db/migration");
        config.target("127").load().migrate();
        UUID org = UUID.randomUUID();
        jdbc.update("insert into v128_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        UUID newer = unit(org, "Centro", "ref-new", null, "2026-12-05T10:00:00Z", "Pessoa B");
        UUID older = unit(org, "centro", "ref-old", null, "2026-12-01T10:00:00Z", "Pessoa A");
        UUID disconnected = unit(org, "Sul", null, "DISCONNECTED", "2026-12-02T10:00:00Z", null);
        UUID expired = unit(org, "Norte", null, "TOKEN_EXPIRED", "2026-12-03T10:00:00Z", null);
        UUID never = unit(org, "Leste", null, null, null, null);

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v128_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v128_check owner to v128_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v128_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v128_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v128_check'::regnamespace loop
                        execute format('alter routine %s owner to v128_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v128_owner").target("128").load().migrate();

        assertThat(account(older)).containsEntry("reference", "ref-old").containsEntry("connected_by", "Pessoa A").containsEntry("is_default", true)
                .containsEntry("same_at", true).containsEntry("choice", "ACCOUNT");
        assertThat(account(newer)).containsEntry("reference", "ref-new").containsEntry("connected_by", "Pessoa B").containsEntry("is_default", false);
        assertThat(account(newer).get("nickname").toString().toLowerCase()).isNotEqualTo(account(older).get("nickname").toString().toLowerCase());
        assertThat(account(disconnected)).containsEntry("lost_reason", "DISCONNECTED").containsEntry("reference", null).containsEntry("same_at", true)
                .containsEntry("is_default", false);
        assertThat(account(expired)).containsEntry("lost_reason", "TOKEN_EXPIRED").containsEntry("nickname", "Norte");
        assertThat(account(never)).containsEntry("choice", "DEFAULT").containsEntry("reference", "ref-old");
        assertThat(jdbc.queryForObject("select count(*) from v128_check.payment_attempt a join v128_check.unit_payment_account p on p.unit_id = a.unit_id "
                + "where a.payment_account_id = p.account_id", Integer.class)).isEqualTo(5);
    }
}
