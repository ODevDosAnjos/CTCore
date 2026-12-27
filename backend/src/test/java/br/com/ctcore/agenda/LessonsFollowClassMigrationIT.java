package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1182 (CA15): a V140 corrige as aulas que já existem, mesmo com dono sem BYPASSRLS. As datas são relativas ao relógio do banco, o que a migração lê. */
class LessonsFollowClassMigrationIT extends PostgresIT {
    static final String S = "v139_check.";
    JdbcTemplate jdbc = adminJdbc();
    UUID org = UUID.randomUUID(), unit = UUID.randomUUID(), modality;
    LocalDate today;

    @BeforeEach
    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v139_check cascade");
        jdbc.execute("drop role if exists v139_owner");
    }

    private UUID teacher(String name, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "teacher (id, organization_id, name, name_key, status) values (?, ?, ?, ?, ?)", id, org, name, name.toLowerCase(), status);
        return id;
    }

    /** Turma todos os dias, no horário dado. */
    private UUID klass(String name, UUID head, String status, String from, String to) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, ?)",
                id, org, unit, name, name.toLowerCase(), modality, head, status);
        for (int d = 1; d <= 7; d++) {
            jdbc.update("insert into " + S + "training_class_schedule (organization_id, class_id, weekday, starts_at, ends_at) values (?, ?, ?, ?, ?)", org, id, d,
                    LocalTime.parse(from), LocalTime.parse(to));
        }
        return id;
    }

    private UUID lesson(UUID klass, UUID teacher, int day, String from, String to) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + S + "lesson (id, organization_id, unit_id, class_id, lesson_date, starts_at, ends_at, teacher_id, title, modality_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                id, org, unit, klass, today.plusDays(day), LocalTime.parse(from), LocalTime.parse(to), teacher, klass == null ? "Evento" : null, klass == null ? modality : null);
        return id;
    }

    private void set(UUID lesson, String values, Object... args) {
        Object[] all = java.util.Arrays.copyOf(args, args.length + 1);
        all[args.length] = lesson;
        jdbc.update("update " + S + "lesson set " + values + " where id = ?", all);
    }

    private String row(UUID lesson) {
        return jdbc.queryForList("select coalesce(t.name, '-') || '|' || l.starts_at || '|' || l.substitute || '|' || l.cancelled from " + S + "lesson l left join " + S
                + "teacher t on t.id = l.teacher_id where l.id = ?", String.class, lesson).stream().findFirst().orElse(null);
    }

    @Test
    @DisplayName("CA15: nenhum dia duplicado, nenhuma aula à frente de turma desativada, com professor inativo ou de outro que não o titular; passadas e em andamento idênticas")
    void fixesWhatExists() {
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v139_check").createSchemas(true).locations("classpath:db/migration");
        config.target("138").load().migrate();
        // Fuso em que agora é meio do dia: a aula de hoje às 00:00 já começou e a de amanhã ainda não, a qualquer hora em que o teste rode.
        String zone = jdbc.queryForObject("select 'Etc/GMT' || case when h > 12 then '+' || (h - 12) when h < 12 then '-' || (12 - h) else '' end "
                + "from (select extract(hour from now() at time zone 'UTC')::int as h) x", String.class);
        today = jdbc.queryForObject("select (now() at time zone ?)::date", LocalDate.class, zone);
        modality = jdbc.queryForObject("select id from " + S + "modality where name = 'Judô'", UUID.class);
        jdbc.update("insert into " + S + "organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into " + S + "unit (id, organization_id, name, short_name, timezone) values (?, ?, 'Unidade', ?, ?)", unit, org, "u-" + unit, zone);
        UUID ana = teacher("Ana", "ACTIVE"), beto = teacher("Beto", "ACTIVE"), ivo = teacher("Ivo", "INACTIVE");
        UUID day = UUID.randomUUID();
        jdbc.update("insert into " + S + "no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason) values (?, ?, ?, ?, ?, 'Recesso')", day, org, unit, today.plusDays(6), today.plusDays(6));

        UUID off = klass("Desativada", ana, "INACTIVE", "19:00", "20:00");
        UUID offPast = lesson(off, ana, -1, "19:00", "20:00"), offRunning = lesson(off, ana, 0, "00:00", "23:59"), offAhead = lesson(off, ana, 1, "19:00", "20:00");

        // Mudou das 19:00 para as 20:00 e trocou de titular (era Beto) antes da correção.
        UUID on = klass("Ativa", ana, "ACTIVE", "20:00", "21:00");
        UUID past = lesson(on, beto, -1, "19:00", "20:00"), running = lesson(on, ivo, 0, "00:00", "23:59");
        UUID plain = lesson(on, beto, 1, "20:00", "21:00");
        UUID cancelled = lesson(on, beto, 2, "19:00", "20:00"), cancelledTwin = lesson(on, ana, 2, "20:00", "21:00");
        set(cancelled, "cancelled = true, cancel_reason = 'Chuva'");
        UUID covered = lesson(on, beto, 3, "19:00", "20:00"), coveredTwin = lesson(on, ana, 3, "20:00", "21:00");
        set(covered, "substitute = true, manually_edited = true, original_date = lesson_date, original_starts_at = starts_at");
        UUID ivoCovers = lesson(on, ivo, 4, "20:00", "21:00"), anaCovers = lesson(on, ana, 5, "20:00", "21:00");
        set(ivoCovers, "substitute = true, manually_edited = true");
        set(anaCovers, "substitute = true, manually_edited = true");
        UUID recessOld = lesson(on, ana, 6, "19:00", "20:00"), recessNew = lesson(on, ana, 6, "20:00", "21:00");
        for (UUID l : List.of(recessOld, recessNew)) set(l, "cancelled = true, cancel_reason = 'Recesso', no_class_day_id = ?", day);
        UUID moved = lesson(on, beto, 8, "09:00", "10:00"), movedTwin = lesson(on, ana, 7, "20:00", "21:00"), dayOfMoved = lesson(on, ana, 8, "20:00", "21:00");
        set(moved, "manually_edited = true, original_date = ?, original_starts_at = time '19:00'", today.plusDays(7));

        UUID headless = klass("Sem titular", ivo, "ACTIVE", "19:00", "20:00");
        UUID waits = lesson(headless, ivo, 1, "19:00", "20:00"), done = lesson(headless, ivo, -1, "19:00", "20:00");
        UUID event = lesson(null, ivo, 1, "10:00", "11:00");
        jdbc.update("insert into " + S + "daily_task_run (task_name, run_date, ran_at) values ('lesson-generation', ?, now())", today);
        String untouched = "select string_agg(l::text, ';' order by l.id) from " + S + "lesson l where lesson_date <= ?";
        String before = jdbc.queryForObject(untouched, String.class, today);

        jdbc.execute("create role v139_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v139_check owner to v139_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v139_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v139_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v139_check'::regnamespace loop
                        execute format('alter routine %s owner to v139_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v139_owner").target("140").load().migrate();

        assertThat(jdbc.queryForObject(untouched, String.class, today)).isEqualTo(before);
        for (UUID kept : List.of(offPast, offRunning, past, running, done)) assertThat(row(kept)).isNotNull();
        for (UUID gone : List.of(offAhead, cancelledTwin, coveredTwin, recessOld, movedTwin)) assertThat(row(gone)).isNull();
        assertThat(row(plain)).isEqualTo("Ana|20:00:00|false|false");
        assertThat(row(cancelled)).isEqualTo("Ana|19:00:00|false|true");
        assertThat(row(covered)).isEqualTo("Beto|19:00:00|true|false");
        assertThat(row(ivoCovers)).isEqualTo("-|20:00:00|true|false");
        assertThat(row(anaCovers)).isEqualTo("Ana|20:00:00|false|false");
        assertThat(row(recessNew)).isEqualTo("Ana|20:00:00|false|true");
        assertThat(row(moved)).isEqualTo("Ana|09:00:00|false|false");
        assertThat(row(dayOfMoved)).isEqualTo("Ana|20:00:00|false|false");
        assertThat(row(waits)).isEqualTo("-|19:00:00|false|false");
        assertThat(row(event)).isEqualTo("-|10:00:00|false|false");
        assertThat(jdbc.queryForObject("select count(*) from (select 1 from " + S + "lesson where lesson_date > ? and class_id is not null group by class_id, coalesce(original_date, lesson_date) "
                + "having count(*) > 1) x", Integer.class, today)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from " + S + "daily_task_run where task_name = 'lesson-generation'", Integer.class)).isZero();
        assertThat(jdbc.queryForList("select relname from pg_class where relnamespace = 'v139_check'::regnamespace and relrowsecurity and relforcerowsecurity "
                + "and relname in ('lesson', 'training_class', 'training_class_schedule', 'teacher', 'unit') order by relname", String.class))
                .containsExactly("lesson", "teacher", "training_class", "training_class_schedule", "unit");
    }
}
