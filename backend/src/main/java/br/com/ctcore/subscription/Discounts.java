package br.com.ctcore.subscription;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-ASS-24: desconto percentual ou fixo, por ciclos ou sem prazo, do painel ou de cupom. Não acumulam: vale o de maior abatimento na fatura, que nunca fica
 * negativa. Só o aplicado gasta um ciclo (D6); percentual é truncado ao centavo para baixo. Conceder, trocar e encerrar vão para a auditoria.
 */
@Service
public class Discounts {
    public enum Kind { PERCENT, FIXED }

    /** {@code cyclesTotal} nulo: sem prazo. {@code source}: PANEL ou COUPON. */
    public record Spec(Kind kind, long value, Integer cyclesTotal, String source, UUID couponId) {}

    public record Chosen(UUID id, long cents) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final AuditService audit;
    private final Clock clock;

    public Discounts(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.audit = audit;
        this.clock = clock;
    }

    /** O desconto de maior abatimento sobre {@code subtotalCents} (ou nulo), sem gastar ciclo. Chamar dentro da organização. */
    Chosen best(UUID org, long subtotalCents) {
        Chosen best = null;
        for (var row : jdbc.sql("select id, kind, value from subscription_discount where organization_id = :o and ended_at is null "
                + "and (cycles_total is null or cycles_used < cycles_total) order by created_at, id").param("o", org)
                .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getString(2), rs.getLong(3)}).list()) {
            long cents = abatement(Kind.valueOf((String) row[1]), (long) row[2], subtotalCents);
            if (best == null || cents > best.cents()) best = new Chosen((UUID) row[0], cents);
        }
        return best;
    }

    /** A conta do abatimento, a mesma na fatura e na previsão do cadastro: percentual truncado ao centavo; fixo limitado ao subtotal. */
    public static long abatement(Kind kind, long value, long subtotalCents) {
        return kind == Kind.PERCENT ? subtotalCents * value / 100 : Math.min(value, subtotalCents);
    }

    /** Gasta um ciclo do desconto aplicado; ao esgotar, ele termina e vai para a auditoria. */
    void spend(UUID org, UUID id) {
        boolean over = jdbc.sql("update subscription_discount set cycles_used = cycles_used + 1, "
                + "ended_at = case when cycles_total is not null and cycles_used + 1 >= cycles_total then :now else ended_at end "
                + "where id = :id and organization_id = :o returning ended_at is not null").param("now", OffsetDateTime.now(clock)).param("id", id).param("o", org)
                .query(Boolean.class).single();
        if (over) record(org, "subscription.discount_ended", id, Map.of("ended", false), Map.of("ended", true, "reason", "cycles used"), AuditActor.Type.SYSTEM, null);
    }

    public UUID grant(UUID org, Spec spec, AuditActor actor) {
        return Scope.run(transactions, org, () -> insert(org, spec, actor, "subscription.discount_granted"));
    }

    /** Cadastro com cupom (RN-ASS-25), dentro da transação de quem abre a assinatura. */
    UUID insert(UUID org, Spec spec, AuditActor actor, String action) {
        UUID id = jdbc.sql("insert into subscription_discount (organization_id, kind, value, cycles_total, source, coupon_id) values (:o, :k, :v, :c, :s, :cp) returning id")
                .param("o", org).param("k", spec.kind().name()).param("v", spec.value()).param("c", spec.cyclesTotal()).param("s", spec.source())
                .param("cp", spec.couponId(), java.sql.Types.OTHER).query(UUID.class).single();
        record(org, action, id, null, Map.of("kind", spec.kind().name(), "value", spec.value(), "cycles", spec.cyclesTotal() == null ? "none" : spec.cyclesTotal(),
                "source", spec.source()), actor.type(), actor);
        return id;
    }

    /** Troca: encerra o desconto {@code oldId} e concede o novo, na mesma transação. */
    public UUID replace(UUID org, UUID oldId, Spec spec, AuditActor actor) {
        return Scope.run(transactions, org, () -> {
            end(org, oldId, actor);
            return insert(org, spec, actor, "subscription.discount_replaced");
        });
    }

    public void end(UUID org, UUID id, AuditActor actor) {
        Scope.run(transactions, org, () -> {
            int changed = jdbc.sql("update subscription_discount set ended_at = :now where id = :id and organization_id = :o and ended_at is null")
                    .param("now", OffsetDateTime.now(clock)).param("id", id).param("o", org).update();
            if (changed == 0) throw new java.util.NoSuchElementException("discount not active");
            record(org, "subscription.discount_ended", id, Map.of("ended", false), Map.of("ended", true, "reason", "ended by the platform"), actor.type(), actor);
            return null;
        });
    }

    private void record(UUID org, String action, UUID id, Map<String, Object> before, Map<String, Object> after, AuditActor.Type type, AuditActor actor) {
        audit.record(new AuditEntry(actor == null ? new AuditActor(type, null, null) : actor, action, "subscription_discount", id.toString(), null, before, after, null, null));
    }
}
