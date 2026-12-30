package br.com.ctcore.trial;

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

/** Issue 1315: a V159 desliga a página de aula experimental de quem já existe, mesmo com dono das tabelas sem BYPASSRLS, e não apaga pedido. */
class TrialLinkOffMigrationIT extends PostgresIT {
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v159_check cascade");
        jdbc.execute("drop role if exists v159_owner");
    }

    private UUID unit(UUID org) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v159_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade Fictícia', ?)", id, org, "u-" + id);
        jdbc.update("insert into v159_check.unit_settings (organization_id, unit_id) values (?, ?)", org, id);
        return id;
    }

    private UUID organization() {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v159_check.organization (id, name) values (?, 'Academia Fictícia')", id);
        return id;
    }

    private boolean linkOn(UUID unit) {
        return jdbc.queryForObject("select trial_link_enabled from v159_check.unit_settings where unit_id = ?", Boolean.class, unit);
    }

    private String request(UUID id) {
        return jdbc.queryForObject("select to_jsonb(t)::text from v159_check.trial_request t where id = ?", String.class, id);
    }

    @Test
    @DisplayName("RN-ORG-18: as academias que já existiam ficam desligadas, a nova nasce desligada, os pedidos ficam e a RLS volta forçada")
    void turnsExistingOff() throws Exception {
        jdbc.execute("drop schema if exists v159_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v159_check").createSchemas(true).locations("classpath:db/migration");
        config.target("155").load().migrate();
        // As funções das vagas (V93) fixam search_path = public; aqui elas têm de olhar o schema à parte.
        jdbc.execute("alter function v159_check.admin_seat_count(uuid) set search_path = v159_check, pg_temp");
        jdbc.execute("alter function v159_check.admin_seat_log_record() set search_path = v159_check, pg_temp");
        config.target("158").load().migrate();

        UUID first = organization();
        UUID second = organization();
        UUID firstUnit = unit(first);
        UUID otherUnit = unit(first);
        UUID secondUnit = unit(second);
        assertThat(linkOn(firstUnit)).isTrue();
        UUID request = UUID.randomUUID();
        jdbc.update("insert into v159_check.trial_request (id, organization_id, unit_id, contact_name, phone, periods, source, privacy_version, privacy_accepted_at, "
                + "created_at) values (?, ?, ?, 'Visitante Sintético', '21900000155', array['EVENING'], 'LINK', 1, now(), now())", request, first, firstUnit);
        String before = request(request);

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v159_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v159_check owner to v159_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v159_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v159_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v159_check'::regnamespace loop
                        execute format('alter routine %s owner to v159_owner', r.name);
                    end loop;
                end $$""");
        try (Connection owner = DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()); Statement sql = owner.createStatement()) {
            sql.execute("set role v159_owner");
            var seen = sql.executeQuery("select count(*) from v159_check.unit_settings");
            seen.next();
            assertThat(seen.getLong(1)).isZero(); // com "force", nem o dono vê as linhas: a mudança precisa da liberação
        }
        config.initSql(SIDE_SCHEMA + "; set role v159_owner").target("159").load().migrate();

        for (UUID existing : new UUID[] {firstUnit, otherUnit, secondUnit}) assertThat(linkOn(existing)).isFalse();
        assertThat(request(request)).isEqualTo(before);
        assertThat(linkOn(unit(organization()))).isFalse();
        assertThat(jdbc.queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = 'v159_check.unit_settings'::regclass", Boolean.class)).isTrue();
    }
}
