package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-PNL-04 (D3, D4): ações da equipe da plataforma sobre a assinatura de uma organização. Suspender e reativar mexem na marca {@code suspended_at} (a situação segue
 * função pura, D5 da 127); cancelar é cancelamento imediato. Cada mudança de situação avisa os Coordenadores depois do commit (RN-ASS-17). Desconto: um ativo por vez.
 */
@Service
public class PlatformSubscriptionActions {
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Subscriptions subscriptions;
    private final Discounts discounts;
    private final SubscriptionNotices notices;
    private final AuditService audit;
    private final Clock clock;

    public PlatformSubscriptionActions(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Subscriptions subscriptions, Discounts discounts,
            SubscriptionNotices notices, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.subscriptions = subscriptions;
        this.discounts = discounts;
        this.notices = notices;
        this.audit = audit;
        this.clock = clock;
    }

    private static ApiStatusException conflict() {
        return new ApiStatusException(ErrorCode.CONFLICT);
    }

    private Subscriptions.Row locked(UUID org) {
        return subscriptions.load(org, true).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private static boolean ended(Subscriptions.Row row) {
        return row.status() == SubscriptionSituation.CANCELED || row.status() == SubscriptionSituation.CLOSED;
    }

    /** 409 se já está suspensa pela plataforma ou cancelada. */
    public void suspend(UUID org, String reason, AuditActor actor) {
        change(org, () -> {
            Subscriptions.Row row = locked(org);
            if (row.suspended() || ended(row)) throw conflict();
            jdbc.sql("update subscription set suspended_at = :now where organization_id = :o").param("now", OffsetDateTime.now(clock)).param("o", org).update();
            record(org, actor, "subscription.suspended", Map.of("suspended", false), Map.of("suspended", true, "reason", reason));
        }, actor);
    }

    /** 409 se não há marca de suspensão. */
    public void reactivate(UUID org, AuditActor actor) {
        change(org, () -> {
            if (!locked(org).suspended()) throw conflict();
            jdbc.sql("update subscription set suspended_at = null where organization_id = :o").param("o", org).update();
            record(org, actor, "subscription.reactivated", Map.of("suspended", true), Map.of("suspended", false));
        }, actor);
    }

    /** Cancelamento imediato (D3); 409 se já cancelada ou encerrada. */
    public void cancel(UUID org, String reason, AuditActor actor) {
        change(org, () -> {
            Subscriptions.Row row = locked(org);
            if (ended(row)) throw conflict();
            jdbc.sql("update subscription set canceled_at = :now where organization_id = :o").param("now", OffsetDateTime.now(clock)).param("o", org).update();
            record(org, actor, "subscription.canceled_by_platform", Map.of("status", row.status().name()), Map.of("canceled", true, "reason", reason));
        }, actor);
    }

    private void change(UUID org, Runnable work, AuditActor actor) {
        Subscriptions.Transition t = Scope.run(transactions, org, () -> {
            work.run();
            return subscriptions.refresh(org, actor, null);
        });
        if (t.changed()) notices.statusChange(org, t.to(), Subscriptions.today(clock));
    }

    private void record(UUID org, AuditActor actor, String action, Map<String, Object> before, Map<String, Object> after) {
        audit.record(new AuditEntry(actor, action, "subscription", org.toString(), null, before, after, null, null));
    }

    /** 409 com desconto ativo (troque ou encerre). */
    public UUID grantDiscount(UUID org, Discounts.Spec spec, AuditActor actor) {
        return Scope.run(transactions, org, () -> {
            locked(org);
            if (activeDiscount(org) != null) throw conflict();
            return discounts.grant(org, spec, actor);
        });
    }

    /** Encerra o ativo e concede o novo; 409 se {@code discountId} não é o ativo. */
    public UUID replaceDiscount(UUID org, UUID discountId, Discounts.Spec spec, AuditActor actor) {
        return Scope.run(transactions, org, () -> {
            requireActive(org, discountId);
            try {
                return discounts.replace(org, discountId, spec, actor);
            } catch (NoSuchElementException e) {
                throw conflict();
            }
        });
    }

    public void endDiscount(UUID org, UUID discountId, AuditActor actor) {
        Scope.run(transactions, org, () -> {
            requireActive(org, discountId);
            try {
                discounts.end(org, discountId, actor);
            } catch (NoSuchElementException e) {
                throw conflict();
            }
            return null;
        });
    }

    private void requireActive(UUID org, UUID discountId) {
        locked(org);
        if (!discountId.equals(activeDiscount(org))) throw conflict();
    }

    /** O desconto ativo: o mesmo critério da ficha (primeiro por criação, ainda com ciclos). */
    private UUID activeDiscount(UUID org) {
        return jdbc.sql("select id from subscription_discount where organization_id = :o and ended_at is null and (cycles_total is null or cycles_used < cycles_total) "
                + "order by created_at, id limit 1").param("o", org).query(UUID.class).optional().orElse(null);
    }
}
