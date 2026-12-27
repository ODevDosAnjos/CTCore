package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-PAG-03, RN-PAG-04a, RN-PAG-06 (issue 1005): a tentativa é o link da página do provedor para uma ou mais cobranças da mesma unidade. Grava antes de chamar o
 * provedor, chama fora da transação e usa o id da tentativa como referência externa e chave de idempotência. Quem expõe é o portal ({@link PortalPayments}),
 * que já conferiu que a pessoa pode pagar aquelas cobranças.
 */
@Service
public class PaymentAttempts {
    /** {@code providerId}: o id do link no provedor; ele e {@code checkoutUrl} são nulos enquanto o provedor não respondeu. */
    public record Attempt(UUID id, String providerId, String status, long amountCents, String checkoutUrl, OffsetDateTime expiresAt) {}

    /** RN-PAG-06: validade do link, contada da criação da tentativa. */
    public static final Duration LINK_VALIDITY = Duration.ofMinutes(15);
    private static final Logger LOG = LoggerFactory.getLogger(PaymentAttempts.class);
    private static final String COLUMNS = "select a.id, a.provider_id, a.status, a.amount_cents, a.checkout_url, a.expires_at from payment_attempt a ";
    /** Os links ainda vivos de exatamente estas cobranças. */
    private static final String LIVE = "where a.organization_id = :org and a.status = 'CREATED' and a.expires_at > :now "
            + "and (select array_agg(pc.charge_id order by pc.charge_id) from payment_attempt_charge pc where pc.attempt_id = a.id) "
            + "= (select array_agg(c.id order by c.id) from charge c where c.id in (:ids)) ";

    private record Canceled(PaymentGateway.Account account, String checkoutId) {}

    /** {@code account}: a conta da tentativa devolvida. */
    private record Prepared(Attempt attempt, PaymentGateway.Account account, Set<PaymentMethod> methods, List<Canceled> canceled) {}

    private record Online(UUID account, Set<PaymentMethod> methods) {}

    private final JdbcClient jdbc;
    private final PaymentConfirmations scope;
    private final PaymentGateway gateway;
    private final AuditService audit;
    private final Clock clock;

    public PaymentAttempts(@Lazy JdbcClient jdbc, PaymentConfirmations scope, PaymentGateway gateway, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.scope = scope;
        this.gateway = gateway;
        this.audit = audit;
        this.clock = clock;
    }

