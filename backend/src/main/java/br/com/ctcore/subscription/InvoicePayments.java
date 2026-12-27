package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.payment.PaymentAttempts;
import br.com.ctcore.payment.PaymentConfirmations.Result;
import br.com.ctcore.payment.PaymentOwner;
import br.com.ctcore.payment.PortalPayments.Outcome;
import br.com.ctcore.payment.ProviderPayments;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.student.PortalFinance;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-ASS-06 e 08 (issue 1005): o Coordenador paga a fatura em aberto na página do provedor. Cada link é uma linha de {@code invoice_attempt}, gravada antes de
 * chamar o provedor; a baixa sai só da consulta (aviso ou conciliação) e devolve o acesso completo na hora. Segundo pagamento aprovado, ou valor diferente, vira
 * duplicidade no painel da plataforma (D6). Nenhum dado de cartão passa por aqui (RN-PAG-08).
 */
@Service
public class InvoicePayments implements PaymentOwner {
    private static final Logger LOG = LoggerFactory.getLogger(InvoicePayments.class);

    /** A resposta de "Pagar": a tentativa e o endereço da página do provedor. */
    public record Started(UUID attemptId, String checkoutUrl) {}

    /** A situação de uma tentativa para a volta da página (D5); {@code method} e {@code paidAt} só depois de paga. */
    public record Attempt(UUID id, UUID invoiceId, String status, Outcome result, long amountCents, String checkoutUrl, OffsetDateTime expiresAt,
            PortalFinance.Boleto boleto, String method, OffsetDateTime paidAt) {}

    private record Invoice(long totalCents, String status, String gatewayChargeId) {}

    private record Link(UUID id, UUID invoiceId, long amountCents, String status, String checkoutUrl, OffsetDateTime expiresAt, OffsetDateTime createdAt) {}

    private static final String LINK = "select id, invoice_id, amount_cents, status, checkout_url, expires_at, created_at from invoice_attempt ";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Subscriptions subscriptions;
    private final PaymentGateway gateway;
    private final ProviderPayments provider;
    private final AuditService audit;
    private final Clock clock;

