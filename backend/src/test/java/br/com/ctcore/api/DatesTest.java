package br.com.ctcore.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DatesTest {
    @Test
    @DisplayName("#1196 R4, CA12: os limites, datas antigas legítimas e prazos longos são aceitos")
    void accepted() {
        for (String day : List.of("1900-01-01", "1958-07-02", "2100-02-10", "2199-12-31")) assertThat(Dates.parse(day)).isEqualTo(LocalDate.parse(day));
        assertThat(Dates.parseDateTime("2026-11-03T19:00:00-03:00")).isEqualTo("2026-11-03T22:00:00Z");
        assertThat(Dates.parseMonth("2199-12")).isEqualTo(YearMonth.of(2199, 12));
    }

    @Test
    @DisplayName("#1196 R4: um dia fora do intervalo, a data infinita do banco e o texto que não é data dão o mesmo erro")
    void refused() {
        for (String day : List.of("1899-12-31", "2200-01-01", "0001-01-01", "+999999999-12-31", "-999999999-01-01", "2026-02-30", "")) {
            assertThatThrownBy(() -> Dates.parse(day)).as(day).isInstanceOf(DateTimeParseException.class);
        }
        for (String at : List.of("1899-12-31T23:59:59Z", "2200-01-01T00:00:00Z", "+999999999-12-31T00:00:00Z")) {
            assertThatThrownBy(() -> Dates.parseDateTime(at)).as(at).isInstanceOf(DateTimeParseException.class);
        }
        for (String month : List.of("1899-12", "2200-01", "+999999999-12")) assertThatThrownBy(() -> Dates.parseMonth(month)).as(month).isInstanceOf(DateTimeParseException.class);
    }
}