    /**
     * Devolve a tentativa com o link: a de {@code key}, se já existe; senão a que ainda vale para as mesmas cobranças e o mesmo valor; senão uma nova, cancelando
     * a anterior cujo valor mudou. {@code actor} e {@code ip}: quem pediu, gravados na auditoria.
     */
    public Attempt start(UUID org, UUID unitId, List<UUID> chargeIds, UUID key, AuditActor actor, String ip) {
        if (chargeIds == null || chargeIds.isEmpty() || chargeIds.stream().distinct().count() != chargeIds.size()) throw new ApiValidationException("chargeIds", "valor inválido");
        if (!gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        Prepared p = scope.inOrganization(org, () -> prepare(org, unitId, chargeIds, key, actor, ip));
        for (Canceled checkout : p.canceled()) {
            try {
                gateway.cancelCheckout(checkout.account(), checkout.checkoutId());
            } catch (RuntimeException e) {
                // O link vence sozinho; se for pago antes, a confirmação trata como qualquer pagamento (duplicidade ou sem baixa).
                LOG.warn("checkout not canceled org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        Attempt a = p.attempt();
        if (a.checkoutUrl() != null || !"CREATED".equals(a.status())) return a;
        PaymentGateway.Checkout checkout;
        try {
            checkout = gateway.createCheckout(p.account(), a.id().toString(), a.amountCents(), p.methods(), a.expiresAt().toInstant());
        } catch (RuntimeException e) {
            LOG.warn("checkout not created org={} attempt={} cause={}", org, a.id(), e.getClass().getSimpleName());
            throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        scope.inOrganization(org, () -> jdbc.sql("update payment_attempt set provider_id = :p, checkout_url = :url where id = :id and organization_id = :org and provider_id is null")
                .param("p", checkout.id()).param("url", checkout.url()).param("id", a.id()).param("org", org).update());
        return new Attempt(a.id(), checkout.id(), a.status(), a.amountCents(), checkout.url(), a.expiresAt());
    }

    private Prepared prepare(UUID org, UUID unitId, List<UUID> chargeIds, UUID key, AuditActor actor, String ip) {
        Online online = online(org, unitId);
        Set<PaymentMethod> methods = online.methods();
        var existing = jdbc.sql(COLUMNS + "where a.id = :id and a.organization_id = :org").param("id", key).param("org", org).query(PaymentAttempts::row).optional();
        if (existing.isPresent()) return new Prepared(existing.get(), accountOfAttempt(org, key), methods, List.of());
        OffsetDateTime now = OffsetDateTime.now(clock);
        // Issue 1173: a tentativa antes das cobranças, como na confirmação; quem espera a confirmação em curso acorda com a cobrança já paga.
        jdbc.sql("select a.id from payment_attempt a " + LIVE + "order by a.id for update").param("org", org).param("now", now).param("ids", chargeIds).query(UUID.class).list();
        // A trava das cobranças faz dois cliques ao mesmo tempo reaproveitarem o mesmo link.
        var charges = jdbc.sql("select id, unit_id, status, amount_cents from charge where organization_id = :org and id in (:ids) order by id for update")
                .param("org", org).param("ids", chargeIds)
                .query((rs, n) -> new Object[] {rs.getObject(2, UUID.class), rs.getString(3), rs.getLong(4), rs.getObject(1, UUID.class)}).list();
        if (charges.size() != chargeIds.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        if (charges.stream().anyMatch(c -> !unitId.equals(c[0]))) throw new ApiStatusException(ErrorCode.CONFLICT);
        if (charges.stream().anyMatch(c -> !"OPEN".equals(c[1]))) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
        long total = charges.stream().mapToLong(c -> (Long) c[2]).sum();
        if (total <= 0) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
        List<Canceled> canceled = new ArrayList<>();
        List<UUID> sorted = charges.stream().map(c -> (UUID) c[3]).toList();
        for (Attempt live : jdbc.sql(COLUMNS + LIVE + "order by a.created_at desc")
                .param("org", org).param("now", now).param("ids", sorted).query(PaymentAttempts::row).list()) {
            // Issue 1006 (D8): só reaproveita o link vivo da mesma conta; o da conta antiga é cancelado nela.
            PaymentGateway.Account createdIn = accountOfAttempt(org, live.id());
            if (live.amountCents() == total && online.account().equals(createdIn.id())) return new Prepared(live, createdIn, methods, canceled);
            jdbc.sql("update payment_attempt set status = 'CANCELED', resolved_at = :now where id = :id").param("now", now).param("id", live.id()).update();
            audit.record(new AuditEntry(actor, "payment_attempt.canceled", "payment_attempt", live.id().toString(), unitId,
                    Map.of("status", "CREATED", "amountCents", live.amountCents()), Map.of("status", "CANCELED"), null, ip));
            if (live.providerId() != null) canceled.add(new Canceled(createdIn, live.providerId()));
        }
        OffsetDateTime expiresAt = now.plus(LINK_VALIDITY);
        // RN-RSP-02 (issue 102, D1): a conta que iniciou o pagamento recebe o recibo; nula quando quem chama não é uma conta.
        jdbc.sql("insert into payment_attempt (id, organization_id, unit_id, amount_cents, created_at, expires_at, created_by_account_id, payment_account_id) "
                + "values (:id, :org, :unit, :amount, :now, :expiresAt, :by, :account)")
                .param("account", online.account())
                .param("id", key).param("org", org).param("unit", unitId).param("amount", total).param("now", now).param("expiresAt", expiresAt)
                .param("by", actor.accountId(), java.sql.Types.OTHER).update();
        for (var c : charges) {
            jdbc.sql("insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents) values (:org, :attempt, :charge, :amount)")
                    .param("org", org).param("attempt", key).param("charge", c[3]).param("amount", c[2]).update();
        }
        audit.record(new AuditEntry(actor, "payment_attempt.created", "payment_attempt", key.toString(), unitId,
                Map.of(), Map.of("status", "CREATED", "amountCents", total), null, ip));
        return new Prepared(new Attempt(key, null, "CREATED", total, null, expiresAt), accountOfAttempt(org, key), methods, canceled);
    }

    /**
     * RN-PAG-04a (RF-PAG-01): os meios da página são os interruptores ligados da unidade mais o saldo do provedor, que não tem interruptor (D4). Sem conta ligada
     * ou sem nenhum interruptor, não há link.
     */
    private Online online(UUID org, UUID unitId) {
        return jdbc.sql("select p.state = 'CONNECTED', s.online_pix_enabled, s.online_credit_card_enabled, s.online_debit_card_enabled, "
                + "s.online_bank_slip_enabled, p.account_id from unit_settings s join unit_payment_account p on p.unit_id = s.unit_id "
                + "where s.unit_id = :u and s.organization_id = :org").param("u", unitId).param("org", org)
                .query((rs, n) -> {
                    if (!rs.getBoolean(1)) throw new ApiStatusException(ErrorCode.PAYMENT_ACCOUNT_NOT_CONNECTED);
                    Set<PaymentMethod> on = EnumSet.noneOf(PaymentMethod.class);
                    if (rs.getBoolean(2)) on.add(PaymentMethod.PIX);
                    if (rs.getBoolean(3)) on.add(PaymentMethod.CREDIT_CARD);
                    if (rs.getBoolean(4)) on.add(PaymentMethod.DEBIT_CARD);
                    if (rs.getBoolean(5)) on.add(PaymentMethod.BOLETO);
                    if (on.isEmpty()) throw new ApiStatusException(ErrorCode.PAYMENT_METHOD_DISABLED);
                    on.add(PaymentMethod.MP_BALANCE);
                    return new Online(rs.getObject(6, UUID.class), on);
                }).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private PaymentGateway.Account accountOfAttempt(UUID org, UUID attempt) {
        return scope.accountOfAttempt(org, attempt);
    }

    private static Attempt row(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Attempt(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getLong(4), rs.getString(5), rs.getObject(6, OffsetDateTime.class));
    }
}
