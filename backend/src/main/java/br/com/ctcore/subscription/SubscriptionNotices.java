package br.com.ctcore.subscription;

import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Avisos da assinatura aos Coordenadores (RN-ASS-07, 13 e D5), pela notificação com e-mail na hora. Cada aviso tem um {@code refId} determinístico, então repetir a tarefa
 * não duplica. Chamar depois do commit (a notificação nunca desfaz o fato).
 */
@Component
class SubscriptionNotices {
    private final Notifications notifications;

    SubscriptionNotices(Notifications notifications) {
        this.notifications = notifications;
    }

    private static UUID ref(String... parts) {
        return UUID.nameUUIDFromBytes(String.join(":", parts).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /** RN-ASS-07: 7 e 1 dia antes do vencimento, com valor, data e o caminho para pagar (no texto do e-mail). */
    void invoiceDue(UUID org, UUID invoiceId, int daysBefore, long totalCents, LocalDate due) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_INVOICE_DUE, "subscription_invoice", ref(invoiceId.toString(), "due", String.valueOf(daysBefore)),
                Map.of("invoiceId", invoiceId.toString(), "totalCents", totalCents, "dueDate", due.toString(), "daysBefore", daysBefore,
                        "emailArgs", List.of(Subscriptions.money(totalCents), Subscriptions.date(due))));
    }

    /** D5: um dia antes de a situação mudar sozinha. */
    void statusChange(UUID org, SubscriptionSituation next, LocalDate on) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_STATUS_CHANGE, "subscription", ref(org.toString(), next.name(), on.toString()),
                Map.of("status", next.name(), "date", on.toString(), "emailArgs", List.of(label(next), Subscriptions.date(on))));
    }

    /** Entrada em atraso: usa o aviso que já existia (RN-NOT-04). */
    void overdue(UUID org, UUID invoiceId) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_OVERDUE, "subscription_invoice", invoiceId, Map.of("invoiceId", invoiceId.toString()));
    }

    /** RN-ASS-13: 7 e 1 dia antes do fim da cortesia. */
    void courtesyEnding(UUID org, LocalDate until, int daysBefore) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_COURTESY_ENDING, "subscription", ref(org.toString(), "courtesy", until.toString(), String.valueOf(daysBefore)),
                Map.of("until", until.toString(), "daysBefore", daysBefore, "emailArgs", List.of(Subscriptions.date(until))));
    }

    private static String label(SubscriptionSituation s) {
        return switch (s) {
            case AWAITING_PAYMENT -> "aguardando pagamento";
            case ACTIVE -> "ativa";
            case COURTESY -> "cortesia";
            case OVERDUE -> "em atraso";
            case READ_ONLY -> "somente leitura";
            case SUSPENDED -> "suspensa";
            case CANCEL_SCHEDULED -> "cancelamento agendado";
            case CANCELED -> "cancelada";
            case CLOSED -> "encerrada";
        };
    }
}
