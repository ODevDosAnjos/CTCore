package br.com.ctcore.billing;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * RN-COB-02, RN-MAT-05 e RN-MAT-22: que período cada cobrança cobre e quando nasce a próxima. Funções puras. {@code periodEnd} e {@code coveredUntil} são o
 * primeiro dia que o período já não cobre.
 */
public final class EnrollmentSchedule {
    /** O que uma cobrança cobre: {@code fullMonths} meses inteiros mais {@code days} dias avulsos. */
    public record Slice(LocalDate periodStart, LocalDate periodEnd, LocalDate dueOn, int fullMonths, int days) {}

    /** A cobrança que nasce já ({@code null} quando não há o que cobrar agora) e de onde segue a modalidade. */
    public record Result(Slice first, LocalDate nextPeriodStart, LocalDate nextDueOn) {}

    private EnrollmentSchedule() {}

    /** Primeira matrícula e volta de ex-aluno: o dia do aluno é o de hoje e, sem período pago à frente, o primeiro mês é cobrado inteiro. */
    public static Result fresh(LocalDate today, LocalDate coveredUntil) {
        int day = DueDates.dayOf(today);
        if (covers(coveredUntil, today)) return deferred(today, day, coveredUntil);
        return fullMonth(today, day);
    }

    /** Modalidade a mais de quem já é aluno: só os dias até o vencimento dele; no próprio dia, o mês inteiro. */
    public static Result added(LocalDate today, int day, LocalDate coveredUntil) {
        if (covers(coveredUntil, today)) return deferred(today, day, coveredUntil);
        LocalDate next = DueDates.firstOnOrAfter(today, day);
        if (next.equals(today)) return fullMonth(today, day);
        int days = (int) ChronoUnit.DAYS.between(today, next);
        return new Result(new Slice(today, next, today, 0, days), next, next);
    }

    /** Nada a cobrar agora: a próxima vence no primeiro dia do aluno depois do que já está pago (ou a partir de hoje) e cobre os dias desde lá. */
    public static Result deferred(LocalDate today, int day, LocalDate coveredUntil) {
        LocalDate from = covers(coveredUntil, today) ? coveredUntil : today;
        return new Result(null, from, DueDates.firstOnOrAfter(from, day));
    }

    /**
     * RN-MAT-26: quem já treina não paga nada na hora, e a primeira mensalidade é a do vencimento informado. Sem dia próprio ({@code currentDay} nulo) e sem
     * período cobrado à frente dele, vence na própria data (29 a 31 valem dia 28 a partir da segunda); senão, no primeiro dia do aluno a partir do maior entre a
     * data e o fim do que já está cobrado, e leva os dias de diferença.
     */
    public static Result alreadyTraining(LocalDate informed, Integer currentDay, LocalDate coveredUntil) {
        boolean pushed = covers(coveredUntil, informed);
        LocalDate start = pushed ? coveredUntil : informed;
        if (currentDay == null && !pushed) return new Result(null, informed, informed);
        int day = currentDay == null ? DueDates.dayOf(informed) : currentDay;
        return new Result(null, start, DueDates.firstOnOrAfter(start, day));
    }

    /** A mensalidade comum que vence em {@code dueOn}: um mês a partir do vencimento, mais os dias desde o fim do período anterior. */
    public static Slice regular(LocalDate periodStart, LocalDate dueOn, int day) {
        return new Slice(periodStart, DueDates.plusMonths(dueOn, 1, day), dueOn, 1, (int) ChronoUnit.DAYS.between(periodStart, dueOn));
    }

    private static Result fullMonth(LocalDate today, int day) {
        LocalDate next = DueDates.plusMonths(today, 1, day);
        return new Result(new Slice(today, next, today, 1, 0), next, next);
    }

    private static boolean covers(LocalDate coveredUntil, LocalDate today) {
        return coveredUntil != null && coveredUntil.isAfter(today);
    }
}
