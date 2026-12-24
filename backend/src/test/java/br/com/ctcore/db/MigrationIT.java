package br.com.ctcore.db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.exception.FlywayValidateException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

class MigrationIT extends PostgresIT {

    JdbcTemplate jdbc = adminJdbc();
    @Autowired ObjectMapper mapper;
    @Autowired Clock clock;

    @Test
    @DisplayName("CA2: a V1 foi aplicada com sucesso ao subir a aplicação")
    void v1Applied() {
        Boolean success = jdbc.queryForObject(
                "select success from flyway_schema_history where version = '1'", Boolean.class);
        assertThat(success).isTrue();
    }

    @Test
    @DisplayName("RNF-30 / CA3: migração já aplicada com conteúdo alterado faz a subida falhar por checksum")
    void changedMigrationFailsValidation() {
        Flyway flyway = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("checksum_check").createSchemas(true)
                .locations("classpath:db/migration")
                .validateOnMigrate(true)
                .load();
        flyway.migrate();
        jdbc.update("update checksum_check.flyway_schema_history set checksum = checksum + 1 where version = '1'");

        assertThatThrownBy(flyway::migrate).isInstanceOf(FlywayValidateException.class);
    }

    @Test
    @DisplayName("#758 CA4: a V59 tira a coluna color e a restrição, sem mudar o resto da linha")
    void v59DropsOrganizationColor() {
        jdbc.execute("drop schema if exists v59_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v59_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("58").load().migrate();
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v59_check.organization (id, name, color, holder_document, logo_url) "
                + "values (?, 'Academia Fictícia', '#1a56db', '11222333000181', 'logo-ficticia.png')", id);
        String before = jdbc.queryForObject("select (to_jsonb(o) - 'color')::text from v59_check.organization o where id = ?", String.class, id);

        config.target("59").load().migrate();

        assertThat(jdbc.queryForObject("select to_jsonb(o)::text from v59_check.organization o where id = ?", String.class, id))
                .isEqualTo(before);
        assertThat(jdbc.queryForList("select column_name from information_schema.columns "
                + "where table_schema = 'v59_check' and table_name = 'organization'", String.class))
                .contains("name", "holder_document", "logo_url").doesNotContain("color");
        assertThat(jdbc.queryForList("select conname from pg_constraint where conrelid = 'v59_check.organization'::regclass", String.class))
                .contains("organization_holder_format").doesNotContain("organization_color_format");
    }

