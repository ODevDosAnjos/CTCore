package br.com.ctcore.agerange;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.LastChange;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.trainingclass.TrainingClasses;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.plan.Plans;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-MOD-04 (RN-MOD-07, RN-ORG-17): faixas etárias administrativas da organização. */
@Service
public class AgeRanges {
    static final int MIN_NAME = 2;
    static final int MAX_NAME = 40;
    static final int MAX_AGE = 120;

    /** Turmas que usam a faixa: total e até dois nomes, em ordem (RF-MOD-04; só turmas guardam faixa hoje). */
    public record UsedIn(int count, List<String> names) {
        static final UsedIn NONE = new UsedIn(0, List.of());
    }

    public record Item(UUID id, String name, int minAge, Integer maxAge, UsedIn usedIn) {}

    public record Listing(boolean canManage, List<Item> items, LastChange lastChange) {}

    private record Input(String name, int min, Integer max) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;

    public AgeRanges(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
    }

    public Listing list(AccountPrincipal who) {
        boolean manage = access(who) == Access.FULL;
        return transactions.execute(() -> {
            var used = usage(who, null);
            var items = jdbc.sql("select id, name, min_age, max_age from age_range where organization_id = :org order by min_age, name")
                    .param("org", who.organizationId()).query(AgeRanges::map).list().stream()
                    .map(i -> new Item(i.id(), i.name(), i.minAge(), i.maxAge(), used.getOrDefault(i.id(), UsedIn.NONE))).toList();
            var last = LastChange.findByType(jdbc, who.organizationId(), "age_range", List.of("age_range.created", "age_range.updated", "age_range.deleted"));
            return new Listing(manage, items, last);
        });
    }

    /** Turmas (ativas ou não) por faixa da organização; {@code only} limita a uma faixa. */
    private Map<UUID, UsedIn> usage(AccountPrincipal who, UUID only) {
        var out = new HashMap<UUID, UsedIn>();
        jdbc.sql("select age_range_id, count(*), array_agg(name order by name) from training_class where organization_id = :org "
                + "and age_range_id is not null and (cast(:only as uuid) is null or age_range_id = :only) group by age_range_id")
                .param("org", who.organizationId()).param("only", only).query((rs, n) -> {
                    var names = (String[]) rs.getArray(3).getArray();
                    out.put(rs.getObject(1, UUID.class), new UsedIn(rs.getInt(2), List.of(names).subList(0, Math.min(2, names.length))));
                    return null;
                }).list();
        return out;
    }

    public Item create(AccountPrincipal who, String name, Integer minAge, Integer maxAge, String ip) {
        requireFull(who);
        var input = validate(name, minAge, maxAge);
        UUID id = UUID.randomUUID();
        return transactions.execute(() -> {
            refuseTakenName(who, input.name(), null);
            try {
                jdbc.sql("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (:id, :org, :name, :key, :min, :max)")
                        .param("id", id).param("org", who.organizationId()).param("name", input.name())
                        .param("key", Modalities.normalize(input.name())).param("min", input.min()).param("max", input.max()).update();
            } catch (DuplicateKeyException e) {
                throw new ApiStatusException(ErrorCode.AGE_RANGE_NAME_TAKEN);
            }
            audit.record(new AuditEntry(actor(who), "age_range.created", "age_range", id.toString(), null, Map.of(), snapshot(input), null, ip));
            return new Item(id, input.name(), input.min(), input.max(), UsedIn.NONE);
        });
    }

    public Item update(AccountPrincipal who, UUID id, String name, Integer minAge, Integer maxAge, String ip) {
        requireFull(who);
        var input = validate(name, minAge, maxAge);
        return transactions.execute(() -> {
            Item current = find(who, id);
            var before = snapshot(new Input(current.name(), current.minAge(), current.maxAge()));
            var after = snapshot(input);
            if (before.equals(after)) return current;
            refuseTakenName(who, input.name(), id);
            try {
                jdbc.sql("update age_range set name = :name, name_key = :key, min_age = :min, max_age = :max, updated_at = now() "
                        + "where id = :id and organization_id = :org").param("name", input.name()).param("key", Modalities.normalize(input.name()))
                        .param("min", input.min()).param("max", input.max()).param("id", id).param("org", who.organizationId()).update();
            } catch (DuplicateKeyException e) {
                throw new ApiStatusException(ErrorCode.AGE_RANGE_NAME_TAKEN);
            }
            if (!input.name().equals(current.name())) {
                renamePlans(who, id, input.name());
                renameClasses(who, id, input.name());
            }
            audit.record(new AuditEntry(actor(who), "age_range.updated", "age_range", id.toString(), null, before, after, null, ip));
            return new Item(id, input.name(), input.min(), input.max(), current.usedIn());
        });
    }

