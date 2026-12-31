package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.EnrollmentSchedule.Result;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-MAT-26 (#1270): a primeira mensalidade de quem já treina, com as datas fixas do cadastro em 05/01/2027. */
class AlreadyTrainingScheduleTest {
    private static LocalDate date(String value) {
        return value == null ? null : LocalDate.parse(value);
    }

    @ParameterizedTest(name = "informado {0}: dia {1}, paga até {2}")
    @CsvSource({"2027-01-05, 5, 2027-02-05", "2027-01-10, 10, 2027-02-10", "2027-01-15, 15, 2027-02-15", "2027-01-20, 20, 2027-02-20",
            "2027-01-31, 28, 2027-02-28", "2027-02-05, 5, 2027-03-05", "2027-01-29, 28, 2027-02-28", "2028-02-29, 28, 2028-03-28", "2026-12-31, 28, 2027-01-28"})
    @DisplayName("quem não tem dia vence na própria data informada, e 29 a 31 viram dia 28 a partir da segunda")
    void informedDate(String informed, int day, String periodEnd) {
        Result result = EnrollmentSchedule.alreadyTraining(date(informed), null, null);
        assertThat(result).isEqualTo(new Result(null, date(informed), date(informed)));
        var slice = EnrollmentSchedule.regular(result.nextPeriodStart(), result.nextDueOn(), DueDates.dayOf(date(informed)));
        assertThat(DueDates.dayOf(date(informed))).isEqualTo(day);
        assertThat(slice).isEqualTo(new EnrollmentSchedule.Slice(date(informed), date(periodEnd), date(informed), 1, 0));
    }

    @ParameterizedTest(name = "dia {1}, informado {0}, cobrado até {2}: começa em {3} e vence em {4}")
    @CsvSource({
            // ex-aluno com período em aberto até 11/04: o que já está cobrado não é cobrado de novo
            "2027-04-05, , 2027-04-12, 2027-04-12, 2027-05-05",
            // cobrado exatamente até a data informada, ou antes dela: nada empurra
            "2027-04-05, , 2027-04-05, 2027-04-05, 2027-04-05",
            "2027-04-05, , 2027-03-12, 2027-04-05, 2027-04-05",
            // aluno que já está no sistema (dia 12): o dia dele continua, e os dias de diferença vão na próxima
            "2027-04-20, 12, , 2027-04-20, 2027-05-12",
            "2027-04-12, 12, , 2027-04-12, 2027-04-12",
            "2027-04-05, 12, , 2027-04-05, 2027-04-12",
            "2027-04-05, 12, 2027-04-20, 2027-04-20, 2027-05-12",
            "2027-01-31, 28, , 2027-01-31, 2027-02-28"})
    @DisplayName("nada a cobrar agora: a próxima cobre desde o maior entre a data informada e o que já está cobrado")
    void coveredAndExistingDay(String informed, Integer day, String covered, String start, String due) {
        assertThat(EnrollmentSchedule.alreadyTraining(date(informed), day, date(covered))).isEqualTo(new Result(null, date(start), date(due)));
    }

    @Test
    @DisplayName("os dias entre o que está pago e o vencimento do aluno entram na mensalidade: 22 dias no dia 12 e 23 para o ex-aluno")
    void proratedDays() {
        var existing = EnrollmentSchedule.alreadyTraining(date("2027-04-20"), 12, null);
        assertThat(EnrollmentSchedule.regular(existing.nextPeriodStart(), existing.nextDueOn(), 12).days()).isEqualTo(22);
        var returning = EnrollmentSchedule.alreadyTraining(date("2027-04-05"), null, date("2027-04-12"));
        assertThat(EnrollmentSchedule.regular(returning.nextPeriodStart(), returning.nextDueOn(), 5).days()).isEqualTo(23);
    }
}
