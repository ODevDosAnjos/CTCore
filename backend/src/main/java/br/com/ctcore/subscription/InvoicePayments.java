package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-ASS-06 e 08: o Coordenador paga a fatura em aberto pela porta de pagamento (cartão com renovação automática, Pix e boleto avulsos). A cobrança é idempotente
 * pela chave; pagar devolve o acesso completo na hora. O número do cartão nunca chega aqui: só o código do formulário do provedor (RN-PAG-08).
 */
@Service
public class InvoicePayments {
    static final Set<PaymentMethod> METHODS = Set.of(PaymentMethod.PIX, PaymentMethod.BOLETO, PaymentMethod.CREDIT_CARD);

    /** {@code status}: PAID, PENDING (Pix e boleto esperam a confirmação) ou REFUSED (a fatura segue em aberto). */
    public record Result(String status, String pixCode) {}

    private record Invoice(long totalCents, String status) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Subscriptions subscriptions;
    private final PaymentGateway gateway;
    private final Clock clock;

    public InvoicePayments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Subscriptions subscriptions, PaymentGateway gateway, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.subscriptions = subscriptions;
        this.gateway = gateway;
        this.clock = clock;
    }

    public Result pay(AccountPrincipal who, UUID invoiceId, String method, String cardToken, boolean renew, String idempotencyKey, String ip) {
        if (permissions.grant(who, Permission.SUBSCRIPTION, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
        PaymentMethod chosen = parse(method);
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new ApiValidationException("Idempotency-Key", "obrigatório");
        if (chosen == PaymentMethod.CREDIT_CARD && (cardToken == null || cardToken.isBlank())) throw new ApiValidationException("cardToken", "obrigatório no cartão");
        if (!gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        UUID org = who.organizationId();
        AuditActor actor = new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
        return Scope.run(transactions, org, () -> {
            Invoice invoice = lock(org, invoiceId);
            if ("PAID".equals(invoice.status())) return new Result("PAID", null);
            if (!"OPEN".equals(invoice.status())) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
            PaymentCharge charge;
            try {
                charge = gateway.createCharge("subscription-invoice-" + invoiceId + "-" + idempotencyKey.strip(), invoice.totalCents(), chosen, cardToken);
            } catch (IllegalStateException | IllegalArgumentException e) {
                throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
            }
            if (charge.status() == PaymentStatus.APPROVED) {
                if (renew && chosen == PaymentMethod.CREDIT_CARD) {
                    jdbc.sql("update subscription set card_reference = :c, renew_automatically = true where organization_id = :o").param("c", gateway.saveCard(cardToken))
                            .param("o", org).update();
                }
                markPaid(org, invoiceId, chosen.name(), charge.id(), actor, ip);
                return new Result("PAID", null);
            }
            if (charge.status() != PaymentStatus.PENDING) return new Result("REFUSED", null);
            jdbc.sql("update subscription_invoice set gateway_charge_id = :c, payment_method = :m where id = :i and organization_id = :o").param("c", charge.id())
                    .param("m", chosen.name()).param("i", invoiceId).param("o", org).update();
            return new Result("PENDING", charge.pixCode());
        });
    }

    /** Pix e boleto: consulta o provedor e quita a fatura se a cobrança foi aprovada (aviso e conciliação). Dentro da organização; verdadeiro se quitou. */
    boolean confirm(UUID org, UUID invoiceId) {
        String charge = jdbc.sql("select gateway_charge_id from subscription_invoice where id = :i and organization_id = :o and status = 'OPEN'").param("i", invoiceId)
                .param("o", org).query(String.class).optional().orElse(null);
        if (charge == null || !gateway.isEnabled()) return false;
        Invoice invoice = lock(org, invoiceId);
        PaymentCharge seen = gateway.consult(charge);
        if (seen.status() != PaymentStatus.APPROVED || seen.amountCents() != invoice.totalCents() || !"OPEN".equals(invoice.status())) return false;
        String method = jdbc.sql("select payment_method from subscription_invoice where id = :i").param("i", invoiceId).query(String.class).single();
        markPaid(org, invoiceId, method, charge, Subscriptions.SYSTEM, null);
        return true;
    }

    /** Renovação automática (RN-ASS-06): cobra a fatura recém-gerada no cartão guardado. Dentro da organização; verdadeiro se quitou, falso mantém a fatura aberta. */
    boolean charge(UUID org, UUID invoiceId, long totalCents, String cardReference) {
        if (!gateway.isEnabled()) return false;
        PaymentCharge charge;
        try {
            charge = gateway.createCharge("subscription-invoice-" + invoiceId + "-auto", totalCents, PaymentMethod.CREDIT_CARD, cardReference);
        } catch (IllegalStateException | IllegalArgumentException e) {
            return false;
        }
        if (charge.status() != PaymentStatus.APPROVED) return false;
        markPaid(org, invoiceId, PaymentMethod.CREDIT_CARD.name(), charge.id(), Subscriptions.SYSTEM, null);
        return true;
    }

    private Invoice lock(UUID org, UUID invoiceId) {
        return jdbc.sql("select total_cents, status from subscription_invoice where id = :i and organization_id = :o for update").param("i", invoiceId).param("o", org)
                .query((rs, n) -> new Invoice(rs.getLong(1), rs.getString(2))).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private void markPaid(UUID org, UUID invoiceId, String method, String chargeId, AuditActor actor, String ip) {
        jdbc.sql("update subscription_invoice set status = 'PAID', paid_at = :now, payment_method = :m, gateway_charge_id = :c where id = :i and organization_id = :o")
                .param("now", OffsetDateTime.now(clock)).param("m", method).param("c", chargeId).param("i", invoiceId).param("o", org).update();
        subscriptions.invoicePaid(org, invoiceId, method, actor, ip);
    }

    private static PaymentMethod parse(String method) {
        for (PaymentMethod m : METHODS) if (m.name().equals(method)) return m;
        throw new ApiValidationException("method", "PIX, BOLETO ou CREDIT_CARD");
    }
}
