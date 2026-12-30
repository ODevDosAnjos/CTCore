package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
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

/** RF-ORG-05: a unidade ativa ao alcance do vínculo (RN-ORG-08/09). Somente leitura; a organização é a do vínculo ativo. */
@Service
public class UnitScope {
    public record Reachable(UUID id, String name, String coverUrl) {}

    public record Result(boolean allUnits, List<Reachable> units) {}

    /** A unidade da academia: o nome é o da organização; {@code paymentAccount} é nulo para quem não configura a unidade. */
    public record Current(UUID id, String name, String coverUrl, UnitSettings.PaymentAccount paymentAccount) {}

    private record Row(UUID id, String name, String cover, String payment) {}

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

    /**
     * Issue 1268: a unidade do vínculo; o Coordenador a alcança pela organização da sessão. Vínculo sem unidade não vê nenhuma (404): nunca
     * vale como "todas".
     */
    public Current current(AccountPrincipal who) {
        requireManagement(who);
        Row found = transactions.execute(() -> jdbc.sql("""
                select u.id, o.name, u.cover_photo, p.state from unit u
                join organization o on o.id = u.organization_id
                join unit_payment_account p on p.unit_id = u.id
                where u.organization_id = :org and u.active order by u.name, u.id""")
                .param("org", who.organizationId())
                .query((rs, i) -> new Row(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4)))
                .list())
                .stream().filter(u -> who.role() == Role.COORDINATOR || who.units().contains(u.id())).findFirst()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        UnitSettings.PaymentAccount payment = permissions.grant(who, Permission.UNIT_SETTINGS, found.id()) == Access.NONE ? null
                : UnitSettings.PaymentAccount.valueOf(found.payment());
        return new Current(found.id(), found.name(), coverUrl(found.cover()), payment);
    }

    private static void requireManagement(AccountPrincipal who) {
        if (who == null || who.organizationId() == null || who.role() == null || !who.role().management()) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    private Result load(AccountPrincipal who, boolean covers) {
        requireManagement(who);
        boolean all = permissions.grant(who, Permission.ALL_UNITS_CONSOLIDATED, null) != Access.NONE;
        List<Reachable> units = transactions.execute(() -> jdbc
                .sql("select id, name, cover_photo from unit where organization_id = :org and active order by name, id")
                .param("org", who.organizationId())
                .query((rs, i) -> new Reachable(rs.getObject(1, UUID.class), rs.getString(2),
                        covers ? coverUrl(rs.getString(3)) : null))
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
