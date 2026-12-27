package br.com.ctcore.api.page;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiValidationException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;

/** RNF-51 (R3, R4): filtros de lista com vários valores (OU entre os valores) e período; lista vazia equivale a "sem filtro". */
public final class MultiFilter {
    public static final int MAX_VALUES = 50;
    public static final int MAX_DAYS = 366;

    private MultiFilter() {}

    /** Sem valores vira {@code null} ("sem filtro"); mais de 50 valores é 400 com o nome do filtro. */
    public static <T> List<T> of(String field, List<T> values) {
        if (values == null || values.isEmpty()) return null;
        if (values.size() > MAX_VALUES) throw new ApiValidationException(field, "no máximo " + MAX_VALUES + " valores");
        return values.stream().distinct().toList();
    }

    /** Unidades pedidas que estão no alcance (R3): as de fora somem em silêncio, sem erro e sem dado. */
    public static <T> List<T> within(List<T> wanted, java.util.Set<T> reach) {
        return wanted == null ? null : wanted.stream().filter(reach::contains).toList();
    }

    public static LocalDate date(String field, String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Dates.parse(value);
        } catch (DateTimeParseException e) {
            throw new ApiValidationException(field, "data inválida");
        }
    }

    /** {@code [from, to]} (qualquer ponta pode ser nula); fim antes do início ou intervalo maior que 366 dias é 400. */
    public static LocalDate[] period(String from, String to) {
        LocalDate f = date("from", from), t = date("to", to);
        if (f != null && t != null) {
            if (f.isAfter(t)) throw new ApiValidationException("to", "antes de from");
            if (ChronoUnit.DAYS.between(f, t) + 1 > MAX_DAYS) throw new ApiValidationException("to", "intervalo maior que " + MAX_DAYS + " dias");
        }
        return new LocalDate[] {f, t};
    }
}
