package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.EnrollmentSchedule.Result;
import br.com.ctcore.billing.EnrollmentSchedule.Slice;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-COB-01, RN-COB-02, RN-MAT-05 e RN-MAT-22 (#1269): dia do aluno e períodos, sem banco e sem relógio. */
class EnrollmentScheduleTest {
    private static LocalDate date(String value) {
        return LocalDate.parse(value);
    }

    @ParameterizedTest(name = "{0}: dia {1}")
    @CsvSource({"2027-03-01, 1", "2027-03-12, 12", "2027-03-28, 28", "2027-03-29, 28", "2027-03-30, 28", "2027-03-31, 28", "2028-02-29, 28"})
    @DisplayName("RN-COB-01: o dia de vencimento é o da matrícula; 29, 30 e 31 viram 28")
    void dueDay(String enrolledOn, int day) {
        assertThat(DueDates.dayOf(date(enrolledOn))).isEqualTo(day);
    }

    @Test
    @DisplayName("RN-COB-01: a primeira data com o dia, contando a própria; o mês seguinte pode mudar o ano")
    void firstOnOrAfter() {
        assertThat(DueDates.firstOnOrAfter(date("2027-04-05"), 12)).isEqualTo(date("2027-04-12"));
        assertThat(DueDates.firstOnOrAfter(date("2027-04-12"), 12)).isEqualTo(date("2027-04-12"));
        assertThat(DueDates.firstOnOrAfter(date("2027-04-13"), 12)).isEqualTo(date("2027-05-12"));
        assertThat(DueDates.firstOnOrAfter(date("2026-12-29"), 1)).isEqualTo(date("2027-01-01"));
    }

    @ParameterizedTest(name = "{0}: próxima em {1}")
    @CsvSource({"2027-03-12, 2027-04-12", "2027-03-31, 2027-04-28", "2027-01-31, 2027-02-28", "2028-02-29, 2028-03-28", "2026-12-15, 2027-01-15"})
    @DisplayName("RN-MAT-05: a primeira matrícula cobra um mês inteiro hoje e a próxima vence no mês seguinte, no dia do aluno")
    void firstEnrollment(String today, String next) {
        Result result = EnrollmentSchedule.fresh(date(today), null);
        assertThat(result.first()).isEqualTo(new Slice(date(today), date(next), date(today), 1, 0));
        assertThat(result.nextPeriodStart()).isEqualTo(date(next));
        assertThat(result.nextDueOn()).isEqualTo(date(next));
    }

    @Test
    @DisplayName("RN-MAT-22: a modalidade a mais cobra só os dias até o vencimento do aluno")
    void secondModalityDays() {
        assertThat(EnrollmentSchedule.added(date("2027-04-05"), 12, null))
                .isEqualTo(new Result(new Slice(date("2027-04-05"), date("2027-04-12"), date("2027-04-05"), 0, 7), date("2027-04-12"), date("2027-04-12")));
        assertThat(EnrollmentSchedule.added(date("2027-04-13"), 12, null))
                .isEqualTo(new Result(new Slice(date("2027-04-13"), date("2027-05-12"), date("2027-04-13"), 0, 29), date("2027-05-12"), date("2027-05-12")));
    }

    @Test
    @DisplayName("RN-MAT-22: no próprio dia do aluno a modalidade a mais cobra o mês inteiro")
    void secondModalityOnTheDay() {
        assertThat(EnrollmentSchedule.added(date("2027-04-12"), 12, null))
                .isEqualTo(new Result(new Slice(date("2027-04-12"), date("2027-05-12"), date("2027-04-12"), 1, 0), date("2027-05-12"), date("2027-05-12")));
    }

    @Test
    @DisplayName("RN-COB-02: com período pago à frente nada é cobrado agora, e a próxima vence no primeiro dia depois dele, sem cobrar o mesmo dia duas vezes")
    void coveredPeriod() {
        LocalDate paidUntil = date("2027-05-20");
        assertThat(EnrollmentSchedule.fresh(date("2027-05-03"), paidUntil)).isEqualTo(new Result(null, paidUntil, date("2027-06-03")));
        assertThat(EnrollmentSchedule.added(date("2027-05-03"), 25, paidUntil)).isEqualTo(new Result(null, paidUntil, date("2027-05-25")));
        assertThat(EnrollmentSchedule.deferred(date("2027-05-03"), 3, paidUntil)).isEqualTo(new Result(null, paidUntil, date("2027-06-03")));
    }

    @Test
    @DisplayName("RN-COB-02: período que termina hoje ou antes não cobre mais nada")
    void periodAlreadyOver() {
        assertThat(EnrollmentSchedule.fresh(date("2027-05-03"), date("2027-05-03")).first()).isNotNull();
        assertThat(EnrollmentSchedule.added(date("2027-05-03"), 10, date("2027-04-01")).first().days()).isEqualTo(7);
        assertThat(EnrollmentSchedule.deferred(date("2027-05-03"), 10, null)).isEqualTo(new Result(null, date("2027-05-03"), date("2027-05-10")));
    }

    @Test
    @DisplayName("RN-COB-02: a mensalidade comum cobre um mês a partir do vencimento; os dias antes dele entram como avulsos")
    void regularCharge() {
        assertThat(EnrollmentSchedule.regular(date("2027-04-12"), date("2027-04-12"), 12))
                .isEqualTo(new Slice(date("2027-04-12"), date("2027-05-12"), date("2027-04-12"), 1, 0));
        assertThat(EnrollmentSchedule.regular(date("2027-05-20"), date("2027-06-03"), 3))
                .isEqualTo(new Slice(date("2027-05-20"), date("2027-07-03"), date("2027-06-03"), 1, 14));
    }
}
