package br.com.ctcore.report;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.stream.LongStream;

/**
 * RN-REL-02 e RN-REL-03 (issue 163): período do relatório, período anterior de mesmo tamanho e meses, com os ainda não encerrados marcados.
 * Período alinhado a meses (dia 1º até o fim do mês ou hoje) compara com os mesmos meses para trás, no mesmo corte; o livre, com os N dias antes.
 */
public record ReportPeriod(LocalDate from, LocalDate to, LocalDate previousFrom, LocalDate previousTo, List<Month> months) {
    static final int MAX_MONTHS = 60;

    public record Month(String month, boolean inProgress) {}

    /** Sem {@code from} e {@code to}, os últimos 6 meses até {@code today}. Entrada inválida é 422 com o campo. */
    public static ReportPeriod of(String from, String to, LocalDate today) {
        try {
            LocalDate first = MultiFilter.date("from", from), last = MultiFilter.date("to", to);
            if (first == null && last == null) {
                first = today.withDayOfMonth(1).minusMonths(5);
                last = today;
            }
            if (first == null) throw new ApiValidationException("from", "obrigatório");
            if (last == null) throw new ApiValidationException("to", "obrigatório");
            if (last.isBefore(first)) throw new ApiValidationException("to", "antes de from");
            YearMonth start = YearMonth.from(first);
            long count = ChronoUnit.MONTHS.between(start, YearMonth.from(last)) + 1;
            if (count > MAX_MONTHS) throw new ApiValidationException("from", "período grande demais");
            LocalDate previousFrom, previousTo;
            boolean wholeEnd = last.equals(YearMonth.from(last).atEndOfMonth());
            if (first.getDayOfMonth() == 1 && (wholeEnd || last.equals(today))) {
                previousFrom = first.minusMonths(count);
                previousTo = wholeEnd ? YearMonth.from(last).minusMonths(count).atEndOfMonth() : last.minusMonths(count);
            } else {
                previousTo = first.minusDays(1);
                previousFrom = previousTo.minusDays(ChronoUnit.DAYS.between(first, last));
            }
            YearMonth current = YearMonth.from(today);
            List<Month> months = LongStream.range(0, count).mapToObj(start::plusMonths)
                    .map(m -> new Month(m.toString(), !m.isBefore(current))).toList();
            return new ReportPeriod(first, last, previousFrom, previousTo, months);
        } catch (ApiValidationException e) {
            throw new ApiStatusException(ErrorCode.UNPROCESSABLE, e.fields);
        }
    }
}
