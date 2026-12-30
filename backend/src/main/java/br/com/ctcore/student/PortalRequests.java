package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.reason.Reasons.Context;
import br.com.ctcore.trainingclass.TrainingClasses.AgeRangeRef;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-MAT-04 (RN-MAT-16, RN-MAT-18): pedidos do portal (troca de turma, nova modalidade, troca de plano e encerramento) e a resposta da gestão. Um pedido
 * nunca altera a matrícula sozinho. Quem pede é quem aceita o termo ({@link PortalTerms#acceptable}); a mensagem livre nunca vai para auditoria nem notificação.
 */
@Service
public class PortalRequests {
    private static final Logger LOG = LoggerFactory.getLogger(PortalRequests.class);
    private static final Locale PT_BR = Locale.of("pt", "BR");
    static final Set<String> KINDS = Set.of("CLASS_CHANGE", "NEW_MODALITY", "PLAN_CHANGE", "CLOSURE");
    private static final Set<String> STATUSES = Set.of("OPEN", "APPROVED", "REFUSED", "EXPIRED", "CLOSED");


    public record Input(String kind, UUID modalityRowId, UUID targetClassId, UUID targetPlanId, UUID targetUnitId, UUID targetModalityId, String reason, String reasonText, String note) {}

    public record Request(UUID id, String kind, String status, UUID studentId, String studentName, UUID unitId, String unit, UUID modalityRowId, String modality,
            UUID targetClassId, String targetClass, UUID targetPlanId, String targetPlan, UUID targetModalityId, UUID targetUnitId, String targetUnit, String reason, String reasonText,
            String note, String response, String responseCode, Instant createdAt, Instant decidedAt, LocalDate expiresAt, String currentClass, String currentPlan) {}

    public record Choice(UUID id, String name) {}

    /** Dia da semana (1 a 7) e horário "HH:mm" da turma. */
    public record Slot(int weekday, String startsAt, String endsAt) {}

    /** Turma que o aluno pode pedir: dias, horário e o nome do professor titular, nunca o contato (RN-POR-06). Fora da faixa etária do aluno, não pode ser pedida (RN-MAT-16). */
    public record ClassChoice(UUID id, String name, List<Slot> schedule, String teacher, boolean available, String unavailableReason) {}

    /** Plano que o aluno vê; fora da faixa etária dele, não pode ser pedido (RN-MAT-16). */
    public record PlanChoice(UUID id, String name, long valueCents, boolean available, String unavailableReason) {}

    public record ModalityOption(UUID modalityRowId, UUID modalityId, String modality, UUID unitId, String unit, Choice currentClass, Choice currentPlan,
            Instant closureRequestedAt, List<ClassChoice> classes, List<PlanChoice> plans) {}

    public record Offer(UUID unitId, String unit, UUID modalityId, String modality) {}

    /** RN-MAT-16a: contato da unidade (nunca o do professor, RN-POR-06) e os pedidos ligados nela. */
    public record UnitOption(UUID unitId, String unit, String phone, String email, boolean classChange, boolean newModality,
            boolean planChange) {}

    public record Options(List<ModalityOption> modalities, List<Offer> offers, List<UnitOption> units) {}

    /** Pedidos abertos por tipo, do alcance e da unidade pedidos, sem o filtro de tipo. */
    public record Counts(long total, @JsonProperty("CLASS_CHANGE") long classChange, @JsonProperty("NEW_MODALITY") long newModality,
            @JsonProperty("PLAN_CHANGE") long planChange, @JsonProperty("CLOSURE") long closure) {}

    public record RequestList(List<Request> items, int page, int size, long total, Counts counts) {}

    /** O pedido gravado e o e-mail da conta que pediu, lidos dentro da transação para o aviso depois do commit. */
    record Saved(Request request, String requesterEmail) {}

    private static final String SELECT = "select r.id, r.kind, r.status, r.student_id, s.name, r.unit_id, u.name, r.enrollment_modality_id, md.name, r.target_class_id, tc.name, "
            + "r.target_plan_id, tp.name, r.target_modality_id, r.target_unit_id, tu.name, r.reason, r.reason_text, r.note, r.response, r.response_code, r.created_at, r.decided_at, "
            + "(r.created_at at time zone u.timezone)::date + case when r.kind = 'CLOSURE' then " + PortalRequestJob.CLOSE_DAYS + " else " + PortalRequestJob.EXPIRE_DAYS
            + " end, cc.name, cp.name "
            + "from portal_request r join student s on s.organization_id = r.organization_id and s.id = r.student_id "
            + "join unit u on u.organization_id = r.organization_id and u.id = r.unit_id "
            + "left join enrollment_modality em on em.organization_id = r.organization_id and em.id = r.enrollment_modality_id "
            + "left join training_class cc on cc.organization_id = r.organization_id and cc.id = em.primary_class_id "
            + "left join plan cp on cp.organization_id = r.organization_id and cp.id = em.plan_id "
            + "left join modality md on md.id = coalesce(em.modality_id, r.target_modality_id) "
            + "left join training_class tc on tc.organization_id = r.organization_id and tc.id = r.target_class_id "
            + "left join plan tp on tp.organization_id = r.organization_id and tp.id = r.target_plan_id "
            + "left join unit tu on tu.organization_id = r.organization_id and tu.id = r.target_unit_id ";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PortalTerms terms;
    private final Students students;
    private final AuditService audit;
    private final Notifications notifications;
    private final EmailService email;
    private final MessageSource messages;
    private final Clock clock;
    private final PortalNotices portalNotices;

    public PortalRequests(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PortalTerms terms, Students students, AuditService audit,
            Notifications notifications, EmailService email, MessageSource messages, Clock clock, PortalNotices portalNotices) {
        this.portalNotices = portalNotices;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.terms = terms;
        this.students = students;
        this.audit = audit;
        this.notifications = notifications;
        this.email = email;
        this.messages = messages;
        this.clock = clock;
    }

    // ---- portal (aluno adulto e responsável financeiro) ----

    /** Pedidos do aluno, do mais novo ao mais antigo. Qualquer responsável ligado lê; aluno não ligado à conta, 404. */
    public List<Request> list(AccountPrincipal who, UUID studentId) {
        terms.requireAccepted(who);
        return transactions.execute(() -> {
            linked(who, studentId);
            return jdbc.sql(SELECT + "where r.organization_id = :org and r.student_id = :s order by r.created_at desc, r.id")
                    .param("org", who.organizationId()).param("s", studentId).query((rs, n) -> map(rs)).list();
        });
    }

    /** O que o aluno pode pedir: modalidades ativas com turmas e planos válidos, e as ofertas (unidade e modalidade) que ele ainda não tem. */
    public Options options(AccountPrincipal who, UUID studentId) {
        terms.requireAccepted(who);
        return transactions.execute(() -> {
            LocalDate birth = linked(who, studentId).birth();
            UUID org = who.organizationId();
            var rows = jdbc.sql("select em.id, em.modality_id, md.name, em.unit_id, u.name, c.id, c.name, p.id, p.name, "
                    + "(select min(r.created_at) from portal_request r where r.organization_id = em.organization_id and r.enrollment_modality_id = em.id "
                    + "and r.kind = 'CLOSURE' and r.status = 'OPEN') from enrollment_modality em "
                    + "join modality md on md.id = em.modality_id join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
                    + "join training_class c on c.organization_id = em.organization_id and c.id = em.primary_class_id "
                    + "join plan p on p.organization_id = em.organization_id and p.id = em.plan_id "
                    + "where em.organization_id = :org and em.student_id = :s and em.status = 'ACTIVE' order by md.name, em.id")
                    .param("org", org).param("s", studentId).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3),
                            rs.getObject(4, UUID.class), rs.getString(5), new Choice(rs.getObject(6, UUID.class), rs.getString(7)),
                            new Choice(rs.getObject(8, UUID.class), rs.getString(9)), rs.getObject(10, OffsetDateTime.class)}).list();
            List<ModalityOption> modalities = new ArrayList<>();
            for (Object[] r : rows) {
                UUID unit = (UUID) r[3], modality = (UUID) r[1];
                Set<UUID> agedClasses = outOfAge(org, "training_class", unit, modality, birth), agedPlans = outOfAge(org, "plan", unit, modality, birth);
                Choice klass = (Choice) r[5], plan = (Choice) r[6];
                OffsetDateTime closure = (OffsetDateTime) r[7];
                List<ClassChoice> classes = jdbc.sql("select c.id, c.name, case when t.status = 'ACTIVE' then t.name end from training_class c join teacher t on t.organization_id = c.organization_id and t.id = c.head_teacher_id "
                        + "where c.organization_id = :org and c.unit_id = :u and c.modality_id = :m and c.status = 'ACTIVE' and c.id <> :cur order by c.name, c.id")
                        .param("org", org).param("u", unit).param("m", modality).param("cur", klass.id())
                        .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3)}).list().stream()
                        .map(c -> new ClassChoice((UUID) c[0], (String) c[1], slots(org, (UUID) c[0]), (String) c[2],
                                !agedClasses.contains((UUID) c[0]), agedClasses.contains((UUID) c[0]) ? "AGE" : null)).toList();
                List<PlanChoice> plans = jdbc.sql("select id, name, value_cents from plan where organization_id = :org and unit_id = :u and modality_id = :m and status = 'ACTIVE' "
                        + "and id <> :cur order by name, id").param("org", org).param("u", unit).param("m", modality).param("cur", plan.id())
                        .query((rs, n) -> {
                            boolean aged = agedPlans.contains(rs.getObject(1, UUID.class));
                            return new PlanChoice(rs.getObject(1, UUID.class), rs.getString(2), rs.getLong(3), !aged, aged ? "AGE" : null);
                        }).list();
                modalities.add(new ModalityOption((UUID) r[0], modality, (String) r[2], unit, (String) r[4], klass, plan, closure == null ? null : closure.toInstant(), classes, plans));
            }
            List<Offer> offers = jdbc.sql("select u.id, u.name, md.id, md.name from unit u join unit_modality um on um.organization_id = u.organization_id and um.unit_id = u.id and um.offered "
                    + "join organization_modality om on om.organization_id = u.organization_id and om.modality_id = um.modality_id and om.active "
                    + "join modality md on md.id = um.modality_id where u.organization_id = :org and u.active "
                    + "and not exists (select 1 from enrollment_modality em where em.organization_id = u.organization_id and em.student_id = :s and em.status <> 'ENDED' "
                    + "and em.modality_id = md.id) order by u.name, md.name, u.id")
                    .param("org", org).param("s", studentId)
                    .query((rs, n) -> new Offer(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class), rs.getString(4))).list();
            Set<UUID> unitIds = new java.util.HashSet<>();
            modalities.forEach(m -> unitIds.add(m.unitId()));
            offers.forEach(o -> unitIds.add(o.unitId()));
            List<UnitOption> units = unitIds.isEmpty() ? List.of() : jdbc.sql("select u.id, u.name, u.phone, u.email, "
                    + "coalesce(s.portal_class_change_enabled, true), coalesce(s.portal_new_modality_enabled, true), coalesce(s.portal_plan_change_enabled, true) "
                    + "from unit u left join unit_settings s on s.organization_id = u.organization_id and s.unit_id = u.id "
                    + "where u.organization_id = :org and u.id in (:ids) order by u.name, u.id")
                    .param("org", org).param("ids", unitIds)
                    .query((rs, n) -> new UnitOption(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),                            rs.getBoolean(5), rs.getBoolean(6), rs.getBoolean(7))).list();
            return new Options(modalities, offers, units);
        });
    }

    private List<Slot> slots(UUID org, UUID classId) {
        return jdbc.sql("select weekday, to_char(starts_at, 'HH24:MI'), to_char(ends_at, 'HH24:MI') from training_class_schedule where organization_id = :org and class_id = :c order by weekday")
                .param("org", org).param("c", classId).query((rs, n) -> new Slot(rs.getInt(1), rs.getString(2), rs.getString(3))).list();
    }

    /** Cria o pedido (201). Pedido igual ainda aberto: 409 {@code REQUEST_ALREADY_OPEN}, sem gravar. */
    public Request create(AccountPrincipal who, UUID studentId, Input in, String ip) {
        terms.requireAccepted(who);
        if (in == null || in.kind() == null || !KINDS.contains(in.kind())) throw new ApiValidationException("kind", "inválido");
        String note = in.note() == null || in.note().isBlank() ? null : in.note().strip();
        if (note != null && note.length() > 500) throw new ApiValidationException("note", "no máximo 500 caracteres");
        Request created = transactions.execute(() -> {
            UUID org = who.organizationId();
            LocalDate birth = terms.acceptable(who, studentId, true).birth();
            UUID id = UUID.randomUUID();
            UUID unitId, rowId = null, classId = null, planId = null, targetUnit = null, targetModality = null;
            Clean closing = null;
            switch (in.kind()) {
                case "NEW_MODALITY" -> {
                    if (in.targetUnitId() == null) throw new ApiValidationException("targetUnitId", "obrigatório");
                    if (in.targetModalityId() == null) throw new ApiValidationException("targetModalityId", "obrigatório");
                    boolean offered = jdbc.sql("select count(*) from unit u join unit_modality um on um.organization_id = u.organization_id and um.unit_id = u.id and um.offered "
                            + "join organization_modality om on om.organization_id = u.organization_id and om.modality_id = um.modality_id and om.active "
                            + "where u.organization_id = :org and u.id = :u and u.active and um.modality_id = :m").param("org", org).param("u", in.targetUnitId())
                            .param("m", in.targetModalityId()).query(Long.class).single() > 0;
                    if (!offered) throw new ApiValidationException("targetModalityId", "modalidade inativa ou não oferecida pela unidade");
                    requireEnabled(in.kind(), in.targetUnitId());
                    boolean has = jdbc.sql("select count(*) from enrollment_modality where organization_id = :org and student_id = :s and status <> 'ENDED' and modality_id = :m")
                            .param("org", org).param("s", studentId).param("m", in.targetModalityId()).query(Long.class).single() > 0;
                    if (has) throw new ApiValidationException("targetModalityId", "o aluno já tem esta modalidade ativa");
                    unitId = targetUnit = in.targetUnitId();
                    targetModality = in.targetModalityId();
                }
                default -> {
                    if (in.modalityRowId() == null) throw new ApiValidationException("modalityRowId", "obrigatório");
                    var row = jdbc.sql("select unit_id, modality_id, primary_class_id, plan_id from enrollment_modality "
                            + "where organization_id = :org and id = :id and student_id = :s and status = 'ACTIVE'").param("org", org).param("id", in.modalityRowId())
                            .param("s", studentId).query((rs, n) -> new UUID[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                                    rs.getObject(4, UUID.class)}).optional()
                            .orElseThrow(() -> new ApiValidationException("modalityRowId", "modalidade ativa do aluno não encontrada"));
                    unitId = row[0];
                    rowId = in.modalityRowId();
                    requireEnabled(in.kind(), unitId);
                    switch (in.kind()) {
                        case "CLASS_CHANGE" -> {
                            if (in.targetClassId() == null) throw new ApiValidationException("targetClassId", "obrigatório");
                            if (in.targetClassId().equals(row[2])) throw new ApiValidationException("targetClassId", "já é a turma atual");
                            requireSame(org, "training_class", in.targetClassId(), row[0], row[1], "targetClassId", "turma inativa ou de outra unidade ou modalidade");
                            if (outOfAge(org, "training_class", row[0], row[1], birth).contains(in.targetClassId())) throw new ApiValidationException("targetClassId", "idade do aluno fora da faixa etária da turma");
                            classId = in.targetClassId();
                            requireNoClosure(rowId);
                        }
                        case "PLAN_CHANGE" -> {
                            if (in.targetPlanId() == null) throw new ApiValidationException("targetPlanId", "obrigatório");
                            if (in.targetPlanId().equals(row[3])) throw new ApiValidationException("targetPlanId", "já é o plano atual");
                            requireSame(org, "plan", in.targetPlanId(), row[0], row[1], "targetPlanId", "plano inativo ou de outra unidade ou modalidade");
                            if (outOfAge(org, "plan", row[0], row[1], birth).contains(in.targetPlanId())) throw new ApiValidationException("targetPlanId", "idade do aluno fora da faixa etária do plano");
                            planId = in.targetPlanId();
                            requireNoClosure(rowId);
                        }
                        default -> {
                            closing = Reasons.validate(Context.END_MODALITY, in.reason(), in.reasonText());
                        }
                    }
                }
            }
            int inserted = jdbc.sql("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, target_class_id, target_plan_id, "
                    + "target_modality_id, target_unit_id, reason, reason_text, note, requested_by_account_id, ip) "
                    + "select cast(:id as uuid), cast(:org as uuid), cast(:s as uuid), cast(:unit as uuid), cast(:kind as text), cast(:row as uuid), cast(:class as uuid), cast(:plan as uuid), cast(:tm as uuid), cast(:tu as uuid), cast(:reason as text), cast(:rt as text), cast(:note as text), cast(:acc as uuid), cast(:ip as text) "
                    + "where not exists (select 1 from portal_request where status = 'OPEN' and kind = :kind and (enrollment_modality_id = :row "
                    + "or (kind = 'NEW_MODALITY' and student_id = :s and target_unit_id = :tu and target_modality_id = :tm))) on conflict do nothing")
                    .param("id", id).param("org", org).param("s", studentId).param("unit", unitId).param("kind", in.kind()).param("row", rowId, java.sql.Types.OTHER)
                    .param("class", classId, java.sql.Types.OTHER).param("plan", planId, java.sql.Types.OTHER).param("tm", targetModality, java.sql.Types.OTHER)
                    .param("tu", targetUnit, java.sql.Types.OTHER).param("reason", closing == null ? null : closing.code()).param("rt", closing == null ? null : closing.text()).param("note", note).param("acc", who.accountId()).param("ip", ip).update();
            if (inserted == 0) throw new ApiStatusException(ErrorCode.REQUEST_ALREADY_OPEN);
            Request saved = one(org, id);
            record(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "portal_request.created", saved, ip);
            return saved;
        });
        publish(who.organizationId(), created);
        return created;
    }

    /** RN-MAT-16a: troca de turma, nova modalidade e troca de plano desligadas na unidade: 409, sem gravar. O encerramento não tem chave. */
    private void requireEnabled(String kind, UUID unitId) {
        String column = switch (kind) {
            case "CLASS_CHANGE" -> "portal_class_change_enabled";
            case "NEW_MODALITY" -> "portal_new_modality_enabled";
            case "PLAN_CHANGE" -> "portal_plan_change_enabled";
            default -> null;
        };
        if (column == null) return;
        // Sem linha de configuração vale o padrão da coluna (ligado), como nas unidades criadas antes da V77.
        boolean on = jdbc.sql("select coalesce((select " + column + " from unit_settings where unit_id = :u), true)").param("u", unitId)
                .query(Boolean.class).single();
        if (!on) throw new ApiStatusException(ErrorCode.PORTAL_REQUEST_DISABLED);
    }

    // ---- gestão ----

    /** Lista da gestão: por padrão os abertos; do mais antigo ao mais novo; Administrador só vê as unidades do seu alcance (RN-ALU-07). */
    public RequestList list(AccountPrincipal who, String status, List<String> kinds, List<UUID> unitIds, String from, String to, PageRequest page) {
        students.requireAccess(who);
        List<String> kind = MultiFilter.of("kind", kinds);
        List<UUID> wantedUnits = MultiFilter.of("unitId", unitIds);
        LocalDate[] period = MultiFilter.period(from, to);
        if (status != null && !status.equals("ALL") && !STATUSES.contains(status)) throw new ApiValidationException("status", "inválido");
        if (kind != null && !KINDS.containsAll(kind)) throw new ApiValidationException("kind", "inválido");
        Set<UUID> reach = reach(who);
        // R3: unidade fora do alcance do Administrador some do resultado, sem erro.
        List<UUID> unitId = reach == null ? wantedUnits : MultiFilter.within(wantedUnits, reach);
        if (reach != null && (reach.isEmpty() || unitId != null && unitId.isEmpty())) return new RequestList(List.of(), page.page(), page.size(), 0, new Counts(0, 0, 0, 0, 0));
        return transactions.execute(() -> {
            StringBuilder where = new StringBuilder("where r.organization_id = :org");
            Map<String, Object> params = new HashMap<>();
            params.put("org", who.organizationId());
            if (!"ALL".equals(status)) {
                where.append(" and r.status = :status");
                params.put("status", status == null ? "OPEN" : status);
            }
            if (kind != null) {
                where.append(" and r.kind in (:kind)");
                params.put("kind", kind);
            }
            if (unitId != null) {
                where.append(" and r.unit_id in (:unit)");
                params.put("unit", unitId);
            }
            if (reach != null) {
                where.append(" and r.unit_id in (:reach)");
                params.put("reach", reach);
            }
            // D9: o período do pedido é a criação, no fuso da unidade.
            if (period[0] != null) {
                where.append(" and (r.created_at at time zone (select u.timezone from unit u where u.id = r.unit_id))::date >= :from");
                params.put("from", period[0]);
            }
            if (period[1] != null) {
                where.append(" and (r.created_at at time zone (select u.timezone from unit u where u.id = r.unit_id))::date <= :to");
                params.put("to", period[1]);
            }
            long total = jdbc.sql("select count(*) from portal_request r " + where).params(params).query(Long.class).single();
            List<Request> items = jdbc.sql(SELECT + where + " order by r.created_at" + (status == null || "OPEN".equals(status) ? "" : " desc") + ", r.id limit :limit offset :offset").params(params)
                    .param("limit", page.size()).param("offset", page.offset()).query((rs, n) -> map(rs)).list();
            return new RequestList(items, page.page(), page.size(), total, counts(who, unitId, reach));
        });
    }

    /** Dentro da transação: só abertos, com o alcance e a unidade da lista, sem {@code kind} nem {@code status}. */
    private Counts counts(AccountPrincipal who, List<UUID> unitId, Set<UUID> reach) {
        StringBuilder where = new StringBuilder("where organization_id = :org and status = 'OPEN'");
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        if (unitId != null) {
            where.append(" and unit_id in (:unit)");
            params.put("unit", unitId);
        }
        if (reach != null) {
            where.append(" and unit_id in (:reach)");
            params.put("reach", reach);
        }
        Map<String, Long> byKind = new HashMap<>();
        jdbc.sql("select kind, count(*) from portal_request " + where + " group by kind").params(params).query((rs, n) -> byKind.put(rs.getString(1), rs.getLong(2))).list();
        long c = byKind.getOrDefault("CLASS_CHANGE", 0L), m = byKind.getOrDefault("NEW_MODALITY", 0L), p = byKind.getOrDefault("PLAN_CHANGE", 0L),
                z = byKind.getOrDefault("CLOSURE", 0L);
        return new Counts(c + m + p + z, c, m, p, z);
    }

    public Request get(AccountPrincipal who, UUID id) {
        students.requireAccess(who);
        return transactions.execute(() -> visible(who, id));
    }

    /** Recusar exige o motivo da lista (RNF-47, D4); no encerramento a modalidade volta a Ativa. Aprovar não tem rota: o pedido é aprovado ao aplicar a mudança ({@link #approveApplied}). */
    public Request refuse(AccountPrincipal who, UUID id, String reason, String reasonText, String ip) {
        return decide(who, id, "REFUSED", Reasons.validate(Context.REFUSE_REQUEST, reason, reasonText), ip);
    }

    public record BatchRefused(int refused) {}

    /** RF-MAT-04 em lote (issue 799): o mesmo motivo para todos, tudo ou nada; os e-mails saem depois do commit. */
    public BatchRefused refuseBatch(AccountPrincipal who, List<UUID> requestIds, String reason, String reasonText, String ip) {
        students.requireAccess(who);
        Clean why = Reasons.validate(Context.REFUSE_REQUEST, reason, reasonText);
        List<UUID> ids = BatchIds.require("requestIds", requestIds);
        List<Saved> saved = transactions.execute(() -> {
            // Travas na ordem do id: dois lotes que se cruzam não se esperam em círculo.
            jdbc.sql("select id from portal_request where organization_id = :org and id in (:ids) order by id for update")
                    .param("org", who.organizationId()).param("ids", ids).query(UUID.class).list();
            List<Saved> done = new ArrayList<>();
            for (int n = 0; n < ids.size(); n++) {
                try {
                    done.add(apply(who, ids.get(n), "REFUSED", why, ip));
                } catch (ApiStatusException e) {
                    if (e.code != ErrorCode.REQUEST_NOT_OPEN) throw e;
                    throw new ApiStatusException(e.code, List.of(new ApiError.Field("requestIds[" + n + "]", one(who.organizationId(), ids.get(n)).studentName() + ": o pedido já foi decidido")));
                }
            }
            return done;
        });
        saved.forEach(s -> mail(who.organizationId(), s));
        return new BatchRefused(saved.size());
    }

    private Request decide(AccountPrincipal who, UUID id, String status, Clean why, String ip) {
        students.requireAccess(who);
        Saved saved = transactions.execute(() -> apply(who, id, status, why, ip));
        mail(who.organizationId(), saved);
        return saved.request();
    }

    /** Dentro da transação da organização. */
    private Saved apply(AccountPrincipal who, UUID id, String status, Clean why, String ip) {
            visible(who, id);
            jdbc.sql("select 1 from portal_request where organization_id = :org and id = :id for update").param("org", who.organizationId()).param("id", id)
                    .query(Integer.class).single();
            if (!"OPEN".equals(jdbc.sql("select status from portal_request where organization_id = :org and id = :id").param("org", who.organizationId()).param("id", id)
                    .query(String.class).single())) {
                throw new ApiStatusException(ErrorCode.REQUEST_NOT_OPEN);
            }
            jdbc.sql("update portal_request set status = :status, response = :response, response_code = :code, decided_at = :now, decided_by_account_id = :acc where organization_id = :org and id = :id")
                    .param("status", status).param("response", why.text()).param("code", why.code()).param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
                    .param("acc", who.accountId()).param("org", who.organizationId()).param("id", id).update();
            Request after = one(who.organizationId(), id);
            record(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "portal_request.refused", after, why, ip);
            Saved saved = new Saved(after, requesterEmail(who.organizationId(), id));
            noticeOf(who.organizationId(), saved);
            return saved;
    }

    /**
     * RN-MAT-16: dentro da transação da troca ou da matrícula, confere o pedido aberto, grava {@code APPROVED}, audita e devolve o que o e-mail precisa (enviar depois do
     * commit). Pedido de outra organização ou fora do alcance: 404; já decidido: 409; aluno, tipo, modalidade ou unidade que não batem: 422 em {@code portalRequestId}.
     *
     * @param rowId modalidade trocada (troca de turma e de plano), ou {@code null} na matrícula
     * @param concluded pares unidade e modalidade matriculados (nova modalidade), ou {@code null}
     */
    Saved approveApplied(AccountPrincipal who, UUID id, UUID studentId, String kind, UUID rowId, List<UUID[]> concluded, String ip) {
        visible(who, id);
        UUID org = who.organizationId();
        jdbc.sql("select 1 from portal_request where organization_id = :org and id = :id for update").param("org", org).param("id", id).query(Integer.class).single();
        Request r = one(org, id);
        if (!"OPEN".equals(r.status())) throw new ApiStatusException(ErrorCode.REQUEST_NOT_OPEN);
        boolean same = studentId.equals(r.studentId()) && kind.equals(r.kind());
        if (same && rowId != null) same = rowId.equals(r.modalityRowId());
        if (same && concluded != null) same = concluded.stream().anyMatch(c -> c[0].equals(r.targetUnitId()) && c[1].equals(r.targetModalityId()));
        if (!same) throw new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field("portalRequestId", "pedido de outro aluno, tipo ou modalidade")));
        jdbc.sql("update portal_request set status = 'APPROVED', decided_at = :now, decided_by_account_id = :acc where organization_id = :org and id = :id")
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("acc", who.accountId()).param("org", org).param("id", id).update();
        Request after = one(org, id);
        record(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "portal_request.approved", after, ip);
        Saved saved = new Saved(after, requesterEmail(org, id));
        noticeOf(org, saved);
        return saved;
    }

    // ---- compartilhado com a tarefa agendada ----

    /** Mensagem ao aluno com o desfecho do pedido, sem desfazer nada se falhar. Chamar depois do commit. */
    void mail(UUID org, Saved saved) {
        Request r = saved.request();
        if (saved.requesterEmail() == null) return;
        try {
            String prefix = "mail.portal-request." + r.status();
            String body = messages.getMessage(prefix + ".body", new Object[] {messages.getMessage("portal-request.kind." + r.kind(), null, PT_BR)}, PT_BR);
            body += said(r);
            email.sendText(org, saved.requesterEmail(), EmailTemplate.PORTAL_REQUEST, messages.getMessage(prefix + ".subject", null, PT_BR), body);
        } catch (RuntimeException e) {
            LOG.warn("portal request e-mail not sent status={} cause={}", r.status(), e.getClass().getSimpleName());
        }
    }

    /** A mensagem da academia ao pedido, como parágrafo do e-mail e do aviso; vazio sem resposta. */
    private String said(Request r) {
        String said = r.responseCode() == null ? r.response() : new Clean(r.responseCode(), r.response()).display();
        return said == null ? "" : "\n\n" + messages.getMessage("mail.portal-request.response", new Object[] {said}, PT_BR);
    }

    /**
     * RF-POR-06 (#1288): o desfecho do pedido no portal, a quem o fez, na transação da decisão. O fechamento em silêncio ({@link #closeOpen} e a
     * anonimização) não passa por aqui.
     */
    void noticeOf(UUID org, Saved saved) {
        Request r = saved.request();
        var type = PortalNoticeType.valueOf("REQUEST_" + r.status());
        var text = portalNotices.text(type, "CLOSED".equals(r.status()) ? r.modality() : messages.getMessage("portal-request.kind." + r.kind(), null, PT_BR));
        record Origin(UUID account, UUID modality) {}
        Origin origin = jdbc.sql("select p.requested_by_account_id, coalesce(em.modality_id, p.target_modality_id) from portal_request p left join enrollment_modality em "
                + "on em.organization_id = p.organization_id and em.id = p.enrollment_modality_id where p.organization_id = :org and p.id = :id").param("org", org)
                .param("id", r.id()).query((rs, n) -> new Origin(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).single();
        portalNotices.toAccount(org, origin.account(), List.of(r.studentId()), type, new PortalNotices.Text(text.title(), text.body() + said(r)),
                PortalNotices.About.at(r.unitId(), origin.modality()));
    }

    /** Dentro da transação da organização: auditoria sem o texto livre (ação, aluno, tipo e situação). */
    void record(AuditActor actor, String action, Request r, String ip) {
        record(actor, action, r, null, ip);
    }

    void record(AuditActor actor, String action, Request r, Clean why, String ip) {
        var after = new LinkedHashMap<String, Object>();
        after.put("studentId", r.studentId());
        after.put("kind", r.kind());
        after.put("status", r.status());
        audit.record(AuditEntry.coded(actor, action, "portal_request", r.id().toString(), r.unitId(), Map.of(), after, why, ip));
    }

    /** Dentro da transação: o pedido de encerramento aberto da modalidade, ou {@code null}. Trava todos os abertos dela na ordem do id, como a recusa em lote. */
    UUID openClosure(UUID org, UUID rowId) {
        return jdbc.sql("select id, kind from portal_request where organization_id = :org and enrollment_modality_id = :row and status = 'OPEN' order by id for update")
                .param("org", org).param("row", rowId).query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getString(2))).list().stream()
                .filter(r -> "CLOSURE".equals(r.getValue())).map(Map.Entry::getKey).findFirst().orElse(null);
    }

    /** Dentro da transação: fecha os pedidos ainda abertos da modalidade encerrada (RN-MAT-17), sem e-mail próprio. */
    void closeOpen(UUID org, UUID rowId, AuditActor actor, String ip) {
        closeOpen(org, "enrollment_modality_id", rowId, actor, ip);
    }

    /** Dentro da transação, com o aluno travado: fecha todos os pedidos abertos do aluno anonimizado, também os de modalidade nova (RN-LGP-05), sem e-mail. */
    void closeOpenOfStudent(UUID org, UUID studentId, AuditActor actor, String ip) {
        closeOpen(org, "student_id", studentId, actor, ip);
    }

    /** {@code column} é fixa no código. Trava na ordem do id, como a recusa em lote. */
    private void closeOpen(UUID org, String column, UUID value, AuditActor actor, String ip) {
        jdbc.sql("select id from portal_request where organization_id = :org and " + column + " = :value and status = 'OPEN' order by id for update")
                .param("org", org).param("value", value).query(UUID.class).list()
                .forEach(id -> finish(org, id, "CLOSED", actor, "portal_request.closed", ip));
    }

    /** Dentro da transação: fecha o pedido aberto com a situação dada (CLOSED ou EXPIRED), grava a auditoria e devolve o que o e-mail precisa. */
    Saved finish(UUID org, UUID id, String status, AuditActor actor, String action, String ip) {
        jdbc.sql("update portal_request set status = :status, decided_at = :now, decided_by_account_id = :acc where organization_id = :org and id = :id and status = 'OPEN'")
                .param("status", status).param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("acc", actor.accountId()).param("org", org)
                .param("id", id).update();
        Saved saved = saved(org, id);
        record(actor, action, saved.request(), ip);
        return saved;
    }

    Saved saved(UUID org, UUID id) {
        return new Saved(one(org, id), requesterEmail(org, id));
    }

    // ---- internos ----

    private void publish(UUID org, Request r) {
        Map<String, Object> params = Map.of("kind", r.kind());
        notifications.publish(org, r.unitId(), NotificationType.PORTAL_REQUEST, "portal_request", r.id(), params);
        if ("CLOSURE".equals(r.kind())) notifications.publish(org, r.unitId(), NotificationType.CLOSURE_REQUEST, "portal_request", r.id(), params);
    }

    private PortalTerms.Linked linked(AccountPrincipal who, UUID studentId) {
        return terms.candidates(who, studentId, false).stream().findFirst().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private void requireSame(UUID org, String table, UUID id, UUID unit, UUID modality, String field, String message) {
        var c = jdbc.sql("select unit_id, modality_id, status from " + table + " where organization_id = :org and id = :id").param("org", org).param("id", id)
                .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3)}).optional()
                .orElseThrow(() -> new ApiValidationException(field, message));
        if (!unit.equals(c[0]) || !modality.equals(c[1]) || !"ACTIVE".equals(c[2])) throw new ApiValidationException(field, message);
    }

    /** RN-MAT-16: turmas ou planos da unidade e modalidade com faixa etária em que a idade de hoje, no fuso da unidade, não cabe (mesma regra da matrícula, RN-MAT-23). */
    private Set<UUID> outOfAge(UUID org, String table, UUID unit, UUID modality, LocalDate birth) {
        Set<UUID> out = new java.util.HashSet<>();
        jdbc.sql("select x.id, u.timezone, a.id, a.name, a.min_age, a.max_age from " + table + " x join unit u on u.organization_id = x.organization_id and u.id = x.unit_id "
                + "join age_range a on a.organization_id = x.organization_id and a.id = x.age_range_id "
                + "where x.organization_id = :org and x.unit_id = :u and x.modality_id = :m").param("org", org).param("u", unit).param("m", modality)
                .query(rs -> {
                    int age = Period.between(birth, LocalDate.ofInstant(clock.instant(), ZoneId.of(rs.getString(2)))).getYears();
                    if (ClassWarnings.outOfRange(age, new AgeRangeRef(rs.getObject(3, UUID.class), rs.getString(4), rs.getInt(5), (Integer) rs.getObject(6)))) {
                        out.add(rs.getObject(1, UUID.class));
                    }
                });
        return out;
    }

    /** RN-MAT-18 (D3): com encerramento aberto a modalidade não aceita troca de turma nem de plano. */
    private void requireNoClosure(UUID rowId) {
        boolean open = jdbc.sql("select count(*) from portal_request where enrollment_modality_id = :row and kind = 'CLOSURE' and status = 'OPEN'").param("row", rowId)
                .query(Long.class).single() > 0;
        if (open) throw new ApiStatusException(ErrorCode.REQUEST_ALREADY_OPEN);
    }

    /** Alcance de unidade da gestão: {@code null} para quem vê todas (Coordenador), senão as do Administrador. */
    private static Set<UUID> reach(AccountPrincipal who) {
        return who.role() == Role.ADMINISTRATOR ? (who.units() == null ? Set.of() : who.units()) : null;
    }

    private Request visible(AccountPrincipal who, UUID id) {
        Set<UUID> reach = reach(who);
        Request r = jdbc.sql(SELECT + "where r.organization_id = :org and r.id = :id").param("org", who.organizationId()).param("id", id)
                .query((rs, n) -> map(rs)).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (reach != null && !reach.contains(r.unitId())) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        return r;
    }

    private Request one(UUID org, UUID id) {
        return jdbc.sql(SELECT + "where r.organization_id = :org and r.id = :id").param("org", org).param("id", id).query((rs, n) -> map(rs)).single();
    }

    /** Nulo se o login de quem pediu foi apagado (RN-LGP-05). */
    private String requesterEmail(UUID org, UUID id) {
        return jdbc.sql("select a.email from portal_request r join account a on a.id = r.requested_by_account_id and a.status <> 'DEACTIVATED' where r.organization_id = :org and r.id = :id")
                .param("org", org).param("id", id).query(String.class).optional().orElse(null);
    }

    private static Request map(java.sql.ResultSet rs) throws java.sql.SQLException {
        OffsetDateTime decided = rs.getObject(23, OffsetDateTime.class);
        return new Request(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, UUID.class), rs.getString(5), rs.getObject(6, UUID.class),
                rs.getString(7), rs.getObject(8, UUID.class), rs.getString(9), rs.getObject(10, UUID.class), rs.getString(11), rs.getObject(12, UUID.class),
                rs.getString(13), rs.getObject(14, UUID.class), rs.getObject(15, UUID.class), rs.getString(16), rs.getString(17), rs.getString(18), rs.getString(19), rs.getString(20), rs.getString(21),
                rs.getObject(22, OffsetDateTime.class).toInstant(), decided == null ? null : decided.toInstant(),
                rs.getObject(24, LocalDate.class), rs.getString(25), rs.getString(26));
    }
}
