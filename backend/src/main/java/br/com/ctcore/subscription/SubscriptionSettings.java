package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.ContactData;
import br.com.ctcore.organization.HolderDocument;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-ASS-01 (#128): dados de cobrança, só do Coordenador; ficam livres da barreira de somente leitura (D6). */
@Service
public class SubscriptionSettings {
    static final int MAX_HOLDER_NAME = 160;

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Subscriptions subscriptions;

    public SubscriptionSettings(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit,
            Subscriptions subscriptions) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.subscriptions = subscriptions;
    }

    /** Valida, grava titular, documento (só dígitos) e e-mail, sobe a versão da organização e audita com o documento mascarado. Vazio limpa o campo. */
    public Subscriptions.Billing changeBilling(AccountPrincipal who, String holderName, String holderDocument, String billingEmail, String ip) {
        requireCoordinator(who);
        String name = ContactData.limited("holderName", holderName, MAX_HOLDER_NAME);
        String document;
        try {
            document = HolderDocument.normalize(holderDocument);
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException("holderDocument", e.getMessage());
        }
        String email = ContactData.email("billingEmail", billingEmail == null || billingEmail.isBlank() ? null : billingEmail.strip());
        UUID org = who.organizationId();
        return Scope.run(transactions, org, () -> {
            if (subscriptions.load(org, false).isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            Subscriptions.Billing before = jdbc.sql("select holder_name, holder_document, billing_email from organization where id = :o for update").param("o", org)
                    .query((rs, n) -> new Subscriptions.Billing(rs.getString(1), rs.getString(2), rs.getString(3))).single();
            Subscriptions.Billing after = new Subscriptions.Billing(name, document, email);
            if (!after.equals(before)) {
                jdbc.sql("update organization set holder_name = :n, holder_document = :d, billing_email = :e, version = version + 1 where id = :o").param("n", name)
                        .param("d", document).param("e", email).param("o", org).update();
                audit.record(new AuditEntry(actor(who), "subscription.billing_changed", "organization", org.toString(), null, audited(before), audited(after), null, ip));
            }
            return after;
        });
    }

    private void requireCoordinator(AccountPrincipal who) {
        if (permissions.grant(who, Permission.SUBSCRIPTION, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    // Documento mascarado (só os dois últimos dígitos), como na auditoria da organização (RN-MAT-21).
    private static Map<String, Object> audited(Subscriptions.Billing b) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("holderName", b.holderName());
        String d = b.holderDocument();
        m.put("holderDocument", d == null ? null : "*".repeat(d.length() - 2) + d.substring(d.length() - 2));
        m.put("billingEmail", b.billingEmail());
        return m;
    }
}
