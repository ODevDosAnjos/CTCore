package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-AGE-03: PUT /agenda/lessons/{id} com banco real. */
class AgendaLessonEditIT extends AgendaBase {
    @Autowired ObjectMapper json;
    @Autowired LessonGenerator generator;
    @Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    static final br.com.ctcore.audit.AuditActor SYSTEM = new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.SYSTEM, null, null);

    static final String NO_AGENDA_EDIT = "update unit_settings set teacher_permissions = '{true,false,true,true,false}' where unit_id = ?";

    private static Map<String, Object> body(String scope, LocalDate date, String from, String to, UUID teacher) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("scope", scope);
        m.put("date", date == null ? null : date.toString());
        m.put("startsAt", from);
        m.put("endsAt", to);
        m.put("teacherId", teacher == null ? null : teacher.toString());
        return m;
    }

    private MockHttpServletResponse put(Object id, Map<String, Object> body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/agenda/lessons/" + id).contentType("application/json").content(json.writeValueAsString(body)),
                who).getResponse();
    }

    private JsonNode ok(MockHttpServletResponse r) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private String field(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString()).path("fields").path(0).path("field").asText();
    }

    private String row(UUID id) {
        return adminJdbc().queryForObject("select lesson_date || ' ' || starts_at || ' ' || ends_at || ' ' || substitute || ' ' || manually_edited "
                + "from lesson where id = ?", String.class, id);
    }

    @Test
    @DisplayName("RN-AGE-04: FOLLOWING mantém o substituto das aulas que já o têm; followingEdited é igual às aulas que a edição regrava ou preserva dentre as já alteradas")
    void followingKeepsSubstitutesAndCountMatches() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID beto = teacher(t, "Beto", null);
        UUID caio = teacher(t, "Caio", null);
        UUID judo = modality(t, "Judô");
        for (UUID p : new UUID[] {beto, caio}) {
            adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0)", t.orgId(), p, judo);
        }
        UUID c = klass(t, "Judô", judo, ana, "ACTIVE");
        UUID other = klass(t, "Outra", judo, ana, "ACTIVE");
        UUID cur = lesson(t, c, ana, TODAY.plusDays(7), "19:00", "20:00", false, false);
        UUID edited = lesson(t, c, ana, TODAY.plusDays(14), "19:00", "20:00", false, true);
        UUID covered = lesson(t, c, beto, TODAY.plusDays(21), "19:00", "20:00", false, true);
        adminJdbc().update("update lesson set substitute = true where id = ?", covered);
        UUID plain = lesson(t, c, ana, TODAY.plusDays(28), "19:00", "20:00", false, false);
        UUID cancelled = lesson(t, c, ana, TODAY.plusDays(35), "19:00", "20:00", true, true);
        UUID elsewhere = lesson(t, other, ana, TODAY.plusDays(14), "19:00", "20:00", false, true);
        UUID past = lesson(t, c, ana, TODAY.minusDays(7), "19:00", "20:00", false, true);
        var coord = who(t, Role.COORDINATOR);

        int shown = ok(call(MockMvcRequestBuilders.get("/api/v1/agenda/lessons/" + cur), coord).getResponse()).get("followingEdited").asInt();
        Set<UUID> flagged = new java.util.HashSet<>(adminJdbc().queryForList("select id from lesson where class_id = ? and lesson_date > ? and not cancelled and (manually_edited or substitute)",
                UUID.class, c, TODAY.plusDays(7)));
        assertThat(flagged).containsExactlyInAnyOrder(edited, covered);
        assertThat(shown).isEqualTo(flagged.size());

        ok(put(cur, body("FOLLOWING", TODAY.plusDays(8), "20:00", "21:00", caio), coord));

        assertThat(row(cur)).isEqualTo(TODAY.plusDays(8) + " 20:00:00 21:00:00 true true");
        assertThat(row(edited)).isEqualTo(TODAY.plusDays(15) + " 20:00:00 21:00:00 true true");
        assertThat(row(covered)).isEqualTo(TODAY.plusDays(22) + " 20:00:00 21:00:00 true true");
        assertThat(row(plain)).isEqualTo(TODAY.plusDays(29) + " 20:00:00 21:00:00 true true");
        assertThat(teacherOf(edited)).isEqualTo(caio);
        assertThat(teacherOf(covered)).isEqualTo(beto);
        assertThat(teacherOf(plain)).isEqualTo(caio);
        assertThat(row(cancelled)).startsWith(TODAY.plusDays(35) + " 19:00:00");
        assertThat(row(elsewhere)).startsWith(TODAY.plusDays(14) + " 19:00:00");
        assertThat(row(past)).startsWith(TODAY.minusDays(7) + " 19:00:00");

        Set<UUID> touched = new java.util.HashSet<>(adminJdbc().queryForList("select id from lesson where class_id = ? and original_date is not null and id <> ?", UUID.class, c, cur));
        assertThat(touched).containsExactlyInAnyOrder(edited, covered, plain);
        touched.retainAll(flagged);
        assertThat(touched).hasSize(shown);
    }

    private UUID teacherOf(UUID lesson) {
        return adminJdbc().queryForObject("select teacher_id from lesson where id = ?", UUID.class, lesson);
    }

    @Test
    @DisplayName("RN-PRO-09, RN-AGE-08: o professor da aula, inclusive o titular, ensina a modalidade; titular que deixou de ensinar não é aceito")
    void headMustTeachTheModality() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID judo = modality(t, "Judô");
        UUID c = klass(t, "Judô", judo, ana, "ACTIVE");
        UUID l = lesson(t, c, ana, TODAY.plusDays(3), "19:00", "20:00", false, false);
        var coord = who(t, Role.COORDINATOR);
        assertThat(put(l, body("THIS", TODAY.plusDays(3), "20:00", "21:00", ana), coord).getStatus()).isEqualTo(200);
        adminJdbc().update("delete from teacher_modality where teacher_id = ?", ana);
        var refused = put(l, body("THIS", TODAY.plusDays(3), "19:00", "20:00", ana), coord);
        assertThat(refused.getStatus()).isEqualTo(422);
        assertThat(field(refused)).isEqualTo("teacherId");
    }

    @Test
    @DisplayName("RN-AGE-04: CA1, CA3, CA8: THIS muda só a aula, marca edição, troca professor sem mudar o titular e audita")
    void thisLesson() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID beto = teacher(t, "Beto", null);
        UUID judo = modality(t, "Judô");
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id) values (?, ?, ?)", t.orgId(), beto, judo);
        UUID c = klass(t, "Judô", judo, ana, "ACTIVE");
        UUID l1 = lesson(t, c, ana, TODAY.plusDays(3), "19:00", "20:00", false, false);
        UUID l2 = lesson(t, c, ana, TODAY.plusDays(10), "19:00", "20:00", false, false);
        var coord = who(t, Role.COORDINATOR);

        JsonNode d = ok(put(l1, body("THIS", TODAY.plusDays(4), "18:00", "19:30", beto), coord));
        assertThat(d.get("date").asText()).isEqualTo(TODAY.plusDays(4).toString());
        assertThat(d.get("startsAt").asText()).isEqualTo("18:00");
        assertThat(d.get("substitute").asBoolean()).isTrue();
        assertThat(d.get("head").get("name").asText()).isEqualTo("Ana");
        assertThat(row(l1)).endsWith("true true");
        assertThat(adminJdbc().queryForObject("select title from lesson where id = ?", String.class, l1)).as("issue 655 CA12: aula de turma não ganha título").isNull();
        assertThat(row(l2)).isEqualTo(TODAY.plusDays(10) + " 19:00:00 20:00:00 false false");
        assertThat(adminJdbc().queryForObject("select head_teacher_id from training_class where id = ?", UUID.class, c)).isEqualTo(ana);
        String after = adminJdbc().queryForObject("select after_data::text from audit_log where action = 'lesson.updated' and entity_id = ?",
                String.class, l1.toString());
        assertThat(after).contains("THIS", "18:00");
        assertThat(adminJdbc().queryForObject("select original_date from lesson where id = ?", LocalDate.class, l1)).isEqualTo(TODAY.plusDays(3));

        assertThat(ok(put(l1, body("THIS", TODAY.plusDays(4), "18:00", "19:30", ana), coord)).get("substitute").asBoolean()).isFalse();
        // D6: o horário original continua o mesmo depois de outra edição
        assertThat(adminJdbc().queryForObject("select original_date from lesson where id = ?", LocalDate.class, l1)).isEqualTo(TODAY.plusDays(3));
    }

    @Test
    @DisplayName("D6: o gerador não recria o horário antigo de uma aula editada")
    void generatorKeepsMovedLesson() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID c = klass(t, "Judô", modality(t, "Judô"), ana, "ACTIVE");
        LocalDate day = TODAY.plusDays(3);
        slot(t, c, day.getDayOfWeek().getValue(), "19:00", "20:00");
        UUID l = lesson(t, c, ana, day, "19:00", "20:00", false, false);
        ok(put(l, body("THIS", day.plusDays(1), "19:00", "20:00", ana), who(t, Role.COORDINATOR)));
        transactions.provision(t.orgId(), () -> generator.forOrganization(t.orgId(), NOW, SYSTEM, "DAILY_JOB"));
        assertThat(adminJdbc().queryForObject("select count(*) from lesson where class_id = ? and lesson_date = ?", Integer.class, c, day.plusDays(1))).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from lesson where class_id = ? and lesson_date = ?", Integer.class, c, day)).isZero();
    }

    @Test
    @DisplayName("RN-AGE-04: CA2: FOLLOWING desloca as seguintes, preserva cancelada e anterior; colisão dá 409 e nada muda")
    void following() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID c = klass(t, "Judô", modality(t, "Judô"), ana, "ACTIVE");
        UUID l1 = lesson(t, c, ana, TODAY.plusDays(7), "19:00", "20:00", false, false);
        UUID l2 = lesson(t, c, ana, TODAY.plusDays(14), "19:00", "20:00", false, false);
        UUID l3 = lesson(t, c, ana, TODAY.plusDays(21), "19:00", "20:00", false, false);
        UUID cancelled = lesson(t, c, ana, TODAY.plusDays(28), "19:00", "20:00", true, false);
        UUID l4 = lesson(t, c, ana, TODAY.plusDays(35), "19:00", "20:00", false, false);
        var coord = who(t, Role.COORDINATOR);

        ok(put(l2, body("FOLLOWING", TODAY.plusDays(15), "20:00", "21:00", ana), coord));
        assertThat(row(l1)).isEqualTo(TODAY.plusDays(7) + " 19:00:00 20:00:00 false false");
        assertThat(row(l2)).isEqualTo(TODAY.plusDays(15) + " 20:00:00 21:00:00 false true");
        assertThat(row(l3)).isEqualTo(TODAY.plusDays(22) + " 20:00:00 21:00:00 false true");
        assertThat(row(cancelled)).startsWith(TODAY.plusDays(28) + " 19:00:00");
        assertThat(row(l4)).isEqualTo(TODAY.plusDays(36) + " 20:00:00 21:00:00 false true");

        // +7 dias: cada aula passa pela data da seguinte, mas a operação termina sem colisão
        ok(put(l2, body("FOLLOWING", TODAY.plusDays(22), "20:00", "21:00", ana), coord));
        assertThat(row(l2)).startsWith(TODAY.plusDays(22) + " 20:00:00");
        assertThat(row(l3)).startsWith(TODAY.plusDays(29) + " 20:00:00");

        // colisão real: a última aula iria para o dia e início de outra aula da turma; nenhuma muda
        assertThat(row(l4)).startsWith(TODAY.plusDays(43) + " 20:00:00");
        lesson(t, c, ana, TODAY.plusDays(51), "20:00", "21:00", true, false);
        var clash = put(l2, body("FOLLOWING", TODAY.plusDays(30), "20:00", "21:00", ana), coord);
        assertThat(clash.getStatus()).isEqualTo(409);
        assertThat(row(l2)).startsWith(TODAY.plusDays(22) + " 20:00:00");
        assertThat(row(l3)).startsWith(TODAY.plusDays(29) + " 20:00:00");
        assertThat(row(l4)).startsWith(TODAY.plusDays(43) + " 20:00:00");
    }

    /** A data do dia {@code day} na semana {@code week} (0 é a que começa na próxima segunda, 21/06/2027; hoje é quarta, 16/06/2027). */
    private static LocalDate on(DayOfWeek day, int week) {
        return TODAY.with(TemporalAdjusters.next(DayOfWeek.MONDAY)).plusDays(day.getValue() - 1).plusWeeks(week);
    }

    private UUID[] lessons(Tenant t, UUID klass, UUID teacher, DayOfWeek day, String from, String to) {
        return new UUID[] {lesson(t, klass, teacher, on(day, 0), from, to, false, false), lesson(t, klass, teacher, on(day, 1), from, to, false, false)};
    }

    private String at(LocalDate date, String from, String to) {
        return date + " " + from + ":00 " + to + ":00";
    }

    @Test
    @DisplayName("RN-AGE-04 (issue 1282): em FOLLOWING o horário novo vale só nos dias de mesmo horário; professor e data valem para todas; vale o dia original")
    void followingWithHoursPerDay() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID beto = teacher(t, "Beto", null);
        UUID judo = modality(t, "Judô");
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id) values (?, ?, ?)", t.orgId(), beto, judo);
        UUID c = klass(t, "Judô", judo, ana, "ACTIVE");
        slot(t, c, 1, "19:00", "20:00");
        slot(t, c, 3, "19:00", "20:00");
        slot(t, c, 5, "20:00", "21:00");
        UUID[] mon = lessons(t, c, ana, DayOfWeek.MONDAY, "19:00", "20:00");
        UUID[] wed = lessons(t, c, ana, DayOfWeek.WEDNESDAY, "19:00", "20:00");
        UUID[] fri = lessons(t, c, ana, DayOfWeek.FRIDAY, "20:00", "21:00");
        var coord = who(t, Role.COORDINATOR);

        // Só o professor da segunda: a sexta continua às 20h.
        ok(put(mon[0], body("FOLLOWING", on(DayOfWeek.MONDAY, 0), "19:00", "20:00", beto), coord));
        assertThat(row(fri[0])).isEqualTo(at(on(DayOfWeek.FRIDAY, 0), "20:00", "21:00") + " true true");
        assertThat(row(fri[1])).isEqualTo(at(on(DayOfWeek.FRIDAY, 1), "20:00", "21:00") + " true true");
        assertThat(row(wed[1])).isEqualTo(at(on(DayOfWeek.WEDNESDAY, 1), "19:00", "20:00") + " true true");
        assertThat(teacherOf(fri[1])).isEqualTo(beto);

        // Mudar a hora da segunda vale nela e na quarta, que têm o mesmo horário; a data desloca todas.
        ok(put(mon[0], body("FOLLOWING", on(DayOfWeek.MONDAY, 0).plusDays(1), "18:00", "19:00", ana), coord));
        assertThat(row(mon[0])).startsWith(at(on(DayOfWeek.MONDAY, 0).plusDays(1), "18:00", "19:00"));
        assertThat(row(mon[1])).startsWith(at(on(DayOfWeek.MONDAY, 1).plusDays(1), "18:00", "19:00"));
        assertThat(row(wed[0])).startsWith(at(on(DayOfWeek.WEDNESDAY, 0).plusDays(1), "18:00", "19:00"));
        assertThat(row(fri[0])).startsWith(at(on(DayOfWeek.FRIDAY, 0).plusDays(1), "20:00", "21:00"));
        assertThat(teacherOf(fri[0])).as("RN-AGE-04: a sexta já tem substituto gravado e o mantém").isEqualTo(beto);
        assertThat(teacherOf(mon[1])).isEqualTo(beto);

        // Depois de deslocada, a aula continua valendo pelo dia original: a sexta (agora no sábado) fica às 20h.
        ok(put(mon[0], body("FOLLOWING", on(DayOfWeek.MONDAY, 0).plusDays(1), "17:00", "18:00", ana), coord));
        assertThat(row(wed[1])).startsWith(at(on(DayOfWeek.WEDNESDAY, 1).plusDays(1), "17:00", "18:00"));
        assertThat(row(fri[1])).startsWith(at(on(DayOfWeek.FRIDAY, 1).plusDays(1), "20:00", "21:00"));
    }

    @Test
    @DisplayName("RN-AGE-04 (issue 1282): aula repetida é conferida com o horário que cada aula vai ter")
    void followingClashUsesOwnHours() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID c = klass(t, "Judô", modality(t, "Judô"), ana, "ACTIVE");
        slot(t, c, 1, "19:00", "20:00");
        slot(t, c, 5, "20:00", "21:00");
        UUID mon = lesson(t, c, ana, on(DayOfWeek.MONDAY, 0), "19:00", "20:00", false, false);
        UUID fri = lesson(t, c, ana, on(DayOfWeek.FRIDAY, 0), "20:00", "21:00", false, false);
        lesson(t, c, ana, on(DayOfWeek.FRIDAY, 0).plusDays(1), "20:00", "21:00", true, false);

        var clash = put(mon, body("FOLLOWING", on(DayOfWeek.MONDAY, 0).plusDays(1), "19:00", "20:00", ana), who(t, Role.COORDINATOR));

        assertThat(clash.getStatus()).as(clash.getContentAsString()).isEqualTo(409);
        assertThat(row(mon)).startsWith(at(on(DayOfWeek.MONDAY, 0), "19:00", "20:00"));
        assertThat(row(fri)).startsWith(at(on(DayOfWeek.FRIDAY, 0), "20:00", "21:00"));
    }

    @Test
    @DisplayName("RN-AGE-04 (issue 1282): aula de dia que saiu da turma leva o horário só às do mesmo dia da semana")
    void followingFromRemovedDay() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID c = klass(t, "Judô", modality(t, "Judô"), ana, "ACTIVE");
        slot(t, c, 1, "19:00", "20:00");
        slot(t, c, 5, "20:00", "21:00");
        UUID[] tue = lessons(t, c, ana, DayOfWeek.TUESDAY, "07:00", "08:00");
        UUID mon = lesson(t, c, ana, on(DayOfWeek.MONDAY, 1), "19:00", "20:00", false, false);
        UUID fri = lesson(t, c, ana, on(DayOfWeek.FRIDAY, 0), "20:00", "21:00", false, false);

        ok(put(tue[0], body("FOLLOWING", on(DayOfWeek.TUESDAY, 0), "06:00", "07:00", ana), who(t, Role.COORDINATOR)));

        assertThat(row(tue[1])).startsWith(at(on(DayOfWeek.TUESDAY, 1), "06:00", "07:00"));
        assertThat(row(mon)).startsWith(at(on(DayOfWeek.MONDAY, 1), "19:00", "20:00"));
        assertThat(row(fri)).startsWith(at(on(DayOfWeek.FRIDAY, 0), "20:00", "21:00"));
    }

    @Test
    @DisplayName("RN-AGE-04 (issue 1282): turma de um horário só continua como antes: o horário novo vale em todas as seguintes, até na de dia que saiu")
    void followingWithOneTime() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID c = klass(t, "Judô", modality(t, "Judô"), ana, "ACTIVE");
        slot(t, c, 1, "19:00", "20:00");
        slot(t, c, 5, "19:00", "20:00");
        UUID mon = lesson(t, c, ana, on(DayOfWeek.MONDAY, 0), "19:00", "20:00", false, false);
        UUID fri = lesson(t, c, ana, on(DayOfWeek.FRIDAY, 0), "19:00", "20:00", false, false);
        UUID gone = lesson(t, c, ana, on(DayOfWeek.TUESDAY, 1), "07:00", "08:00", false, true);

        ok(put(mon, body("FOLLOWING", on(DayOfWeek.MONDAY, 0), "18:00", "19:00", ana), who(t, Role.COORDINATOR)));

        assertThat(row(fri)).startsWith(at(on(DayOfWeek.FRIDAY, 0), "18:00", "19:00"));
        assertThat(row(gone)).startsWith(at(on(DayOfWeek.TUESDAY, 1), "18:00", "19:00"));
    }

    @Test
    @DisplayName("CA3, CA5: professor inválido 422; 400 de campos e início no passado")
    void validation() throws Exception {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID inactive = teacher(t, "Inativo", null);
        adminJdbc().update("update teacher set status = 'INACTIVE' where id = ?", inactive);
        UUID nomod = teacher(t, "SemModalidade", null);
        UUID c = klass(t, "Judô", modality(t, "Judô"), ana, "ACTIVE");
        UUID l = lesson(t, c, ana, TODAY.plusDays(3), "19:00", "20:00", false, false);
        var coord = who(t, Role.COORDINATOR);
        for (UUID bad : new UUID[] {inactive, nomod, UUID.randomUUID()}) {
            var r = put(l, body("THIS", TODAY.plusDays(3), "19:00", "20:00", bad), coord);
            assertThat(r.getStatus()).isEqualTo(422);
            assertThat(field(r)).isEqualTo("teacherId");
        }
        assertThat(field(put(l, body("THIS", TODAY.plusDays(3), "20:00", "19:00", ana), coord))).isEqualTo("endsAt");
        assertThat(field(put(l, body("THIS", TODAY.minusDays(1), "19:00", "20:00", ana), coord))).isEqualTo("date");
        assertThat(field(put(l, body("THIS", null, "19:00", "20:00", ana), coord))).isEqualTo("date");
        assertThat(field(put(l, body("ALL", TODAY.plusDays(3), "19:00", "20:00", ana), coord))).isEqualTo("scope");
        assertThat(field(put(l, body("THIS", TODAY.plusDays(3), "19:00", "20:00", null), coord))).isEqualTo("teacherId");
        Map<String, Object> bad = body("THIS", TODAY.plusDays(3), "19:00", "20:00", ana);
        bad.put("date", "03/10/2026");
        assertThat(put(l, bad, coord).getStatus()).isEqualTo(400);
        UUID twin = lesson(t, c, ana, TODAY.plusDays(4), "19:00", "20:00", false, false);
        assertThat(put(twin, body("THIS", TODAY.plusDays(3), "19:00", "20:00", ana), coord).getStatus()).isEqualTo(409);
        assertThat(row(l)).isEqualTo(TODAY.plusDays(3) + " 19:00:00 20:00:00 false false");
    }

    @Test
    @DisplayName("RN-AGE-07: CA4: Professor, cancelada, concluída recente e antiga")
    void states() throws Exception {
        var t = tenant();
        UUID acc = account("ana");
        UUID ana = teacher(t, "Ana", acc);
        UUID beto = teacher(t, "Beto", null);
        UUID judo = modality(t, "Judô");
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id) values (?, ?, ?)", t.orgId(), beto, judo);
        UUID c = klass(t, "Judô", judo, ana, "ACTIVE");
        UUID other = klass(t, "Outra", judo, beto, "ACTIVE");
        UUID mine = lesson(t, c, ana, TODAY.plusDays(3), "19:00", "20:00", false, false);
        UUID theirs = lesson(t, other, beto, TODAY.plusDays(3), "19:00", "20:00", false, false);
        UUID cancelled = lesson(t, c, ana, TODAY.plusDays(5), "19:00", "20:00", true, false);
        UUID recent = lesson(t, c, ana, TODAY.minusDays(5), "19:00", "20:00", false, false);
        UUID old = lesson(t, c, ana, TODAY.minusDays(40), "19:00", "20:00", false, false);
        var me = new AccountPrincipal(acc, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.TEACHER, Set.of(t.unitId()));
        var admin = who(t, Role.ADMINISTRATOR);

        ok(put(mine, body("THIS", TODAY.plusDays(3), "18:00", "19:00", ana), me));
        assertThat(put(theirs, body("THIS", TODAY.plusDays(3), "18:00", "19:00", beto), me).getStatus()).isEqualTo(404);
        assertThat(put(cancelled, body("THIS", TODAY.plusDays(5), "19:00", "20:00", ana), admin).getStatus()).isEqualTo(409);
        assertThat(put(recent, body("THIS", TODAY.minusDays(5), "19:00", "20:00", beto), me).getStatus()).isEqualTo(409);
        var noReason = body("THIS", TODAY.minusDays(5), "19:00", "20:00", beto);
        assertThat(put(recent, noReason, admin).getStatus()).isEqualTo(400);
        assertThat(field(put(recent, body("THIS", TODAY.minusDays(4), "19:00", "20:00", beto), admin))).isEqualTo("date");
        noReason.put("reason", "WRONG_TEACHER_RECORDED");
        assertThat(ok(put(recent, noReason, admin)).get("teacher").get("name").asText()).isEqualTo("Beto");
        var oldBody = body("THIS", TODAY.minusDays(40), "19:00", "20:00", beto);
        oldBody.put("reason", "SUBSTITUTE_NOT_RECORDED");
        assertThat(put(old, oldBody, admin).getStatus()).isEqualTo(409);
        adminJdbc().update(NO_AGENDA_EDIT, t.unitId());
        assertThat(put(mine, body("THIS", TODAY.plusDays(3), "18:00", "19:00", ana), me).getStatus()).isEqualTo(403);
    }

    @Test
    @DisplayName("CA9: perfis, sessão, id inválido, outra organização e alcance")
    void access() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID ana = teacher(b, "Ana", null);
        UUID c = klass(b, "Judô", modality(b, "Judô"), ana, "ACTIVE");
        UUID l = lesson(b, c, ana, TODAY.plusDays(3), "19:00", "20:00", false, false);
        var in = body("THIS", TODAY.plusDays(3), "18:00", "19:00", ana);
        assertThat(put(l, in, who(a, Role.COORDINATOR)).getStatus()).isEqualTo(404);
        assertThat(put(l, in, who(b, Role.STUDENT)).getStatus()).isEqualTo(403);
        assertThat(put(l, in, who(b, Role.GUARDIAN)).getStatus()).isEqualTo(403);
        assertThat(put(l, in, null).getStatus()).isEqualTo(401);
        assertThat(put("abc", in, who(b, Role.COORDINATOR)).getStatus()).isEqualTo(400);
        var outOfReach = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), b.orgId(), Role.ADMINISTRATOR,
                Set.of(UUID.randomUUID()));
        assertThat(put(l, in, outOfReach).getStatus()).isEqualTo(404);
        assertThat(row(l)).isEqualTo(TODAY.plusDays(3) + " 19:00:00 20:00:00 false false");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'lesson.updated'", Integer.class)).isZero();
    }
}
