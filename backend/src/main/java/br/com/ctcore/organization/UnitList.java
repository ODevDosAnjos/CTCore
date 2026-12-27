package br.com.ctcore.organization;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.PermissionTable;
import br.com.ctcore.permission.Permissions;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-ORG-02: lista de unidades da organização do vínculo ativo (linha UNIT_SETTINGS: todas para o Coordenador, só as suas para o Administrador). */
@Service
public class UnitList {
    public record Administrator(String name) {}

    public record UnitSummary(UUID id, String name, String city, int activeStudents,
            List<Administrator> administrators, boolean active, OffsetDateTime deactivatedAt) {}

    private record Row(UUID id, String name, String city, boolean active, OffsetDateTime deactivatedAt) {}

    private static final String COLUMNS = "select id, name, city, active, deactivated_at from unit ";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final UnitDeactivationBlockers blockers;

    public UnitList(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, 
            UnitDeactivationBlockers blockers) {
        this.blockers = blockers;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
    }

    public List<UnitSummary> list(AccountPrincipal who) {
        if (who == null || who.organizationId() == null || PermissionTable.grant(who.role(), Permission.UNIT_SETTINGS).access() == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
        List<Row> rows = transactions.execute(() -> jdbc.sql(COLUMNS + "where organization_id = :org order by name, id")
                .param("org", who.organizationId()).query(UnitList::row).list());
        List<Row> reachable = rows.stream().filter(r -> permissions.grant(who, Permission.UNIT_SETTINGS, r.id()) != Access.NONE).toList();
        return transactions.execute(() -> {
            Map<UUID, List<Administrator>> admins = administrators(who.organizationId());
            return reachable.stream().map(r -> summary(r, admins)).toList();
        });
    }

    private Map<UUID, List<Administrator>> administrators(UUID organizationId) {
        Map<UUID, List<Administrator>> byUnit = new HashMap<>();
        jdbc.sql("""
                select lu.unit_id, coalesce(a.name, a.email) from account_link l
                join account_link_unit lu on lu.link_id = l.id and lu.organization_id = l.organization_id
                join account a on a.id = l.account_id
                where l.organization_id = :org and l.role = 'ADMINISTRATOR' and l.status = 'ACTIVE'
                order by a.name, a.id""").param("org", organizationId)
                .query((rs, i) -> Map.entry(rs.getObject(1, UUID.class), new Administrator(rs.getString(2)))).list()
                .forEach(e -> byUnit.computeIfAbsent(e.getKey(), k -> new ArrayList<>()).add(e.getValue()));
        return byUnit;
    }

    private UnitSummary summary(Row r, Map<UUID, List<Administrator>> admins) {
        return new UnitSummary(r.id(), r.name(), r.city(), blockers.activeStudents(r.id()),
                admins.getOrDefault(r.id(), List.of()), r.active(), r.deactivatedAt());
    }

    private static Row row(ResultSet rs, int i) throws SQLException {
        return new Row(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getBoolean(4), rs.getObject(5, OffsetDateTime.class));
    }
}
