package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1182 (RN-AGE-01, RN-AGE-02, RN-PRO-05, RN-TUR-03): as aulas que ainda não começaram acompanham o titular e a situação da turma. */
class FutureLessonsIT extends FutureLessonsBase {
    @Test
    @DisplayName("CA1: trocar o titular passa a ele as aulas que não começaram e não têm substituto, com data, horário e cancelamento; as outras ficam")
    void headOnEdit() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        UUID sara = teaches(s.t(), "Sara", s.judo());
        LocalDate d1 = next(FRIDAY, 0), d2 = next(MONDAY, 0), d3 = next(FRIDAY, 1), d4 = next(MONDAY, 1);
        UUID plain = at(s.klass(), d1), retimed = at(s.klass(), d2), cancelled = at(s.klass(), d3), covered = at(s.klass(), d4);
        moved(retimed, d2, "17:00", "18:00");
        cancelByHand(cancelled);
        substitute(covered, sara);
        UUID past = lesson(s.t(), s.klass(), s.ana(), TODAY.minusDays(2), "19:00", "20:00", false, false);
        UUID running = lesson(s.t(), s.klass(), s.ana(), TODAY, "11:30", "12:30", false, false);
        UUID other = klass(s.t(), "Outra", s.judo(), s.ana(), "ACTIVE");
        UUID elsewhere = future(s.t(), other, s.ana(), 3);

        newHead(s, s.beto(), who(s.t(), Role.COORDINATOR));

