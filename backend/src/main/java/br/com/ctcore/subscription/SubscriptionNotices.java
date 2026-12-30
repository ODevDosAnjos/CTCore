package br.com.ctcore.subscription;

import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Avisos da assinatura aos Coordenadores (RN-ASS-07, 13 e D5), pela notificação com e-mail na hora. Cada aviso tem um {@code refId} determinístico, então repetir a tarefa
 * não duplica. Chamar depois do commit (a notificação nunca desfaz o fato).
 *
 * <p>Os de vencimento e atraso saem também para o E-mail das Faturas (RN-ASS-07). O de fatura gerada vai só para ele, sem sino, e é a exceção:
 * entra na transação da fatura.
 */
@Component
class SubscriptionNotices {
    private static final Locale PT_BR = Locale.of("pt", "BR");
    /** O endereço que é o do Coordenador já recebe o aviso dele. */
    private static final String NOT_THE_COORDINATOR = " and not exists (select 1 from account_link l join account a on a.id = l.account_id "
            + "where l.organization_id = o.id and l.role = 'COORDINATOR' and l.status = 'ACTIVE' and lower(btrim(a.email)) = lower(btrim(o.billing_email)))";

    private final Notifications notifications;
    private final EmailService email;
    private final MessageSource messages;
    private final JdbcClient jdbc;

    SubscriptionNotices(Notifications notifications, EmailService email, MessageSource messages, @Lazy JdbcClient jdbc) {
        this.notifications = notifications;
        this.email = email;
        this.messages = messages;
        this.jdbc = jdbc;
    }

    private static UUID ref(String... parts) {
        return UUID.nameUUIDFromBytes(String.join(":", parts).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /** RN-ASS-07: 7 e 1 dia antes do vencimento, com valor, data e o caminho para pagar (no texto do e-mail). */
    void invoiceDue(UUID org, UUID invoiceId, int daysBefore, long totalCents, LocalDate due) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_INVOICE_DUE, "subscription_invoice", ref(invoiceId.toString(), "due", String.valueOf(daysBefore)),
                Map.of("invoiceId", invoiceId.toString(), "totalCents", totalCents, "dueDate", due.toString(), "daysBefore", daysBefore,
                        "emailArgs", List.of(Subscriptions.money(totalCents), Subscriptions.date(due))),
                () -> billingCopy(org, "due", NOT_THE_COORDINATOR, Subscriptions.money(totalCents), Subscriptions.date(due)));
    }

    /** A fatura nasceu em aberto. Chamar na transação dela: o que desfaz a fatura desfaz o e-mail. */
    void invoiceGenerated(UUID org, long totalCents, LocalDate due) {
        billingCopy(org, "created", "", Subscriptions.money(totalCents), Subscriptions.date(due));
    }

    /** D5: um dia antes de a situação mudar sozinha. */
    void statusChange(UUID org, SubscriptionSituation next, LocalDate on) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_STATUS_CHANGE, "subscription", ref(org.toString(), next.name(), on.toString()),
                Map.of("status", next.name(), "date", on.toString(), "emailArgs", List.of(label(next), Subscriptions.date(on))));
    }

    /** Entrada em atraso: usa o aviso que já existia (RN-NOT-04). */
    void overdue(UUID org, UUID invoiceId) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_OVERDUE, "subscription_invoice", invoiceId, Map.of("invoiceId", invoiceId.toString()),
                () -> billingCopy(org, "overdue", NOT_THE_COORDINATOR));
    }

    /** RN-ASS-13: 7 e 1 dia antes do fim da cortesia. */
    void courtesyEnding(UUID org, LocalDate until, int daysBefore) {
        notifications.publish(org, null, NotificationType.SUBSCRIPTION_COURTESY_ENDING, "subscription", ref(org.toString(), "courtesy", until.toString(), String.valueOf(daysBefore)),
                Map.of("until", until.toString(), "daysBefore", daysBefore, "emailArgs", List.of(Subscriptions.date(until))));
    }

    /** Enfileira o aviso ao E-mail das Faturas, se houver um, na transação de quem chama. {@code values} são {1} em diante; {0} é a academia. */
    private void billingCopy(UUID org, String kind, String condition, String... values) {
        jdbc.sql("select o.billing_email, o.name from organization o where o.id = :o and btrim(o.billing_email) <> ''" + condition).param("o", org)
                .query((rs, n) -> new String[] {rs.getString(1).strip(), rs.getString(2)}).optional().ifPresent(found -> {
                    Object[] args = new Object[values.length + 1];
                    args[0] = found[1];
                    System.arraycopy(values, 0, args, 1, values.length);
                    String key = "mail.billing-copy." + kind;
                    email.enqueue(org, List.of(found[0]), EmailTemplate.NOTIFICATION_URGENT, messages.getMessage(key + ".subject", args, PT_BR),
                            messages.getMessage(key + ".body", args, PT_BR) + "\n\n" + messages.getMessage("mail.billing-copy.footer", null, PT_BR), null, false);
                });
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
