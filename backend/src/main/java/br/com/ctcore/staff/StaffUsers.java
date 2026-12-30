package br.com.ctcore.staff;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.IdentityException;
import br.com.ctcore.identity.IdentityException.Code;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.identity.LinkService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.Organizations;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-ACE-06: the Administrators of the organization, managed only by the Coordinator (#611; the Teachers access is #610).
 * Profile, organization and unit always come from the session (RNF-05, issue 1268); writes that count links hold the organization row.
 */
@Service
public class StaffUsers {
    public record UnitRef(UUID id, String name) {}

    public record Row(UUID linkId, String name, String email, String role, List<UnitRef> units, OffsetDateTime lastAccessAt,
            String status, boolean canManage, AdminKeys permissions) {}

    private record Found(Row row, UUID accountId, Set<UUID> unitIds) {}

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final List<String> OPEN = List.of("PENDING", "ACTIVE");
    private static final List<String> ALL = List.of("PENDING", "ACTIVE", "ENDED");

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final InviteService invites;
    private final LinkService links;
    private final AuditService audit;

    public StaffUsers(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, InviteService invites,
            LinkService links, AuditService audit) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.invites = invites;
        this.links = links;
        this.audit = audit;
    }

    /** STAFF_USERS on the server (RF-ACE-06): only the Coordinator (#611). */
    private void manager(AccountPrincipal who) {
        if (who.role() != Role.COORDINATOR || permissions.effective(who).get(Permission.STAFF_USERS) == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    private static ApiStatusException notFound() {
        return new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private void lock(AccountPrincipal who) {
        jdbc.sql("select id from organization where id = :org for update").param("org", who.organizationId()).query(UUID.class).single();
    }

    // ---- reading

    public List<Row> list(AccountPrincipal who, List<String> status) {
        manager(who);
        // R3: vários valores (OU); sem valor, as situações abertas. A ordem fica por nome: o vínculo não tem data de criação (D3).
        List<String> given = MultiFilter.of("status", status);
        List<String> statuses = given == null ? OPEN : given.stream().map(s -> s.strip().toUpperCase(Locale.ROOT)).toList();
        if (!ALL.containsAll(statuses)) throw new ApiValidationException("status", "valor inválido");
        return transactions.execute(() -> load(who, null, statuses).stream().map(Found::row).toList());
    }

    private record Head(UUID id, UUID account, String name, String email, String status, OffsetDateTime lastAccess, AdminKeys keys) {}

    private List<Found> load(AccountPrincipal who, UUID only, List<String> statuses) {
        Role role = Role.ADMINISTRATOR;
        var query = jdbc.sql("select l.id, a.id as account_id, a.name, a.email, l.status, a.last_access_at, l.can_refund, l.can_cancel_charge, "
                + "l.can_see_revenue from account_link l "
                + "join account a on a.id = l.account_id where l.organization_id = :org and l.role = :role and l.status in (:st)"
                + (only == null ? "" : " and l.id = :id") + " order by lower(a.name), l.id")
                .param("org", who.organizationId()).param("role", role.name()).param("st", statuses);
        if (only != null) query = query.param("id", only);
        List<Head> heads = query.query((rs, n) -> new Head(rs.getObject("id", UUID.class), rs.getObject("account_id", UUID.class),
                rs.getString("name"), rs.getString("email"), rs.getString("status"), rs.getObject("last_access_at", OffsetDateTime.class),
                new AdminKeys(rs.getBoolean("can_refund"), rs.getBoolean("can_cancel_charge"), rs.getBoolean("can_see_revenue")))).list();
        Map<UUID, List<UnitRef>> units = new HashMap<>();
        if (!heads.isEmpty()) {
            jdbc.sql("select lu.link_id, u.id, u.name from account_link_unit lu join unit u on u.id = lu.unit_id "
                    + "where lu.organization_id = :org and lu.link_id in (:ids) order by u.name, u.id")
                    .param("org", who.organizationId()).param("ids", heads.stream().map(Head::id).toList())
                    .query((rs, n) -> units.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                            .add(new UnitRef(rs.getObject(2, UUID.class), rs.getString(3)))).list();
        }
        List<Found> found = new ArrayList<>();
        for (Head h : heads) {
            List<UnitRef> refs = units.getOrDefault(h.id(), List.of());
            Set<UUID> ids = new LinkedHashSet<>(refs.stream().map(UnitRef::id).toList());
            found.add(new Found(new Row(h.id(), h.name(), h.email(), role.name(), refs, h.lastAccess(), h.status(), true, h.keys()), h.account(), ids));
        }
        return found;
    }

    /** R11: a link outside the organization, the profile or the reach is the same 404 as one that does not exist. */
    private Found find(AccountPrincipal who, UUID linkId, List<String> statuses) {
        List<Found> found = load(who, linkId, statuses);
        if (found.isEmpty()) throw notFound();
        return found.get(0);
    }

    // ---- inviting

    public Row invite(AccountPrincipal who, String email, String name) {
        manager(who);
        if (email == null || !EMAIL.matcher(email.strip()).matches()) throw new ApiValidationException("email", "informe um e-mail válido");
        if (name == null || name.isBlank()) throw new ApiValidationException("name", "informe o nome");
        return transactions.execute(() -> {
            lock(who);
            Set<UUID> units = Set.of(Organizations.academyUnit(jdbc, who.organizationId()).orElseThrow());
            int staff = jdbc.sql("select count(*) from account_link where organization_id = :org and status in ('PENDING', 'ACTIVE') "
                    + "and role in ('COORDINATOR', 'ADMINISTRATOR', 'TEACHER')").param("org", who.organizationId()).query(Integer.class).single();
            try {
                Organizations.requireManagementUserCapacity(staff, false);
            } catch (IllegalStateException e) {
                throw new ApiStatusException(ErrorCode.STAFF_LIMIT_REACHED);
            }
            int linked = jdbc.sql("select count(*) from account_link l join account a on a.id = l.account_id where l.organization_id = :org "
                    + "and l.role = :role and l.status in ('PENDING', 'ACTIVE') and lower(btrim(a.email)) = lower(btrim(:e))")
                    .param("org", who.organizationId()).param("role", Role.ADMINISTRATOR.name()).param("e", email).query(Integer.class).single();
            if (linked > 0) throw new IdentityException(Code.ALREADY_LINKED, null);
            var issued = invites.invite(new Inviter(who.accountId(), who.role(), who.units()), who.organizationId(), email, name.strip(),
                    Role.ADMINISTRATOR, units, null);
            return find(who, issued.linkId(), ALL).row();
        });
    }

    public void resend(AccountPrincipal who, UUID linkId) {
        manager(who);
        transactions.execute(() -> {
            find(who, linkId, List.of("PENDING"));
            return null;
        });
        invites.resend(new Inviter(who.accountId(), who.role(), who.units()), who.organizationId(), linkId);
    }

    // ---- released actions

    /** RN-ACE-32: the three keys of an Administrator link, set only by the Coordinator; they hold in every unit of the link. */
    public Row changePermissions(AccountPrincipal who, UUID linkId, Boolean refund, Boolean cancelCharge, Boolean revenue, String ip) {
        manager(who);
        AdminKeys desired = new AdminKeys(required("refund", refund), required("cancelCharge", cancelCharge), required("revenue", revenue));
        return transactions.execute(() -> {
            lock(who);
            Found f = find(who, linkId, OPEN);
            AdminKeys current = f.row().permissions();
            if (current.equals(desired)) return f.row();
            jdbc.sql("update account_link set can_refund = :r, can_cancel_charge = :c, can_see_revenue = :v where id = :l and organization_id = :o")
                    .param("r", desired.refund()).param("c", desired.cancelCharge()).param("v", desired.revenue())
                    .param("l", linkId).param("o", who.organizationId()).update();
            // The account says whose keys these are: the log has no name for an account_link record. It goes only in "after", as the log drops what did not change.
            audit.record(new AuditEntry(actor(who), "link.permissions_changed", "account_link", linkId.toString(), null,
                    released(current), released(f.accountId(), desired), null, ip));
            return find(who, linkId, OPEN).row();
        });
    }

    private static boolean required(String field, Boolean value) {
        if (value == null) throw new ApiValidationException(field, "informe se está liberado");
        return value;
    }

    private static Map<String, Object> released(AdminKeys keys) {
        return Map.of("canRefund", keys.refund(), "canCancelCharge", keys.cancelCharge(), "canSeeRevenue", keys.revenue());
    }

    private static Map<String, Object> released(UUID account, AdminKeys keys) {
        return Map.of("accountId", account.toString(), "canRefund", keys.refund(), "canCancelCharge", keys.cancelCharge(), "canSeeRevenue", keys.revenue());
    }

    // ---- deactivating

    public void deactivate(AccountPrincipal who, UUID linkId) {
        manager(who);
        // O fim das sessões (RN-ACE-20) audita em outras organizações e por isso roda depois do commit desta.
        LinkService.Before ended = transactions.execute(() -> {
            lock(who);
            var target = jdbc.sql("select account_id, role from account_link where id = :id and organization_id = :org")
                    .param("id", linkId).param("org", who.organizationId())
                    .query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElseThrow(StaffUsers::notFound);
            if (target.getKey().equals(who.accountId())) throw new ApiStatusException(ErrorCode.CONFLICT);
            if (target.getValue().equals(Role.COORDINATOR.name())) throw new AccessDeniedException("The coordinator cannot be deactivated here");
            Found f = find(who, linkId, OPEN);
            if (f.row().status().equals("PENDING")) {
                invites.cancel(new Inviter(who.accountId(), who.role(), who.units()), who.organizationId(), linkId);
                return null;
            }
            return links.endInScope(actor(who), who.organizationId(), linkId);
        });
        if (ended != null) links.sessionsAfter(actor(who), ended);
    }
}