        assertThat(row(plain)).isEqualTo("Beto|" + d1 + "|19:00|SCHEDULED|false");
        assertThat(row(retimed)).isEqualTo("Beto|" + d2 + "|17:00|SCHEDULED|false");
        assertThat(row(cancelled)).isEqualTo("Beto|" + d3 + "|19:00|CANCELLED|false");
        assertThat(row(covered)).isEqualTo("Sara|" + d4 + "|19:00|SCHEDULED|true");
        assertThat(row(past)).startsWith("Ana|");
        assertThat(row(running)).startsWith("Ana|");
        assertThat(row(elsewhere)).startsWith("Ana|");
        assertThat(ahead(s.klass(), "teacher_id = ?", s.beto())).isEqualTo(15);
        assertThat(audit(s.t(), "class.updated")).contains("\"lessonsToNewHead\": 15");
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("CA2: inativar o professor com novo titular passa a ele as aulas, e o painel dele mostra as próximas")
    void headOnTeacherDeactivation() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        body(deactivateTeacher(s.ana(), Map.of("classId", s.klass(), "teacherId", s.beto()), coord), 200);
        assertThat(ahead(s.klass(), "teacher_id = ?", s.beto())).isEqualTo(16);
        assertThat(audit(s.t(), "class.updated")).contains("\"lessonsToNewHead\": 16");
        assertThat(audit(s.t(), "teacher.deactivated")).contains("\"lessonsWithoutTeacher\": 0");
        JsonNode panel = body(get("/api/v1/teachers/" + s.beto(), coord), 200);
        assertThat(panel.findValues("startsAt").toString() + panel).contains(next(FRIDAY, 0).toString());
    }

    @Test
    @DisplayName("CA3: o substituto que vira titular continua na aula, que deixa de ser substituição; uma edição sem troca de titular não mexe em aula")
    void substituteBecomesHead() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        LocalDate day = next(FRIDAY, 0);
        UUID covered = at(s.klass(), day), waiting = at(s.klass(), next(MONDAY, 0));
        substitute(covered, s.beto());
        substitute(waiting, s.beto());
        newHead(s, s.ana(), coord);
        assertThat(row(covered)).isEqualTo("Beto|" + day + "|19:00|SCHEDULED|true");
        assertThat(audit(s.t(), "class.updated")).doesNotContain("lessonsToNewHead");
        newHead(s, s.beto(), coord);
        assertThat(row(covered)).isEqualTo("Beto|" + day + "|19:00|SCHEDULED|false");
    }

    @Test
    @DisplayName("CA4: sem novo titular, as aulas que não começaram ficam sem professor e aparecem na agenda, no painel, no Início do Administrador e na turma")
    void withoutHead() throws Exception {
        Setup s = generated(WEDNESDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        UUID today = at(s.klass(), TODAY), friday = at(s.klass(), next(FRIDAY, 0));
        UUID past = lesson(s.t(), s.klass(), s.ana(), TODAY.minusDays(2), "19:00", "20:00", false, false);

        body(deactivateTeacher(s.ana(), null, coord), 200);

        assertThat(ahead(s.klass(), "teacher_id is null and not substitute")).isEqualTo(16);
        assertThat(row(past)).startsWith("Ana|");
        assertThat(audit(s.t(), "teacher.deactivated")).contains("\"lessonsWithoutTeacher\": 16", "\"classesWithoutHead\": 1");

        JsonNode agenda = body(get("/api/v1/agenda?from=" + TODAY.minusDays(3) + "&to=" + TODAY.plusDays(3) + "&unitId=" + s.t().unitId(), coord), 200).get("lessons");
        assertThat(ids(agenda)).contains(today.toString(), friday.toString(), past.toString());
        for (JsonNode l : agenda) {
            boolean done = l.get("id").asText().equals(past.toString());
            assertThat(l.has("teacher")).isTrue();
            assertThat(l.path("teacher").path("name").asText("-")).isEqualTo(done ? "Ana" : "-");
        }
        JsonNode panel = body(get("/api/v1/agenda/lessons/" + friday, coord), 200);
        assertThat(panel.get("teacher").isNull()).isTrue();
        assertThat(panel.get("canEdit").asBoolean()).isTrue();
        JsonNode home = body(get("/api/v1/home/administrator", who(s.t(), Role.ADMINISTRATOR)), 200).get("lessonsToday");
        assertThat(ids(home)).containsExactly(today.toString());
        assertThat(home.get(0).get("teacher").isNull()).isTrue();
        JsonNode next = body(get("/api/v1/classes/" + s.klass(), coord), 200).get("nextClass");
        assertThat(next.get("date").asText()).isEqualTo(TODAY.toString());
        assertThat(next.get("teacher").isNull()).isTrue();
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("CA5: turma cujo titular está inativo ganha as 8 semanas sem professor; ao ganhar titular, todas passam a ele")
    void generatesWithoutHead() throws Exception {
        Setup s = setup(MONDAY, FRIDAY);
        adminJdbc().update("update teacher set status = 'INACTIVE' where id = ?", s.ana());
        assertThat(generate(s.t())).isEqualTo(16);
        assertThat(ahead(s.klass(), "teacher_id is null")).isEqualTo(16);
        newHead(s, s.beto(), who(s.t(), Role.COORDINATOR));
        assertThat(ahead(s.klass(), "teacher_id = ? and not substitute", s.beto())).isEqualTo(16);
    }

    @Test
    @DisplayName("CA6: inativar o substituto deixa sem professor a substituição e o Evento do tipo Aula; editar exige escolher um professor")
    void substituteLeaves() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        UUID xico = teaches(s.t(), "Xico", s.judo());
        LocalDate day = next(FRIDAY, 0);
        UUID covered = at(s.klass(), day), adhoc = event(s.t(), xico, s.judo(), day);
        substitute(covered, xico);
        body(deactivateTeacher(xico, null, coord), 200);
        assertThat(row(covered)).isEqualTo("-|" + day + "|19:00|SCHEDULED|true");
        assertThat(row(adhoc)).startsWith("-|" + day);
        assertThat(ahead(s.klass(), "teacher_id = ?", s.ana())).isEqualTo(15);
        assertThat(adminJdbc().queryForObject("select head_teacher_id from training_class where id = ?", UUID.class, s.klass())).isEqualTo(s.ana());

        Map<String, Object> edit = new LinkedHashMap<>(Map.of("scope", "THIS", "date", day.toString(), "startsAt", "19:00", "endsAt", "20:00"));
        var put = MockMvcRequestBuilders.put("/api/v1/agenda/lessons/" + covered);
        var refused = send(put, edit, coord);
        assertThat(refused.getStatus()).isEqualTo(400);
        assertThat(field(refused)).isEqualTo("teacherId");
        edit.put("teacherId", s.beto());
        JsonNode saved = body(send(MockMvcRequestBuilders.put("/api/v1/agenda/lessons/" + covered), edit, coord), 200);
        assertThat(saved.get("teacher").get("name").asText()).isEqualTo("Beto");
        assertThat(saved.get("substitute").asBoolean()).isTrue();
        String before = adminJdbc().queryForObject("select before_data::text from audit_log where action = 'lesson.updated' and entity_id = ?", String.class, covered.toString());
        assertThat(before).contains("\"teacherId\": null");
        body(send(MockMvcRequestBuilders.post("/api/v1/agenda/lessons/" + adhoc + "/cancel"), Map.of("reason", "HOLIDAY"), coord), 200);
    }

    @Test
    @DisplayName("CA7: desativar a turma retira só as aulas que não começaram, de qualquer situação, e a tira do aviso pendente do feriado")
    void classDeactivated() throws Exception {
        Setup s = setup(MONDAY, FRIDAY);
        UUID other = klass(s.t(), "Outra", s.judo(), s.ana(), "ACTIVE");
        slot(s.t(), other, FRIDAY, "19:00", "20:00");
        UUID day = holiday(s.t(), next(FRIDAY, 2));
        generate(s.t());
        moved(at(s.klass(), next(FRIDAY, 0)), next(TUESDAY, 0), "17:00", "18:00");
        substitute(at(s.klass(), next(MONDAY, 0)), s.beto());
        cancelByHand(at(s.klass(), next(MONDAY, 1)));
        assertThat(status(at(s.klass(), next(FRIDAY, 2)))).isEqualTo("CANCELLED");
        UUID past = lesson(s.t(), s.klass(), s.ana(), TODAY.minusDays(2), "19:00", "20:00", false, false);
        UUID running = lesson(s.t(), s.klass(), s.ana(), TODAY, "11:30", "12:30", false, false);
        assertThat(noticed(day)).containsExactlyInAnyOrder(s.klass(), other);

        deactivateClass(s.t(), s.klass());
        assertThat(adminJdbc().queryForList("select id from lesson where class_id = ?", UUID.class, s.klass())).containsExactlyInAnyOrder(past, running);
        assertThat(count("class_id = ?", other)).isEqualTo(8);
        assertThat(noticed(day)).containsExactly(other);
        assertThat(audit(s.t(), "class.deactivated")).contains("\"removedLessons\": 16");

        deactivateClass(s.t(), other);
        assertThat(noticed(day)).isEmpty();
        assertThat(adminJdbc().queryForObject("select count(*) from announcement where no_class_day_id = ?", Integer.class, day)).isZero();
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    private void deactivateClass(Tenant t, UUID klass) throws Exception {
        body(send(MockMvcRequestBuilders.post("/api/v1/classes/" + klass + "/deactivate"), null, who(t, Role.COORDINATOR)), 200);
    }

    private java.util.List<UUID> noticed(UUID day) {
        return adminJdbc().queryForList("select c.class_id from announcement a join announcement_class c on c.announcement_id = a.id where a.no_class_day_id = ? and a.sent_at is null",
                UUID.class, day);
    }

    @Test
    @DisplayName("CA16: nada alcança aula de outra organização, e o Administrador fora do alcance recebe 404 sem mudar aula")
    void isolation() throws Exception {
        Setup a = generated(MONDAY, FRIDAY), b = generated(MONDAY, FRIDAY);
        Tenant far = secondUnit(a.t());
        var outside = admin(far, far.unitId());
        assertThat(putClass(a.klass(), classBody(a, a.beto(), "18:00", "19:00", MONDAY), outside).getStatus()).isEqualTo(404);
        assertThat(send(MockMvcRequestBuilders.post("/api/v1/classes/" + a.klass() + "/deactivate"), null, outside).getStatus()).isEqualTo(404);
        assertThat(putClass(b.klass(), classBody(b, b.beto(), "18:00", "19:00", MONDAY), who(a.t(), Role.COORDINATOR)).getStatus()).isEqualTo(404);
        assertThat(deactivateTeacher(b.ana(), null, who(a.t(), Role.COORDINATOR)).getStatus()).isEqualTo(404);
        for (Setup s : new Setup[] {a, b}) assertThat(ahead(s.klass(), "teacher_id = ? and starts_at = '19:00'", s.ana())).isEqualTo(16);

        var coord = who(a.t(), Role.COORDINATOR);
        newHead(a, a.beto(), coord);
        body(deactivateTeacher(a.beto(), null, coord), 200);
        deactivateClass(a.t(), a.klass());
        assertThat(ahead(b.klass(), "teacher_id = ? and starts_at = '19:00'", b.ana())).isEqualTo(16);
    }
}
