package br.com.ctcore.teacher;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import br.com.ctcore.student.PersonalData;
import br.com.ctcore.trainingclass.TrainingClasses;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PRO-01: lista de professores da organização. Organização, perfil e alcance vêm da sessão; telefone e e-mail nunca saem
 * (RN-PRO-04). O Coordenador vê todos; o Administrador, os que dão aula em ao menos uma unidade dele (D7).
 */
@Service
public class Teachers {
    private static final Logger LOG = LoggerFactory.getLogger(Teachers.class);
    static final Set<String> SORT = Set.of("name", "createdAt");
    private static final Set<String> STATUSES = Set.of("ACTIVE", "INACTIVE");
    /** Turmas ativas em que o professor é titular ou auxiliar (ponto único da contagem). */
    private static final String CLASS_COUNT = "(select count(*) from training_class c where c.organization_id = t.organization_id and c.status = 'ACTIVE' "
            + "and (c.head_teacher_id = t.id or exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id = t.id)))";

    public record UnitRef(UUID id, String name) {}

    public record ModalityRef(UUID id, String name, UUID levelId, String level, Integer degree, String levelColor, String levelSecondaryColor) {}

    public record Row(UUID id, String name, String photoUrl, List<ModalityRef> modalities, List<UnitRef> units, int classCount,
            String status, boolean directoryConsent, String access) {}

    /** RF-PRO-01: professores ativos e ativos com acesso, no alcance e na unidade escolhida, sem os demais filtros. */
    public record Counts(long active, long withAccess) {}

    public record TeacherList(List<Row> items, int page, int size, long total, Counts counts) {}

    /** Turma ativa do professor; {@code role} é HEAD (titular) ou ASSISTANT. */
    public record ClassRef(UUID id, String name, String role, UUID modalityId, String unitName, List<TrainingClasses.Slot> schedule) {}

    /** RF-PRO-04: turma na inativação; só a de titular traz candidatos. */
    public record DeactivationClass(UUID id, String name, String role, String unitName, List<UnitRef> candidates) {} // candidatos: id e nome (mesma forma de UnitRef)

    public record AssistantClass(UUID id, String name, String role, String unitName) {}

    public record UpcomingClass(UUID classId, String name, java.time.OffsetDateTime startsAt) {}

