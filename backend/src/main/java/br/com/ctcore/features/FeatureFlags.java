package br.com.ctcore.features;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import org.springframework.security.access.AccessDeniedException;
import br.com.ctcore.subscription.Scope;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Recursos ligados por organização (RN-PNL-07). Sem linha = desligado. Sem cache: a mudança vale na próxima consulta. */
@Service
public class FeatureFlags {

    private static final Pattern KEY = Pattern.compile("[a-z][a-z0-9-]{0,63}");

    private final JdbcClient jdbc;
    private final Clock clock;
    private final OrganizationTransactions transactions;
    private final AuditService audit;

    public FeatureFlags(@Lazy JdbcClient jdbc, Clock clock, @Lazy OrganizationTransactions transactions, AuditService audit) {
        this.audit = audit;
        this.jdbc = jdbc;
        this.clock = clock;
        this.transactions = transactions;
    }

    public boolean isEnabled(UUID organizationId, String key) {
        validate(organizationId, key);
        if (!OrganizationContext.permits(organizationId)) return false;
        return transactions.execute(() -> jdbc.sql("select enabled from organization_feature where organization_id = :o and feature_key = :k")
                .param("o", organizationId).param("k", key)
                .query(Boolean.class).optional().orElse(false));
    }

    public void setEnabled(UUID organizationId, String key, boolean enabled) {
        validate(organizationId, key);
        if (!OrganizationContext.permits(organizationId)) throw new AccessDeniedException("Organization scope required");
        transactions.execute(() -> {
            jdbc.sql("""
                    insert into organization_feature (organization_id, feature_key, enabled, updated_at)
                    values (:o, :k, :e, :t)
                    on conflict (organization_id, feature_key)
                    do update set enabled = excluded.enabled, updated_at = excluded.updated_at""")
                    .param("o", organizationId).param("k", key).param("e", enabled)
                    .param("t", OffsetDateTime.now(clock))
                    .update();
            return null;
        });
    }

    /**
     * RF-PNL-04 (R12, RN-PNL-07): a equipe liga ou desliga um recurso do catálogo {@code platform_feature} para a organização. Chave fora do catálogo, 404; idempotente: só mudança de
     * valor grava e audita. Vale na próxima consulta, sem cache.
     */
    public void setEnabledByPlatform(UUID organizationId, String key, boolean enabled, AuditActor actor) {
        validate(organizationId, key);
        Scope.run(transactions, organizationId, () -> {
            int known = jdbc.sql("select count(*) from platform_feature where feature_key = :k").param("k", key).query(Integer.class).single();
            if (known == 0) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            boolean before = jdbc.sql("select enabled from organization_feature where organization_id = :o and feature_key = :k")
                    .param("o", organizationId).param("k", key).query(Boolean.class).optional().orElse(false);
            if (before == enabled) return null;
            jdbc.sql("""
                    insert into organization_feature (organization_id, feature_key, enabled, updated_at)
                    values (:o, :k, :e, :t)
                    on conflict (organization_id, feature_key)
                    do update set enabled = excluded.enabled, updated_at = excluded.updated_at""")
                    .param("o", organizationId).param("k", key).param("e", enabled).param("t", OffsetDateTime.now(clock)).update();
            audit.record(new AuditEntry(actor, "organization.feature_changed", "organization_feature", key, null, Map.of("enabled", before), Map.of("enabled", enabled), null, null));
            return null;
        });
    }

    static void validate(UUID organizationId, String key) {
        if (organizationId == null) throw new IllegalArgumentException("organizationId is required");
        if (key == null || !KEY.matcher(key).matches()) throw new IllegalArgumentException("invalid feature key");
    }
}
