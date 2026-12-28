package br.com.ctcore.support;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.subscription.Scope;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RF-PNL-04: entering and leaving the support mode. The organization of the session is written only here, never taken from a header. */
@Service
public class SupportSessions {
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final AuditService audit;
    private final Clock clock;

    public SupportSessions(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.audit = audit;
        this.clock = clock;
    }

    /** Returns the principal of the session after entering. */
    AccountPrincipal enter(AccountPrincipal who, UUID organizationId, String ip) {
        staff.require(who);
        if (organizationId == null) throw new ApiValidationException("organizationId", "obrigatório");
        boolean exists = Scope.run(transactions, organizationId, () -> jdbc.sql("select count(*) from organization where id = :o")
                .param("o", organizationId).query(Integer.class).single() == 1);
        if (!exists) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        if (who.support() && !who.organizationId().equals(organizationId)) leave(who, ip);
        record(who, organizationId, "support.entered", ip,
                () -> jdbc.sql("update account_session set support_organization_id = :o, support_since = :now where id = :s and account_id = :a")
                        .param("o", organizationId).param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
                        .param("s", who.sessionId()).param("a", who.accountId()).update());
        return new AccountPrincipal(who.accountId(), who.sessionId(), null, organizationId, br.com.ctcore.identity.Role.COORDINATOR, who.units(), true);
    }

    /** Leaving out of the support mode does nothing. */
    AccountPrincipal leave(AccountPrincipal who, String ip) {
        staff.require(who);
        if (who.support()) {
            record(who, who.organizationId(), "support.left", ip,
                    () -> jdbc.sql("update account_session set support_organization_id = null, support_since = null where id = :s and account_id = :a")
                            .param("s", who.sessionId()).param("a", who.accountId()).update());
        }
        return new AccountPrincipal(who.accountId(), who.sessionId(), null, null, null, java.util.Set.of());
    }

    private void record(AccountPrincipal who, UUID organizationId, String action, String ip, Runnable change) {
        Scope.run(transactions, organizationId, () -> {
            change.run();
            audit.record(new AuditEntry(staff.actor(who), action, "organization", organizationId.toString(), null, null, null, null, ip));
            return null;
        });
    }
}
