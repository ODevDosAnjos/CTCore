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
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-PAG-03, RN-PAG-04 (D3, D4): cria a tentativa de pagamento online de uma ou mais cobranças da mesma unidade. Quem expõe é o portal ({@link PortalPayments}),
 * que já conferiu que a pessoa pode pagar aquelas cobranças. A chave de idempotência é o id da tentativa, escolhido por quem chama.
 */
@Service
public class PaymentAttempts {
    /** {@code pixCode} e {@code expiresAt}: só no Pix (RN-PAG-06); nulos nos outros meios. */
    public record Attempt(UUID id, String providerId, String status, long amountCents, String method, String pixCode, OffsetDateTime expiresAt) {}

    /** RN-PAG-06: validade do Pix, contada da criação da tentativa. */
    static final Duration PIX_VALIDITY = Duration.ofMinutes(30);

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

    public Attempt start(UUID org, UUID unitId, List<UUID> chargeIds, String method, UUID key, AuditActor actor, String ip) {
        return start(org, unitId, chargeIds, method, key, actor, ip, null);
    }

    /**
     * {@code actor} e {@code ip}: quem pediu o pagamento, gravados na auditoria da criação. {@code cardToken} (RN-PAG-08): código de uso único do cartão,
     * só repassado ao provedor; nunca gravado, auditado nem registrado.
     */
    public Attempt start(UUID org, UUID unitId, List<UUID> chargeIds, String method, UUID key, AuditActor actor, String ip, String cardToken) {
        if (method == null || Arrays.stream(PaymentMethod.values()).noneMatch(m -> m.name().equals(method))) throw new ApiValidationException("method", "valor inválido");
        if (chargeIds == null || chargeIds.isEmpty() || chargeIds.stream().distinct().count() != chargeIds.size()) throw new ApiValidationException("chargeIds", "valor inválido");
        if (!gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        return scope.inOrganization(org, () -> {
            var existing = jdbc.sql("select id, provider_id, status, amount_cents, method, pix_code, expires_at from payment_attempt where id = :id and organization_id = :org")
                    .param("id", key).param("org", org).query(PaymentAttempts::row).optional();
            if (existing.isPresent()) return existing.get();
            boolean connected = jdbc.sql("select coalesce(btrim(payment_account_reference), '') <> '' from unit_settings where unit_id = :u and organization_id = :org")
                    .param("u", unitId).param("org", org).query(Boolean.class).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (!connected) throw new ApiStatusException(ErrorCode.PAYMENT_ACCOUNT_NOT_CONNECTED);
            // RN-PAG-04a (RF-PAG-01): meio desligado na unidade; tentativa já criada segue sendo confirmada, pois só a criação passa por aqui.
            String column = switch (PaymentMethod.valueOf(method)) {
                case PIX -> "online_pix_enabled";
                case CREDIT_CARD -> "online_credit_card_enabled";
                case DEBIT_CARD -> "online_debit_card_enabled";
                case BOLETO -> "online_bank_slip_enabled";
            };
            boolean enabled = jdbc.sql("select " + column + " from unit_settings where unit_id = :u and organization_id = :org").param("u", unitId).param("org", org).query(Boolean.class).single();
            if (!enabled) throw new ApiStatusException(ErrorCode.PAYMENT_METHOD_DISABLED);
            var charges = jdbc.sql("select id, unit_id, status, amount_cents from charge where organization_id = :org and id in (:ids)")
                    .param("org", org).param("ids", chargeIds)
                    .query((rs, n) -> new Object[] {rs.getObject(2, UUID.class), rs.getString(3), rs.getLong(4), rs.getObject(1, UUID.class)}).list();
            if (charges.size() != chargeIds.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            if (charges.stream().anyMatch(c -> !unitId.equals(c[0]))) throw new ApiStatusException(ErrorCode.CONFLICT);
            if (charges.stream().anyMatch(c -> !"OPEN".equals(c[1]))) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
            long total = charges.stream().mapToLong(c -> (Long) c[2]).sum();
            if (total <= 0) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
            var provider = gateway.createCharge(key.toString(), total, PaymentMethod.valueOf(method), cardToken);
            OffsetDateTime now = OffsetDateTime.now(clock);
            boolean pix = "PIX".equals(method);
            OffsetDateTime expiresAt = pix ? now.plus(PIX_VALIDITY) : null;
            String pixCode = pix ? provider.pixCode() : null;
            // RN-RSP-02 (issue 102, D1): a conta que iniciou o pagamento recebe o recibo; nula quando quem chama não é uma conta.
            jdbc.sql("insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, created_at, pix_code, expires_at, created_by_account_id) "
                    + "values (:id, :org, :unit, :method, :amount, :provider, :now, :pixCode, :expiresAt, :by)")
                    .param("id", key).param("org", org).param("unit", unitId).param("method", method).param("amount", total).param("provider", provider.id())
                    .param("now", now).param("pixCode", pixCode).param("expiresAt", expiresAt).param("by", actor.accountId(), java.sql.Types.OTHER).update();
            for (var c : charges) {
                jdbc.sql("insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents) values (:org, :attempt, :charge, :amount)")
                        .param("org", org).param("attempt", key).param("charge", c[3]).param("amount", c[2]).update();
            }
            audit.record(new AuditEntry(actor, "payment_attempt.created", "payment_attempt", key.toString(), unitId,
                    Map.of(), Map.of("status", "CREATED", "amountCents", total, "method", method), null, ip));
            return new Attempt(key, provider.id(), "CREATED", total, method, pixCode, expiresAt);
        });
    }

    private static Attempt row(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Attempt(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getLong(4), rs.getString(5), rs.getString(6),
                rs.getObject(7, OffsetDateTime.class));
    }
}