    @Test
    @DisplayName("#638 CA6: a V66 converte reminder_days em quatro chaves e dias, tira a coluna e o banco recusa dia inválido ou repetido")
    void v66ReminderSwitches() {
        jdbc.execute("drop schema if exists v66_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v66_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("65").load().migrate();
        UUID org = UUID.randomUUID();
        jdbc.update("insert into v66_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        // lista antiga -> antes (chave, dia), no dia, 1º depois (chave, dia), 2º depois (chave, dia)
        var cases = new java.util.LinkedHashMap<String, String>();
        cases.put("{-3,0,3,10}", "t,3,t,t,3,t,10");
        cases.put("{0,10}", "f,3,t,f,3,t,10");
        cases.put("{}", "f,3,f,f,3,f,10");
        cases.put("{-1,5}", "t,1,f,t,5,f,10");
        cases.put("{-5,-3,3,7,15}", "t,3,f,t,3,t,7");
        var units = new java.util.LinkedHashMap<String, UUID>();
        cases.keySet().forEach(list -> {
            UUID unit = UUID.randomUUID();
            units.put(list, unit);
            jdbc.update("insert into v66_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
            jdbc.update("insert into v66_check.unit_settings (organization_id, unit_id, reminder_days) values (?, ?, cast(? as integer[]))", org, unit, list);
        });

        config.target("66").load().migrate();

        cases.forEach((list, expected) -> assertThat(jdbc.queryForObject("select concat_ws(',', reminder_before_enabled, reminder_before_days, "
                + "reminder_due_enabled, reminder_after_first_enabled, reminder_after_first_days, reminder_after_second_enabled, "
                + "reminder_after_second_days) from v66_check.unit_settings where unit_id = ?", String.class, units.get(list))).as(list).isEqualTo(expected));
        assertThat(jdbc.queryForList("select column_name from information_schema.columns "
                + "where table_schema = 'v66_check' and table_name = 'unit_settings'", String.class)).doesNotContain("reminder_days");
        for (String bad : new String[] {"reminder_before_days = 0", "reminder_before_days = 31", "reminder_after_first_days = 61",
                "reminder_after_second_days = 0", "reminder_after_first_days = 10"}) {
            assertThatThrownBy(() -> jdbc.update("update v66_check.unit_settings set " + bad + " where unit_id = ?", units.get("{}"))).as(bad)
                    .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        }
    }

    @Test
    @DisplayName("#651 CA14: a V69 dá a cada unidade o dia mais usado das modalidades ativas (empate: o menor; 1 a 4 vira 5; sem modalidade: 10) e não muda as mensalidades")
    void v69UnitDueDay() {
        jdbc.execute("drop schema if exists v69_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v69_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("68").load().migrate();
        UUID org = UUID.randomUUID();
        var days = new java.util.LinkedHashMap<String, int[]>();
        days.put("A", new int[] {5, 5, 15});
        days.put("B", new int[] {10, 15});
        days.put("C", new int[] {1});
        days.put("D", new int[] {});
        var units = new java.util.LinkedHashMap<String, UUID>();
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                // Só para montar o cenário: sem as chaves estrangeiras de aluno, turma e plano, que não importam aqui.
                st.execute("set session_replication_role = replica");
                st.execute("insert into v69_check.organization (id, name) values ('" + org + "', 'Academia Fictícia')");
                for (var e : days.entrySet()) {
                    UUID unit = UUID.randomUUID();
                    units.put(e.getKey(), unit);
                    String ids = "'" + org + "', gen_random_uuid(), gen_random_uuid(), '" + unit + "', gen_random_uuid(), gen_random_uuid(), gen_random_uuid()";
                    String columns = "(id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, due_day, status, started_at";
                    st.execute("insert into v69_check.unit (id, organization_id, name, short_name) values ('" + unit + "', '" + org + "', 'Unidade', 'u-" + unit + "')");
                    st.execute("insert into v69_check.unit_settings (organization_id, unit_id) values ('" + org + "', '" + unit + "')");
                    for (int day : e.getValue()) {
                        st.execute("insert into v69_check.enrollment_modality " + columns + ") values (gen_random_uuid(), " + ids + ", " + day + ", 'ACTIVE', now())");
                    }
                    // Modalidade encerrada não conta para a moda.
                    st.execute("insert into v69_check.enrollment_modality " + columns + ", ended_at) values (gen_random_uuid(), " + ids + ", 20, 'ENDED', now(), now())");
                    st.execute("insert into v69_check.charge (id, organization_id, unit_id, student_id, type, reference_month, due_on, amount_cents) "
                            + "values (gen_random_uuid(), '" + org + "', '" + unit + "', gen_random_uuid(), 'MONTHLY', date '2027-02-01', date '2027-02-03', 15000)");
                }
                st.execute("set session_replication_role = origin");
            }
            return null;
        });
        String charges = "select string_agg(due_on || ':' || amount_cents, ',' order by unit_id) from v69_check.charge";
        String before = jdbc.queryForObject(charges, String.class);

        config.target("69").load().migrate();

        var expected = java.util.Map.of("A", 5, "B", 10, "C", 5, "D", 10);
        expected.forEach((unit, day) -> assertThat(jdbc.queryForObject("select due_day from v69_check.unit_settings where unit_id = ?", Integer.class,
                units.get(unit))).as(unit).isEqualTo(day));
        assertThat(jdbc.queryForObject(charges, String.class)).isEqualTo(before);
        assertThat(jdbc.queryForList("select table_name || '.' || column_name from information_schema.columns where table_schema = 'v69_check' "
                + "and column_name in ('due_days', 'due_day', 'next_charge_due_on')", String.class)).containsExactly("unit_settings.due_day");
        for (String bad : new String[] {"due_day = 4", "due_day = 29", "due_day = null"}) {
            assertThatThrownBy(() -> jdbc.update("update v69_check.unit_settings set " + bad + " where unit_id = ?", units.get("A"))).as(bad)
                    .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        }
    }

    @Test
    @DisplayName("#652 CA12: a V70 dá às unidades existentes a data de entrada da organização; a coluna é obrigatória e, sem valor, vale o agora")
    void v70UnitCreatedAt() {
        jdbc.execute("drop schema if exists v70_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v70_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("69").load().migrate();
        UUID org = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        jdbc.update("insert into v70_check.organization (id, name, joined_at) values (?, 'Academia Fictícia', timestamptz '2026-01-05 12:00:00+00')", org);
        jdbc.update("insert into v70_check.organization (id, name, joined_at) values (?, 'Academia Outra', timestamptz '2026-03-01 12:00:00+00')", other);
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        UUID third = UUID.randomUUID();
        jdbc.update("insert into v70_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", first, org, "u-" + first);
        jdbc.update("insert into v70_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", second, org, "u-" + second);
        jdbc.update("insert into v70_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", third, other, "u-" + third);

        config.target("70").load().migrate();

        String createdAt = "select created_at = timestamptz '%s' from v70_check.unit where id = ?";
        assertThat(jdbc.queryForObject(createdAt.formatted("2026-01-05 12:00:00+00"), Boolean.class, first)).isTrue();
        assertThat(jdbc.queryForObject(createdAt.formatted("2026-01-05 12:00:00+00"), Boolean.class, second)).isTrue();
        assertThat(jdbc.queryForObject(createdAt.formatted("2026-03-01 12:00:00+00"), Boolean.class, third)).isTrue();
        UUID fresh = UUID.randomUUID();
        jdbc.update("insert into v70_check.unit (id, organization_id, name, short_name) values (?, ?, 'Nova', ?)", fresh, org, "u-" + fresh);
        assertThat(jdbc.queryForObject("select created_at is not null from v70_check.unit where id = ?", Boolean.class, fresh)).isTrue();
        assertThatThrownBy(() -> jdbc.update("update v70_check.unit set created_at = null where id = ?", first))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("#653 CA8: a V71 recalcula os nomes, dá a faixa etária citada no nome a quem colide, desativa o que ainda colide e recusa repetição e frequência 4")
    void v71PlanGeneratedName() {
        jdbc.execute("drop schema if exists v71_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v71_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("70").load().migrate();
        UUID org = UUID.randomUUID();
        UUID unit = UUID.randomUUID();
        UUID infantil = UUID.randomUUID();
        jdbc.update("insert into v71_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v71_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
        jdbc.update("insert into v71_check.age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, 'Infantil', 'infantil', 4, 12)",
                infantil, org);
        UUID jj = jdbc.queryForObject("select id from v71_check.modality where name = 'Jiu-Jitsu'", UUID.class);
        UUID judo = jdbc.queryForObject("select id from v71_check.modality where name = 'Judô'", UUID.class);
        String insert = "insert into v71_check.plan (id, organization_id, unit_id, modality_id, name, name_key, value_cents, weekly_frequency, created_at) "
                + "values (?, ?, ?, ?, ?, lower(?), 15000, ?, timestamptz '2026-01-01 00:00:00+00' + ? * interval '1 day')";
        UUID adult = UUID.randomUUID();
        UUID kids = UUID.randomUUID();
        UUID turmaB = UUID.randomUUID();
        UUID free = UUID.randomUUID();
        jdbc.update(insert, adult, org, unit, jj, "Jiu-Jitsu 2x", "Jiu-Jitsu 2x", 2, 0);
        jdbc.update(insert, kids, org, unit, jj, "Jiu-Jitsu Infantil 2x", "Jiu-Jitsu Infantil 2x", 2, 1);
        jdbc.update(insert, turmaB, org, unit, jj, "Jiu-Jitsu Turma B 2x", "Jiu-Jitsu Turma B 2x", 2, 2);
        jdbc.update(insert, free, org, unit, judo, "Judô livre", "judo livre", null, 3);

        config.target("71").load().migrate();

        String row = "select concat_ws('|', name, name_key, status, age_range_id) from v71_check.plan where id = ?";
        assertThat(jdbc.queryForObject(row, String.class, adult)).isEqualTo("Jiu-Jitsu · 2x por semana|jiu-jitsu · 2x por semana|ACTIVE");
        assertThat(jdbc.queryForObject(row, String.class, kids))
                .isEqualTo("Jiu-Jitsu · 2x por semana · Infantil|jiu-jitsu · 2x por semana · infantil|ACTIVE|" + infantil);
        assertThat(jdbc.queryForObject(row, String.class, turmaB)).isEqualTo("Jiu-Jitsu · 2x por semana|jiu-jitsu · 2x por semana|INACTIVE");
        assertThat(jdbc.queryForObject(row, String.class, free)).isEqualTo("Judô · Livre|judo · livre|ACTIVE");
        assertThatThrownBy(() -> jdbc.update("update v71_check.plan set status = 'ACTIVE' where id = ?", turmaB))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("update v71_check.plan set weekly_frequency = 4 where id = ?", free))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        jdbc.update("update v71_check.plan set weekly_frequency = 1 where id = ?", free);
    }

    @Test
    @DisplayName("#654 CA8: a V72 passa o desconto de professor a \"Professor da academia\", tira a coluna teacher_id e apaga e recusa HIGH_BENEFIT")
    void v72BenefitRules() {
        jdbc.execute("drop schema if exists v72_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v72_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("71").load().migrate();
        UUID org = UUID.randomUUID();
        UUID teacherBenefit = UUID.randomUUID();
        UUID plain = UUID.randomUUID();
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                // Só para montar o cenário: sem as chaves estrangeiras de matrícula, aluno, conta, professor e vínculo, que não importam aqui.
                st.execute("set session_replication_role = replica");
                st.execute("insert into v72_check.organization (id, name) values ('" + org + "', 'Academia Fictícia')");
                String insert = "insert into v72_check.benefit (id, organization_id, enrollment_modality_id, student_id, unit_id, type, value, reason, "
                        + "reason_code, granted_by_account_id, status, teacher_id) values ('%s', '" + org + "', gen_random_uuid(), gen_random_uuid(), "
                        + "gen_random_uuid(), 'PERCENT', 30, %s, 'FAMILY', gen_random_uuid(), 'ACTIVE', %s)";
                st.execute(insert.formatted(teacherBenefit, "'Texto antigo'", "gen_random_uuid()"));
                st.execute(insert.formatted(plain, "null", "null"));
                st.execute("insert into v72_check.notification (id, organization_id, link_id, type) values (gen_random_uuid(), '" + org
                        + "', gen_random_uuid(), 'HIGH_BENEFIT')");
                st.execute("set session_replication_role = origin");
            }
            return null;
        });

        config.target("72").load().migrate();

        String row = "select concat_ws('|', reason_code, coalesce(reason, 'null'), status, type, value) from v72_check.benefit where id = ?";
        assertThat(jdbc.queryForObject(row, String.class, teacherBenefit)).isEqualTo("ACADEMY_TEACHER|null|ACTIVE|PERCENT|30");
        assertThat(jdbc.queryForObject(row, String.class, plain)).isEqualTo("FAMILY|null|ACTIVE|PERCENT|30");
        assertThat(jdbc.queryForObject("select count(*) from v72_check.notification where type = 'HIGH_BENEFIT'", Integer.class)).isZero();
        assertThat(jdbc.queryForList("select column_name from information_schema.columns "
                + "where table_schema = 'v72_check' and table_name = 'benefit'", String.class)).contains("reason_code").doesNotContain("teacher_id");
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                st.execute("set session_replication_role = replica");
                assertThatThrownBy(() -> st.execute("insert into v72_check.notification (id, organization_id, link_id, type) values (gen_random_uuid(), '"
                        + org + "', gen_random_uuid(), 'HIGH_BENEFIT')")).isInstanceOf(java.sql.SQLException.class).hasMessageContaining("notification_type_check");
                st.execute("set session_replication_role = origin");
            }
            return null;
        });
    }

    @Test
    @DisplayName("#918 CA2: a V116 dá o código FAMILY ao texto antigo \"Família\" e não mexe em outro texto nem em benefício com código")
    void v116FamilyDiscountReason() throws java.io.IOException {
        jdbc.execute("drop schema if exists v116_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v116_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("115").load().migrate();
        UUID org = UUID.randomUUID();
        String[][] cases = {
                {"'Família'", "null", "FAMILY|null"},
                {"'  FAMÍLIA '", "null", "FAMILY|null"},
                {"'familia'", "null", "FAMILY|null"},
                {"'Situação financeira da família'", "null", "null|Situação financeira da família"},
                {"'Família'", "'OTHER'", "OTHER|Família"}};
        UUID[] ids = new UUID[cases.length];
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                st.execute("set session_replication_role = replica");
                st.execute("insert into v116_check.organization (id, name) values ('" + org + "', 'Academia Fictícia')");
                for (int i = 0; i < cases.length; i++) {
                    ids[i] = UUID.randomUUID();
                    st.execute(("insert into v116_check.benefit (id, organization_id, enrollment_modality_id, student_id, unit_id, type, value, reason, "
                            + "reason_code, granted_by_account_id, status) values ('%s', '%s', gen_random_uuid(), gen_random_uuid(), "
                            + "gen_random_uuid(), 'PERCENT', 30, %s, %s, gen_random_uuid(), 'ACTIVE')").formatted(ids[i], org, cases[i][0], cases[i][1]));
                }
                st.execute("set session_replication_role = origin");
            }
            return null;
        });

        // O script roda como um dono sem superusuário, barrado pela "force row level security": sem tirá-la, o update não acha linha.
        jdbc.execute("create role v116_owner nosuperuser nobypassrls");
        jdbc.execute("grant usage on schema v116_check to v116_owner");
        jdbc.execute("alter table v116_check.benefit owner to v116_owner");
        String script;
        try (var in = getClass().getResourceAsStream("/db/migration/V116__family_discount_reason.sql")) {
            script = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        }
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                st.execute("set role v116_owner");
                st.execute("set search_path to v116_check");
                st.execute(script);
                st.execute("reset search_path");
                st.execute("reset role");
            }
            return null;
        });

        String row = "select concat_ws('|', coalesce(reason_code, 'null'), coalesce(reason, 'null')) from v116_check.benefit where id = ?";
        for (int i = 0; i < cases.length; i++) {
            assertThat(jdbc.queryForObject(row, String.class, ids[i])).as(cases[i][0]).isEqualTo(cases[i][2]);
        }
    }

    @Test
    @DisplayName("#656 CA12: a V73 gera os nomes das turmas, deduz a variação do nome antigo, põe capacidade 30, desativa a que colide e recusa capacidade e variação inválidas")
    void v73ClassGeneratedName() {
        jdbc.execute("drop schema if exists v73_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v73_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("72").load().migrate();
        UUID org = UUID.randomUUID();
        UUID unit = UUID.randomUUID();
        UUID jj = jdbc.queryForObject("select id from v73_check.modality where name = 'Jiu-Jitsu'", UUID.class);
        UUID adult = UUID.randomUUID();
        UUID noGi = UUID.randomUUID();
        UUID turmaB = UUID.randomUUID();
        UUID teacher = UUID.randomUUID();
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                st.execute("insert into v73_check.organization (id, name) values ('" + org + "', 'Academia Fictícia')");
                st.execute("insert into v73_check.unit (id, organization_id, name, short_name) values ('" + unit + "', '" + org + "', 'Unidade', 'u-" + unit + "')");
                st.execute("insert into v73_check.teacher (id, organization_id, name, name_key) values ('" + teacher + "', '" + org + "', 'Prof', 'prof')");
                String insert = "insert into v73_check.training_class (id, organization_id, unit_id, name, name_key, modality_id, capacity, head_teacher_id, created_at) "
                        + "values ('%s', '" + org + "', '" + unit + "', '%s', lower('%s'), '" + jj + "', %s, '" + teacher + "', timestamptz '2026-01-01 00:00:00+00' + %d * interval '1 day')";
                st.execute(insert.formatted(adult, "Jiu-Jitsu Adulto", "Jiu-Jitsu Adulto", "null", 0));
                st.execute(insert.formatted(noGi, "Jiu-Jitsu No-Gi", "Jiu-Jitsu No-Gi", "40", 1));
                st.execute(insert.formatted(turmaB, "Jiu-Jitsu Turma B", "Jiu-Jitsu Turma B", "20", 2));
                for (UUID id : List.of(adult, noGi, turmaB)) {
                    for (int day : new int[] {1, 3}) {
                        st.execute("insert into v73_check.training_class_schedule (organization_id, class_id, weekday, starts_at, ends_at) values ('"
                                + org + "', '" + id + "', " + day + ", '19:00', '20:30')");
                    }
                }
            }
            return null;
        });

        config.target("73").load().migrate();

        String row = "select concat_ws('|', name, name_key, status, capacity, variation) from v73_check.training_class where id = ?";
        assertThat(jdbc.queryForObject(row, String.class, adult)).isEqualTo("Jiu-Jitsu · Seg e Qua 19h|jiu-jitsu · seg e qua 19h|ACTIVE|30");
        assertThat(jdbc.queryForObject(row, String.class, noGi))
                .isEqualTo("Jiu-Jitsu · No-Gi · Seg e Qua 19h|jiu-jitsu · no-gi · seg e qua 19h|ACTIVE|30|NO_GI");
        assertThat(jdbc.queryForObject(row, String.class, turmaB)).isEqualTo("Jiu-Jitsu · Seg e Qua 19h|jiu-jitsu · seg e qua 19h|INACTIVE|20");
        for (String bad : new String[] {"capacity = null", "capacity = 0", "capacity = 31", "variation = 'KIDS'"}) {
            assertThatThrownBy(() -> jdbc.update("update v73_check.training_class set " + bad + " where id = ?", adult)).as(bad)
                    .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        }
        assertThatThrownBy(() -> jdbc.update("update v73_check.training_class set status = 'ACTIVE' where id = ?", turmaB))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("#910 CA5, CA6, CA7: a V110 separa a turma ativa com horários diferentes sem perder aluno, aula, auxiliar nem recesso; a uniforme e a desativada ficam")
    void v110ClassSingleTime() {
        jdbc.execute("drop schema if exists v110_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA)
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v110_check").createSchemas(true)
                .locations("classpath:db/migration");
        config.target("109").load().migrate();
        UUID org = UUID.randomUUID();
        UUID unit = UUID.randomUUID();
        UUID teacher = UUID.randomUUID();
        UUID assistant = UUID.randomUUID();
        UUID split = UUID.randomUUID();
        UUID uniform = UUID.randomUUID();
        UUID inactive = UUID.randomUUID();
        UUID primary = UUID.randomUUID();
        UUID extra = UUID.randomUUID();
        UUID recess = UUID.randomUUID();
        UUID jj = jdbc.queryForObject("select id from v110_check.modality where name = 'Jiu-Jitsu'", UUID.class);
        jdbc.update("insert into v110_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v110_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
        for (UUID id : List.of(teacher, assistant)) {
            jdbc.update("insert into v110_check.teacher (id, organization_id, name, name_key) values (?, ?, 'Prof', ?)", id, org, "prof " + id);
        }
        jdbc.update("insert into v110_check.no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason) values (?, ?, ?, '2026-12-23', '2026-12-23', 'Recesso')",
                recess, org, unit);
        String klass = "insert into v110_check.training_class (id, organization_id, unit_id, name, name_key, modality_id, capacity, head_teacher_id, status) "
                + "values (?, ?, ?, ?, lower(?), ?, 20, ?, ?)";
        jdbc.update(klass, split, org, unit, "Antiga", "Antiga", jj, teacher, "ACTIVE");
        // Já tem o nome que a turma de quarta ganharia: a separada leva " (2)".
        jdbc.update(klass, uniform, org, unit, "Jiu-Jitsu · Qua 17h", "Jiu-Jitsu · Qua 17h", jj, teacher, "ACTIVE");
        jdbc.update(klass, inactive, org, unit, "Desativada", "Desativada", jj, teacher, "INACTIVE");
        String slot = "insert into v110_check.training_class_schedule (organization_id, class_id, weekday, starts_at, ends_at) values (?, ?, ?, ?::time, ?::time)";
        jdbc.update(slot, org, split, 3, "17:00", "18:00");
        jdbc.update(slot, org, split, 6, "09:00", "10:00");
        jdbc.update(slot, org, uniform, 3, "17:00", "18:00");
        jdbc.update(slot, org, inactive, 1, "10:00", "11:00");
        jdbc.update(slot, org, inactive, 2, "12:00", "13:00");
        jdbc.update("insert into v110_check.training_class_assistant (organization_id, class_id, teacher_id) values (?, ?, ?)", org, split, assistant);
        jdbc.update("insert into v110_check.no_class_day_class (organization_id, no_class_day_id, class_id) values (?, ?, ?)", org, recess, split);
        // 2026-12-02 é quarta e 2026-12-05 é sábado; a última foi movida de sábado (12/12) para segunda.
        for (String lesson : new String[] {"'2026-12-02', '17:00', '18:00', null", "'2026-12-05', '09:00', '10:00', null",
                "'2026-12-14', '09:00', '10:00', '2026-12-12'"}) {
            jdbc.update("insert into v110_check.lesson (id, organization_id, unit_id, class_id, teacher_id, lesson_date, starts_at, ends_at, original_date) "
                    + "values (gen_random_uuid(), '" + org + "', '" + unit + "', '" + split + "', '" + teacher + "', " + lesson + ")");
        }
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) c -> {
            try (var st = c.createStatement()) {
                // Só para montar as matrículas: sem as chaves estrangeiras de matrícula, aluno e plano, que não importam aqui.
                st.execute("set session_replication_role = replica");
                String enrollment = "insert into v110_check.enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, "
                        + "plan_id, status, started_at) values ('%s', '" + org + "', gen_random_uuid(), gen_random_uuid(), '" + unit + "', '" + jj + "', '%s', "
                        + "gen_random_uuid(), 'ACTIVE', now())";
                st.execute(enrollment.formatted(primary, split));
                st.execute(enrollment.formatted(extra, uniform));
                st.execute("insert into v110_check.enrollment_modality_class (organization_id, modality_row_id, class_id) values ('" + org + "', '" + extra + "', '" + split + "')");
                st.execute("set session_replication_role = origin");
            }
            return null;
        });

        config.target("110").load().migrate();

        UUID copy = jdbc.queryForObject("select id from v110_check.training_class where id not in (?, ?, ?)", UUID.class, split, uniform, inactive);
        String row = "select concat_ws('|', c.name, c.name_key, c.status, c.unit_id, c.modality_id, c.capacity, c.head_teacher_id, "
                + "(select string_agg(concat_ws(' ', s.weekday, s.starts_at, s.ends_at), ',') from v110_check.training_class_schedule s where s.class_id = c.id), "
                + "(select string_agg(a.teacher_id::text, ',') from v110_check.training_class_assistant a where a.class_id = c.id)) "
                + "from v110_check.training_class c where c.id = ?";
        String same = String.join("|", "ACTIVE", unit.toString(), jj.toString(), "20", teacher.toString());
        // Empate de dias: a original fica com o primeiro da semana.
        assertThat(jdbc.queryForObject(row, String.class, split))
                .isEqualTo("Jiu-Jitsu · Qua 17h (2)|jiu-jitsu · qua 17h (2)|" + same + "|3 17:00:00 18:00:00|" + assistant);
        assertThat(jdbc.queryForObject(row, String.class, copy))
                .isEqualTo("Jiu-Jitsu · Sáb 9h|jiu-jitsu · sab 9h|" + same + "|6 09:00:00 10:00:00|" + assistant);
        assertThat(jdbc.queryForList("select lesson_date || ' ' || class_id from v110_check.lesson order by lesson_date", String.class))
                .containsExactly("2026-12-02 " + split, "2026-12-05 " + copy, "2026-12-14 " + copy);
        assertThat(jdbc.queryForList("select id || ' ' || primary_class_id from v110_check.enrollment_modality", String.class))
                .containsExactlyInAnyOrder(primary + " " + split, extra + " " + uniform);
        assertThat(jdbc.queryForList("select modality_row_id || ' ' || class_id from v110_check.enrollment_modality_class", String.class))
                .containsExactlyInAnyOrder(primary + " " + copy, extra + " " + split, extra + " " + copy);
        assertThat(jdbc.queryForList("select class_id from v110_check.no_class_day_class", UUID.class)).containsExactlyInAnyOrder(split, copy);
        assertThat(jdbc.queryForObject("select name from v110_check.training_class where id = ?", String.class, uniform)).isEqualTo("Jiu-Jitsu · Qua 17h");
        assertThat(jdbc.queryForObject("select concat_ws('|', name, (select count(*) from v110_check.training_class_schedule where class_id = c.id)) "
                + "from v110_check.training_class c where id = ?", String.class, inactive)).isEqualTo("Desativada|2");
    }

    @Test
    @DisplayName("CA4: id uuid gerado pelo banco volta como UUID, diferente a cada linha")
    void uuidGeneratedByDatabase() {
        jdbc.execute("create table it_uuid (id uuid primary key default gen_random_uuid(), n int)");
        jdbc.update("insert into it_uuid (n) values (1), (2)");

        List<UUID> ids = jdbc.queryForList("select id from it_uuid", UUID.class);

        assertThat(ids).hasSize(2).doesNotHaveDuplicates().doesNotContainNull();
    }

    @Test
    @DisplayName("CA5: timestamptz mantém o instante, JSON sai com Z, JVM e Clock em UTC")
    void utcEverywhere() throws Exception {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        jdbc.execute("create table it_time (at timestamptz not null)");
        jdbc.update("insert into it_time (at) values (?)", OffsetDateTime.ofInstant(now, ZoneOffset.ofHours(-3)));

        OffsetDateTime read = jdbc.queryForObject("select at from it_time", OffsetDateTime.class);

        assertThat(read.toInstant()).isEqualTo(now);
        assertThat(mapper.writeValueAsString(now)).endsWith("Z\"");
        assertThat(ZoneId.systemDefault().getId()).isIn("UTC", "Z", "Etc/UTC");
        assertThat(clock.getZone()).isEqualTo(ZoneOffset.UTC);
    }
}
