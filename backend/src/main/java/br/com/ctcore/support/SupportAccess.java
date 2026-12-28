package br.com.ctcore.support;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RN-PNL-03: the Coordinator grants the support 24 hours to change things, and ends it before. */
@Service
public class SupportAccess {
    static final Duration VALID_FOR = Duration.ofHours(24);

    public enum Status { ACTIVE, ENDED, EXPIRED }

    public record Grant(UUID id, OffsetDateTime grantedAt, String grantedByName, OffsetDateTime expiresAt, OffsetDateTime endedAt, Status status,
            long changes) {}

    public record Listing(List<Grant> items) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Clock clock;

    public SupportAccess(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.clock = clock;
    }

    /** Whether the organization of the current scope lets the support write now. */
    public boolean active(UUID organizationId) {
        return transactions.provision(organizationId, () -> jdbc.sql("select exists (select 1 from support_grant where organization_id = :o "
                + "and ended_at is null and expires_at > :now)").param("o", organizationId).param("now", now()).query(Boolean.class).single());
    }

    Listing list(AccountPrincipal who) {
        permissions.require(who, Permission.SUPPORT_ACCESS, null);
        // ponytail: no page; a grant lasts a day and they are rare. Page it if an organization piles up hundreds.
        return transactions.execute(() -> new Listing(select(who, "", Map.of())));
    }

    Grant grant(AccountPrincipal who, String ip) {
        permissions.require(who, Permission.SUPPORT_ACCESS, null);
        OffsetDateTime now = now();
        return transactions.execute(() -> {
            // One active grant at a time: the lock makes two clicks take turns.
            jdbc.sql("select pg_advisory_xact_lock(hashtext(:o))").param("o", "support:" + who.organizationId()).query().singleRow();
            if (active(who.organizationId())) throw new ApiStatusException(ErrorCode.CONFLICT);
            OffsetDateTime until = now.plus(VALID_FOR);
            UUID id = jdbc.sql("insert into support_grant (organization_id, granted_by_account_id, granted_at, expires_at) values (:o, :a, :now, :exp) returning id")
                    .param("o", who.organizationId()).param("a", who.accountId()).param("now", now).param("exp", until).query(UUID.class).single();
            record(who, "support.access_granted", id, Map.of("expiresAt", until.toString()), ip);
            return one(who, id);
        });
    }

    Grant end(AccountPrincipal who, UUID id, String ip) {
        permissions.require(who, Permission.SUPPORT_ACCESS, null);
        OffsetDateTime now = now();
        return transactions.execute(() -> {
            int changed = jdbc.sql("update support_grant set ended_at = :now, ended_by_account_id = :a where id = :id and organization_id = :o "
                    + "and ended_at is null and expires_at > :now")
                    .param("now", now).param("a", who.accountId()).param("id", id).param("o", who.organizationId()).update();
            Grant grant = one(who, id);
            if (changed == 0) throw new ApiStatusException(ErrorCode.CONFLICT);
            record(who, "support.access_ended", id, Map.of("endedAt", now.toString()), ip);
            return grant;
        });
    }

    /** 404 for a grant of another organization, as if it did not exist. */
    private Grant one(AccountPrincipal who, UUID id) {
        return select(who, " and g.id = :id", Map.of("id", id)).stream().findFirst().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private List<Grant> select(AccountPrincipal who, String where, Map<String, Object> params) {
        OffsetDateTime now = now();
        return jdbc.sql("select g.id, g.granted_at, (select coalesce(nullif(btrim(c.name), ''), c.email) from account c where c.id = g.granted_by_account_id), "
                + "g.expires_at, g.ended_at, (select count(*) from audit_log a where a.organization_id = g.organization_id and a.action = 'support.changed' "
                + "and a.occurred_at >= g.granted_at and a.occurred_at < coalesce(g.ended_at, g.expires_at)) "
                + "from support_grant g where g.organization_id = :o" + where + " order by g.granted_at desc, g.id desc")
                .param("o", who.organizationId()).params(params)
                .query((rs, n) -> {
                    OffsetDateTime expires = rs.getObject(4, OffsetDateTime.class), ended = rs.getObject(5, OffsetDateTime.class);
                    Status status = ended != null ? Status.ENDED : expires.isAfter(now) ? Status.ACTIVE : Status.EXPIRED;
                    return new Grant(rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class), rs.getString(3), expires, ended, status, rs.getLong(6));
                }).list();
    }

    private void record(AccountPrincipal who, String action, UUID id, Map<String, Object> after, String ip) {
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), action, "support_grant", id.toString(),
                null, null, after, null, ip));
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
