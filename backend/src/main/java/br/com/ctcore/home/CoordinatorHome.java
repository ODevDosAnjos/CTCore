package br.com.ctcore.home;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitScope;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INI-01: resumo do Início do Coordenador (alunos ativos, dinheiro do mês e pendências por unidade). Só leitura, sem dados próprios (RN-INI-01) e sem
 * auditoria. As situações das cobranças são as de {@link Charges}, para os números baterem com a tela de Cobranças (D5).
 */
@Service
public class CoordinatorHome {
    public record UnitView(UUID id, String name, long activeStudents, long receivedCents, long pendingProofs, long openRequests) {}

    public record View(long activeStudents, long receivedCents, long receivableCents, long overdueCents, long overdueCount, List<UnitView> units) {}

    private record Money(long received, long receivable, long overdue, long overdueCount, long proofs) {}

    private static final Money NONE = new Money(0, 0, 0, 0, 0);

    // D3: último dia do mês corrente no fuso da unidade.
    private static final String MONTH_END = "(date_trunc('month', " + Charges.today("u") + ") + interval '1 month' - interval '1 day')::date";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final UnitScope scope;
    private final Clock clock;

    public CoordinatorHome(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, UnitScope scope, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.scope = scope;
        this.clock = clock;
    }

    public View read(AccountPrincipal who, UUID unitId) {
        UnitScope.Result reach = scope.reachable(who);
        // D1: só quem tem a visão consolidada (Coordenador).
        if (!reach.allUnits()) throw new AccessDeniedException("Permission denied");
        List<UnitScope.Reachable> units = unitId == null ? reach.units() : reach.units().stream().filter(u -> u.id().equals(unitId)).toList();
        if (unitId != null && units.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        if (units.isEmpty()) return new View(0, 0, 0, 0, 0, List.of());
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        params.put("units", units.stream().map(UnitScope.Reachable::id).toList());
        params.put("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
        return transactions.execute(() -> {
            String activeRows = " from enrollment_modality where organization_id = :org and status = 'ACTIVE' and unit_id in (:units)";
            Map<UUID, Long> students = counts("select unit_id, count(distinct student_id)" + activeRows + " group by unit_id", params);
            long distinct = jdbc.sql("select count(distinct student_id)" + activeRows).params(params).query(Long.class).single();
            Map<UUID, Long> requests = counts("select unit_id, count(*) from portal_request where organization_id = :org and status = 'OPEN' "
                    + "and unit_id in (:units) group by unit_id", params);
            Map<UUID, Money> money = new HashMap<>();
            jdbc.sql("select c.unit_id, coalesce(sum(p.amount_cents) filter (where " + Charges.PAID_MONTH + "), 0), "
                    + "coalesce(sum(c.amount_cents) filter (where " + Charges.SITUATION + " in ('PENDING', 'DUE_TODAY', 'IN_REVIEW') and c.due_on <= " + MONTH_END + "), 0), "
                    + "coalesce(sum(c.amount_cents) filter (where " + Charges.SITUATION + " = 'OVERDUE'), 0), count(*) filter (where " + Charges.SITUATION + " = 'OVERDUE'), "
                    + "count(*) filter (where c.status = 'IN_REVIEW')" + Charges.FROM + "where c.organization_id = :org and c.unit_id in (:units) group by c.unit_id")
                    .params(params)
                    .query((rs, i) -> money.put(rs.getObject(1, UUID.class), new Money(rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getLong(5), rs.getLong(6))))
                    .list();
            List<UnitView> rows = units.stream().map(u -> {
                Money m = money.getOrDefault(u.id(), NONE);
                return new UnitView(u.id(), u.name(), students.getOrDefault(u.id(), 0L), m.received(), m.proofs(), requests.getOrDefault(u.id(), 0L));
            }).toList();
            List<Money> all = units.stream().map(u -> money.getOrDefault(u.id(), NONE)).toList();
            return new View(distinct, all.stream().mapToLong(Money::received).sum(), all.stream().mapToLong(Money::receivable).sum(),
                    all.stream().mapToLong(Money::overdue).sum(), all.stream().mapToLong(Money::overdueCount).sum(), rows);
        });
    }

    private Map<UUID, Long> counts(String sql, Map<String, Object> params) {
        Map<UUID, Long> out = new HashMap<>();
        jdbc.sql(sql).params(params).query((rs, i) -> out.put(rs.getObject(1, UUID.class), rs.getLong(2))).list();
        return out;
    }
}
