package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RN-ASS-20 e RN-ASS-14: tabela de preços da plataforma; reajuste só com data de início a 30 dias ou mais, com aviso aos Coordenadores. */
@Service
public class Prices {
    static final int NOTICE_DAYS = 30;
    private static final long MAX_CENTS = 1_000_000;
    private static final String SELECT = "select id, base_cents, seat_cents, effective_from, announced_at from subscription_price ";

    public record Price(long baseCents, long seatCents) {}

    public record Scheduled(UUID id, long baseCents, long seatCents, LocalDate effectiveFrom, OffsetDateTime announcedAt) {}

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

    /** O preço programado, se houver: o que ainda não começou. */
    public Optional<Scheduled> scheduled() {
        return jdbc.sql(SELECT + "where effective_from > :d order by effective_from limit 1").param("d", Subscriptions.today(clock)).query(Prices::row).optional();
    }

    /** Desde quando vale o preço de hoje; vazio no preço inicial da V93 (RF-PNL-06, D5). */
    public Optional<LocalDate> currentSince() {
        return jdbc.sql("select effective_from from subscription_price where effective_from <= :d and effective_from > date '2000-01-01' order by effective_from desc limit 1")
                .param("d", Subscriptions.today(clock)).query(LocalDate.class).optional();
    }

    /** Agenda o novo preço e avisa os Coordenadores das organizações com assinatura; a fatura gerada antes do início segue com o preço antigo. */
    public UUID schedule(AuditActor actor, Long baseCents, Long seatCents, LocalDate effectiveFrom) {
        if (baseCents == null || baseCents <= 0 || baseCents > MAX_CENTS) throw new ApiValidationException("baseCents", "maior que zero e até R$ 10.000,00");
        if (seatCents == null || seatCents < 0 || seatCents > MAX_CENTS) throw new ApiValidationException("seatCents", "de zero a R$ 10.000,00");
        if (effectiveFrom == null || effectiveFrom.isBefore(Subscriptions.today(clock).plusDays(NOTICE_DAYS))) {
            throw new ApiValidationException("effectiveFrom", "o reajuste exige aviso de " + NOTICE_DAYS + " dias");
        }
        Map<String, Object> facts = facts(baseCents, seatCents, effectiveFrom);
        UUID id = transactions.provision(null, () -> {
            lock();
            if (scheduled().isPresent()) throw new ApiStatusException(ErrorCode.CONFLICT); // um programado por vez (D2)
            UUID created = jdbc.sql("insert into subscription_price (base_cents, seat_cents, effective_from, announced_at) values (:b, :s, :d, :now) returning id")
                    .param("b", baseCents).param("s", seatCents).param("d", effectiveFrom).param("now", OffsetDateTime.now(clock)).query(UUID.class).single();
            audit.record(entry(actor, "subscription.price_scheduled", created, facts));
            return created;
        });
        Map<String, Object> params = new LinkedHashMap<>(facts);
        params.put("emailArgs", List.of(Subscriptions.date(effectiveFrom), Subscriptions.money(baseCents), Subscriptions.money(seatCents)));
        announce(actor, "subscription.price_scheduled", NotificationType.SUBSCRIPTION_PRICE_CHANGE, id, facts, params);
        return id;
    }

    /** Cancela um preço que ainda não começou; o em vigor continua (D3). */
    public void cancel(AuditActor actor, UUID id) {
        Scheduled price = transactions.provision(null, () -> {
            lock();
            Scheduled found = jdbc.sql(SELECT + "where id = :id").param("id", id).query(Prices::row).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (!found.effectiveFrom().isAfter(Subscriptions.today(clock))) throw new ApiStatusException(ErrorCode.CONFLICT);
            jdbc.sql("delete from subscription_price where id = :id").param("id", id).update();
            audit.record(entry(actor, "subscription.price_canceled", id, facts(found.baseCents(), found.seatCents(), found.effectiveFrom())));
            return found;
        });
        Map<String, Object> facts = facts(price.baseCents(), price.seatCents(), price.effectiveFrom());
        Map<String, Object> params = new LinkedHashMap<>(facts);
        params.put("emailArgs", List.of(Subscriptions.date(price.effectiveFrom())));
        announce(actor, "subscription.price_canceled", NotificationType.SUBSCRIPTION_PRICE_CANCELED, id, facts, params);
    }

    private static Scheduled row(ResultSet rs, int n) throws SQLException {
        return new Scheduled(rs.getObject(1, UUID.class), rs.getLong(2), rs.getLong(3), rs.getObject(4, LocalDate.class), rs.getObject(5, OffsetDateTime.class));
    }

    private static Map<String, Object> facts(long baseCents, long seatCents, LocalDate effectiveFrom) {
        return Map.of("baseCents", baseCents, "seatCents", seatCents, "effectiveFrom", effectiveFrom.toString());
    }

    private static AuditEntry entry(AuditActor actor, String action, UUID id, Map<String, Object> facts) {
        return new AuditEntry(actor, action, "subscription_price", id.toString(), null, null, facts, null, null);
    }

    /** Programar e cancelar em fila: a trava vale até o fim da transação. */
    private void lock() {
        jdbc.sql("select pg_advisory_xact_lock(hashtext('subscription.price'))").query(rs -> {});
    }

    /** Auditoria e aviso em cada organização com assinatura, uma transação por organização. */
    private void announce(AuditActor actor, String action, NotificationType type, UUID id, Map<String, Object> facts, Map<String, Object> params) {
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            boolean has = Scope.run(transactions, org, () -> {
                boolean found = jdbc.sql("select 1 from subscription where organization_id = :o").param("o", org).query(Integer.class).optional().isPresent();
                if (found) audit.record(entry(actor, action, id, facts));
                return found;
            });
            if (has) notifications.publish(org, null, type, "subscription_price", id, params);
        }
    }
}
