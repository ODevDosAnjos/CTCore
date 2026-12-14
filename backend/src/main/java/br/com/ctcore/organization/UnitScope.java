package br.com.ctcore.organization;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-ORG-05: unidades ativas ao alcance do vínculo (RN-ORG-08/09). Somente leitura; a organização é a do vínculo ativo. */
@Service
public class UnitScope {
    public record Reachable(UUID id, String name, String shortName, String coverUrl) {}

    public record Result(boolean allUnits, List<Reachable> units) {}

    private static final Logger LOG = LoggerFactory.getLogger(UnitScope.class);

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final FileStorage storage;

    public UnitScope(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, FileStorage storage) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.storage = storage;
    }

    /** Sem as URLs das capas ({@code coverUrl} nulo): quem só precisa dos ids não paga a assinatura. */
    public Result reachable(AccountPrincipal who) {
        return load(who, false);
    }

    /** Com {@code coverUrl}: URL assinada e temporária da capa (nula sem capa ou com o arquivo ausente no armazenamento). */
    public Result reachableWithCovers(AccountPrincipal who) {
        return load(who, true);
    }

    private Result load(AccountPrincipal who, boolean covers) {
        if (who == null || who.organizationId() == null || who.role() == null || !who.role().management()) {
            throw new AccessDeniedException("Permission denied");
        }
        boolean all = permissions.grant(who, Permission.ALL_UNITS_CONSOLIDATED, null) != Access.NONE;
        List<Reachable> units = transactions.execute(() -> jdbc
                .sql("select id, name, short_name, cover_photo from unit where organization_id = :org and active order by name, id")
                .param("org", who.organizationId())
                .query((rs, i) -> new Reachable(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        covers ? coverUrl(rs.getString(4)) : null))
                .list());
        // Coordenador alcança todas; os demais, só as do vínculo (a RLS já limitou à organização).
        return new Result(all, who.role() == Role.COORDINATOR ? units : units.stream().filter(u -> who.units().contains(u.id())).toList());
    }

    /** URL assinada e temporária da capa de uma unidade; nula sem capa ou com o arquivo ausente no armazenamento (com log, como UnitSettings.signed). */
    public String coverUrl(String file) {
        if (file == null) return null;
        try {
            return storage.readUrl(file);
        } catch (FileStorage.NotFound e) {
            LOG.warn("Unit cover file is missing from storage");
            return null;
        }
    }
}
