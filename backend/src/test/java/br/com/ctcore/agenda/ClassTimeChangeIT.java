package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Issue 1182 (RN-AGE-01, RN-AGE-02): mudar o horário da turma não deixa dia com duas aulas, e o que alguém mudou à mão fica. */
class ClassTimeChangeIT extends FutureLessonsBase {
    @Test
    @DisplayName("CA8, CA12: cancelada, com substituto, alterada, levada para outra data e com Dar aula mesmo assim ficam; os outros dias têm uma aula no horário novo")
    void keepsWhatSomeoneChanged() throws Exception {
        Setup s = generated(MONDAY, WEDNESDAY, FRIDAY);
        LocalDate d1 = next(FRIDAY, 0), d2 = next(MONDAY, 0), d3 = next(WEDNESDAY, 1), d4 = next(FRIDAY, 1), d5 = next(MONDAY, 1);
        UUID cancelled = at(s.klass(), d1), covered = at(s.klass(), d2), retimed = at(s.klass(), d3), away = at(s.klass(), d4), taught = at(s.klass(), d5);
        cancelByHand(cancelled);
        substitute(covered, s.beto());
        moved(retimed, d3, "17:00", "18:00");
        moved(away, d4.plusDays(1), "09:00", "10:00");
        byHand(taught, "manually_edited = true"); // como fica depois de "Dar aula mesmo assim"
        String[] before = {row(cancelled), row(covered), row(retimed), row(away), row(taught)};

        newTime(s, "20:15", "21:15", who(s.t(), Role.COORDINATOR), MONDAY, WEDNESDAY, FRIDAY);

        assertThat(new String[] {row(cancelled), row(covered), row(retimed), row(away), row(taught)}).isEqualTo(before);
        assertOnePerDay(s.klass());
        assertThat(ahead(s.klass(), "starts_at = '20:15' and not cancelled")).isEqualTo(24 - 5);
        assertThat(ahead(s.klass(), "true")).isEqualTo(24);
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("CA9: o dia de Recesso ou feriado tem uma aula só, no horário novo e Cancelada; desfeito o Recesso, ela volta a Agendada no horário novo")
    void daysOff() throws Exception {
        Setup s = setup(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        LocalDate holiday = next(MONDAY, 1), off = next(FRIDAY, 1);
        UUID holidayId = holiday(s.t(), holiday);
        generate(s.t());
        UUID recess = recess(s.t(), off, coord);
        assertThat(status(at(s.klass(), off))).isEqualTo("CANCELLED");

        newTime(s, "20:00", "21:00", coord, MONDAY, FRIDAY);

        assertOnePerDay(s.klass());
        assertThat(row(at(s.klass(), off))).isEqualTo("Ana|" + off + "|20:00|CANCELLED|false");
        assertThat(count("no_class_day_id = ? and cancel_reason_code = 'OTHER'", recess)).isEqualTo(1);
        assertThat(row(at(s.klass(), holiday))).isEqualTo("Ana|" + holiday + "|20:00|CANCELLED|false");
        assertThat(count("no_class_day_id = ? and cancel_reason_code = 'HOLIDAY'", holidayId)).isEqualTo(1);

        assertThat(delete(recess, "?notify=false", coord).getStatus()).isEqualTo(204);
        assertThat(row(at(s.klass(), off))).isEqualTo("Ana|" + off + "|20:00|SCHEDULED|false");
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("CA9: a alterada à mão e depois coberta pelo Recesso fica como está, sem outra no dia")
    void editedThenRecess() throws Exception {
        Setup s = generated(FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        LocalDate off = next(FRIDAY, 1);
        UUID edited = at(s.klass(), off);
        moved(edited, off, "17:00", "18:00");
        recess(s.t(), off, coord);
        newTime(s, "20:00", "21:00", coord, FRIDAY);
        assertThat(row(edited)).isEqualTo("Ana|" + off + "|17:00|CANCELLED|false");
        assertOnePerDay(s.klass());
    }

    @Test
    @DisplayName("CA10: a aula de hoje já iniciada fica e hoje não ganha outra")
    void startedToday() throws Exception {
        Setup s = setup(WEDNESDAY);
        adminJdbc().update("update training_class_schedule set starts_at = '11:30', ends_at = '12:30' where class_id = ?", s.klass());
        UUID running = lesson(s.t(), s.klass(), s.ana(), TODAY, "11:30", "12:30", false, false);
        generate(s.t());
        newTime(s, "19:00", "20:00", who(s.t(), Role.COORDINATOR), WEDNESDAY);
        assertThat(at(s.klass(), TODAY)).isEqualTo(running);
        assertThat(row(running)).isEqualTo("Ana|" + TODAY + "|11:30|SCHEDULED|false");
        assertThat(count("class_id = ? and starts_at = '19:00'", s.klass())).isEqualTo(7);
    }

    @Test
    @DisplayName("CA10: a de hoje às 19h é refeita às 18h; para um horário que já passou, hoje fica sem aula, e a rotina diária não a cria")
    void laterToday() throws Exception {
        Setup s = generated(WEDNESDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        newTime(s, "18:00", "19:00", coord, WEDNESDAY);
        assertThat(row(at(s.klass(), TODAY))).isEqualTo("Ana|" + TODAY + "|18:00|SCHEDULED|false");
        assertThat(count("class_id = ?", s.klass())).isEqualTo(8);
        newTime(s, "10:00", "11:00", coord, WEDNESDAY);
        assertThat(count("class_id = ? and lesson_date = ?", s.klass(), TODAY)).isZero();
        assertThat(count("class_id = ? and starts_at = '10:00'", s.klass())).isEqualTo(7);
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("CA11, CA12: trocar, acrescentar e retirar dia da semana cria e apaga só os dias certos")
    void weekdays() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        int[][] steps = {{TUESDAY, FRIDAY}, {MONDAY, TUESDAY, FRIDAY}, {FRIDAY}};
        for (int[] days : steps) {
            newTime(s, "19:00", "20:00", coord, days);
            assertOnePerDay(s.klass());
            for (int d = 1; d <= 7; d++) {
                int day = d;
                assertThat(count("class_id = ? and extract(isodow from lesson_date) = ?", s.klass(), d)).as("dia " + d)
                        .isEqualTo(java.util.Arrays.stream(days).anyMatch(x -> x == day) ? 8 : 0);
            }
            assertThat(generate(s.t())).as("CA12").isZero();
        }
    }
}
