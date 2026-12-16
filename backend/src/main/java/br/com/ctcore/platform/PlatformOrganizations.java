package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.modality.Modalities;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-PNL-02, RN-PNL-01, RN-PNL-04: a lista de organizações do painel. Lê todas pela função {@code platform_organization_rows} (V97), a única passagem
 * entre organizações, e aplica busca, filtro, ordem e página aqui, sobre listas fixas (nunca monta SQL com texto livre). Só leitura; só nomes, contagens, valores e datas.
 */
@Service
public class PlatformOrganizations {
    static final Set<String> SORTS = Set.of("name", "joinedAt", "lastAccessAt", "invoiceCents", "seatsNow");
    static final Set<String> FILTERS = Set.of("OVERDUE", "COURTESY", "NO_ACCESS", "INCOMPLETE", "AT_RISK");

    public record Discount(String kind, long value) {}
    public record PaymentAccount(String state, OffsetDateTime since) {}
    /** reasons: NO_ACCESS, OVERDUE, MERCADO_PAGO, STUDENTS_DROP. */
    public record Risk(boolean atRisk, List<String> reasons) {}
    public record Row(java.util.UUID id, String name, String coordinatorName, String city, int units, int seatsNow, Integer seatsPeak, Discount discount,
            Long invoiceCents, String subscriptionStatus, java.time.LocalDate courtesyUntil, PaymentAccount paymentAccount, OffsetDateTime lastAccessAt,
            OffsetDateTime joinedAt, Risk risk) {}
    public record Counts(long all, long overdue, long courtesy, long noAccess, long incomplete, long atRisk) {}
    public record OrganizationList(List<Row> items, int page, int size, long total, Counts counts) {}

    /** A linha e a bandeira de "configuração incompleta", que não vai na resposta além do filtro. */
    private record Entry(Row row, boolean incomplete) {}

    private final JdbcClient jdbc;
    private final Clock clock;
    private final PlatformStaff staff;

    public PlatformOrganizations(@Lazy JdbcClient jdbc, Clock clock, PlatformStaff staff) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.staff = staff;
    }

    public OrganizationList list(AccountPrincipal who, String q, String filter, String sort, Integer pageNumber, Integer size) {
        staff.require(who);
        PageRequest page = PageRequest.of(pageNumber, size, sort, SORTS);
        String quick = filter == null || filter.isBlank() ? null : filter.strip().toUpperCase(Locale.ROOT);
        if (quick != null && !FILTERS.contains(quick)) throw new ApiValidationException("filter", "valor inválido");

        List<Entry> all = jdbc.sql("select * from platform_organization_rows(:now)").param("now", clock.instant().atOffset(ZoneOffset.UTC))
                .query((rs, i) -> {
                    var reasons = new ArrayList<String>();
                    if (rs.getBoolean("risk_access")) reasons.add("NO_ACCESS");
                    if (rs.getBoolean("risk_overdue")) reasons.add("OVERDUE");
                    if (rs.getBoolean("risk_mp")) reasons.add("MERCADO_PAGO");
                    if (rs.getBoolean("risk_students")) reasons.add("STUDENTS_DROP");
                    String kind = rs.getString("discount_kind");
                    return new Entry(new Row(rs.getObject("id", java.util.UUID.class), rs.getString("name"), rs.getString("coordinator_name"), rs.getString("city"),
                            rs.getInt("units"), rs.getInt("seats_now"), rs.getObject("seats_peak", Integer.class),
                            kind == null ? null : new Discount(kind, rs.getLong("discount_value")), rs.getObject("invoice_cents", Long.class),
                            rs.getString("status"), rs.getObject("courtesy_until", java.time.LocalDate.class),
                            new PaymentAccount(rs.getString("mp_state"), rs.getObject("mp_since", OffsetDateTime.class)),
                            rs.getObject("last_access_at", OffsetDateTime.class), rs.getObject("joined_at", OffsetDateTime.class),
                            new Risk(!reasons.isEmpty(), reasons)), rs.getBoolean("incomplete"));
                }).list();

        String key = q == null || q.isBlank() ? null : Modalities.normalize(q);
        List<Entry> found = key == null ? all : all.stream().filter(e -> Modalities.normalize(e.row().name()).contains(key)).toList();
        Counts counts = new Counts(found.size(), count(found, FILTER_TESTS.get("OVERDUE")), count(found, FILTER_TESTS.get("COURTESY")),
                count(found, FILTER_TESTS.get("NO_ACCESS")), count(found, FILTER_TESTS.get("INCOMPLETE")), count(found, FILTER_TESTS.get("AT_RISK")));

        List<Entry> picked = quick == null ? new ArrayList<>(found) : new ArrayList<>(found.stream().filter(FILTER_TESTS.get(quick)).toList());
        String field = page.sort() == null ? "name" : page.sort().field();
        boolean desc = page.sort() != null && page.sort().desc();
        var by = SORT_KEYS.get(field);
        picked.sort((a, b) -> {
            int c = compare(by.apply(a.row()), by.apply(b.row()), desc);
            return c != 0 ? c : a.row().id().compareTo(b.row().id());
        });

        int from = Math.min(page.offset(), picked.size());
        List<Row> items = picked.subList(from, Math.min(from + page.size(), picked.size())).stream().map(Entry::row).toList();
        return new OrganizationList(items, page.page(), page.size(), picked.size(), counts);
    }

    /** Nulos por último, nas duas direções. */
    @SuppressWarnings({"rawtypes", "unchecked"})
    private static int compare(Comparable a, Comparable b, boolean desc) {
        if (a == null || b == null) return a == b ? 0 : a == null ? 1 : -1;
        return desc ? b.compareTo(a) : a.compareTo(b);
    }

    private static long count(List<Entry> list, Predicate<Entry> test) {
        return list.stream().filter(test).count();
    }

    private static final Map<String, Predicate<Entry>> FILTER_TESTS = Map.of(
            "OVERDUE", e -> "OVERDUE".equals(e.row().subscriptionStatus()) || "READ_ONLY".equals(e.row().subscriptionStatus()),
            "COURTESY", e -> "COURTESY".equals(e.row().subscriptionStatus()),
            "NO_ACCESS", e -> e.row().risk().reasons().contains("NO_ACCESS"),
            "INCOMPLETE", Entry::incomplete,
            "AT_RISK", e -> e.row().risk().atRisk());

    @SuppressWarnings("rawtypes")
    private static final Map<String, java.util.function.Function<Row, Comparable>> SORT_KEYS = Map.of(
            "name", r -> Modalities.normalize(r.name()),
            "joinedAt", r -> r.joinedAt().toInstant(),
            "lastAccessAt", r -> r.lastAccessAt() == null ? null : r.lastAccessAt().toInstant(),
            "invoiceCents", Row::invoiceCents,
            "seatsNow", Row::seatsNow);
}
