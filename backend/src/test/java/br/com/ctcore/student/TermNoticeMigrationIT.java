package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1183 (CA20): a V141 marca quem já estava matriculado, mesmo com dono sem superusuário nem BYPASSRLS (com ele, o defeito não apareceria). */
class TermNoticeMigrationIT extends PostgresIT {
    static final String S = "v140_check.";
    JdbcTemplate jdbc = adminJdbc();

    @BeforeEach
    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v140_check cascade");
        jdbc.execute("drop role if exists v140_owner");
    }

    private UUID student(UUID org, UUID unit, String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, date '1990-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, org, unit, name, name.toLowerCase());
        return id;
    }

    @Test
    @DisplayName("CA20: aluno com matrícula fica marcado, em todas as academias; sem matrícula, não; RLS segue forçado e os modelos novos são aceitos")
    void marksWhoIsEnrolled() {
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v140_check").createSchemas(true).locations("classpath:db/migration");
        config.target("140").load().migrate();
        UUID[] enrolled = new UUID[2];
        UUID free = null, org = null;
        for (int i = 0; i < 2; i++) {
            org = UUID.randomUUID();
            UUID unit = UUID.randomUUID();
            jdbc.update("insert into " + S + "organization (id, name) values (?, 'Academia Fictícia')", org);
            jdbc.update("insert into " + S + "unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
            enrolled[i] = student(org, unit, "Matriculado");
            jdbc.update("insert into " + S + "enrollment (id, organization_id, student_id, enrolled_at) values (gen_random_uuid(), ?, ?, now())", org, enrolled[i]);
            free = student(org, unit, "Cadastrado");
        }
        jdbc.execute("create role v140_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v140_check owner to v140_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v140_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v140_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v140_check'::regnamespace loop
                        execute format('alter routine %s owner to v140_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v140_owner").target("141").load().migrate();

        assertThat(jdbc.queryForList("select id from " + S + "student where term_notice_at is not null", UUID.class)).containsExactlyInAnyOrder(enrolled);
        assertThat(jdbc.queryForObject("select term_notice_at is null from " + S + "student where id = ?", Boolean.class, free)).isTrue();
        assertThat(jdbc.queryForList("select relname from pg_class where relnamespace = 'v140_check'::regnamespace and relrowsecurity and relforcerowsecurity "
                + "and relname in ('student', 'enrollment') order by relname", String.class)).containsExactly("enrollment", "student");
        for (String template : new String[] {"ANNOUNCEMENT", "ONBOARDING_PAYMENT", "LESSON_CANCELED", "CLASS_CHANGED", "CLASS_CLOSED", "TERM_PENDING"}) {
            jdbc.update("insert into " + S + "email_message (to_email, template, subject, status, created_at, organization_id) values ('a@example.test', ?, 's', 'SENT', now(), ?)", template, org);
        }
    }
}
