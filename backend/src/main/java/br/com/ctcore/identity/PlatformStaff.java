package br.com.ctcore.identity;

import br.com.ctcore.audit.AuditActor;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** RF-PNL-01 (D1): the platform staff (Owner or Support), accounts without an organization. The table has no RLS; only {@code platform.PlatformTeam} writes it (RF-PNL-11). */
@Component
public class PlatformStaff {
    private final JdbcClient jdbc;

    public PlatformStaff(@Lazy JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** The role of an active staff member, or empty. */
    public Optional<String> role(UUID accountId) {
        return jdbc.sql("select role from platform_staff where account_id = :a and active").param("a", accountId).query(String.class).optional();
    }

    /** 403 for whoever is not active platform staff. */
    public void require(AccountPrincipal who) {
        if (who == null || role(who.accountId()).isEmpty()) throw new AccessDeniedException("Permission denied");
    }

    /** 403 for anyone but the Owner (Support only transfers the coordination, RF-PNL-04 D6). */
    public void requireOwner(AccountPrincipal who) {
        if (who == null || !"OWNER".equals(role(who.accountId()).orElse(null))) throw new AccessDeniedException("Permission denied");
    }

    /** The audit actor of an active staff member (RN-ASS-17). */
    public AuditActor actor(AccountPrincipal who) {
        String role = role(who.accountId()).orElseThrow(() -> new AccessDeniedException("Permission denied"));
        return new AuditActor("OWNER".equals(role) ? AuditActor.Type.PLATFORM_OWNER : AuditActor.Type.PLATFORM_SUPPORT, who.accountId(), role);
    }
}
