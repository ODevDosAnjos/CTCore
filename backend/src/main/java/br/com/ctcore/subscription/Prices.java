package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RN-ASS-20 e RN-ASS-14: tabela de preços da plataforma; reajuste só com data de início a 30 dias ou mais, com aviso aos Coordenadores. */
@Service
public class Prices {
    static final int NOTICE_DAYS = 30;

    public record Price(long baseCents, long seatCents) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Notifications notifications;
    private final AuditService audit;
    private final Clock clock;

    public Prices(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Notifications notifications, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.notifications = notifications;
        this.audit = audit;
        this.clock = clock;
    }

    /** O preço vigente na data (a linha mais recente que já começou). */
    public Price at(LocalDate day) {
        return jdbc.sql("select base_cents, seat_cents from subscription_price where effective_from <= :d order by effective_from desc limit 1")
                .param("d", day).query((rs, n) -> new Price(rs.getLong(1), rs.getLong(2))).single();
    }

    /** Agenda o novo preço e avisa os Coordenadores das organizações com assinatura; a fatura gerada antes do início segue com o preço antigo. */
    public void schedule(long baseCents, long seatCents, LocalDate effectiveFrom) {
        LocalDate today = Subscriptions.today(clock);
        if (baseCents <= 0 || seatCents < 0) throw new ApiValidationException("price", "valores inválidos");
        if (effectiveFrom == null || effectiveFrom.isBefore(today.plusDays(NOTICE_DAYS))) {
            throw new ApiValidationException("effectiveFrom", "o reajuste exige aviso de " + NOTICE_DAYS + " dias");
        }
        UUID id = jdbc.sql("insert into subscription_price (base_cents, seat_cents, effective_from, announced_at) values (:b, :s, :d, :now) returning id")
                .param("b", baseCents).param("s", seatCents).param("d", effectiveFrom).param("now", OffsetDateTime.now(clock)).query(UUID.class).single();
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            boolean has = Scope.run(transactions, org, () -> {
                boolean found = jdbc.sql("select 1 from subscription where organization_id = :o").param("o", org).query(Integer.class).optional().isPresent();
                if (found) {
                    audit.record(new AuditEntry(new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, "PLATFORM_OWNER"), "subscription.price_scheduled", "subscription_price",
                            id.toString(), null, null, Map.of("baseCents", baseCents, "seatCents", seatCents, "effectiveFrom", effectiveFrom.toString()), null, null));
                }
                return found;
            });
            if (has) {
                notifications.publish(org, null, NotificationType.SUBSCRIPTION_PRICE_CHANGE, "subscription_price", id, Map.of("effectiveFrom", effectiveFrom.toString(),
                        "baseCents", baseCents, "seatCents", seatCents,
                        "emailArgs", List.of(Subscriptions.date(effectiveFrom), Subscriptions.money(baseCents), Subscriptions.money(seatCents))));
            }
        }
    }
}
