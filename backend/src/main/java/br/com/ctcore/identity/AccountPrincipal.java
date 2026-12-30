package br.com.ctcore.identity;

import br.com.ctcore.isolation.OrganizationPrincipal;
import java.util.Set;
import java.util.UUID;

/**
 * Identity of a session: the organization and units come from the active link, never from the request (RNF-05). {@code support} (RN-PNL-02): the
 * platform team looking at an organization with the reach of the Coordinator, without any link ({@code activeLinkId} null). {@code keys} (RN-ACE-32):
 * what the Owner released to the active Administrator link, read again on every request.
 */
public record AccountPrincipal(UUID accountId, UUID sessionId, UUID activeLinkId, UUID organizationId, Role role,
        Set<UUID> units, boolean support, AdminKeys keys) implements OrganizationPrincipal {
    /** Without any released key. */
    public AccountPrincipal(UUID accountId, UUID sessionId, UUID activeLinkId, UUID organizationId, Role role, Set<UUID> units) {
        this(accountId, sessionId, activeLinkId, organizationId, role, units, false, AdminKeys.NONE);
    }

    public AccountPrincipal(UUID accountId, UUID sessionId, UUID activeLinkId, UUID organizationId, Role role, Set<UUID> units, boolean support) {
        this(accountId, sessionId, activeLinkId, organizationId, role, units, support, AdminKeys.NONE);
    }

    public AccountPrincipal withKeys(AdminKeys released) {
        return new AccountPrincipal(accountId, sessionId, activeLinkId, organizationId, role, units, support, released);
    }

    @Override public UUID unitId() { return null; }

    @Override public Set<UUID> authorizedUnitIds() { return units; }
}
