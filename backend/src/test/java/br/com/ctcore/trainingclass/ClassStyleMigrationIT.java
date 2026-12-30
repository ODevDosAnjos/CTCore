package br.com.ctcore.trainingclass;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.modality.Modalities;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1317: a V163 troca a variação por estilo e nível nas turmas que já existem, mesmo com dono sem BYPASSRLS. */
class ClassStyleMigrationIT extends PostgresIT {
    static final String S = "v163_check.";
    JdbcTemplate jdbc = adminJdbc();
    private int created;

    /** Academia fictícia com uma unidade, um professor e a faixa Adulto. */
    private record Academy(UUID org, UUID unit, UUID teacher, UUID adult) {}

    @BeforeEach
    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v163_check cascade");
        jdbc.execute("drop role if exists v163_owner");
    }

    private Academy academy() {
        Academy a = new Academy(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
        jdbc.update("insert into " + S + "organization (id, name) values (?, 'Academia Fictícia')", a.org());
        jdbc.update("insert into " + S + "unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", a.unit(), a.org(), "u-" + a.unit());
        jdbc.update("insert into " + S + "teacher (id, organization_id, name, name_key) values (?, ?, 'Prof', 'prof')", a.teacher(), a.org());
        jdbc.update("insert into " + S + "age_range (id, organization_id, name, name_key, min_age) values (?, ?, 'Adulto', 'adulto', 18)", a.adult(), a.org());
        return a;
    }

    /** Turma do formato antigo; cada horário é "dia HH:mm". A ordem de criação decide quem ganha o sufixo. */
    private UUID klass(Academy a, String modality, boolean adult, String variation, String status, String name, String... slots) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "training_class (id, organization_id, unit_id, name, name_key, modality_id, age_range_id, variation, head_teacher_id, status, created_at) "
                + "values (?, ?, ?, ?, ?, (select id from " + S + "modality where name = ?), ?, ?, ?, ?, timestamptz '2026-01-01 00:00:00+00' + ? * interval '1 day')",
                id, a.org(), a.unit(), name, Modalities.normalize(name), modality, adult ? a.adult() : null, variation, a.teacher(), status, created++);
        for (String slot : slots) {
            String[] parts = slot.split(" ");
            jdbc.update("insert into " + S + "training_class_schedule (organization_id, class_id, weekday, starts_at, ends_at) "
                    + "values (?, ?, ?, cast(? as time), cast(? as time) + interval '1 hour')", a.org(), id, Integer.parseInt(parts[0]), parts[1], parts[1]);
        }
        return id;
    }

    private String row(UUID id) {
        return jdbc.queryForObject("select coalesce(style, '-') || '|' || coalesce(level, '-') || '|' || name from " + S + "training_class where id = ?", String.class, id);
    }

    /** O nome que o servidor geraria com o que ficou gravado. */
    private String generated(UUID id) {
        List<TrainingClasses.Slot> slots = jdbc.query("select weekday, starts_at::text, ends_at::text from " + S + "training_class_schedule where class_id = ?",
                (rs, n) -> new TrainingClasses.Slot(rs.getInt(1), rs.getString(2).substring(0, 5), rs.getString(3).substring(0, 5)), id);
        return jdbc.queryForObject("select m.name, a.name, s.name, c.level from " + S + "training_class c join " + S + "modality m on m.id = c.modality_id "
                + "left join " + S + "age_range a on a.id = c.age_range_id left join " + S + "modality_style s on s.modality_id = c.modality_id and s.code = c.style where c.id = ?",
                (rs, n) -> TrainingClasses.className(rs.getString(1), rs.getString(2), rs.getString(3), TrainingClasses.levelName(rs.getString(4)), slots), id);
    }

    @Test
    @DisplayName("#1317: cada valor antigo vai ao campo certo; Gi e No-Gi fora do Jiu-Jitsu saem do nome, sem turma ativa de nome repetido")
    void movesVariation() {
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v163_check").createSchemas(true).locations("classpath:db/migration");
        config.target("160").load().migrate(); // a anterior que já existe aqui; V161 (#1269) e V162 (#1274) entram antes no merge
        Academy a = academy(), other = academy();

        Map<UUID, String> expected = new LinkedHashMap<>();
        expected.put(klass(a, "Jiu-Jitsu", false, "GI", "ACTIVE", "Jiu-Jitsu · Gi · Seg e Qua 19h", "1 19:00", "3 19:00"),
                "GI|-|Jiu-Jitsu · Gi · Seg e Qua 19h");
        expected.put(klass(a, "Jiu-Jitsu", true, "NO_GI", "ACTIVE", "Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h", "1 19:00", "3 19:00"),
                "NO_GI|-|Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h");
        expected.put(klass(a, "Jiu-Jitsu", false, "BEGINNER", "ACTIVE", "Jiu-Jitsu · Iniciante · Seg 19h", "1 19:00"),
                "-|BEGINNER|Jiu-Jitsu · Iniciante · Seg 19h");
        expected.put(klass(a, "Judô", false, "INTERMEDIATE", "ACTIVE", "Judô · Intermediário · Ter 18h", "2 18:00"), "-|INTERMEDIATE|Judô · Intermediário · Ter 18h");
        expected.put(klass(a, "Judô", false, "ADVANCED", "ACTIVE", "Judô · Avançado · Ter 18h", "2 18:00"), "-|ADVANCED|Judô · Avançado · Ter 18h");
        expected.put(klass(a, "Judô", false, "COMPETITION", "ACTIVE", "Judô · Competição · Ter 18h", "2 18:00"), "-|COMPETITION|Judô · Competição · Ter 18h");
        expected.put(klass(a, "Judô", false, "WOMEN", "INACTIVE", "Judô · Feminino · Ter 18h", "2 18:00"), "-|WOMEN|Judô · Feminino · Ter 18h");
        expected.put(klass(a, "Boxe", false, null, "ACTIVE", "Boxe · Sáb 10h", "6 10:00"), "-|-|Boxe · Sáb 10h");
        expected.put(klass(a, "Boxe", false, "GI", "ACTIVE", "Boxe · Gi · Sáb 10h", "6 10:00"), "-|-|Boxe · Sáb 10h (2)");
        expected.put(klass(a, "Boxe", false, "NO_GI", "ACTIVE", "Boxe · No-Gi · Sáb 10h", "6 10:00"), "-|-|Boxe · Sáb 10h (3)");
        expected.put(klass(a, "Boxe", false, "GI", "INACTIVE", "Boxe · Gi · Sáb 10h", "6 10:00"), "-|-|Boxe · Sáb 10h");
        expected.put(klass(a, "MMA", true, "GI", "ACTIVE", "MMA · Adulto · Gi · Seg e Qua 19h, Sex 20h30", "5 20:30", "1 19:00", "3 19:00"),
                "-|-|MMA · Adulto · Seg e Qua 19h, Sex 20h30");
        expected.put(klass(other, "Boxe", false, "GI", "ACTIVE", "Boxe · Gi · Sáb 10h", "6 10:00"), "-|-|Boxe · Sáb 10h");
        // Sem Gi nem No-Gi, o nome gravado não é refeito.
        UUID untouched = klass(a, "Muay Thai", false, null, "ACTIVE", "Nome Antigo", "1 19:00");

        jdbc.execute("create role v163_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v163_check owner to v163_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v163_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v163_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v163_check'::regnamespace loop
                        execute format('alter routine %s owner to v163_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v163_owner").target("163").load().migrate();

        expected.forEach((id, value) -> {
            assertThat(row(id)).isEqualTo(value);
            String name = value.substring(value.lastIndexOf('|') + 1);
            assertThat(name.replaceAll(" \\(\\d+\\)$", "")).as("mesmo texto do servidor").isEqualTo(generated(id));
            assertThat(jdbc.queryForObject("select name_key from " + S + "training_class where id = ?", String.class, id)).isEqualTo(Modalities.normalize(name));
        });
        assertThat(row(untouched)).isEqualTo("-|-|Nome Antigo");
        assertThat(jdbc.queryForObject("select count(*) from (select 1 from " + S + "training_class where status = 'ACTIVE' group by unit_id, name_key having count(*) > 1) x",
                Integer.class)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from " + S + "modality_style", Integer.class)).isEqualTo(29);
        assertThat(jdbc.queryForObject("select count(*) from information_schema.columns where table_schema = 'v163_check' and table_name = 'training_class' "
                + "and column_name = 'variation'", Integer.class)).isZero();
        assertThat(jdbc.queryForList("select relname from pg_class where relnamespace = 'v163_check'::regnamespace and relrowsecurity and relforcerowsecurity "
                + "and relname in ('age_range', 'training_class', 'training_class_schedule') order by relname", String.class))
                .containsExactly("age_range", "training_class", "training_class_schedule");
    }
}
