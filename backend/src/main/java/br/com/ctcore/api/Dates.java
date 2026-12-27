package br.com.ctcore.api;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;

/**
 * #1196: único lugar que transforma texto recebido em data. Fora de 1900 a 2199 é data inválida, como a mal escrita: o Java aceita anos que o
 * banco guarda como "infinito", e qualquer conta com eles falha depois. O JSON tipado passa por {@link DatesJson}, com o mesmo intervalo.
 */
public final class Dates {
    public static final LocalDate MIN = LocalDate.of(1900, 1, 1);
    public static final LocalDate MAX = LocalDate.of(2199, 12, 31);

    private Dates() {}

    public static boolean accepts(LocalDate date) {
        return !date.isBefore(MIN) && !date.isAfter(MAX);
    }

    public static LocalDate parse(String text) {
        LocalDate date = LocalDate.parse(text);
        check(date, text);
        return date;
    }

    public static OffsetDateTime parseDateTime(String text) {
        OffsetDateTime at = OffsetDateTime.parse(text);
        check(at.toLocalDate(), text);
        return at;
    }

    public static YearMonth parseMonth(String text) {
        YearMonth month = YearMonth.parse(text);
        check(month.atDay(1), text);
        return month;
    }

    private static void check(LocalDate date, String text) {
        if (!accepts(date)) throw new DateTimeParseException("Date out of range", text, 0);
    }
}