    public void delete(AccountPrincipal who, UUID id, String ip) {
        requireFull(who);
        transactions.execute(() -> {
            Item current = find(who, id);
            jdbc.sql("delete from age_range where id = :id and organization_id = :org").param("id", id).param("org", who.organizationId()).update();
            audit.record(new AuditEntry(actor(who), "age_range.deleted", "age_range", id.toString(), null,
                    snapshot(new Input(current.name(), current.minAge(), current.maxAge())), Map.of(), null, ip));
            return null;
        });
    }

    /** RNF-54 (D2 do #653): o nome gerado do plano acompanha o nome novo da faixa. */
    private void renamePlans(AccountPrincipal who, UUID id, String ageRange) {
        jdbc.sql("select p.id, m.name, p.weekly_frequency from plan p join modality m on m.id = p.modality_id where p.organization_id = :org and p.age_range_id = :id")
                .param("org", who.organizationId()).param("id", id)
                .query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), Plans.planName(rs.getString(2), (Integer) rs.getObject(3), ageRange))).list()
                .forEach(p -> jdbc.sql("update plan set name = :name, name_key = :key where id = :id and organization_id = :org").param("name", p.getValue())
                        .param("key", Modalities.normalize(p.getValue())).param("id", p.getKey()).param("org", who.organizationId()).update());
    }

    /** RNF-54 (D4 do #656): o nome gerado da turma acompanha o nome novo da faixa. */
    private void renameClasses(AccountPrincipal who, UUID id, String ageRange) {
        record Cls(UUID id, String modality, String style, String level) {}
        jdbc.sql("select c.id, m.name, s.name, c.level from training_class c join modality m on m.id = c.modality_id "
                + "left join modality_style s on s.modality_id = c.modality_id and s.code = c.style where c.organization_id = :org and c.age_range_id = :id")
                .param("org", who.organizationId()).param("id", id)
                .query((rs, n) -> new Cls(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4))).list()
                .forEach(c -> {
                    var slots = jdbc.sql("select weekday, starts_at, ends_at from training_class_schedule where organization_id = :org and class_id = :id")
                            .param("org", who.organizationId()).param("id", c.id())
                            .query((rs, n) -> new TrainingClasses.Slot(rs.getInt(1), rs.getObject(2, java.time.LocalTime.class).toString(),
                                    rs.getObject(3, java.time.LocalTime.class).toString())).list();
                    String name = TrainingClasses.className(c.modality(), ageRange, c.style(), TrainingClasses.levelName(c.level()), slots);
                    jdbc.sql("update training_class set name = :name, name_key = :key where id = :id and organization_id = :org").param("name", name)
                            .param("key", Modalities.normalize(name)).param("id", c.id()).param("org", who.organizationId()).update();
                });
    }

    private static Input validate(String name, Integer min, Integer max) {
        String newName = name == null ? "" : name.strip();
        if (newName.length() < MIN_NAME || newName.length() > MAX_NAME) throw new ApiValidationException("name", "de 2 a 40 caracteres");
        if (min == null) throw new ApiValidationException("minAge", "obrigatório");
        if (min < 0 || min > MAX_AGE) throw new ApiValidationException("minAge", "de 0 a 120");
        if (max != null && (max < min || max > MAX_AGE)) throw new ApiValidationException("maxAge", "da idade mínima a 120");
        return new Input(newName, min, max);
    }

    private static Map<String, Object> snapshot(Input i) {
        var m = new LinkedHashMap<String, Object>();
        m.put("name", i.name());
        m.put("minAge", i.min());
        m.put("maxAge", i.max());
        return m;
    }

    private static Item map(ResultSet rs, int row) throws SQLException {
        Integer max = rs.getObject(4, Integer.class);
        return new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getInt(3), max, UsedIn.NONE);
    }

    private Item find(AccountPrincipal who, UUID id) {
        var found = jdbc.sql("select id, name, min_age, max_age from age_range where id = :id and organization_id = :org")
                .param("id", id).param("org", who.organizationId()).query(AgeRanges::map).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        return new Item(found.id(), found.name(), found.minAge(), found.maxAge(), usage(who, id).getOrDefault(id, UsedIn.NONE));
    }

    /** Nome único por organização, sem acento nem diferença de maiúsculas; {@code except} é a própria faixa ao alterar. */
    private void refuseTakenName(AccountPrincipal who, String name, UUID except) {
        var owner = jdbc.sql("select id from age_range where organization_id = :org and name_key = :key")
                .param("org", who.organizationId()).param("key", Modalities.normalize(name)).query(UUID.class).optional();
        if (owner.isPresent() && !owner.get().equals(except)) throw new ApiStatusException(ErrorCode.AGE_RANGE_NAME_TAKEN);
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private Access access(AccountPrincipal who) {
        Access access = permissions.grant(who, Permission.ORGANIZATION_SETTINGS, null);
        if (access == Access.NONE) throw new AccessDeniedException("Permission denied");
        return access;
    }

    private void requireFull(AccountPrincipal who) {
        if (access(who) != Access.FULL) throw new AccessDeniedException("Permission denied");
    }
}
