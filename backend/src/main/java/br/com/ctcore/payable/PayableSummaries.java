package br.com.ctcore.payable;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-CPG-03 (RN-CPG-01, RN-CPG-04): resumo do mês das contas a pagar. Só leitura: sem auditoria e só totais (sem nome de pessoa, descrição nem comprovante).
 * Recebido e Pago pela data do pagamento; A pagar até o fim do mês reconstitui pelo {@code paid_on} e pelo {@code canceled_at}, sem guardar retrato (D4).
 */
@Service
public class PayableSummaries {
    public record Category(String category, long totalCents, int count) {}

    public record MonthTotals(String month, long receivedCents, int receivedCount, long paidCents, int paidCount, List<Category> paidByCategory, long resultCents,
            long toPayCents, int toPayCount, int toConfirmCount) {}

    public record Summary(String month, String currentMonth, String since, UUID unitId, MonthTotals current, MonthTotals previous) {}

    private record Unit(UUID id, String timezone, OffsetDateTime createdAt) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Payables payables;
    private final Clock clock;

    public PayableSummaries(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Payables payables, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.payables = payables;
        this.clock = clock;
    }

    public Summary summary(AccountPrincipal who, UUID unitId, String month) {
        payables.requireManager(who);
        return transactions.execute(() -> {
            List<Unit> all = jdbc.sql("select id, timezone, created_at from unit where organization_id = :org").param("org", who.organizationId())
                    .query((rs, n) -> new Unit(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, OffsetDateTime.class))).list();
            List<Unit> scope;
            if (unitId != null) {
                // Unidade de outra organização não existe para a sessão (404); do Administrador, fora do alcance: 403.
                if (all.stream().noneMatch(u -> u.id().equals(unitId))) throw new ApiStatusException(ErrorCode.NOT_FOUND);
                permissions.require(who, Permission.REVENUE, unitId); // RN-ACE-32
                scope = all.stream().filter(u -> u.id().equals(unitId)).toList();
            } else {
                Set<UUID> reach = who.units() == null ? Set.of() : who.units();
                scope = who.role() == Role.ADMINISTRATOR ? all.stream().filter(u -> reach.contains(u.id())).toList() : all;
                if (scope.isEmpty() || permissions.effective(who).get(Permission.REVENUE) == Access.NONE) throw new AccessDeniedException("Permission denied");
            }
            YearMonth current = scope.stream().map(u -> YearMonth.from(clock.instant().atZone(ZoneId.of(u.timezone())))).max(Comparator.naturalOrder()).orElseThrow();
            YearMonth since = scope.stream().map(u -> YearMonth.from(u.createdAt().atZoneSameInstant(ZoneId.of(u.timezone())))).min(Comparator.naturalOrder()).orElseThrow();
            YearMonth wanted = month == null || month.isBlank() ? current : parse(month);
            if (wanted.isAfter(current)) throw PayableRules.rule("month", "não pode ser futuro");
            if (wanted.isBefore(since)) throw PayableRules.rule("month", "anterior à criação da unidade");
            List<UUID> ids = scope.stream().map(Unit::id).toList();
            YearMonth before = wanted.minusMonths(1);
            return new Summary(wanted.toString(), current.toString(), since.toString(), unitId, totals(who.organizationId(), ids, wanted),
                    before.isBefore(since) ? null : totals(who.organizationId(), ids, before));
        });
    }

    private static YearMonth parse(String month) {
        try {
            return Dates.parseMonth(month);
        } catch (DateTimeParseException e) {
            throw PayableRules.rule("month", "use AAAA-MM");
        }
    }

    private MonthTotals totals(UUID org, List<UUID> units, YearMonth month) {
        LocalDate first = month.atDay(1), last = month.atEndOfMonth();
        long[] received = jdbc.sql("select coalesce(sum(p.amount_cents), 0), count(*) from payment p join unit u on u.organization_id = p.organization_id and u.id = p.unit_id "
                + "where p.organization_id = :org and p.unit_id in (:units) and p.status = 'CONFIRMED' and (p.paid_at at time zone u.timezone)::date between :first and :last")
                .param("org", org).param("units", units).param("first", first).param("last", last).query((rs, n) -> new long[] {rs.getLong(1), rs.getLong(2)}).single();
        List<Category> byCategory = jdbc.sql("select category, sum(amount_cents), count(*) from payable where organization_id = :org and unit_id in (:units) and status = 'PAID' "
                + "and paid_on between :first and :last group by category order by 2 desc, category")
                .param("org", org).param("units", units).param("first", first).param("last", last)
                .query((rs, n) -> new Category(rs.getString(1), rs.getLong(2), rs.getInt(3))).list();
        long paid = byCategory.stream().mapToLong(Category::totalCents).sum();
        int paidCount = byCategory.stream().mapToInt(Category::count).sum();
        // Em aberto ao fim do último dia do mês: não paga e não cancelada até então (o dia é o da unidade).
        long[] open = jdbc.sql("select coalesce(sum(p.amount_cents), 0), count(*) filter (where p.amount_cents is not null), "
                + "count(*) filter (where p.amount_cents is null and p.kind = 'VARIABLE') from payable p join unit u on u.organization_id = p.organization_id and u.id = p.unit_id "
                + "where p.organization_id = :org and p.unit_id in (:units) and p.due_on <= :last and (p.status <> 'PAID' or p.paid_on > :last) "
                + "and (p.status <> 'CANCELED' or (p.canceled_at at time zone u.timezone)::date > :last)")
                .param("org", org).param("units", units).param("last", last).query((rs, n) -> new long[] {rs.getLong(1), rs.getLong(2), rs.getLong(3)}).single();
        return new MonthTotals(month.toString(), received[0], (int) received[1], paid, paidCount, byCategory, received[0] - paid, open[0], (int) open[1], (int) open[2]);
    }
}