    public record Detail(UUID id, String name, String photoUrl, String bio, String email, String phone, boolean directoryConsent, boolean consentDeclaredByManagement,
            String status, List<ModalityRef> modalities, List<UnitRef> units, List<ClassRef> classes,
            List<UpcomingClass> upcomingClasses, List<UpcomingClass> substitutions, java.time.OffsetDateTime lastAccessAt, String access,
            String cpf, String postalCode, String street, String number, String complement, String district, String city, String state,
            boolean canChangeIdentity, Management management, br.com.ctcore.payable.TeacherPay.Remuneration remuneration, @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) br.com.ctcore.organization.LastChange lastChange) {}

    /** RN-ACE-27: a chave "Também faz gestão nesta unidade" de cada unidade do professor ao alcance de quem lê. */
    public record ManagementUnit(UUID unitId, String name, boolean enabled, boolean invitePending) {}

    public record Management(boolean canChange, List<ManagementUnit> units) {}

    record Basic(UUID id, String name, String photo, String bio, String email, String phone, boolean consent, boolean declared, String status,
            UUID accountId, String access, String cpf, PersonalData.Address address) {}

    private record Head(UUID id, String name, String photo, String status, boolean consent, String access, int classCount) {}

    private record Loaded(long total, Counts counts, List<Head> heads, Map<UUID, List<UnitRef>> units, Map<UUID, List<ModalityRef>> modalities) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final FileStorage storage;
    private final br.com.ctcore.payable.TeacherPay pay;

    public Teachers(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, FileStorage storage, br.com.ctcore.payable.TeacherPay pay) {
        this.pay = pay;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.storage = storage;
    }

    public TeacherList list(AccountPrincipal who, String q, List<UUID> modalityIds, List<UUID> unitIds, String status, PageRequest page) {
        requireAccess(who);
        List<UUID> modalityId = MultiFilter.of("modalityId", modalityIds), unitId = MultiFilter.of("unitId", unitIds);
        String st = status == null || status.isBlank() ? null : status.strip().toUpperCase(Locale.ROOT);
        if (st != null && !STATUSES.contains(st)) throw new ApiValidationException("status", "valor inválido");
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        // R3: unidade fora do alcance do Administrador some do resultado, sem erro.
        if (admin) unitId = MultiFilter.within(unitId, reach);
        if (admin && (reach.isEmpty() || unitId != null && unitId.isEmpty())) {
            return new TeacherList(List.of(), page.page(), page.size(), 0, new Counts(0, 0));
        }

        // Alcance e unidade valem também para as contagens; os demais filtros, não.
        StringBuilder scope = new StringBuilder("t.organization_id = :org");
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        if (unitId != null) {
            scope.append(" and exists (select 1 from teacher_unit tu where tu.teacher_id = t.id and tu.unit_id in (:unit))");
            params.put("unit", unitId);
        }
        if (admin) {
            scope.append(" and exists (select 1 from teacher_unit tr where tr.teacher_id = t.id and tr.unit_id in (:reach))");
            params.put("reach", reach);
        }
        StringBuilder where = new StringBuilder(scope);
        if (q != null && !q.isBlank()) {
            where.append(" and t.name_key like :q escape '\\'");
            params.put("q", "%" + Modalities.normalize(q).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        }
        if (modalityId != null) {
            where.append(" and exists (select 1 from teacher_modality tm where tm.teacher_id = t.id and tm.modality_id in (:modality))");
            params.put("modality", modalityId);
        }
        if (st != null) {
            where.append(" and t.status = :status");
            params.put("status", st);
        }
        // D3: a ordem padrão é a criação, mais recente primeiro; "name" ordena pelo nome. O id desempata.
        var sort = page.sort() == null ? new PageRequest.Sort("createdAt", true) : page.sort();
        String dir = sort.desc() ? " desc" : " asc";
        String order = ("name".equals(sort.field()) ? "t.name_key" + dir + ", t.name" + dir : "t.created_at" + dir) + ", t.id" + dir;

        Loaded loaded = transactions.execute(() -> {
            long total = jdbc.sql("select count(*) from teacher t where " + where).params(params).query(Long.class).single();
            List<Head> heads = jdbc.sql("select t.id, t.name, t.photo, t.status, t.directory_consent, coalesce(l.status, 'NONE'), " + CLASS_COUNT + " from teacher t "
                    + "left join account_link l on l.organization_id = t.organization_id and l.account_id = t.account_id and l.role = 'TEACHER' "
                    + "where " + where + " order by " + order + " limit :limit offset :offset")
                    .params(params).param("limit", page.size()).param("offset", page.offset())
                    .query((rs, n) -> new Head(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                            rs.getBoolean(5), rs.getString(6), rs.getInt(7))).list();
            List<UUID> ids = heads.stream().map(Head::id).toList();
            Map<UUID, List<UnitRef>> units = new HashMap<>();
            Map<UUID, List<ModalityRef>> modalities = new HashMap<>();
            refs(who.organizationId(), ids, units, modalities);
            Counts counts = jdbc.sql("select count(*), count(*) filter (where l.status = 'ACTIVE') from teacher t "
                    + "left join account_link l on l.organization_id = t.organization_id and l.account_id = t.account_id and l.role = 'TEACHER' "
                    + "where " + scope + " and t.status = 'ACTIVE'")
                    .params(params).query((rs, n) -> new Counts(rs.getLong(1), rs.getLong(2))).single();
            return new Loaded(total, counts, heads, units, modalities);
        });
        List<Row> rows = loaded.heads().stream().map(h -> new Row(h.id(), h.name(), photoUrl(h.photo()),
                loaded.modalities().getOrDefault(h.id(), List.of()), loaded.units().getOrDefault(h.id(), List.of()), h.classCount(),
                h.status(), h.consent(), h.access())).toList();
        return new TeacherList(rows, page.page(), page.size(), loaded.total(), loaded.counts());
    }

    private void refs(UUID org, List<UUID> ids, Map<UUID, List<UnitRef>> units, Map<UUID, List<ModalityRef>> modalities) {
        if (ids.isEmpty()) return;
        jdbc.sql("select tu.teacher_id, u.id, u.name from teacher_unit tu join unit u on u.id = tu.unit_id "
                + "where tu.organization_id = :org and tu.teacher_id in (:ids) order by u.name, u.id")
                .param("org", org).param("ids", ids)
                .query((rs, n) -> units.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                        .add(new UnitRef(rs.getObject(2, UUID.class), rs.getString(3)))).list();
        // RF-MOD-02: com a graduação da modalidade desligada o nível e o grau gravados ficam, mas não saem (volta ao religar)
        jdbc.sql("select tm.teacher_id, m.id, m.name, g.name, tm.degree, tm.level_id, g.color, g.secondary_color from teacher_modality tm join modality m on m.id = tm.modality_id "
                + "left join organization_modality om on om.organization_id = tm.organization_id and om.modality_id = tm.modality_id "
                + "left join graduation_level g on g.id = tm.level_id and coalesce(om.graduation_enabled, false) "
                + "where tm.organization_id = :org and tm.teacher_id in (:ids) order by m.name, m.id")
                .param("org", org).param("ids", ids)
                .query((rs, n) -> {
                    String level = rs.getString(4);
                    return modalities.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                            .add(new ModalityRef(rs.getObject(2, UUID.class), rs.getString(3), level == null ? null : rs.getObject(6, UUID.class), level, level == null ? null : rs.getInt(5), rs.getString(7), rs.getString(8)));
                }).list();
    }

    /** RF-PRO-02: o painel. Contato só aqui (D2). Aulas vêm vazias até a Sprint 05. */
    public Detail get(AccountPrincipal who, UUID id) {
        requireAccess(who);
        return transactions.execute(() -> detail(who, id));
    }

    void requireAccess(AccountPrincipal who) {
        if (who.role() == null || permissions.effective(who).get(Permission.TEACHERS) == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    /** Linha do professor dentro do alcance de quem chama; fora dele, é o mesmo 404 de quem não existe. Roda dentro da transação da organização. */
    Basic find(AccountPrincipal who, UUID id) {
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        if (admin && reach.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        String scope = admin ? " and exists (select 1 from teacher_unit tr where tr.teacher_id = t.id and tr.unit_id in (:reach))" : "";
        var query = jdbc.sql("select t.id, t.name, t.photo, t.bio, t.email, t.phone, t.directory_consent, t.consent_declared_by_management, t.status, t.account_id, "
                + "coalesce(l.status, 'NONE'), t.cpf, t.postal_code, t.street, t.number, t.complement, t.district, t.city, t.state "
                + "from teacher t left join account_link l on l.organization_id = t.organization_id "
                + "and l.account_id = t.account_id and l.role = 'TEACHER' where t.organization_id = :org and t.id = :id" + scope)
                .param("org", who.organizationId()).param("id", id);
        if (admin) query = query.param("reach", reach);
        return query.query((rs, n) -> new Basic(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                rs.getString(5), rs.getString(6), rs.getBoolean(7), rs.getBoolean(8), rs.getString(9), rs.getObject(10, UUID.class), rs.getString(11),
                rs.getString(12), rs.getString(13) == null ? null : new PersonalData.Address(rs.getString(13), rs.getString(14), rs.getString(15),
                        rs.getString(16), rs.getString(17), rs.getString(18), rs.getString(19))))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    /** Coordenador alcança todos; Administrador só se todas as unidades do professor (ativas ou não) forem dele. Dentro da transação da organização. */
    boolean inReach(AccountPrincipal who, UUID id) {
        if (who.role() != Role.ADMINISTRATOR) return true;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        return reach.containsAll(jdbc.sql("select unit_id from teacher_unit where organization_id = :org and teacher_id = :id")
                .param("org", who.organizationId()).param("id", id).query(UUID.class).list());
    }

    List<UnitRef> unitRefs(Set<UUID> ids) {
        if (ids.isEmpty()) return List.of();
        return jdbc.sql("select id, name from unit where id in (:ids) order by name, id").param("ids", ids)
                .query((rs, n) -> new UnitRef(rs.getObject(1, UUID.class), rs.getString(2))).list();
    }

    /** RF-ORG-08: ações de auditoria que alteram o cadastro do professor. */
    static final List<String> LAST_CHANGE_ACTIONS = List.of("teacher.created", "teacher.updated", "teacher.deactivated", "teacher.photo_updated",
            "teacher.photo_removed", "teacher.access_granted", "teacher.access_removed", "teacher.invite_resent", "teacher.management_enabled",
            "teacher.management_disabled");

    Detail detail(AccountPrincipal who, UUID id) {
        Basic b = find(who, id);
        Map<UUID, List<UnitRef>> units = new HashMap<>();
        Map<UUID, List<ModalityRef>> modalities = new HashMap<>();
        refs(who.organizationId(), List.of(id), units, modalities);
        PersonalData.Address a = b.address();
        return new Detail(b.id(), b.name(), photoUrl(b.photo()), b.bio(), b.email(), b.phone(), b.consent(), b.declared(), b.status(),
                modalities.getOrDefault(id, List.of()), units.getOrDefault(id, List.of()), classes(id), upcoming(id), substitutions(id),
                lastAccess(who.organizationId(), b.accountId()), b.access(), b.cpf(), a == null ? null : a.postalCode(), a == null ? null : a.street(),
                a == null ? null : a.number(), a == null ? null : a.complement(), a == null ? null : a.district(), a == null ? null : a.city(),
                a == null ? null : a.state(), inReach(who, id), management(who, id, b.accountId()),
                who.role() == Role.COORDINATOR ? pay.read(who.organizationId(), id) : null,
                br.com.ctcore.organization.LastChange.find(jdbc, who.organizationId(), "teacher", id, LAST_CHANGE_ACTIONS));
    }

    /** RN-ACE-27: unidades do professor (as do alcance, para o Administrador) cruzadas com o vínculo de Administrador da mesma conta. */
    private Management management(AccountPrincipal who, UUID id, UUID accountId) {
        boolean admin = who.role() == Role.ADMINISTRATOR;
        var query = jdbc.sql("select u.id, u.name, lu.unit_id is not null, coalesce(l.status, '') = 'PENDING' from teacher_unit tu join unit u on u.id = tu.unit_id "
                + "left join account_link l on l.organization_id = tu.organization_id and l.account_id = :acc and l.role = 'ADMINISTRATOR' and l.status in ('PENDING', 'ACTIVE') "
                + "left join account_link_unit lu on lu.link_id = l.id and lu.unit_id = u.id "
                + "where tu.organization_id = :org and tu.teacher_id = :id" + (admin ? " and u.id in (:reach)" : "") + " order by u.name, u.id")
                .param("acc", accountId == null ? new UUID(0, 0) : accountId).param("org", who.organizationId()).param("id", id);
        if (admin) query = query.param("reach", who.units() == null ? Set.of() : who.units());
        List<ManagementUnit> units = query.query((rs, n) -> new ManagementUnit(rs.getObject(1, UUID.class), rs.getString(2), rs.getBoolean(3),
                rs.getBoolean(3) && rs.getBoolean(4))).list();
        return new Management(who.role() == Role.COORDINATOR, units);
    }

    /** RF-PRO-02: último acesso da conta, só com vínculo de Professor na organização; sem conta ou sem acesso, nulo. */
    private java.time.OffsetDateTime lastAccess(UUID org, UUID accountId) {
        if (accountId == null) return null;
        return jdbc.sql("select a.last_access_at from account a join account_link l on l.account_id = a.id and l.organization_id = :org and l.role = 'TEACHER' "
                + "where a.id = :a").param("org", org).param("a", accountId).query(java.time.OffsetDateTime.class).optional().orElse(null);
    }

    /** RF-PRO-02: até 10 próximas aulas não canceladas de turma em que o professor substitui o titular. */
    List<UpcomingClass> substitutions(UUID teacherId) {
        return jdbc.sql("select l.class_id, c.name, ((l.lesson_date + l.starts_at) at time zone u.timezone) from lesson l "
                + "join unit u on u.id = l.unit_id join training_class c on c.id = l.class_id "
                + "where not l.cancelled and l.substitute and l.teacher_id = :id and ((l.lesson_date + l.ends_at) at time zone u.timezone) > now() "
                + "order by 3, 2 limit 10").param("id", teacherId)
                .query((rs, n) -> new UpcomingClass(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, java.time.OffsetDateTime.class))).list();
    }

    /** RF-PRO-02: turmas ativas como titular ou auxiliar (as mesmas do classCount). Roda dentro da transação da organização. */
    List<ClassRef> classes(UUID teacherId) {
        Map<UUID, List<TrainingClasses.Slot>> schedule = new HashMap<>();
        jdbc.sql("select s.class_id, s.weekday, s.starts_at, s.ends_at from training_class_schedule s join training_class c on c.id = s.class_id "
                + "where c.status = 'ACTIVE' and (c.head_teacher_id = :id or exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id = :id)) "
                + "order by s.weekday").param("id", teacherId)
                .query((rs, n) -> schedule.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                        .add(new TrainingClasses.Slot(rs.getInt(2), rs.getObject(3, java.time.LocalTime.class).toString(), rs.getObject(4, java.time.LocalTime.class).toString()))).list();
        return jdbc.sql("select c.id, c.name, case when c.head_teacher_id = :id then 'HEAD' else 'ASSISTANT' end, c.modality_id, u.name from training_class c "
                + "join unit u on u.id = c.unit_id "
                + "where c.status = 'ACTIVE' and (c.head_teacher_id = :id or exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id = :id)) "
                + "order by c.name_key, c.id").param("id", teacherId)
                .query((rs, n) -> new ClassRef(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, UUID.class), rs.getString(5),
                        schedule.getOrDefault(rs.getObject(1, UUID.class), List.of()))).list();
    }

    /** RF-PRO-02, RN-PRO-06: próximas aulas não canceladas em que o professor dá a aula (titular ou substituto) ou é auxiliar da turma; a avulsa traz o título. */
    List<UpcomingClass> upcoming(UUID teacherId) {
        return jdbc.sql("select l.class_id, coalesce(c.name, l.title), ((l.lesson_date + l.starts_at) at time zone u.timezone) from lesson l "
                + "join unit u on u.id = l.unit_id left join training_class c on c.id = l.class_id "
                + "where not l.cancelled and ((l.lesson_date + l.ends_at) at time zone u.timezone) > now() "
                + "and (l.teacher_id = :id or exists (select 1 from training_class_assistant a where a.class_id = l.class_id and a.teacher_id = :id)) "
                + "order by 3, 2 limit 10").param("id", teacherId)
                .query((rs, n) -> new UpcomingClass(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, java.time.OffsetDateTime.class))).list();
    }

    /** RN-PRO-05: turmas ativas em que o professor é titular. Roda dentro da transação da organização. */
    List<DeactivationClass> headClasses(UUID teacherId) {
        return jdbc.sql("select c.id, c.name, u.name, c.unit_id, c.modality_id from training_class c join unit u on u.id = c.unit_id "
                + "where c.head_teacher_id = :id and c.status = 'ACTIVE' order by c.name_key, c.id")
                .param("id", teacherId).query((rs, n) -> new DeactivationClass(rs.getObject(1, UUID.class), rs.getString(2), "HEAD", rs.getString(3),
                        candidates(teacherId, rs.getObject(4, UUID.class), rs.getObject(5, UUID.class)))).list();
    }

    /** RF-PRO-04: possíveis novos titulares: ativos da unidade que ensinam a modalidade, menos o próprio. */
    private List<UnitRef> candidates(UUID teacherId, UUID unitId, UUID modalityId) {
        return jdbc.sql("select t.id, t.name from teacher t where t.status = 'ACTIVE' and t.id <> :id "
                + "and exists (select 1 from teacher_unit tu where tu.teacher_id = t.id and tu.unit_id = :unit) "
                + "and exists (select 1 from teacher_modality tm where tm.teacher_id = t.id and tm.modality_id = :m) order by t.name_key, t.id")
                .param("id", teacherId).param("unit", unitId).param("m", modalityId)
                .query((rs, n) -> new UnitRef(rs.getObject(1, UUID.class), rs.getString(2))).list();
    }

    /** RN-PRO-05: turmas ativas em que o professor é auxiliar e das quais sai ao ser inativado. */
    List<AssistantClass> assistantClasses(UUID teacherId) {
        return jdbc.sql("select c.id, c.name, u.name from training_class c join unit u on u.id = c.unit_id where c.status = 'ACTIVE' "
                + "and exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id = :id) order by c.name_key, c.id")
                .param("id", teacherId).query((rs, n) -> new AssistantClass(rs.getObject(1, UUID.class), rs.getString(2), "ASSISTANT", rs.getString(3))).list();
    }

    public String photoUrl(String photo) {
        if (photo == null) return null;
        try {
            return storage.readUrl(photo);
        } catch (FileStorage.NotFound e) {
            LOG.warn("Teacher photo file is missing from storage");
            return null;
        }
    }
}
