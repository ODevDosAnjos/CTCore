package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.home.GettingStarted;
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
    static final Set<String> SORTS = Set.of("name", "joinedAt", "lastAccessAt", "invoiceCents", "administrators");
    static final Set<String> FILTERS = Set.of("OVERDUE", "COURTESY", "NO_ACCESS", "INCOMPLETE", "AT_RISK");

    public record Discount(String kind, long value) {}
    public record PaymentAccount(String state, OffsetDateTime since) {}
    /** reasons: NO_ACCESS, OVERDUE, MERCADO_PAGO, STUDENTS_DROP. */
    public record Risk(boolean atRisk, List<String> reasons) {}
    public record Row(java.util.UUID id, String name, String coordinatorName, String city, int units, int administrators, Discount discount,
            Long invoiceCents, String subscriptionStatus, java.time.LocalDate courtesyUntil, PaymentAccount paymentAccount, OffsetDateTime lastAccessAt,
            OffsetDateTime joinedAt, Risk risk) {}
    public record Counts(long all, long overdue, long courtesy, long noAccess, long incomplete, long atRisk) {}
    public record OrganizationList(List<Row> items, int page, int size, long total, Counts counts) {}

    /** kind: CNPJ (inteiro) ou CPF (mascarado no servidor, só os dois dígitos finais). */
    public record Document(String kind, String masked) {}
    public record DetailUnit(String name, String city, boolean active, PaymentAccount paymentAccount, List<String> administrators) {}
    public record Person(java.util.UUID accountId, String name, String role, String status, OffsetDateTime lastAccessAt, List<String> units) {}
    public record SubscriptionInfo(String status, java.time.LocalDate cycleStart, java.time.LocalDate cycleEnd, java.time.LocalDate courtesyUntil,
            OffsetDateTime cancelRequestedAt, OffsetDateTime suspendedAt, Long invoiceCents) {}
    public record ActiveDiscount(java.util.UUID id, String kind, long value, int cyclesUsed, Integer cyclesTotal, String source) {}
    public record CouponUsed(String code, String kind, long value, Integer cyclesTotal) {}
    /** baseCents: o valor antes do desconto (total mais desconto), como o Coordenador vê. */
    public record Invoice(java.time.LocalDate cycleStart, java.time.LocalDate cycleEnd, java.time.LocalDate dueDate, long baseCents, long discountCents,
            long totalCents, String status, OffsetDateTime paidAt, String paymentMethod) {}
    /** RF-CAD-05 na ficha: sem unidade nem atalho (D5). */
    public record Progress(GettingStarted.Id id, boolean done) {}
    public record Detail(Row organization, Document document, List<DetailUnit> units, List<Person> people, SubscriptionInfo subscription, ActiveDiscount activeDiscount,
            CouponUsed coupon, List<Invoice> invoices, List<String> features, List<String> featureCatalog,
            List<Progress> gettingStarted) {}

    private static final com.fasterxml.jackson.databind.ObjectMapper JSON = new com.fasterxml.jackson.databind.ObjectMapper();

    /** A linha e a bandeira de "configuração incompleta", que não vai na resposta além do filtro. */
    private record Entry(Row row, boolean incomplete) {}

    private final JdbcClient jdbc;
    private final Clock clock;
    private final PlatformStaff staff;
    private final GettingStarted gettingStarted;

    public PlatformOrganizations(@Lazy JdbcClient jdbc, Clock clock, PlatformStaff staff, GettingStarted gettingStarted) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.staff = staff;
        this.gettingStarted = gettingStarted;
    }

    public OrganizationList list(AccountPrincipal who, String q, String filter, String sort, Integer pageNumber, Integer size) {
        staff.require(who);
        PageRequest page = PageRequest.of(pageNumber, size, sort, SORTS);
        String quick = filter == null || filter.isBlank() ? null : filter.strip().toUpperCase(Locale.ROOT);
        if (quick != null && !FILTERS.contains(quick)) throw new ApiValidationException("filter", "valor inválido");

        List<Entry> all = entries();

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

    /** RF-PNL-03: a ficha de uma organização. Só leitura, sem auditoria (D4); a linha vem da mesma função da lista e o resto, de platform_organization_detail (V99). */
    public Detail detail(AccountPrincipal who, java.util.UUID id) {
        staff.require(who);
        Row row = entries().stream().map(Entry::row).filter(r -> r.id().equals(id)).findFirst().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        com.fasterxml.jackson.databind.JsonNode j;
        try {
            j = JSON.readTree(jdbc.sql("select platform_organization_detail(:id)::text").param("id", id).query(String.class).single());
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        var units = new ArrayList<DetailUnit>();
        j.path("units").forEach(u -> units.add(new DetailUnit(text(u, "name"), text(u, "city"), u.path("active").asBoolean(),
                new PaymentAccount(text(u, "payment_state"), time(u, "payment_since")), strings(u.path("administrators")))));
        var people = new ArrayList<Person>();
        j.path("people").forEach(p -> people.add(new Person(java.util.UUID.fromString(text(p, "account_id")), text(p, "name"), text(p, "role"), text(p, "status"), time(p, "last_access_at"),
                strings(p.path("units")))));
        var sub = j.path("subscription");
        SubscriptionInfo subscription = sub.isNull() ? null : new SubscriptionInfo(text(sub, "status"), date(sub, "cycle_start"), date(sub, "cycle_end"),
                date(sub, "courtesy_until"), time(sub, "cancel_requested_at"), time(sub, "suspended_at"), row.invoiceCents());
        var d = j.path("discount_active");
        ActiveDiscount discount = d.isNull() ? null : new ActiveDiscount(java.util.UUID.fromString(text(d, "id")), text(d, "kind"), d.path("value").asLong(), d.path("cycles_used").asInt(),
                number(d, "cycles_total"), text(d, "source"));
        var c = j.path("coupon");
        CouponUsed coupon = c.isNull() ? null : new CouponUsed(text(c, "code"), text(c, "kind"), c.path("value").asLong(), number(c, "cycles_total"));
        var invoices = new ArrayList<Invoice>();
        j.path("invoices").forEach(v -> invoices.add(new Invoice(date(v, "cycle_start"), date(v, "cycle_end"), date(v, "due_date"),
                v.path("total_cents").asLong() + v.path("discount_cents").asLong(), v.path("discount_cents").asLong(), v.path("total_cents").asLong(), text(v, "status"),
                time(v, "paid_at"), text(v, "payment_method"))));
        return new Detail(row, document(text(j, "document")), units, people, subscription, discount, coupon, invoices, strings(j.path("features")), strings(j.path("feature_catalog")),
                gettingStarted.ofOrganization(id).stream().map(s -> new Progress(s.id(), s.done())).toList());
    }

    /** CNPJ inteiro; CPF só com os dois dígitos finais (RN-PNL-01). */
    static Document document(String digits) {
        if (digits == null) return null;
        if (digits.length() == 14) return new Document("CNPJ", digits.replaceAll("(\\d{2})(\\d{3})(\\d{3})(\\d{4})(\\d{2})", "$1.$2.$3/$4-$5"));
        return new Document("CPF", "***.***.***-" + digits.substring(digits.length() - 2));
    }

    private static String text(com.fasterxml.jackson.databind.JsonNode n, String f) {
        return n.path(f).isNull() || n.path(f).isMissingNode() ? null : n.path(f).asText();
    }

    private static Integer number(com.fasterxml.jackson.databind.JsonNode n, String f) {
        return n.path(f).isNull() ? null : n.path(f).asInt();
    }

    private static java.time.LocalDate date(com.fasterxml.jackson.databind.JsonNode n, String f) {
        String t = text(n, f);
        return t == null ? null : java.time.LocalDate.parse(t);
    }

    private static OffsetDateTime time(com.fasterxml.jackson.databind.JsonNode n, String f) {
        String t = text(n, f);
        return t == null ? null : OffsetDateTime.parse(t);
    }

    private static List<String> strings(com.fasterxml.jackson.databind.JsonNode n) {
        var out = new ArrayList<String>();
        n.forEach(x -> out.add(x.asText()));
        return out;
    }

    /** As linhas de todas as organizações, pela função da V97 (a mesma regra da lista e da ficha), com a quantidade de Administradores (V154). */
    private List<Entry> entries() {
        return jdbc.sql("select r.*, coalesce(c.administrators, 0) as administrators from platform_organization_rows(:now) r "
                        + "left join platform_administrator_counts() c on c.organization_id = r.id").param("now", clock.instant().atOffset(ZoneOffset.UTC))
                .query((rs, i) -> {
                    var reasons = new ArrayList<String>();
                    if (rs.getBoolean("risk_access")) reasons.add("NO_ACCESS");
                    if (rs.getBoolean("risk_overdue")) reasons.add("OVERDUE");
                    if (rs.getBoolean("risk_mp")) reasons.add("MERCADO_PAGO");
                    if (rs.getBoolean("risk_students")) reasons.add("STUDENTS_DROP");
                    String kind = rs.getString("discount_kind");
                    return new Entry(new Row(rs.getObject("id", java.util.UUID.class), rs.getString("name"), rs.getString("coordinator_name"), rs.getString("city"),
                            rs.getInt("units"), rs.getInt("administrators"),
                            kind == null ? null : new Discount(kind, rs.getLong("discount_value")), rs.getObject("invoice_cents", Long.class),
                            rs.getString("status"), rs.getObject("courtesy_until", java.time.LocalDate.class),
                            new PaymentAccount(rs.getString("mp_state"), rs.getObject("mp_since", OffsetDateTime.class)),
                            rs.getObject("last_access_at", OffsetDateTime.class), rs.getObject("joined_at", OffsetDateTime.class),
                            new Risk(!reasons.isEmpty(), reasons)), rs.getBoolean("incomplete"));
                }).list();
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
            "administrators", Row::administrators);
}
