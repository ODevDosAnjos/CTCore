package br.com.ctcore.report;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitScope;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-REL-05 (issue 163): a unidade que um relatório soma, a do vínculo (issue 1268: sem escolha). O Professor (acesso {@code OWN}) e o Portal não
 * passam (RN-REL-01); vínculo sem unidade também não.
 */
@Service
public class ReportScope {
    public record Unit(UUID id, String name, String timezone) {}

    /** {@code today} é a maior data entre os fusos das unidades. */
    public record Resolved(List<Unit> units, LocalDate today) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final UnitScope scope;
    private final Clock clock;

    public ReportScope(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, UnitScope scope, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.scope = scope;
        this.clock = clock;
    }

    public Resolved resolve(AccountPrincipal who) {
        if (who == null || permissions.effective(who).get(Permission.REPORTS) != Access.FULL) throw new AccessDeniedException("Permission denied");
        Set<UUID> reach = scope.reachable(who).stream().map(UnitScope.Reachable::id).collect(Collectors.toSet());
        List<Unit> units = transactions.execute(() -> jdbc.sql("select id, name, timezone from unit where organization_id = :org order by name, id")
                .param("org", who.organizationId())
                .query((rs, n) -> new Unit(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3))).list())
                .stream().filter(u -> reach.contains(u.id())).toList();
        if (units.isEmpty()) throw new AccessDeniedException("Permission denied");
        LocalDate today = units.stream().map(u -> LocalDate.ofInstant(clock.instant(), ZoneId.of(u.timezone())))
                .max(Comparator.naturalOrder()).orElseThrow();
        return new Resolved(units, today);
    }
}
