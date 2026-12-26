package br.com.ctcore.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-REL-02 e RN-REL-03 (issue 163): período, anterior e meses, com o dia de hoje fixo. */
class ReportPeriodTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 10, 26);

    @ParameterizedTest(name = "{0} a {1} com hoje {2}: anterior {3} a {4}")
    @CsvSource({
            // mesmo corte no mês em andamento; mês inteiro contra mês inteiro, inclusive fevereiro e o bissexto
            "2026-10-01, 2026-10-26, 2026-10-26, 2026-09-01, 2026-09-26",
            "2026-09-01, 2026-09-30, 2026-10-26, 2026-08-01, 2026-08-31",
            "2026-03-01, 2026-03-31, 2026-10-26, 2026-02-01, 2026-02-28",
            "2028-03-01, 2028-03-31, 2028-10-26, 2028-02-01, 2028-02-29",
            "2026-03-01, 2026-03-30, 2026-03-30, 2026-02-01, 2026-02-28",
            "2025-11-01, 2026-10-26, 2026-10-26, 2024-11-01, 2025-10-26",
            "2026-01-01, 2026-10-26, 2026-10-26, 2025-03-01, 2025-12-26",
            // intervalo livre: os N dias imediatamente antes
            "2026-09-12, 2026-09-21, 2026-10-26, 2026-09-02, 2026-09-11",
            "2026-09-01, 2026-09-15, 2026-10-26, 2026-08-17, 2026-08-31",
            "2026-01-05, 2026-01-05, 2026-10-26, 2026-01-04, 2026-01-04"})
    void previous(LocalDate from, LocalDate to, LocalDate today, LocalDate previousFrom, LocalDate previousTo) {
        var period = ReportPeriod.of(from.toString(), to.toString(), today);
        assertThat(period.previousFrom()).isEqualTo(previousFrom);
        assertThat(period.previousTo()).isEqualTo(previousTo);
    }

    @Test
    @DisplayName("CA1 e CA5: sem datas são os últimos 6 meses; só o mês não encerrado fica marcado, inclusive no último dia")
    void defaults() {
        var period = ReportPeriod.of("", null, TODAY);
        assertThat(period.from()).isEqualTo("2026-05-01");
        assertThat(period.to()).isEqualTo(TODAY);
        assertThat(period.months()).extracting(ReportPeriod.Month::month).containsExactly("2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10");
        assertThat(period.months()).extracting(ReportPeriod.Month::inProgress).containsExactly(false, false, false, false, false, true);
        assertThat(ReportPeriod.of(null, null, LocalDate.of(2026, 10, 31)).months().get(5).inProgress()).isTrue();
        assertThat(ReportPeriod.of(null, null, LocalDate.of(2027, 1, 2)).from()).isEqualTo("2026-08-01");
    }

    @ParameterizedTest(name = "from={0} to={1}: erro em {2}")
    @CsvSource({
            "2026-01-01, '', to",
            "'', 2026-01-01, from",
            "2026-13-01, 2026-12-31, from",
            "2026-01-01, ontem, to",
            "2026-02-02, 2026-02-01, to",
            "2021-10-01, 2026-10-26, from"})
    void invalid(String from, String to, String field) {
        var error = catchThrowableOfType(() -> ReportPeriod.of(from, to, TODAY), ApiStatusException.class);
        assertThat(error.code).isEqualTo(ErrorCode.UNPROCESSABLE);
        assertThat(error.fields).extracting(f -> f.field()).containsExactly(field);
    }

    @Test
    @DisplayName("CA2: 60 meses ainda passam")
    void limit() {
        assertThat(ReportPeriod.of("2021-11-01", "2026-10-26", TODAY).months()).hasSize(60);
    }
}