    public InvoicePayments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Subscriptions subscriptions, PaymentGateway gateway,
            ProviderPayments provider, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.subscriptions = subscriptions;
        this.gateway = gateway;
        this.provider = provider;
        this.audit = audit;
        this.clock = clock;
    }

    /** Cria o link, ou devolve o da mesma chave ou o que ainda vale (RN-PAG-06). O provedor é chamado fora da transação. */
    public Started pay(AccountPrincipal who, UUID invoiceId, String idempotencyKey, String ip) {
        requireCoordinator(who);
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new ApiValidationException("Idempotency-Key", "obrigatório");
        if (!gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        UUID org = who.organizationId();
        AuditActor actor = new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
        Link link = Scope.run(transactions, org, () -> prepare(org, invoiceId, idempotencyKey.strip(), actor, ip));
        if (link.checkoutUrl() != null || !"CREATED".equals(link.status())) return new Started(link.id(), link.checkoutUrl());
        PaymentGateway.Checkout checkout;
        try {
            checkout = gateway.createCheckout(PaymentGateway.Account.PLATFORM, link.id().toString(), link.amountCents(), EnumSet.allOf(PaymentMethod.class), link.expiresAt().toInstant());
        } catch (RuntimeException e) {
            LOG.warn("checkout not created org={} attempt={} cause={}", org, link.id(), e.getClass().getSimpleName());
            throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        }
        Scope.run(transactions, org, () -> jdbc.sql("update invoice_attempt set checkout_id = :c, checkout_url = :url where id = :id and organization_id = :o and checkout_id is null")
                .param("c", checkout.id()).param("url", checkout.url()).param("id", link.id()).param("o", org).update());
        return new Started(link.id(), checkout.url());
    }

    private Link prepare(UUID org, UUID invoiceId, String key, AuditActor actor, String ip) {
        Invoice invoice = lock(org, invoiceId);
        if (!"OPEN".equals(invoice.status())) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
        OffsetDateTime now = OffsetDateTime.now(clock);
        var existing = jdbc.sql(LINK + "where organization_id = :o and invoice_id = :i and (idempotency_key = :k or (status = 'CREATED' and expires_at > :now "
                + "and amount_cents = :a)) order by (idempotency_key = :k) desc, created_at desc limit 1")
                .param("o", org).param("i", invoiceId).param("k", key).param("now", now).param("a", invoice.totalCents()).query(InvoicePayments::row).optional();
        if (existing.isPresent()) return existing.get();
        UUID id = UUID.randomUUID();
        OffsetDateTime expiresAt = now.plus(PaymentAttempts.LINK_VALIDITY);
        jdbc.sql("insert into invoice_attempt (id, organization_id, invoice_id, amount_cents, idempotency_key, expires_at, created_at) "
                + "values (:id, :o, :i, :a, :k, :e, :now)").param("id", id).param("o", org).param("i", invoiceId).param("a", invoice.totalCents()).param("k", key)
                .param("e", expiresAt).param("now", now).update();
        audit.record(new AuditEntry(actor, "invoice_attempt.created", "invoice_attempt", id.toString(), null, Map.of(),
                Map.of("status", "CREATED", "amountCents", invoice.totalCents()), null, ip));
        return new Link(id, invoiceId, invoice.totalCents(), "CREATED", null, expiresAt, now);
    }

    /** Só lê o nosso registro, atualizado pelo aviso e pela conciliação. 404 para inexistente ou de outra organização. */
    public Attempt status(AccountPrincipal who, UUID attemptId) {
        requireCoordinator(who);
        UUID org = who.organizationId();
        return Scope.run(transactions, org, () -> {
            Link link = jdbc.sql(LINK + "where id = :id and organization_id = :o").param("id", attemptId).param("o", org).query(InvoicePayments::row).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if ("APPROVED".equals(link.status())) {
                return jdbc.sql("select payment_method, paid_at from subscription_invoice where id = :i and organization_id = :o").param("i", link.invoiceId()).param("o", org)
                        .query((rs, n) -> new Attempt(link.id(), link.invoiceId(), link.status(), Outcome.PAID, link.amountCents(), link.checkoutUrl(), link.expiresAt(),
                                null, rs.getString(1), rs.getObject(2, OffsetDateTime.class))).single();
            }
            boolean open = "CREATED".equals(link.status());
            return new Attempt(link.id(), link.invoiceId(), link.status(), provider.unpaid(link.id(), open), link.amountCents(), link.checkoutUrl(), link.expiresAt(),
                    open ? provider.boleto(link.id()) : null, null, null);
        });
    }

    @Override
    public String kind() {
        return "INVOICE";
    }

    @Override
    public Result apply(UUID org, UUID reference) {
        if (!gateway.isEnabled()) return Result.IGNORED;
        return Scope.run(transactions, org, () -> within(org, reference));
    }

    private Result within(UUID org, UUID reference) {
        Link link = jdbc.sql(LINK + "where id = :id and organization_id = :o for update").param("id", reference).param("o", org).query(InvoicePayments::row).single();
        Result result = Result.IGNORED;
        List<PaymentCharge> payments = gateway.paymentsOf(PaymentGateway.Account.PLATFORM, reference.toString());
        for (PaymentCharge p : payments) {
            // Estorno e contestação de fatura só ficam registrados: o reembolso é do painel da plataforma (RN-ASS-11, D8).
            if (provider.save(org, null, reference, p)) result = Result.APPLIED;
            if (p.status() != PaymentStatus.APPROVED) continue;
            Invoice invoice = lock(org, link.invoiceId());
            if ("OPEN".equals(invoice.status()) && p.amountCents() == invoice.totalCents()) {
                markPaid(org, link.invoiceId(), p.method().name(), p.id(), p.paidBetween(link.createdAt(), OffsetDateTime.now(clock)));
                jdbc.sql("update invoice_attempt set status = 'APPROVED' where id = :id").param("id", reference).update();
            } else if (!p.id().equals(invoice.gatewayChargeId()) && provider.markDuplicate(p.id())) {
                audit.record(new AuditEntry(Subscriptions.SYSTEM, "subscription.invoice_duplicate", "subscription_invoice", link.invoiceId().toString(), null, Map.of(),
                        Map.of("amountCents", p.amountCents(), "method", p.method().name()), null, null));
            }
        }
        // Relê: a aprovação acima já mudou a situação.
        Link now = jdbc.sql(LINK + "where id = :id and organization_id = :o").param("id", reference).param("o", org).query(InvoicePayments::row).single();
        String closing = "CREATED".equals(now.status()) ? provider.closing(reference, now.expiresAt()) : null;
        if (closing != null) {
            jdbc.sql("update invoice_attempt set status = :s where id = :id").param("s", closing).param("id", reference).update();
            result = Result.APPLIED;
        }
        return result;
    }

    @Override
    public void reconcile() {
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) reconcile(org);
    }

    /** As tentativas em aberto da organização e as com boleto pendente; a falha de uma vai ao log e não impede as outras. */
    void reconcile(UUID org) {
        if (!gateway.isEnabled()) return;
        List<UUID> open = Scope.run(transactions, org, () -> jdbc.sql("select a.id from invoice_attempt a where a.organization_id = :o and (a.status = 'CREATED' "
                + "or exists (select 1 from provider_payment pp where pp.reference = a.id and pp.status = 'PENDING' and pp.boleto_due_on is not null)) order by a.created_at, a.id")
                .param("o", org).query(UUID.class).list());
        for (UUID id : open) {
            try {
                apply(org, id);
            } catch (RuntimeException e) {
                LOG.error("invoice reconciliation failed org={} attempt={} cause={}", org, id, e.getClass().getSimpleName());
            }
        }
    }

    private Invoice lock(UUID org, UUID invoiceId) {
        return jdbc.sql("select total_cents, status, gateway_charge_id from subscription_invoice where id = :i and organization_id = :o for update")
                .param("i", invoiceId).param("o", org).query((rs, n) -> new Invoice(rs.getLong(1), rs.getString(2), rs.getString(3))).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private void markPaid(UUID org, UUID invoiceId, String method, String chargeId, OffsetDateTime paidAt) {
        jdbc.sql("update subscription_invoice set status = 'PAID', paid_at = :paid, payment_method = :m, gateway_charge_id = :c where id = :i and organization_id = :o")
                .param("paid", paidAt).param("m", method).param("c", chargeId).param("i", invoiceId).param("o", org).update();
        subscriptions.invoicePaid(org, invoiceId, method, Subscriptions.SYSTEM, null);
    }

    private void requireCoordinator(AccountPrincipal who) {
        if (permissions.grant(who, Permission.SUBSCRIPTION, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
    }

    private static Link row(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Link(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getLong(3), rs.getString(4), rs.getString(5), rs.getObject(6, OffsetDateTime.class),
                rs.getObject(7, OffsetDateTime.class));
    }
}
