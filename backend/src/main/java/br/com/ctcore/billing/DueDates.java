package br.com.ctcore.billing;

import java.time.LocalDate;

/** RN-COB-01: o dia de vencimento é do aluno, de 1 a 28, e é dele que saem as datas. Funções puras. */
public final class DueDates {
    /** 29, 30 e 31 viram 28: o dia existe em todo mês. */
    public static final int MAX_DAY = 28;

    private DueDates() {}

    public static int dayOf(LocalDate date) {
        return Math.min(MAX_DAY, date.getDayOfMonth());
    }

    /** A primeira data com o dia {@code day} a partir de {@code date}, contando a própria. */
    public static LocalDate firstOnOrAfter(LocalDate date, int day) {
        LocalDate sameMonth = date.withDayOfMonth(day);
        return sameMonth.isBefore(date) ? sameMonth.plusMonths(1) : sameMonth;
    }

    /** O vencimento {@code months} meses depois do mês de {@code date}, no dia do aluno. */
    public static LocalDate plusMonths(LocalDate date, int months, int day) {
        return date.plusMonths(months).withDayOfMonth(day);
    }
}
