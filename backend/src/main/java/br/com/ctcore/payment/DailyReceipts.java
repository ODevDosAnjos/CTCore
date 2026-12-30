package br.com.ctcore.payment;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-COB-08, RN-COB-12: o que a unidade recebeu em um período (de {@code from} a {@code to}, fuso da unidade), por meio e por quem lançou; sem abertura nem fechamento de caixa. */
@Service
public class DailyReceipts {
    public record Person(UUID id, String name) {}

    public record ByMethod(String method, int count, long totalCents) {}

    /** {@code byMethod}: a quebra por meio de quem lançou, para a tela filtrar por um meio sem receber a lista (issue 112). */
    public record ByRegistrar(Person registeredBy, int count, long totalCents, List<ByMethod> byMethod) {}

    /** {@code today} e {@code since}: hoje e a data de criação da unidade, no fuso dela; limites do calendário (RF-COB-08). */
    public record Day(LocalDate from, LocalDate to, LocalDate today, LocalDate since, long totalCents, int count, List<ByMethod> byMethod, List<ByRegistrar> byRegistrar) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Clock clock;

    /** R8: intervalo máximo, em dias corridos, contando os dois extremos. */
    static final int MAX_DAYS = 366;

    public DailyReceipts(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.clock = clock;
    }

    public Day period(AccountPrincipal who, UUID unitId, String fromText, String toText) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        LocalDate wantedFrom = parse("from", fromText), wantedTo = parse("to", toText);
        if (wantedFrom != null && wantedTo != null && wantedTo.isBefore(wantedFrom)) throw new ApiValidationException("to", "anterior ao início");
        if (permissions.grant(who, Permission.COLLECTIONS, unitId) == Access.NONE) {
            LocalDate today = LocalDate.now(clock);
            LocalDate from = wantedFrom == null ? (wantedTo == null ? today : wantedTo) : wantedFrom;
            // Fora do alcance: sem revelar a data de criação da unidade.
            return new Day(from, wantedTo == null ? from : wantedTo, today, today, 0, 0, List.of(), List.of());
        }
        return transactions.execute(() -> {
            Map<String, Object> unit = jdbc.sql("select timezone, (created_at at time zone timezone)::date as since from unit where id = :unit")
                    .param("unit", unitId).query().singleRow();
            String zone = (String) unit.get("timezone");
            LocalDate since = ((java.sql.Date) unit.get("since")).toLocalDate();
            LocalDate today = LocalDate.now(clock.withZone(ZoneId.of(zone)));
            LocalDate from = wantedFrom == null ? (wantedTo == null ? today : wantedTo) : wantedFrom, to = wantedTo == null ? from : wantedTo;
            // RN-ACE-32 (D1 da issue 1287): sem a chave de faturamento, só o que foi recebido hoje no fuso da unidade.
            if (permissions.grant(who, Permission.REVENUE, unitId) == Access.NONE && !(from.equals(today) && to.equals(today))) {
                throw new AccessDeniedException("Permission denied");
            }
            if (to.isBefore(from)) throw new ApiValidationException("to", "anterior ao início");
            if (from.isAfter(today)) throw new ApiValidationException("from", "não pode ser futura");
            if (to.isAfter(today)) throw new ApiValidationException("to", "não pode ser futura");
            if (from.isBefore(since)) throw new ApiValidationException("from", "anterior à criação da unidade");
            if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) throw new ApiValidationException("to", "intervalo de no máximo " + MAX_DAYS + " dias");
            record Sum(Person by, String method, int count, long cents) {}
            // Uma linha por lançador e meio, somada no banco; a ordem é a do pagamento mais recente de cada par.
            List<Sum> sums = jdbc.sql("select a.id, coalesce(nullif(btrim(a.name), ''), a.email), p.method, count(*), sum(p.amount_cents) "
                    + "from payment p left join account a on a.id = p.registered_by_account_id "
                    + "where p.organization_id = :org and p.unit_id = :unit and p.status = 'CONFIRMED' and (p.paid_at at time zone :zone)::date between :from and :to "
                    + "group by a.id, a.name, a.email, p.method order by max(p.paid_at) desc, p.method")
                    .param("org", who.organizationId()).param("unit", unitId).param("zone", zone).param("from", from).param("to", to)
                    .query((rs, n) -> new Sum(rs.getObject(1, UUID.class) == null ? null : new Person(rs.getObject(1, UUID.class), rs.getString(2)), rs.getString(3), rs.getInt(4), rs.getLong(5)))
                    .list();
            Map<String, List<Sum>> methods = sums.stream().collect(Collectors.groupingBy(Sum::method, LinkedHashMap::new, Collectors.toList()));
            Map<Person, List<Sum>> registrars = new LinkedHashMap<>();
            sums.forEach(s -> registrars.computeIfAbsent(s.by(), k -> new ArrayList<>()).add(s));
            List<ByMethod> byMethod = methods.entrySet().stream()
                    .map(e -> new ByMethod(e.getKey(), e.getValue().stream().mapToInt(Sum::count).sum(), e.getValue().stream().mapToLong(Sum::cents).sum())).toList();
            List<ByRegistrar> byRegistrar = registrars.entrySet().stream()
                    .map(e -> new ByRegistrar(e.getKey(), e.getValue().stream().mapToInt(Sum::count).sum(), e.getValue().stream().mapToLong(Sum::cents).sum(),
                            e.getValue().stream().map(s -> new ByMethod(s.method(), s.count(), s.cents())).toList()))
                    .toList();
            return new Day(from, to, today, since, sums.stream().mapToLong(Sum::cents).sum(), sums.stream().mapToInt(Sum::count).sum(), byMethod, byRegistrar);
        });
    }

    private static LocalDate parse(String field, String text) {
        try {
            return text == null || text.isBlank() ? null : Dates.parse(text);
        } catch (DateTimeParseException e) {
            throw new ApiValidationException(field, "use AAAA-MM-DD");
        }
    }
}
