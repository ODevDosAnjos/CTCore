package br.com.ctcore.modality;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.Organizations;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.text.Normalizer;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-MOD-01 (RN-MOD-01..04, RN-MOD-06): catálogo global, ativação por organização e pedidos de modalidade nova. */
@Service
public class Modalities {
    public static final int MIN_NAME = 2;
    public static final int MAX_NAME = 60;
    static final int MAX_NOTE = 300;
    /** RN-MOD-08: o catálogo em ordem alfabética, sem depender da ordenação do banco. */
    public static final Comparator<String> ALPHABETICAL = Comparator.comparing(Modalities::normalize);

    /** {@code active}: ativada na academia e oferecida na unidade dela (issue 1268): uma lista só. */
    public record Item(UUID id, String name, boolean active, boolean canManage, boolean graduationEnabled, int levelCount,
            int activeClasses, int activeStudents) {}

    public record Request(UUID id, String name, String note, String status, OffsetDateTime createdAt) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final ModalityUsage usage;

    public Modalities(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit,
            ModalityUsage usage) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.usage = usage;
    }

    /** Sem acento e sem diferença de maiúsculas, para comparar nomes. */
    public static String normalize(String name) {
        return Normalizer.normalize(name.strip(), Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    public List<Item> list(AccountPrincipal who) {
        boolean manage = access(who) == Access.FULL;
        boolean all = who.role() == Role.COORDINATOR;
        return transactions.execute(() -> {
            Map<UUID, int[]> counts = counts(who, all);
            return jdbc.sql("select m.id, m.name, coalesce(o.active, false) and exists (select 1 from unit_modality um join unit u on u.id = um.unit_id "
                    + "where um.organization_id = :org and um.modality_id = m.id and um.offered and u.active), coalesce(o.graduation_enabled, false), "
                    + "(select count(*) from graduation_level g where g.organization_id = :org and g.modality_id = m.id) from modality m "
                    + "left join organization_modality o on o.modality_id = m.id and o.organization_id = :org order by m.name")
                    .param("org", who.organizationId())
                    .query((rs, i) -> {
                        UUID id = rs.getObject(1, UUID.class);
                        int[] c = rs.getBoolean(3) ? counts.getOrDefault(id, new int[2]) : new int[2];
                        return new Item(id, rs.getString(2), rs.getBoolean(3), manage, rs.getBoolean(4), rs.getInt(5), c[0], c[1]);
                    }).list().stream().sorted(Comparator.comparing(Item::name, ALPHABETICAL)).toList();
        });
    }

    public Item setActive(AccountPrincipal who, UUID id, Boolean active, String ip) {
        requireFull(who);
        if (active == null) throw new ApiValidationException("active", "obrigatório");
        return transactions.execute(() -> {
            String name = catalogName(id).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            apply(who.organizationId(), id, active, actor(who), ip);
            boolean graduation = jdbc.sql("select graduation_enabled from organization_modality where organization_id = :org and modality_id = :id")
                    .param("org", who.organizationId()).param("id", id).query(Boolean.class).optional().orElse(false);
            int levels = jdbc.sql("select count(*) from graduation_level where organization_id = :org and modality_id = :id")
                    .param("org", who.organizationId()).param("id", id).query(Integer.class).single();
            int[] c = active ? counts(who, who.role() == Role.COORDINATOR).getOrDefault(id, new int[2]) : new int[2];
            return new Item(id, name, active, true, graduation, levels, c[0], c[1]);
        });
    }

    /**
     * RN-CAD-10 (issue 1316): ativa para a academia que nasce, do mesmo jeito que a tela (RN-MOD-02). Falso se a modalidade saiu do catálogo; repetir não
     * faz nada. Não confere permissão: quem chama responde por ela e já está numa transação no escopo da organização.
     */
    public boolean activate(UUID organizationId, UUID id, AuditActor actor, String ip) {
        if (catalogName(id).isEmpty()) return false;
        apply(organizationId, id, true, actor, ip);
        return true;
    }

    private Optional<String> catalogName(UUID id) {
        return jdbc.sql("select name from modality where id = :id").param("id", id).query(String.class).optional();
    }

    /** Grava o estado na academia e na unidade dela, com a auditoria; o que já está assim não é gravado de novo. */
    private void apply(UUID organizationId, UUID id, boolean active, AuditActor actor, String ip) {
        boolean current = jdbc.sql("select active from organization_modality where organization_id = :org and modality_id = :id")
                .param("org", organizationId).param("id", id).query(Boolean.class).optional().orElse(false);
        if (current != active) {
            if (!active) refuseIfInUse(id);
            jdbc.sql("insert into organization_modality (organization_id, modality_id, active) values (:org, :id, :active) "
                    + "on conflict (organization_id, modality_id) do update set active = :active, updated_at = now()")
                    .param("org", organizationId).param("id", id).param("active", active).update();
            if (active) copyDefaultLevels(organizationId, id);
            audit.record(new AuditEntry(actor, active ? "modality.activated" : "modality.deactivated", "modality", id.toString(), null,
                    Map.of("active", current), Map.of("active", active), null, ip));
        }
        offerInAcademyUnit(organizationId, id, active, actor, ip);
    }

    /** Issue 1268: a unidade da academia oferece o que a academia ativa; desativar retira. Sem mudança, nada é gravado. */
    private void offerInAcademyUnit(UUID organizationId, UUID modalityId, boolean offered, AuditActor actor, String ip) {
        UUID unit = Organizations.academyUnit(jdbc, organizationId).orElse(null);
        if (unit == null) return;
        boolean current = jdbc.sql("select offered from unit_modality where unit_id = :unit and modality_id = :id")
                .param("unit", unit).param("id", modalityId).query(Boolean.class).optional().orElse(false);
        if (current == offered) return;
        jdbc.sql("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (:org, :unit, :id, :offered) "
                + "on conflict (unit_id, modality_id) do update set offered = :offered, updated_at = now()")
                .param("org", organizationId).param("unit", unit).param("id", modalityId).param("offered", offered).update();
        audit.record(new AuditEntry(actor, offered ? "unit.modality.offered" : "unit.modality.withdrawn", "unit_modality",
                modalityId.toString(), unit, Map.of("offered", current), Map.of("offered", offered), null, ip));
    }

    /**
     * #633 D1: turmas ativas e alunos com a modalidade ativa, por modalidade, nas unidades ativas do alcance (o Administrador, só as dele).
     * Somar por unidade não conta aluno duas vezes: a matrícula tem uma só linha ativa por aluno e modalidade.
     */
    private Map<UUID, int[]> counts(AccountPrincipal who, boolean all) {
        Map<UUID, int[]> counts = new HashMap<>();
        String[] queries = {
            "select c.modality_id, c.unit_id, count(*) from training_class c join unit u on u.id = c.unit_id "
                    + "where c.organization_id = :org and c.status = 'ACTIVE' and u.active group by c.modality_id, c.unit_id",
            "select e.modality_id, e.unit_id, count(distinct e.student_id) from enrollment_modality e join unit u on u.id = e.unit_id "
                    + "where e.organization_id = :org and e.status = 'ACTIVE' and u.active group by e.modality_id, e.unit_id"};
        for (int k = 0; k < queries.length; k++) {
            int slot = k;
            jdbc.sql(queries[k]).param("org", who.organizationId()).query((rs, i) -> {
                if (all || who.units().contains(rs.getObject(2, UUID.class))) {
                    counts.computeIfAbsent(rs.getObject(1, UUID.class), key -> new int[2])[slot] += rs.getInt(3);
                }
                return 0;
            }).list();
        }
        return counts;
    }

    public List<Request> requests(AccountPrincipal who) {
        access(who);
        return transactions.execute(() -> jdbc.sql("select id, name, note, status, created_at from modality_request "
                + "where organization_id = :org order by created_at desc, id").param("org", who.organizationId())
                .query((rs, i) -> new Request(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getObject(5, OffsetDateTime.class))).list());
    }

    public Request request(AccountPrincipal who, String name, String note, String ip) {
        requireFull(who);
        String newName = name == null ? "" : name.strip();
        if (newName.length() < MIN_NAME || newName.length() > MAX_NAME) throw new ApiValidationException("name", "de 2 a 60 caracteres");
        String newNote = note == null || note.isBlank() ? null : note.strip();
        if (newNote != null && newNote.length() > MAX_NOTE) throw new ApiValidationException("note", "no máximo 300 caracteres");
        return transactions.execute(() -> {
            String key = normalize(newName);
            for (String existing : jdbc.sql("select name from modality").query(String.class).list()) {
                if (normalize(existing).equals(key)) throw new ApiStatusException(ErrorCode.ALREADY_IN_CATALOG);
            }
            UUID id = UUID.randomUUID();
            try {
                jdbc.sql("insert into modality_request (id, organization_id, requested_by, name, note) values (:id, :org, :by, :name, :note)")
                        .param("id", id).param("org", who.organizationId()).param("by", who.accountId()).param("name", newName)
                        .param("note", newNote).update();
            } catch (DuplicateKeyException e) {
                throw new ApiStatusException(ErrorCode.REQUEST_ALREADY_OPEN);
            }
            audit.record(new AuditEntry(actor(who), "modality.requested", "modality_request", id.toString(), null, Map.of(),
                    Map.of("name", newName), null, ip));
            return jdbc.sql("select id, name, note, status, created_at from modality_request where id = :id").param("id", id)
                    .query((rs, i) -> new Request(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                            rs.getObject(5, OffsetDateTime.class))).single();
        });
    }

    /** RN-GRA-01: a organização ganha uma cópia do padrão uma única vez; desativar e reativar não recopia. */
    private void copyDefaultLevels(UUID organizationId, UUID modalityId) {
        jdbc.sql("insert into graduation_level (id, organization_id, modality_id, position, name, color, secondary_color, max_degree, min_age, max_age, kids) "
                + "select gen_random_uuid(), :org, d.modality_id, d.position, d.name, d.color, d.secondary_color, d.max_degree, d.min_age, d.max_age, d.kids "
                + "from modality_default_level d where d.modality_id = :id "
                + "and not exists (select 1 from graduation_level g where g.organization_id = :org and g.modality_id = :id)")
                .param("org", organizationId).param("id", modalityId).update();
    }

    private void refuseIfInUse(UUID id) {
        int classes = usage.activeClasses(id);
        int students = usage.activeStudents(id);
        if (classes == 0 && students == 0) return;
        List<ApiError.Field> fields = new ArrayList<>(List.of(
                new ApiError.Field("activeClasses", String.valueOf(classes)), new ApiError.Field("activeStudents", String.valueOf(students))));
        usage.activeClassNames(id).forEach(name -> fields.add(new ApiError.Field("class", name)));
        throw new ApiStatusException(ErrorCode.MODALITY_IN_USE, fields);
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
