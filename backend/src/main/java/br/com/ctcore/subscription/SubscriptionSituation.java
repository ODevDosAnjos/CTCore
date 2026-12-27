package br.com.ctcore.subscription;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Situação da assinatura (docs/especificacao/16-assinatura.md, D5): função pura das datas, nunca digitada. Atraso: 1 a 7 dias depois do vencimento; somente leitura: 8 a 30;
 * suspensa: 31 a 120; a partir do 121º dia, cancelada. Cancelada vira Encerrada 30 dias depois (nada é apagado aqui, D8).
 */
public enum SubscriptionSituation {
    AWAITING_PAYMENT, ACTIVE, COURTESY, OVERDUE, READ_ONLY, SUSPENDED, CANCEL_SCHEDULED, CANCELED, CLOSED;

    static final int EXPORT_DAYS = 30;

    /**
     * @param activated        a primeira fatura já foi paga
     * @param cycleEnd         fim (exclusivo) do ciclo
     * @param courtesyUntil    fim da cortesia, ou nulo
     * @param cancelRequested  o Coordenador cancelou: vale até o fim do ciclo
     * @param canceledOn       cancelamento imediato (reembolso), ou nulo
     * @param oldestOpenDue    vencimento da fatura em aberto mais antiga, ou nulo
     */
    public record Facts(boolean activated, LocalDate cycleEnd, LocalDate courtesyUntil, boolean cancelRequested, LocalDate canceledOn, LocalDate oldestOpenDue,
            boolean suspended) {
        public Facts(boolean activated, LocalDate cycleEnd, LocalDate courtesyUntil, boolean cancelRequested, LocalDate canceledOn, LocalDate oldestOpenDue) {
            this(activated, cycleEnd, courtesyUntil, cancelRequested, canceledOn, oldestOpenDue, false);
        }
    }

    /** Dia em que a assinatura vira Cancelada (pedido, reembolso ou dívida), ou nulo. */
    public static LocalDate canceledOn(Facts f) {
        LocalDate canceled = f.canceledOn();
        if (f.cancelRequested() && (canceled == null || f.cycleEnd().isBefore(canceled))) canceled = f.cycleEnd();
        if (f.oldestOpenDue() != null) {
            LocalDate byDebt = f.oldestOpenDue().plusDays(121);
            if (canceled == null || byDebt.isBefore(canceled)) canceled = byDebt;
        }
        return canceled;
    }

    public static SubscriptionSituation of(LocalDate today, Facts f) {
        LocalDate canceled = canceledOn(f);
        if (canceled != null && !today.isBefore(canceled)) {
            return today.isBefore(canceled.plusDays(EXPORT_DAYS)) ? CANCELED : CLOSED;
        }
        if (f.suspended()) return SUSPENDED;
        if (f.oldestOpenDue() != null) {
            long late = ChronoUnit.DAYS.between(f.oldestOpenDue(), today);
            if (late > 30) return SUSPENDED;
            if (late > 7) return READ_ONLY;
            if (late > 0) return OVERDUE;
        }
        if (f.cancelRequested()) return CANCEL_SCHEDULED;
        if (f.courtesyUntil() != null && today.isBefore(f.courtesyUntil())) return COURTESY;
        return f.activated() ? ACTIVE : AWAITING_PAYMENT;
    }

    /** Situações em que a API da gestão recusa escrita (somente leitura) ou tudo (suspensa e depois). */
    public boolean blocksWrites() {
        return this == READ_ONLY || blocksAll();
    }

    public boolean blocksAll() {
        return this == SUSPENDED || this == CANCELED || this == CLOSED;
    }
}
