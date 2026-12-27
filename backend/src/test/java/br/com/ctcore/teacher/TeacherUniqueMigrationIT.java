package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Issue 1184 (CA22): a V142 passa com repetidos na base e com dono sem superusuário nem BYPASSRLS, sem apagar ninguém. O gatilho adiado da vaga
 * (V93) dispara de verdade aqui: as funções dele olham este schema, e a base tem um Administrador.
 */
class TeacherUniqueMigrationIT extends PostgresIT {
    static final String S = "v142_check.", CPF = "52998224725", OTHER_CPF = "11144477735";
    JdbcTemplate jdbc = adminJdbc();
    UUID org = UUID.randomUUID(), north, south;
    int order;

    @BeforeEach
    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v142_check cascade");
        jdbc.execute("drop role if exists v142_owner");
    }

    private UUID unit(UUID organization, boolean active) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "unit (id, organization_id, name, short_name, active) values (?, ?, 'Unidade', ?, ?)", id, organization, "u-" + id, active);
        return id;
    }

    /** Cada cadastro é mais novo que o anterior. */
    private UUID teacher(UUID organization, String cpf, String email, String status, UUID account, UUID... units) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "teacher (id, organization_id, name, name_key, cpf, email, status, account_id, created_at) values (?, ?, 'Pessoa', 'pessoa', ?, ?, ?, ?, ?)",
                id, organization, cpf, email, status, account, OffsetDateTime.parse("2026-01-01T12:00:00Z").plusDays(order++));
        for (UUID unit : units) jdbc.update("insert into " + S + "teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", organization, id, unit);
        return id;
    }

    private UUID account() {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "account (id, email, status) values (?, ?, 'ACTIVE')", id, id + "@exemplo.test");
        return id;
    }

    private UUID link(UUID account, String role, String status, UUID... units) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", id, account, org, role, status);
        for (UUID unit : units) jdbc.update("insert into " + S + "account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", id, org, unit);
        return id;
    }

    private List<UUID> units(UUID link) {
        return jdbc.queryForList("select unit_id from " + S + "account_link_unit where link_id = ?", UUID.class, link);
    }

    private boolean marked(UUID teacher) {
        return jdbc.queryForObject("select legacy_duplicate from " + S + "teacher where id = ?", Boolean.class, teacher);
    }

    @Test
    @DisplayName("CA22: só o primeiro de cada grupo fica sem marca, inativo não entra, nenhuma linha some, a unidade que sobrou no acesso sai e as vagas não mudam")
    void marksInsteadOfFailing() {
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v142_check").createSchemas(true).locations("classpath:db/migration");
        config.target("140").load().migrate();
        // As funções da V93 fixam search_path = public; aqui elas têm de olhar o schema à parte.
        jdbc.execute("alter function v142_check.admin_seat_count(uuid) set search_path = v142_check, pg_temp");
        jdbc.execute("alter function v142_check.admin_seat_log_record() set search_path = v142_check, pg_temp");
        UUID elsewhere = UUID.randomUUID();
        for (UUID o : List.of(org, elsewhere)) jdbc.update("insert into " + S + "organization (id, name) values (?, 'Academia Fictícia')", o);
        north = unit(org, true);
        south = unit(org, true);
        UUID there = unit(elsewhere, true);

        // CPF: o mais novo tem conta e fica; inativo e outra academia não entram no grupo.
        UUID gone = teacher(org, CPF, null, "INACTIVE", null, north), older = teacher(org, CPF, null, "ACTIVE", null, north);
        UUID withAccount = teacher(org, CPF, null, "ACTIVE", account(), north), abroad = teacher(elsewhere, CPF, "a@exemplo.test", "ACTIVE", null, there);
        // Em cadeia, com o e-mail em outra caixa: A e B dividem o e-mail, B e C dividem o CPF.
        UUID a = teacher(org, null, "a@exemplo.test", "ACTIVE", null, north), b = teacher(org, OTHER_CPF, " A@Exemplo.test", "ACTIVE", null, north);
        UUID c = teacher(org, OTHER_CPF, "c@exemplo.test", "ACTIVE", null, north), alone = teacher(org, null, null, "ACTIVE", null, north);

        UUID managed = account(), left = account(), moved = account(), partial = account(), former = account();
        UUID managing = link(managed, "ADMINISTRATOR", "ACTIVE", north, south);
        teacher(org, null, null, "ACTIVE", managed, north);
        UUID teaching = link(managed, "TEACHER", "ACTIVE", north, south);
        teacher(org, null, null, "ACTIVE", left, north);
        UUID invited = link(left, "TEACHER", "PENDING", south);
        teacher(org, null, null, "ACTIVE", partial, north, south);
        UUID some = link(partial, "TEACHER", "ACTIVE", north);
        teacher(org, null, null, "INACTIVE", former, north);
        UUID stillManages = link(former, "ADMINISTRATOR", "ACTIVE", north);
        teacher(org, null, null, "ACTIVE", moved, north);
        UUID ended = link(moved, "TEACHER", "ENDED", south);
        String people = "select string_agg(id::text || status || coalesce(cpf, '') || coalesce(email, ''), ';' order by id) from " + S + "teacher";
        String before = jdbc.queryForObject(people, String.class), seats = "select seats from " + S + "admin_seat_log where organization_id = ? order by id";
        List<Integer> log = jdbc.queryForList(seats, Integer.class, org);
        assertThat(log).endsWith(3); // o gatilho grava de verdade: duas vagas de um Administrador e uma do outro

        jdbc.execute("create role v142_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v142_check owner to v142_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v142_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v142_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v142_check'::regnamespace loop
                        execute format('alter routine %s owner to v142_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v142_owner").target("142").load().migrate();
        assertThat(jdbc.queryForObject("select count(*) from " + S + "flyway_schema_history where version = '142' and success and installed_by is not null", Integer.class)).isEqualTo(1);

        assertThat(jdbc.queryForObject(people, String.class)).isEqualTo(before);
        assertThat(List.of(marked(older), marked(b), marked(c))).containsOnly(true);
        assertThat(List.of(marked(gone), marked(withAccount), marked(abroad), marked(a), marked(alone))).containsOnly(false);
        assertThat(units(teaching)).containsExactly(north);
        assertThat(units(invited)).containsExactly(north);
        assertThat(units(some)).containsExactly(north);
        assertThat(units(ended)).containsExactly(south);
        assertThat(units(managing)).containsExactlyInAnyOrder(north, south);
        assertThat(units(stillManages)).containsExactly(north);
        assertThat(jdbc.queryForList(seats, Integer.class, org)).isEqualTo(log);
        assertThat(jdbc.queryForList("select indexname from pg_indexes where schemaname = 'v142_check' and indexname in ('teacher_org_cpf', 'teacher_org_email') order by 1", String.class))
                .containsExactly("teacher_org_cpf", "teacher_org_email");
        assertThat(jdbc.queryForList("select relname from pg_class where relnamespace = 'v142_check'::regnamespace and relrowsecurity and relforcerowsecurity "
                + "and relname in ('teacher', 'teacher_unit', 'unit', 'account_link', 'account_link_unit') order by relname", String.class))
                .containsExactly("account_link", "account_link_unit", "teacher", "teacher_unit", "unit");
    }
}
