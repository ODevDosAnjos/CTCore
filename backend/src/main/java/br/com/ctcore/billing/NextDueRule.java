package br.com.ctcore.billing;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Optional;

/**
 * RN-MAT-26: o próximo vencimento que a gestão informa para quem já treina, de hoje até 31 dias à frente, ou até o fim do período nos planos de vários meses.
 * "Hoje" é o da academia. Função pura; a importação (#153) e o autocadastro (#161) usam a mesma.
 */
public final class NextDueRule {
    public static final int MAX_AHEAD_DAYS = 31;
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private NextDueRule() {}

    /** A última data aceita; {@code months} são os meses do plano (1 no mensal). */
    public static LocalDate latest(LocalDate today, int months) {
        return months > 1 ? today.plusMonths(months) : today.plusDays(MAX_AHEAD_DAYS);
    }

    /** Por que a data não vale, na mensagem que o campo mostra; vazio quando vale. */
    public static Optional<String> problem(LocalDate nextDueOn, LocalDate today, int months) {
        if (nextDueOn == null) return Optional.of("informe o próximo vencimento");
        if (nextDueOn.isBefore(today)) {
            return Optional.of("use uma data de hoje em diante; se já venceu e não foi pago, informe o vencimento do mês seguinte e lance o atrasado em Nova cobrança");
        }
        LocalDate latest = latest(today, months);
        if (nextDueOn.isAfter(latest)) return Optional.of("use uma data até " + DATE.format(latest));
        return Optional.empty();
    }
}
