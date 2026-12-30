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

/**
 * RF-COB-08, RN-COB-12: o que a unidade recebeu em um período (de {@code from} a {@code to}, fuso da unidade), por meio e por quem lançou, com o devolvido em
 * separado ({@link ReceivedMoney}); sem abertura nem fechamento de caixa.
 */
@Service
public class DailyReceipts {
    public record Person(UUID id, String name) {}

    /** {@code totalCents} é o que entrou; {@code refundedCents}, o devolvido no período dos pagamentos deste meio (o meio só com devolução vem com {@code count} zero). */
    public record ByMethod(String method, int count, long totalCents, long refundedCents) {}

    /** A quebra por meio de quem lançou: só o que entrou. */
    public record RegistrarMethod(String method, int count, long totalCents) {}

    /** {@code byMethod}: a quebra por meio de quem lançou, para a tela filtrar por um meio sem receber a lista (issue 112). */
    public record ByRegistrar(Person registeredBy, int count, long totalCents, List<RegistrarMethod> byMethod) {}

    /**
     * {@code today} e {@code since}: hoje e a data de criação da unidade, no fuso dela; limites do calendário (RF-COB-08). {@code totalCents} é o que entrou,
     * {@code refundedCents} o devolvido no período e {@code netCents} o recebido (a diferença; pode ser negativo).
     */
    public record Day(LocalDate from, LocalDate to, LocalDate today, LocalDate since, long totalCents, long refundedCents, long netCents, int count,
            List<ByMethod> byMethod, List<ByRegistrar> byRegistrar) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final ReceivedMoney money;
    private final Clock clock;

    /** R8: intervalo máximo, em dias corridos, contando os dois extremos. */
    static final int MAX_DAYS = 366;

    public DailyReceipts(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, ReceivedMoney money, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.money = money;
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
            return new Day(from, wantedTo == null ? from : wantedTo, today, today, 0, 0, 0, 0, List.of(), List.of());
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
            if (from.isBefore(since)) throw new ApiValidationException("from", "anterior à criação da academia");
            if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) throw new ApiValidationException("to", "intervalo de no máximo " + MAX_DAYS + " dias");
            // Uma linha por lançador e meio, somada no banco (issue 112); a ordem é a do pagamento mais recente de cada par.
            List<ReceivedMoney.Line> lines = money.lines(who.organizationId(), unitId, from, to);
            Map<String, List<ReceivedMoney.Line>> methods = lines.stream().collect(Collectors.groupingBy(ReceivedMoney.Line::method, LinkedHashMap::new, Collectors.toList()));
            List<ByMethod> byMethod = methods.entrySet().stream()
                    .map(e -> new ByMethod(e.getKey(), count(e.getValue()), gross(e.getValue()), refunded(e.getValue()))).toList();
            // Só quem teve pagamento no período: a linha só de devolução não vira uma linha "Sistema" (D2).
            Map<Person, List<ReceivedMoney.Line>> registrars = new LinkedHashMap<>();
            lines.stream().filter(l -> l.sum().count() > 0)
                    .forEach(l -> registrars.computeIfAbsent(l.by() == null ? null : new Person(l.by(), l.byName()), k -> new ArrayList<>()).add(l));
            List<ByRegistrar> byRegistrar = registrars.entrySet().stream()
                    .map(e -> new ByRegistrar(e.getKey(), count(e.getValue()), gross(e.getValue()),
                            e.getValue().stream().map(l -> new RegistrarMethod(l.method(), l.sum().count(), l.sum().grossCents())).toList()))
                    .toList();
            long total = gross(lines), back = refunded(lines);
            return new Day(from, to, today, since, total, back, total - back, count(lines), byMethod, byRegistrar);
        });
    }

    private static int count(List<ReceivedMoney.Line> lines) {
        return lines.stream().mapToInt(l -> l.sum().count()).sum();
    }

    private static long gross(List<ReceivedMoney.Line> lines) {
        return lines.stream().mapToLong(l -> l.sum().grossCents()).sum();
    }

    private static long refunded(List<ReceivedMoney.Line> lines) {
        return lines.stream().mapToLong(l -> l.sum().refundedCents()).sum();
    }

    private static LocalDate parse(String field, String text) {
        try {
            return text == null || text.isBlank() ? null : Dates.parse(text);
        } catch (DateTimeParseException e) {
            throw new ApiValidationException(field, "use AAAA-MM-DD");
        }
    }
}
