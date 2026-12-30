package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.time.LocalDate;
import java.util.List;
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

    @Test
    @DisplayName("RN-AGE-02 (issue 1282): mudar só a sexta mantém os ids de segunda e quarta e refaz só a sexta; a auditoria conta só o dia mudado")
    void onlyTheChangedDay() throws Exception {
        Setup s = generated(MONDAY, WEDNESDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        List<String> mondays = day(s.klass(), MONDAY), wednesdays = day(s.klass(), WEDNESDAY), fridays = day(s.klass(), FRIDAY);

        assertThat(newWeek(s, coord, "1 19:00-20:00", "3 19:00-20:00", "5 20:00-21:00").get("name").asText()).endsWith("Seg e Qua 19h, Sex 20h");

        assertThat(day(s.klass(), MONDAY)).isEqualTo(mondays);
        assertThat(day(s.klass(), WEDNESDAY)).isEqualTo(wednesdays);
        assertThat(day(s.klass(), FRIDAY)).hasSize(8).doesNotContainAnyElementsOf(fridays).allMatch(r -> r.contains("|20:00|21:00|"));
        assertOnePerDay(s.klass());
        assertThat(audit(s.t(), "lesson.regenerated")).contains("\"deleted\": 8").contains("\"created\": 8");
        assertThat(adminJdbc().queryForObject("select (before_data->'schedule')::text || (after_data->'schedule')::text from audit_log where organization_id = ? and action = 'class.updated'",
                String.class, s.t().orgId())).isEqualTo("[\"1 19:00-20:00\", \"3 19:00-20:00\", \"5 19:00-20:00\"][\"1 19:00-20:00\", \"3 19:00-20:00\", \"5 20:00-21:00\"]");
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("RN-AGE-02 (issue 1282): cancelada, alterada, com substituto, reaberta no feriado e levada para outra data ficam, no dia mudado e nos outros")
    void keptOnAndOffTheChangedDay() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        UUID[] kept = new UUID[10];
        for (int weekday : new int[] {MONDAY, FRIDAY}) {
            int i = weekday == MONDAY ? 0 : 5;
            LocalDate retimedOn = next(weekday, 2), awayFrom = next(weekday, 3);
            cancelByHand(kept[i] = at(s.klass(), next(weekday, 0)));
            substitute(kept[i + 1] = at(s.klass(), next(weekday, 1)), s.beto());
            moved(kept[i + 2] = at(s.klass(), retimedOn), retimedOn, "17:00", "18:00");
            moved(kept[i + 3] = at(s.klass(), awayFrom), awayFrom.plusDays(1), "09:00", "10:00");
            byHand(kept[i + 4] = at(s.klass(), next(weekday, 4)), "manually_edited = true"); // como fica depois de "Dar aula mesmo assim"
        }
        List<String> before = java.util.Arrays.stream(kept).map(this::row).toList();
        List<String> mondays = day(s.klass(), MONDAY);

        newWeek(s, who(s.t(), Role.COORDINATOR), "1 19:00-20:00", "5 20:00-21:00");

        assertThat(java.util.Arrays.stream(kept).map(this::row).toList()).isEqualTo(before);
        assertThat(day(s.klass(), MONDAY)).isEqualTo(mondays);
        assertThat(day(s.klass(), FRIDAY)).hasSize(8).filteredOn(r -> r.contains("|20:00|21:00|")).hasSize(3);
        assertOnePerDay(s.klass());
        assertThat(audit(s.t(), "lesson.regenerated")).contains("\"deleted\": 3").contains("\"created\": 3");
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("RN-AGE-09 (issue 1282): Recesso e feriado no dia mudado são refeitos Cancelados no horário novo; no outro dia é a mesma aula")
    void daysOffPerDay() throws Exception {
        Setup s = setup(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        LocalDate holiday = next(FRIDAY, 1), off = next(FRIDAY, 2), mondayOff = next(MONDAY, 1);
        holiday(s.t(), holiday);
        generate(s.t());
        recess(s.t(), off, coord);
        recess(s.t(), mondayOff, coord);
        UUID untouched = at(s.klass(), mondayOff), oldHoliday = at(s.klass(), holiday), oldRecess = at(s.klass(), off);

        newWeek(s, coord, "1 19:00-20:00", "5 20:00-21:00");

        assertThat(at(s.klass(), mondayOff)).isEqualTo(untouched);
        assertThat(row(untouched)).isEqualTo("Ana|" + mondayOff + "|19:00|CANCELLED|false");
        for (LocalDate d : List.of(holiday, off)) {
            assertThat(at(s.klass(), d)).isNotIn(oldHoliday, oldRecess);
            assertThat(row(at(s.klass(), d))).isEqualTo("Ana|" + d + "|20:00|CANCELLED|false");
        }
        assertOnePerDay(s.klass());
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("RN-AGE-02 (issue 1282): acrescentar, retirar e trocar dia em turma com horários diferentes não toca nas aulas dos outros dias")
    void weekdaysPerDay() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        newWeek(s, coord, "1 19:00-20:00", "5 20:00-21:00");
        List<String> mondays = day(s.klass(), MONDAY), fridays = day(s.klass(), FRIDAY);

        newWeek(s, coord, "1 19:00-20:00", "2 18:00-19:00", "5 20:00-21:00");
        List<String> tuesdays = day(s.klass(), TUESDAY);
        assertThat(tuesdays).hasSize(8).allMatch(r -> r.contains("|18:00|19:00|"));
        assertThat(day(s.klass(), MONDAY)).isEqualTo(mondays);
        assertThat(day(s.klass(), FRIDAY)).isEqualTo(fridays);

        newWeek(s, coord, "1 19:00-20:00", "2 18:00-19:00");
        assertThat(day(s.klass(), FRIDAY)).isEmpty();
        assertThat(day(s.klass(), MONDAY)).isEqualTo(mondays);
        assertThat(day(s.klass(), TUESDAY)).isEqualTo(tuesdays);

        newWeek(s, coord, "2 18:00-19:00", "3 21:00-22:00");
        assertThat(day(s.klass(), MONDAY)).isEmpty();
        assertThat(day(s.klass(), TUESDAY)).isEqualTo(tuesdays);
        assertThat(day(s.klass(), WEDNESDAY)).hasSize(8).allMatch(r -> r.contains("|21:00|22:00|"));
        assertOnePerDay(s.klass());
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("RN-AGE-02 (issue 1282): com horários por dia, a aula de hoje já iniciada fica; para um horário que já passou, hoje fica sem aula")
    void todayPerDay() throws Exception {
        Setup s = setup(WEDNESDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        adminJdbc().update("update training_class_schedule set starts_at = '11:30', ends_at = '12:30' where class_id = ? and weekday = ?", s.klass(), WEDNESDAY);
        UUID running = lesson(s.t(), s.klass(), s.ana(), TODAY, "11:30", "12:30", false, false);
        generate(s.t());
        List<String> fridays = day(s.klass(), FRIDAY);

        newWeek(s, coord, "3 18:00-19:00", "5 19:00-20:00");
        assertThat(at(s.klass(), TODAY)).isEqualTo(running);
        assertThat(row(running)).isEqualTo("Ana|" + TODAY + "|11:30|SCHEDULED|false");
        assertThat(day(s.klass(), FRIDAY)).isEqualTo(fridays);

        adminJdbc().update("delete from lesson where id = ?", running);
        newWeek(s, coord, "3 10:00-11:00", "5 19:00-20:00");
        assertThat(count("class_id = ? and lesson_date = ?", s.klass(), TODAY)).isZero();
        assertThat(count("class_id = ? and starts_at = '10:00'", s.klass())).isEqualTo(7);
        assertThat(day(s.klass(), FRIDAY)).isEqualTo(fridays);
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    @Test
    @DisplayName("RN-AGE-02 (issue 1282): salvar turma sem mudar horário, com os dias em outra ordem, não apaga nem cria aula")
    void savingWithoutChange() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        newWeek(s, coord, "1 19:00-20:00", "5 20:00-21:00");
        List<String> mondays = day(s.klass(), MONDAY), fridays = day(s.klass(), FRIDAY);
        int regenerated = audits(s.t(), "lesson.regenerated");

        assertThat(newWeek(s, coord, "5 20:00-21:00", "1 19:00-20:00").get("scheduleChanged").asBoolean()).isFalse();

        assertThat(day(s.klass(), MONDAY)).isEqualTo(mondays);
        assertThat(day(s.klass(), FRIDAY)).isEqualTo(fridays);
        assertThat(audits(s.t(), "lesson.regenerated")).isEqualTo(regenerated);
        assertThat(generate(s.t())).as("CA12").isZero();
    }

    private int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }
}
