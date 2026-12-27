package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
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
