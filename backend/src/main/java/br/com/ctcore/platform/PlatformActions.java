package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.features.FeatureFlags;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.CoordinationTransfer;
import br.com.ctcore.subscription.Courtesies;
import br.com.ctcore.subscription.Discounts;
import br.com.ctcore.subscription.PlatformSubscriptionActions;
import br.com.ctcore.subscription.Scope;
import br.com.ctcore.subscription.SubscriptionRefunds;
import java.time.LocalDate;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-PNL-04: as ações da equipe da plataforma sobre uma organização. Serviço fino: confere o perfil (Dono; o Suporte só transfere a coordenação, D6), a organização (404) e o corpo
 * (400 no campo), monta o ator da auditoria e delega aos serviços que já tinham a regra.
 */
@Service
public class PlatformActions {
    private static final Pattern KEY = Pattern.compile("[a-z][a-z0-9-]{0,63}");

    private final PlatformStaff staff;
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Courtesies courtesies;
    private final PlatformSubscriptionActions subscription;
    private final SubscriptionRefunds refunds;
    private final InviteService invites;
    private final CoordinationTransfer transfer;
    private final FeatureFlags features;

    public PlatformActions(PlatformStaff staff, @Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Courtesies courtesies,
            PlatformSubscriptionActions subscription, SubscriptionRefunds refunds, InviteService invites, CoordinationTransfer transfer, FeatureFlags features) {
        this.staff = staff;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.courtesies = courtesies;
        this.subscription = subscription;
        this.refunds = refunds;
        this.invites = invites;
        this.transfer = transfer;
        this.features = features;
    }

    /** kind PERCENT (1 a 100) ou FIXED (centavos, mínimo 1); cyclesTotal nulo = sem prazo. */
    public record DiscountBody(UUID discountId, String kind, Long value, Integer cyclesTotal) {}

    private AuditActor owner(AccountPrincipal who, UUID org) {
        staff.requireOwner(who);
        exists(org);
        return staff.actor(who);
    }

    private void exists(UUID org) {
        boolean found = Scope.run(transactions, org, () -> jdbc.sql("select count(*) from organization where id = :o").param("o", org).query(Integer.class).single() == 1);
        if (!found) throw new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private static String text(String field, String value, int min, int max) {
        String t = value == null ? "" : value.strip();
        if (t.length() < min || t.length() > max) throw new ApiValidationException(field, "de " + min + " a " + max + " caracteres");
        return t;
    }

    private static Discounts.Spec spec(DiscountBody body) {
        Discounts.Kind kind;
        try {
            kind = Discounts.Kind.valueOf(body.kind() == null ? "" : body.kind());
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException("kind", "valor inválido");
        }
        long value = body.value() == null ? 0 : body.value();
        if (value < 1 || (kind == Discounts.Kind.PERCENT && value > 100)) throw new ApiValidationException("value", kind == Discounts.Kind.PERCENT ? "de 1 a 100" : "mínimo 1");
        if (body.cyclesTotal() != null && body.cyclesTotal() < 1) throw new ApiValidationException("cyclesTotal", "mínimo 1");
        return new Discounts.Spec(kind, value, body.cyclesTotal(), "PANEL", null);
    }

    public LocalDate courtesy(AccountPrincipal who, UUID org, Integer days) {
        AuditActor actor = owner(who, org);
        if (days == null) throw new ApiValidationException("days", "obrigatório");
        return courtesies.grant(org, days, actor);
    }

    public UUID grantDiscount(AccountPrincipal who, UUID org, DiscountBody body) {
        AuditActor actor = owner(who, org);
        return subscription.grantDiscount(org, spec(body), actor);
    }

    public UUID replaceDiscount(AccountPrincipal who, UUID org, DiscountBody body) {
        AuditActor actor = owner(who, org);
        if (body.discountId() == null) throw new ApiValidationException("discountId", "obrigatório");
        return subscription.replaceDiscount(org, body.discountId(), spec(body), actor);
    }

    public void endDiscount(AccountPrincipal who, UUID org, UUID discountId) {
        subscription.endDiscount(org, discountId, owner(who, org));
    }

    public void suspend(AccountPrincipal who, UUID org, String reason) {
        AuditActor actor = owner(who, org);
        subscription.suspend(org, text("reason", reason, 5, 500), actor);
    }

    public void reactivate(AccountPrincipal who, UUID org) {
        subscription.reactivate(org, owner(who, org));
    }

    public void cancel(AccountPrincipal who, UUID org, String reason) {
        AuditActor actor = owner(who, org);
        subscription.cancel(org, text("reason", reason, 5, 500), actor);
    }

    public void refund(AccountPrincipal who, UUID org) {
        refunds.register(org, owner(who, org));
    }

    public void resendCoordinatorInvite(AccountPrincipal who, UUID org) {
        invites.resendCoordinator(owner(who, org), org);
    }

    /** Dono e Suporte (D6). */
    public void transferCoordination(AccountPrincipal who, UUID org, UUID accountId, String proof, String ip) {
        staff.require(who);
        exists(org);
        AuditActor actor = staff.actor(who);
        if (accountId == null) throw new ApiValidationException("accountId", "obrigatório");
        transfer.transferByPlatform(org, accountId, text("proof", proof, 10, 500), actor, ip);
    }

    public void setFeature(AccountPrincipal who, UUID org, String key, Boolean enabled) {
        AuditActor actor = owner(who, org);
        if (!KEY.matcher(key).matches()) throw new ApiValidationException("key", "chave inválida");
        if (enabled == null) throw new ApiValidationException("enabled", "obrigatório");
        features.setEnabledByPlatform(org, key, enabled, actor);
    }
}
