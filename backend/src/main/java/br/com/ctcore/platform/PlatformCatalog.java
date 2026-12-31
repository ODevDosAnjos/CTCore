package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.graduation.Graduation;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RF-PNL-05 (RN-MOD-04, RN-GRA-01): catálogo de modalidades, graduação padrão e pedidos de modalidade nova, só pelo Dono. A auditoria não tem organização. */
@Service
public class PlatformCatalog {
    public record Entry(UUID id, String name, long organizations, List<Graduation.CatalogLevel> levels) {}

    public record Organization(UUID id, String name) {}

    public record Request(UUID id, String name, String note, Organization organization, OffsetDateTime createdAt) {}

    public record Catalog(List<Entry> modalities, List<Request> requests) {}

    public record Input(String name, UUID requestId) {}

    public record Levels(List<Graduation.LevelInput> levels) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final AuditService audit;

    public PlatformCatalog(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, AuditService audit) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.audit = audit;
    }

    public Catalog list(AccountPrincipal who) {
        staff.requireOwner(who);
        // Uma transação: os níveis são lidos dentro do mapeamento de cada modalidade, na mesma conexão.
        return transactions.provision(null, this::catalog);
    }

    private Catalog catalog() {
        Map<UUID, Long> usage = new HashMap<>();
        jdbc.sql("select modality_id, organizations from platform_modality_usage()").query(rs -> {
            usage.put(rs.getObject(1, UUID.class), rs.getLong(2));
        });
        List<Entry> modalities = jdbc.sql("select id, name from modality").query((rs, i) -> {
            UUID id = rs.getObject(1, UUID.class);
            return new Entry(id, rs.getString(2), usage.getOrDefault(id, 0L), levels(id));
        }).list().stream().sorted(Comparator.comparing(Entry::name, Modalities.ALPHABETICAL)).toList();
        return new Catalog(modalities, openRequests());
    }

    /** Nome novo, ou o pedido que se quer incluir (D5): encerra como incluídos os pedidos abertos de mesmo nome. */
    public UUID create(AccountPrincipal who, Input input) {
        staff.requireOwner(who);
        String name = input.name() == null ? "" : input.name().strip();
        if (name.length() < Modalities.MIN_NAME || name.length() > Modalities.MAX_NAME) throw new ApiValidationException("name", "de 2 a 60 caracteres");
        String key = Modalities.normalize(name);
        return transactions.provision(null, () -> {
            // Uma escrita de catálogo por vez: o índice único do banco não vê "judo" igual a "Judô".
            jdbc.sql("select pg_advisory_xact_lock(hashtext('platform-modality-catalog'))").query(rs -> {});
            List<Request> open = openRequests();
            Request asked = input.requestId() == null ? null : open.stream().filter(r -> r.id().equals(input.requestId())).findFirst()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            UUID id = jdbc.sql("select id, name from modality").query((rs, i) -> Map.entry(rs.getObject(1, UUID.class), rs.getString(2))).list().stream()
                    .filter(e -> Modalities.normalize(e.getValue()).equals(key)).map(Map.Entry::getKey).findFirst().orElse(null);
            if (id != null && asked == null) throw new ApiValidationException("name", "já existe uma modalidade com este nome");
            if (id == null) {
                id = jdbc.sql("insert into modality (name) values (:name) returning id").param("name", name).query(UUID.class).single();
                audit.record(new AuditEntry(staff.actor(who), "modality.created", "modality", id.toString(), null, null, Map.of("name", name), null, null));
            }
            Set<String> names = asked == null ? Set.of(key) : Set.of(key, Modalities.normalize(asked.name()));
            List<Request> same = open.stream().filter(r -> names.contains(Modalities.normalize(r.name()))).toList();
            Set<UUID> closed = close(same.stream().map(Request::id).toList(), "ADDED");
            if (asked != null && !closed.contains(asked.id())) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            for (UUID request : closed) {
                audit.record(new AuditEntry(staff.actor(who), "modality.request_included", "modality_request", request.toString(), null, null,
                        Map.of("modalityId", id.toString()), null, null));
            }
            return id;
        });
    }

    /** O padrão é gravado inteiro; as cópias das organizações não mudam (RN-GRA-01). */
    public void saveLevels(AccountPrincipal who, UUID id, Levels input) {
        staff.requireOwner(who);
        List<Graduation.CatalogLevel> next = Graduation.checkLevels(input.levels()).stream().map(l -> new Graduation.CatalogLevel(l.name().strip(), l.color(),
                Graduation.blankToNull(l.secondaryColor()), l.maxDegree(), l.minAge(), l.maxAge(), l.kids())).toList();
        transactions.provision(null, () -> {
            jdbc.sql("select pg_advisory_xact_lock(hashtext(:id))").param("id", id.toString()).query(rs -> {});
            jdbc.sql("select id from modality where id = :id").param("id", id).query(UUID.class).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            List<Graduation.CatalogLevel> was = levels(id);
            if (was.equals(next)) return null;
            jdbc.sql("delete from modality_default_level where modality_id = :id").param("id", id).update();
            for (int i = 0; i < next.size(); i++) {
                Graduation.CatalogLevel l = next.get(i);
                jdbc.sql("insert into modality_default_level (modality_id, position, name, color, secondary_color, max_degree, min_age, max_age, kids) "
                        + "values (:m, :pos, :name, :color, :second, :max, :min, :maxAge, :kids)").param("m", id).param("pos", i).param("name", l.name())
                        .param("color", l.color()).param("second", l.secondaryColor()).param("max", l.maxDegree()).param("min", l.minAge())
                        .param("maxAge", l.maxAge()).param("kids", l.kids()).update();
            }
            audit.record(new AuditEntry(staff.actor(who), "modality.default_graduation_updated", "modality", id.toString(), null, Map.of("levels", was),
                    Map.of("levels", next), null, null));
            return null;
        });
    }

    public void dismiss(AccountPrincipal who, UUID requestId) {
        staff.requireOwner(who);
        transactions.provision(null, () -> {
            if (close(List.of(requestId), "DISMISSED").isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            audit.record(new AuditEntry(staff.actor(who), "modality.request_dismissed", "modality_request", requestId.toString(), null, null,
                    Map.of("status", "DISMISSED"), null, null));
            return null;
        });
    }

    private List<Request> openRequests() {
        return jdbc.sql("select id, name, note, organization_id, organization_name, created_at from platform_modality_requests() order by created_at desc, id")
                .query((rs, i) -> new Request(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        new Organization(rs.getObject(4, UUID.class), rs.getString(5)), rs.getObject(6, OffsetDateTime.class))).list();
    }

    private Set<UUID> close(List<UUID> ids, String status) {
        String array = ids.stream().map(UUID::toString).collect(Collectors.joining(",", "{", "}"));
        return Set.copyOf(jdbc.sql("select id from platform_close_modality_requests(cast(:ids as uuid[]), :status)").param("ids", array).param("status", status)
                .query(UUID.class).list());
    }

    private List<Graduation.CatalogLevel> levels(UUID modalityId) {
        return jdbc.sql("select name, color, secondary_color, max_degree, min_age, max_age, kids from modality_default_level "
                + "where modality_id = :m order by position").param("m", modalityId)
                .query((rs, i) -> new Graduation.CatalogLevel(rs.getString(1), rs.getString(2), rs.getString(3), rs.getInt(4), (Integer) rs.getObject(5),
                        (Integer) rs.getObject(6), rs.getBoolean(7))).list();
    }
}
