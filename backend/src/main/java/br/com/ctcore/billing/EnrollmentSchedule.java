package br.com.ctcore.billing;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * RN-COB-02, RN-MAT-05 e RN-MAT-22: que período cada cobrança cobre e quando nasce a próxima. Funções puras. {@code periodEnd} e {@code coveredUntil} são o
 * primeiro dia que o período já não cobre.
 */
public final class EnrollmentSchedule {
    /** O que uma cobrança cobre: {@code fullMonths} meses inteiros mais {@code days} dias avulsos. */
    public record Slice(LocalDate periodStart, LocalDate periodEnd, LocalDate dueOn, int fullMonths, int days) {}

    /** A cobrança que nasce já ({@code null} quando não há o que cobrar agora) e de onde segue a modalidade. */
    public record Result(Slice first, LocalDate nextPeriodStart, LocalDate nextDueOn) {}

    /** O período que uma mensalidade cobre: de {@code start} até a véspera de {@code end}. */
    public record Period(LocalDate start, LocalDate end) {
        boolean contains(LocalDate day) {
            return !day.isBefore(start) && day.isBefore(end);
        }
    }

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
     * RN-INA-05 e RN-PLA-10: a volta de quem foi bloqueado. Hoje já coberto (mensalidade viva, ou cobrado adiante sem nada cancelado hoje), não há o que
     * cobrar. Senão, só os dias de hoje até o próximo vencimento (ou até o período vivo que comece antes), com vencimento hoje; no próprio dia do vencimento,
     * o mês inteiro.
     *
     * @param nextPeriodStart até onde a modalidade já foi cobrada
     * @param live períodos das mensalidades do aluno na modalidade que não foram canceladas nem devolvidas
     * @param voided períodos das canceladas e devolvidas, que não cobrem dia nenhum
     */
    public static Result onReturn(LocalDate today, int day, LocalDate nextPeriodStart, List<Period> live, List<Period> voided) {
        var current = live.stream().filter(p -> p.contains(today)).map(Period::end).max(Comparator.naturalOrder());
        if (current.isPresent() || (nextPeriodStart.isAfter(today) && voided.stream().noneMatch(p -> p.contains(today)))) {
            LocalDate from = current.filter(end -> end.isAfter(nextPeriodStart)).orElse(nextPeriodStart);
            return new Result(null, from, DueDates.firstOnOrAfter(from, day));
        }
        LocalDate due = DueDates.firstOnOrAfter(today.plusDays(1), day);
        LocalDate end = live.stream().map(Period::start).filter(start -> start.isAfter(today) && start.isBefore(due)).min(Comparator.naturalOrder()).orElse(due);
        boolean fullMonth = end.equals(due) && DueDates.firstOnOrAfter(today, day).equals(today);
        Slice slice = new Slice(today, end, today, fullMonth ? 1 : 0, fullMonth ? 0 : (int) ChronoUnit.DAYS.between(today, end));
        LocalDate from = live.stream().map(Period::end).filter(last -> last.isAfter(end)).max(Comparator.naturalOrder()).orElse(end);
        return new Result(slice, from, DueDates.firstOnOrAfter(from, day));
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

    /**
     * RN-INA-13: os períodos pagos de vários meses depois das pausas sem cobrança. A partir do primeiro dia parado dentro do pago, o fim anda os dias até a
     * volta (cada dia parado empurra um dia, inclusive os que caem no que já foi empurrado), e o período pago adiantado que começaria antes desse fim anda junto.
     *
     * @param paid períodos pagos, na ordem do início
     * @param pauses cada pausa do primeiro dia parado ({@code start}) ao dia da volta ({@code end}), na ordem do início
     */
    public static List<Period> pushedByPauses(List<Period> paid, List<Period> pauses) {
        List<Period> pushed = new ArrayList<>();
        LocalDate previous = null;
        for (Period period : paid) {
            LocalDate start = covers(previous, period.start()) ? previous : period.start();
            LocalDate end = start.plusDays(ChronoUnit.DAYS.between(period.start(), period.end()));
            for (Period pause : pauses) {
                LocalDate from = pause.start().isAfter(start) ? pause.start() : start;
                if (from.isBefore(pause.end()) && from.isBefore(end)) end = end.plusDays(ChronoUnit.DAYS.between(from, pause.end()));
            }
            pushed.add(new Period(start, end));
            previous = end;
        }
        return pushed;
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
