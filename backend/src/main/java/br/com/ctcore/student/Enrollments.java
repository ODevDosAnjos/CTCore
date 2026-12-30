package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.benefit.BenefitWrite;
import br.com.ctcore.billing.ChargeActions;
import br.com.ctcore.billing.ChargeLocks;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.deactivation.RetentionAccessJob;
import br.com.ctcore.deactivation.SituationNotice;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.reason.Reasons.Context;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.trainingclass.TrainingClasses.AgeRangeRef;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-MAT-01, 02, 03, 04 e 19: a matrícula do aluno (uma por organização) e as suas modalidades. Cada pedido roda numa transação só, com o
 * aluno travado, e valida tudo antes de gravar. A situação do aluno é calculada das modalidades, não gravada (D7).
 */
@Service
public class Enrollments {
    static final int MAX_ACTIVE = 10;

    public record ModalityInput(UUID unitId, UUID modalityId, UUID primaryClassId, List<UUID> otherClassIds, UUID planId,
            List<AgeConfirmation> ageConfirmations) {}

    public record AddInput(List<ModalityInput> modalities) {}

    public record Named(UUID id, String name) {}

    public record ModalityView(UUID id, Named unit, Named modality, Named primaryClass, List<Named> otherClasses, Named plan, Named nextPlan,
            int dueDay, String status, OffsetDateTime startedAt, OffsetDateTime endedAt, boolean canEdit, OffsetDateTime closureRequestedAt, LocalDate blocksOn,
            OffsetDateTime blockedAt, LocalDate reactivableOn) {}

    /** {@code status}: NONE (sem matrícula), ACTIVE, INACTIVE (nenhuma ativa e alguma bloqueada) ou FORMER (ex-aluno). */
    public record Enrollment(UUID id, String status, OffsetDateTime enrolledAt, OffsetDateTime reopenedAt, List<ModalityView> modalities) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final Permissions permissions;
    private final AuditService audit;
    private final BenefitWrite benefitWrite;
    private final ChargeActions chargeActions;
    private final Charges charges;
    private final PortalRequests requests;
    private final SituationNotice notice;
    private final RetentionAccessJob retention;
    private final Clock clock;

    public Enrollments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, Permissions permissions, AuditService audit,
            BenefitWrite benefitWrite, ChargeActions chargeActions, Charges charges, PortalRequests requests, SituationNotice notice,
            RetentionAccessJob retention, Clock clock) {
        this.notice = notice;
        this.retention = retention;
        this.requests = requests;
        this.chargeActions = chargeActions;
        this.charges = charges;
        this.benefitWrite = benefitWrite;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.permissions = permissions;
        this.audit = audit;
        this.clock = clock;
    }

    private static ApiStatusException rule(String field, String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field(field, message)));
    }

    private static ApiStatusException missing() {
        return new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    /** R3: grava as modalidades pedidas (cria a matrícula, acrescenta ou reabre), tudo ou nada. */
    public Enrollment add(AccountPrincipal who, UUID studentId, AddInput in, String ip) {
        students.requireAccess(who);
        checkInputs(in == null ? null : in.modalities());
        return transactions.execute(() -> {
            addLocked(who, studentId, in.modalities(), ip);
            return read(who, studentId);
        });
    }

    /** Formato do pedido: campos obrigatórios (400). O dia de vencimento é o da unidade (RN-COB-01): a matrícula não o envia. */
    static void checkInputs(List<ModalityInput> inputs) {
        if (inputs == null || inputs.isEmpty()) throw new ApiValidationException("modalities", "obrigatório");
        for (ModalityInput m : inputs) {
            if (m == null) throw new ApiValidationException("modalities", "obrigatório");
            if (m.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
            if (m.modalityId() == null) throw new ApiValidationException("modalityId", "obrigatório");
            if (m.primaryClassId() == null) throw new ApiValidationException("primaryClassId", "obrigatório");
            if (m.planId() == null) throw new ApiValidationException("planId", "obrigatório");
        }
    }

    /** O que {@link #addLocked} gravou: as linhas de modalidade na ordem do pedido e se a matrícula é nova ou reaberta. */
    record Added(UUID enrollmentId, boolean created, boolean reopened, List<UUID> rowIds) {}

    /**
     * RN-ALU-06: na matrícula o alcance é o das unidades do pedido, não o do aluno. Vem antes de qualquer resposta que dependa do aluno, para ninguém
     * descobrir nada dele citando a unidade de outro. Unidade de outra organização não existe para quem chama (404).
     */
    void requireUnits(AccountPrincipal who, List<ModalityInput> inputs) {
        for (ModalityInput m : inputs) {
            jdbc.sql("select id from unit where organization_id = :org and id = :id").param("org", who.organizationId()).param("id", m.unitId()).query(UUID.class)
                    .optional().orElseThrow(Enrollments::missing);
            if (permissions.grant(who, Permission.STUDENT_MANAGE, m.unitId()) == Access.NONE) {
                throw new org.springframework.security.access.AccessDeniedException("Permission denied");
            }
        }
    }

    /**
     * Dentro de uma transação da organização: trava o aluno (o limite de 10 e a matrícula única valem sob concorrência) e grava as modalidades. O alcance é
     * conferido antes, pelas unidades do pedido.
     */
    Added addLocked(AccountPrincipal who, UUID studentId, List<ModalityInput> inputs, String ip) {
        requireUnits(who, inputs);
        jdbc.sql("select id from student where organization_id = :org and id = :id for update").param("org", who.organizationId()).param("id", studentId)
                .query(UUID.class).optional().orElseThrow(Enrollments::missing);
        students.requireNotAnonymized(who.organizationId(), studentId);
        return doAdd(who, studentId, inputs, ip);
    }

    private Added doAdd(AccountPrincipal who, UUID studentId, List<ModalityInput> inputs, String ip) {
        UUID org = who.organizationId();
        var existing = jdbc.sql("select id from enrollment where organization_id = :org and student_id = :s").param("org", org)
                .param("s", studentId).query((rs, n) -> rs.getObject(1, UUID.class)).optional();
        // Bloqueada continua sendo matrícula em aberto (RN-INA-04): conta para a repetição, o limite e a reabertura.
        List<UUID> active = existing.isEmpty() ? List.of() : jdbc.sql("select modality_id from enrollment_modality "
                + "where organization_id = :org and student_id = :s and status <> 'ENDED'").param("org", org).param("s", studentId)
                .query(UUID.class).list();
        Set<UUID> activeKinds = new HashSet<>(active);
        for (ModalityInput m : inputs) {
            if (!activeKinds.add(m.modalityId())) {
                throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("modalityId", "o aluno já tem esta modalidade ativa")));
            }
        }
        if (active.size() + inputs.size() > MAX_ACTIVE) throw rule("modalities", "no máximo " + MAX_ACTIVE + " modalidades ativas");

        List<Resolved> resolved = new ArrayList<>();
        LocalDate birth = birthDate(org, studentId);
        for (ModalityInput m : inputs) resolved.add(validate(org, m, birth));
        // RN-MAT-23: depois das outras regras de todas as modalidades, e antes de gravar.
        List<ApiError.Field> pending = new ArrayList<>();
        List<List<Map<String, Object>>> ages = resolved.stream().map(r -> confirmed(r.outOfAge, r.input.ageConfirmations(), pending)).toList();
        requireConfirmed(pending);

        OffsetDateTime now = OffsetDateTime.now(clock);
        boolean reopened = false;
        UUID enrollmentId;
        if (existing.isEmpty()) {
            enrollmentId = UUID.randomUUID();
            jdbc.sql("insert into enrollment (id, organization_id, student_id, enrolled_at) values (:id, :org, :s, :now)").param("id", enrollmentId)
                    .param("org", org).param("s", studentId).param("now", now).update();
        } else {
            enrollmentId = existing.get();
            if (active.isEmpty()) {
                reopened = true; // RN-MAT-19: a mesma matrícula volta; o selo Novo passa a contar de reopened_at (D8)
                jdbc.sql("update enrollment set reopened_at = :now where organization_id = :org and id = :id").param("now", now).param("org", org)
                        .param("id", enrollmentId).update();
            }
        }
        UUID registered = resolved.get(0).input.unitId();
        if (existing.isEmpty() || reopened) {
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("enrollmentId", enrollmentId.toString());
            audit.record(new AuditEntry(actor(who), existing.isEmpty() ? "student.enrolled" : "student.enrollment_reopened", "student", studentId.toString(),
                    registered, null, after, null, ip));
        }
        List<UUID> rowIds = new ArrayList<>();
        for (int i = 0; i < resolved.size(); i++) {
            Resolved r = resolved.get(i);
            ModalityInput m = r.input;
            UUID rowId = UUID.randomUUID();
            rowIds.add(rowId);
            jdbc.sql("insert into enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, "
                    + "status, started_at) values (:id, :org, :e, :s, :unit, :mod, :class, :plan, 'ACTIVE', :now)").param("id", rowId)
                    .param("org", org).param("e", enrollmentId).param("s", studentId).param("unit", m.unitId()).param("mod", m.modalityId())
                    .param("class", m.primaryClassId()).param("plan", m.planId()).param("now", now).update();
            for (UUID other : r.others) {
                jdbc.sql("insert into enrollment_modality_class (organization_id, modality_row_id, class_id) values (:org, :row, :class)").param("org", org)
                        .param("row", rowId).param("class", other).update();
            }
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("modalityRowId", rowId.toString());
            after.put("unitId", m.unitId().toString());
            after.put("modalityId", m.modalityId().toString());
            after.put("primaryClassId", m.primaryClassId().toString());
            after.put("planId", m.planId().toString());
            if (!ages.get(i).isEmpty()) after.put("ageRangeConfirmed", ages.get(i));
            audit.record(new AuditEntry(actor(who), "student.modality_added", "student", studentId.toString(), m.unitId(), null, after, null, ip));
        }
        retention.restore(org, actor(who), studentId);
        return new Added(enrollmentId, existing.isEmpty(), reopened, rowIds);
    }

    private record Resolved(ModalityInput input, Set<UUID> others, List<OutOfAge> outOfAge) {}

    /** Turma fora da faixa etária e o campo do pedido que a aponta. */
    private record OutOfAge(String field, AgeConfirmation seen) {}

    /** RN-MAT-23: aceita só o aviso confirmado; devolve o que vai para a auditoria e junta os que faltam em {@code pending}. */
    private static List<Map<String, Object>> confirmed(List<OutOfAge> found, List<AgeConfirmation> sent, List<ApiError.Field> pending) {
        List<Map<String, Object>> used = new ArrayList<>();
        for (OutOfAge o : found) {
            if (sent != null && sent.contains(o.seen())) used.add(o.seen().audit());
            else pending.add(new ApiError.Field(o.field(), o.seen().message()));
        }
        return used;
    }

    private static void requireConfirmed(List<ApiError.Field> pending) {
        if (!pending.isEmpty()) throw new ApiStatusException(ErrorCode.AGE_RANGE_NOT_CONFIRMED, pending);
    }

    /** R3 e R4 para uma modalidade. */
    private Resolved validate(UUID org, ModalityInput m, LocalDate birth) {
        boolean unitActive = jdbc.sql("select active from unit u where u.organization_id = :org and u.id = :id")
                .param("org", org).param("id", m.unitId()).query(Boolean.class).optional().orElseThrow(Enrollments::missing);
        if (!unitActive) throw rule("unitId", "unidade desativada");
        boolean offered = jdbc.sql("select count(*) from organization_modality om join unit_modality um on um.organization_id = om.organization_id "
                + "and um.modality_id = om.modality_id where om.organization_id = :org and om.modality_id = :mod and om.active and um.unit_id = :unit and um.offered")
                .param("org", org).param("mod", m.modalityId()).param("unit", m.unitId()).query(Long.class).single() > 0;
        if (!offered) throw rule("modalityId", "modalidade inativa ou não oferecida pela unidade");
        List<OutOfAge> outOfAge = new ArrayList<>();
        Set<UUID> others = validateClasses(org, m, birth, outOfAge);
        validatePlan(org, m.unitId(), m.modalityId(), m.planId());
        return new Resolved(m, others, outOfAge);
    }

    /**
     * R3: turma principal e outros horários ativos da unidade e da modalidade, diferentes entre si; devolve os outros horários sem repetição e junta em
     * {@code outOfAge} as turmas fora da faixa etária (RN-MAT-23). Ponto único da conclusão, da adição, da troca de turma e da transferência.
     */
    private Set<UUID> validateClasses(UUID org, ModalityInput m, LocalDate birth, List<OutOfAge> outOfAge) {
        requireClass(org, m.primaryClassId(), m, "primaryClassId");
        ageWarning(org, m.unitId(), m.primaryClassId(), birth).ifPresent(a -> outOfAge.add(new OutOfAge("primaryClassId", a)));
        Set<UUID> others = new LinkedHashSet<>(m.otherClassIds() == null ? List.of() : m.otherClassIds());
        for (UUID other : others) {
            if (other == null) throw new ApiValidationException("otherClassIds", "inválido");
            if (other.equals(m.primaryClassId())) throw rule("otherClassIds", "igual à turma principal");
            requireClass(org, other, m, "otherClassIds");
            ageWarning(org, m.unitId(), other, birth).ifPresent(a -> outOfAge.add(new OutOfAge("otherClassIds", a)));
        }
        return others;
    }

    private LocalDate birthDate(UUID org, UUID studentId) {
        return jdbc.sql("select birth_date from student where organization_id = :org and id = :id").param("org", org).param("id", studentId)
                .query(LocalDate.class).optional().orElseThrow(Enrollments::missing);
    }

    /** RN-MAT-23 para a prévia, que não grava: as turmas pedidas fora da faixa etária, confirmadas ou não. */
    List<AgeConfirmation> ageWarnings(UUID org, LocalDate birth, List<ModalityInput> inputs) {
        return inputs.stream().flatMap(m -> Stream.concat(Stream.of(m.primaryClassId()),
                        m.otherClassIds() == null ? Stream.<UUID>empty() : m.otherClassIds().stream())
                .filter(Objects::nonNull).flatMap(id -> ageWarning(org, m.unitId(), id, birth).stream())).distinct().toList();
    }

    /**
     * RN-MAT-23: a idade do dia, no fuso da unidade da turma, quando fora da faixa etária dela (sem teto quando a máxima é nula). Turma sem faixa, que
     * não existe ou que não é da unidade não avisa.
     */
    Optional<AgeConfirmation> ageWarning(UUID org, UUID unitId, UUID classId, LocalDate birth) {
        return jdbc.sql("select u.timezone, a.id, a.name, a.min_age, a.max_age from training_class c join unit u on u.organization_id = c.organization_id "
                + "and u.id = c.unit_id join age_range a on a.organization_id = c.organization_id and a.id = c.age_range_id "
                + "where c.organization_id = :org and c.id = :id and c.unit_id = :unit").param("org", org).param("id", classId).param("unit", unitId)
                .query((rs, n) -> {
                    int age = Period.between(birth, LocalDate.ofInstant(clock.instant(), ZoneId.of(rs.getString(1)))).getYears();
                    AgeRangeRef range = new AgeRangeRef(rs.getObject(2, UUID.class), rs.getString(3), rs.getInt(4), (Integer) rs.getObject(5));
                    return ClassWarnings.outOfRange(age, range) ? new AgeConfirmation(classId, age, range.minAge(), range.maxAge()) : null;
                }).list().stream().filter(Objects::nonNull).findFirst();
    }

    private void validatePlan(UUID org, UUID unitId, UUID modalityId, UUID planId) {
        var plan = jdbc.sql("select unit_id, modality_id, status from plan where organization_id = :org and id = :id").param("org", org)
                .param("id", planId).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3)})
                .optional().orElseThrow(Enrollments::missing);
        if (!unitId.equals(plan[0]) || !modalityId.equals(plan[1]) || !"ACTIVE".equals(plan[2])) {
            throw rule("planId", "plano inativo ou de outra unidade ou modalidade");
        }
    }

    private void requireClass(UUID org, UUID classId, ModalityInput m, String field) {
        var c = jdbc.sql("select unit_id, modality_id, status from training_class where organization_id = :org and id = :id").param("org", org)
                .param("id", classId).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3)})
                .optional().orElseThrow(Enrollments::missing);
        if (!m.unitId().equals(c[0]) || !m.modalityId().equals(c[1]) || !"ACTIVE".equals(c[2])) {
            throw rule(field, "turma inativa ou de outra unidade ou modalidade");
        }
    }

    public record ClassInput(UUID primaryClassId, List<UUID> otherClassIds, String reason, String reasonText, UUID portalRequestId,
            List<AgeConfirmation> ageConfirmations) {}

    /** RN-MAT-23 no lote: a turma é uma só, então cada confirmação aponta o aluno. */
    public record StudentAgeConfirmation(UUID studentId, Integer studentAge, Integer minAge, Integer maxAge) {}

    public record ClassBatchInput(List<UUID> studentIds, UUID classId, String reason, String reasonText, List<StudentAgeConfirmation> ageConfirmations) {}

    public record ClassBatchResult(int changed, int unchanged) {}

    public record PlanInput(UUID planId, String reason, String reasonText, UUID portalRequestId) {}

    public record TransferInput(UUID unitId, UUID primaryClassId, List<UUID> otherClassIds, UUID planId, String reason, String reasonText,
            List<AgeConfirmation> ageConfirmations) {}


    private record Row(UUID unitId, UUID modalityId, UUID primaryClassId, UUID planId, UUID nextPlanId) {}

    /** Trava o aluno, confere o alcance e devolve a modalidade ativa dele que o chamador pode alterar (RN-ALU-07: só as da sua unidade). */
    private Row lockRow(AccountPrincipal who, UUID studentId, UUID rowId) {
        return lockRow(who, studentId, rowId, "status = 'ACTIVE'");
    }

    /** RN-INA-04: a bloqueada também se encerra; {@code situation} diz quais situações servem. */
    private Row lockRow(AccountPrincipal who, UUID studentId, UUID rowId, String situation) {
        students.requireAccess(who);
        UUID org = who.organizationId();
        jdbc.sql("select id from student where organization_id = :org and id = :id for update").param("org", org).param("id", studentId)
                .query(UUID.class).optional().orElseThrow(Enrollments::missing);
        students.detail(who, studentId);
        students.requireNotAnonymized(org, studentId);
        Row row = jdbc.sql("select unit_id, modality_id, primary_class_id, plan_id, next_plan_id from enrollment_modality "
                + "where organization_id = :org and id = :id and student_id = :s and " + situation).param("org", org).param("id", rowId).param("s", studentId)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                        rs.getObject(4, UUID.class), rs.getObject(5, UUID.class)))
                .optional().orElseThrow(Enrollments::missing);
        requireManage(who, row.unitId());
        return row;
    }

    private static final String OPEN = "status <> 'ENDED'";

    /**
     * RN-INA-01 a 03: por modalidade, o dia em que o atraso bloqueia (vencimento mais o prazo da organização e os dias em conferência, o menor entre as
     * cobranças), nunca antes de hoje no fuso da unidade. Sem meio de pagamento na unidade, nada bloqueia.
     */
    private Map<UUID, LocalDate> blockDates(UUID org, UUID studentId) {
        Map<UUID, LocalDate> out = new HashMap<>();
        jdbc.sql("select c.enrollment_modality_id, min(greatest(" + Charges.BLOCK_DATE + ", " + Charges.today("u") + ")) from charge c "
                + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
                + "join unit_settings us on us.organization_id = c.organization_id and us.unit_id = c.unit_id "
                + "join organization_settings os on os.organization_id = c.organization_id "
                + "where c.organization_id = :org and c.student_id = :s and c.enrollment_modality_id is not null and " + Charges.blocking()
                + " group by c.enrollment_modality_id").param("org", org).param("s", studentId).param("now", OffsetDateTime.now(clock))
                .query((rs, n) -> out.put(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class))).list();
        return out;
    }

    private void requireManage(AccountPrincipal who, UUID unitId) {
        if (permissions.grant(who, Permission.STUDENT_MANAGE, unitId) == Access.NONE) {
            throw new org.springframework.security.access.AccessDeniedException("Permission denied");
        }
    }

    private void replaceOthers(UUID org, UUID rowId, Set<UUID> others) {
        jdbc.sql("delete from enrollment_modality_class where organization_id = :org and modality_row_id = :row").param("org", org).param("row", rowId).update();
        for (UUID other : others) {
            jdbc.sql("insert into enrollment_modality_class (organization_id, modality_row_id, class_id) values (:org, :row, :class)").param("org", org)
                    .param("row", rowId).param("class", other).update();
        }
    }

    private List<String> otherIds(UUID org, UUID rowId) {
        return jdbc.sql("select class_id::text from enrollment_modality_class where organization_id = :org and modality_row_id = :row order by 1")
                .param("org", org).param("row", rowId).query(String.class).list();
    }

    /**
     * RN-MAT-15 e RN-MAT-23 em lote (issue 799): muda só a turma principal de todos para uma turma da mesma unidade e modalidade; os outros horários ficam
     * (sem repetir a nova principal). Tudo ou nada: a primeira falha aponta {@code studentIds[n]} com o nome e o motivo. Quem já está na turma é ignorado.
     * A faixa etária sem confirmação vem depois das outras recusas, com todos os alunos pendentes de uma vez.
     */
    public ClassBatchResult changeClassBatch(AccountPrincipal who, ClassBatchInput in, String ip) {
        students.requireAccess(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        if (in.classId() == null) throw new ApiValidationException("classId", "obrigatório");
        Clean reason = Reasons.optional(Context.CHANGE_ENROLLMENT, in.reason(), in.reasonText());
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            var target = jdbc.sql("select unit_id, modality_id, status from training_class where organization_id = :org and id = :id").param("org", org)
                    .param("id", in.classId()).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3)})
                    .optional().orElseThrow(Enrollments::missing);
            UUID unit = (UUID) target[0], modality = (UUID) target[1];
            requireManage(who, unit);
            if (!"ACTIVE".equals(target[2])) throw new ApiValidationException("classId", "turma inativa");
            // Travas na ordem do id: dois lotes que se cruzam não se esperam em círculo.
            jdbc.sql("select id from student where organization_id = :org and id in (:ids) order by id for update").param("org", org).param("ids", ids)
                    .query(UUID.class).list();
            int changed = 0;
            List<ApiError.Field> pending = new ArrayList<>();
            for (int n = 0; n < ids.size(); n++) {
                UUID student = ids.get(n);
                Students.Detail detail = students.detail(who, student);
                String at = "studentIds[" + n + "]";
                String name = jdbc.sql("select name from student where organization_id = :org and id = :id").param("org", org).param("id", student).query(String.class).single();
                if (detail.anonymizedAt() != null) throw new ApiValidationException(at, name + ": cadastro anonimizado");
                var row = jdbc.sql("select id, primary_class_id from enrollment_modality where organization_id = :org and student_id = :s and status = 'ACTIVE' "
                        + "and unit_id = :u and modality_id = :m order by id limit 1").param("org", org).param("s", student).param("u", unit).param("m", modality)
                        .query((rs, k) -> new UUID[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class)}).optional()
                        .orElseThrow(() -> new ApiValidationException(at, name + ": sem a modalidade ativa na unidade da turma"));
                if (in.classId().equals(row[1])) continue;
                List<String> before = otherIds(org, row[0]);
                Map<String, Object> age = null;
                if (!before.contains(in.classId().toString())) { // quem já treina na turma, como outro horário, não confirma de novo
                    AgeConfirmation seen = ageWarning(org, unit, in.classId(), birthDate(org, student)).orElse(null);
                    if (seen != null) {
                        var expected = new StudentAgeConfirmation(student, seen.studentAge(), seen.minAge(), seen.maxAge());
                        if (in.ageConfirmations() == null || !in.ageConfirmations().contains(expected)) {
                            pending.add(new ApiError.Field(at, name + ": " + seen.message()));
                            continue;
                        }
                        age = seen.audit();
                    }
                }
                List<String> others = before.stream().filter(o -> !o.equals(in.classId().toString())).toList();
                jdbc.sql("update enrollment_modality set primary_class_id = :c where organization_id = :org and id = :id").param("c", in.classId())
                        .param("org", org).param("id", row[0]).update();
                jdbc.sql("delete from enrollment_modality_class where organization_id = :org and modality_row_id = :row and class_id = :c").param("org", org)
                        .param("row", row[0]).param("c", in.classId()).update();
                Map<String, Object> after = new LinkedHashMap<>();
                after.put("modalityRowId", row[0].toString());
                after.put("primaryClassId", in.classId().toString());
                after.put("otherClassIds", others);
                if (age != null) after.put("ageRangeConfirmed", List.of(age));
                audit.record(AuditEntry.coded(actor(who), "student.class_changed", "student", student.toString(), unit,
                        Map.of("modalityRowId", row[0].toString(), "primaryClassId", row[1].toString(), "otherClassIds", before), after, reason, ip));
                changed++;
            }
            requireConfirmed(pending); // a transação desfaz o que já foi gravado
            return new ClassBatchResult(changed, ids.size() - changed);
        });
    }

    /** RN-MAT-15 (R9): troca a turma principal e os outros horários; vale na hora. */
    public Enrollment changeClass(AccountPrincipal who, UUID studentId, UUID rowId, ClassInput in, String ip) {
        if (in == null || in.primaryClassId() == null) throw new ApiValidationException("primaryClassId", "obrigatório");
        Clean reason = Reasons.optional(Context.CHANGE_ENROLLMENT, in.reason(), in.reasonText());
        PortalRequests.Saved[] approved = new PortalRequests.Saved[1];
        Enrollment done = transactions.execute(() -> {
            Row row = lockRow(who, studentId, rowId);
            if (in.portalRequestId() != null) approved[0] = requests.approveApplied(who, in.portalRequestId(), studentId, "CLASS_CHANGE", rowId, null, ip);
            UUID org = who.organizationId();
            List<OutOfAge> outOfAge = new ArrayList<>();
            Set<UUID> others = validateClasses(org, new ModalityInput(row.unitId(), row.modalityId(), in.primaryClassId(), in.otherClassIds(), null, null),
                    birthDate(org, studentId), outOfAge);
            List<String> previous = otherIds(org, rowId);
            // RN-MAT-23: confirma quem entra na turma; a que o aluno já tem, principal ou outro horário, não pede de novo.
            outOfAge.removeIf(o -> o.seen().classId().equals(row.primaryClassId()) || previous.contains(o.seen().classId().toString()));
            List<ApiError.Field> pending = new ArrayList<>();
            List<Map<String, Object>> ages = confirmed(outOfAge, in.ageConfirmations(), pending);
            requireConfirmed(pending);
            Map<String, Object> before = new LinkedHashMap<>(), after = new LinkedHashMap<>();
            before.put("modalityRowId", rowId.toString());
            before.put("primaryClassId", row.primaryClassId().toString());
            before.put("otherClassIds", previous);
            after.put("modalityRowId", rowId.toString());
            after.put("primaryClassId", in.primaryClassId().toString());
            after.put("otherClassIds", others.stream().map(UUID::toString).sorted().toList());
            if (!ages.isEmpty()) after.put("ageRangeConfirmed", ages);
            jdbc.sql("update enrollment_modality set primary_class_id = :c where organization_id = :org and id = :id").param("c", in.primaryClassId())
                    .param("org", org).param("id", rowId).update();
            replaceOthers(org, rowId, others);
            audit.record(AuditEntry.coded(actor(who), "student.class_changed", "student", studentId.toString(), row.unitId(), before, after, reason, ip));
            return read(who, studentId);
        });
        if (approved[0] != null) requests.mail(who.organizationId(), approved[0]);
        return done;
    }

    /** RN-MAT-15, D10 (R10): guarda o plano novo em next_plan_id (vale na próxima cobrança); pedir o plano atual limpa o agendamento. */
    public Enrollment changePlan(AccountPrincipal who, UUID studentId, UUID rowId, PlanInput in, String ip) {
        if (in == null || in.planId() == null) throw new ApiValidationException("planId", "obrigatório");
        Clean reason = Reasons.optional(Context.CHANGE_ENROLLMENT, in.reason(), in.reasonText());
        PortalRequests.Saved[] approved = new PortalRequests.Saved[1];
        Enrollment done = transactions.execute(() -> {
            Row row = lockRow(who, studentId, rowId);
            if (in.portalRequestId() != null) approved[0] = requests.approveApplied(who, in.portalRequestId(), studentId, "PLAN_CHANGE", rowId, null, ip);
            UUID org = who.organizationId();
            boolean current = in.planId().equals(row.planId());
            if (current && row.nextPlanId() == null) throw rule("planId", "já é o plano atual");
            validatePlan(org, row.unitId(), row.modalityId(), in.planId());
            UUID next = current ? null : in.planId();
            Map<String, Object> before = new LinkedHashMap<>(), after = new LinkedHashMap<>();
            before.put("modalityRowId", rowId.toString());
            before.put("planId", row.planId().toString());
            before.put("nextPlanId", row.nextPlanId() == null ? null : row.nextPlanId().toString());
            after.put("modalityRowId", rowId.toString());
            after.put("planId", row.planId().toString());
            after.put("nextPlanId", next == null ? null : next.toString());
            jdbc.sql("update enrollment_modality set next_plan_id = :n where organization_id = :org and id = :id").param("n", next).param("org", org)
                    .param("id", rowId).update();
            audit.record(AuditEntry.coded(actor(who), "student.plan_changed", "student", studentId.toString(), row.unitId(), before, after, reason, ip));
            return read(who, studentId);
        });
        if (approved[0] != null) requests.mail(who.organizationId(), approved[0]);
        return done;
    }

    /** RN-MAT-20, RN-ORG-12 (R11): leva a mesma linha para outra unidade da organização; origem e destino na auditoria. Não escreve em outra tabela (D17). */
    public Enrollment transfer(AccountPrincipal who, UUID studentId, UUID rowId, TransferInput in, String ip) {
        if (in == null || in.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
        if (in.primaryClassId() == null) throw new ApiValidationException("primaryClassId", "obrigatório");
        if (in.planId() == null) throw new ApiValidationException("planId", "obrigatório");
        Clean reason = Reasons.optional(Context.CHANGE_ENROLLMENT, in.reason(), in.reasonText());
        return transactions.execute(() -> {
            Row row = lockRow(who, studentId, rowId);
            UUID org = who.organizationId();
            jdbc.sql("select id from unit where organization_id = :org and id = :id").param("org", org).param("id", in.unitId()).query(UUID.class).optional()
                    .orElseThrow(Enrollments::missing); // unidade de outra organização não existe para quem chama
            requireManage(who, in.unitId()); // D12: alcance também no destino
            if (in.unitId().equals(row.unitId())) throw rule("unitId", "a modalidade já está nesta unidade");
            Resolved r = validate(org, new ModalityInput(in.unitId(), row.modalityId(), in.primaryClassId(), in.otherClassIds(), in.planId(), null),
                    birthDate(org, studentId));
            List<ApiError.Field> pending = new ArrayList<>();
            List<Map<String, Object>> ages = confirmed(r.outOfAge, in.ageConfirmations(), pending);
            requireConfirmed(pending);
            Map<String, Object> before = new LinkedHashMap<>(), after = new LinkedHashMap<>();
            before.put("modalityRowId", rowId.toString());
            before.put("unitId", row.unitId().toString());
            before.put("primaryClassId", row.primaryClassId().toString());
            before.put("planId", row.planId().toString());
            after.put("modalityRowId", rowId.toString());
            after.put("unitId", in.unitId().toString());
            after.put("primaryClassId", in.primaryClassId().toString());
            after.put("planId", in.planId().toString());
            if (!ages.isEmpty()) after.put("ageRangeConfirmed", ages);
            // Nova unidade, novo plano: o plano agendado da unidade antiga não vale mais.
            jdbc.sql("update enrollment_modality set unit_id = :u, primary_class_id = :c, plan_id = :p, next_plan_id = null "
                    + "where organization_id = :org and id = :id").param("u", in.unitId()).param("c", in.primaryClassId()).param("p", in.planId())
                    .param("org", org).param("id", rowId).update();
            replaceOthers(org, rowId, r.others);
            audit.record(AuditEntry.coded(actor(who), "student.modality_transferred", "student", studentId.toString(), in.unitId(), before, after, reason, ip));
            return read(who, studentId);
        });
    }

    /** R11: {@code action} KEEP ou CANCEL; o motivo é obrigatório só no CANCEL. */
    public record ChargeDecision(UUID chargeId, String action, String reason, String reasonText) {}

    public record EndInput(String reason, String reasonText, String note, List<ChargeDecision> charges) {}

    /** RN-MAT-17: cobranças em aberto da modalidade. */
    public record EndPreview(List<Charges.OpenCharge> openCharges) {}


    /** Motivo fixo das cobranças com vencimento depois do pedido de encerramento (RN-MAT-18, D6). */
    static final Clean AFTER_REQUEST_REASON = new Clean(Reasons.OTHER, "Vencimento depois do pedido de encerramento");

    /** RN-MAT-17, RN-BEN-01 (R1 a R5, R8): encerra a modalidade em aberto, libera a vaga e encerra o benefício dela; a linha fica. */
    public Enrollment end(AccountPrincipal who, UUID studentId, UUID rowId, EndInput in, String ip) {
        Clean reason = Reasons.validate(Context.END_MODALITY, in == null ? null : in.reason(), in == null ? null : in.reasonText());
        String note = in.note() == null ? null : in.note().strip();
        if (note != null && note.length() > 500) throw new ApiValidationException("note", "até 500 caracteres");
        String savedNote = note == null || note.isEmpty() ? null : note;
        PortalRequests.Saved[] closed = new PortalRequests.Saved[1];
        Enrollment done = transactions.execute(() -> {
            Row row = lockRow(who, studentId, rowId, OPEN);
            UUID org = who.organizationId();
            Map<UUID, Clean> cancels = new LinkedHashMap<>();
            if (in.charges() != null) {
                var open = charges.openOfModality(org, rowId).stream().map(Charges.OpenCharge::id).collect(java.util.stream.Collectors.toSet());
                for (ChargeDecision d : in.charges()) {
                    if (d == null || d.chargeId() == null || !open.contains(d.chargeId()) || cancels.containsKey(d.chargeId()) || !Set.of("KEEP", "CANCEL").contains(d.action())) {
                        throw new ApiValidationException("charges", "cobrança em aberto desta modalidade, uma vez, com ação KEEP ou CANCEL");
                    }
                    cancels.put(d.chargeId(), "CANCEL".equals(d.action()) ? Reasons.validate(Context.CANCEL_CHARGE, d.reason(), d.reasonText()) : null);
                }
            }
            // RN-ACE-32: cancelar cobrança ao encerrar pede a chave; o cancelamento do sistema (endLocked) não.
            if (cancels.values().stream().anyMatch(java.util.Objects::nonNull)) permissions.require(who, Permission.CHARGE_CANCEL, row.unitId());
            closed[0] = endLocked(org, actor(who), studentId, rowId, row.unitId(), reason, savedNote, cancels, OffsetDateTime.now(clock), ip);
            return read(who, studentId);
        });
        // RN-INA-10: com pedido do portal, a resposta dele já é o aviso.
        if (closed[0] != null) requests.mail(who.organizationId(), closed[0]);
        else notice.send(who.organizationId(), studentId, rowId, SituationNotice.Change.ENDED);
        return done;
    }

    /**
     * Dentro da transação, com o aluno travado: encerra a modalidade em {@code endedAt}. Havendo pedido de encerramento aberto, as cobranças em aberto com
     * vencimento depois dele são canceladas (a decisão da gestão não vale para elas) e o pedido passa a Encerrado, assim como os outros pedidos abertos da
     * modalidade. Devolve o pedido de encerramento fechado, ou {@code null}.
     */
    PortalRequests.Saved endLocked(UUID org, AuditActor actor, UUID studentId, UUID rowId, UUID unitId, Clean reason, String note, Map<UUID, Clean> decisions,
            OffsetDateTime endedAt, String ip) {
        UUID closing = requests.openClosure(org, rowId);
        Map<UUID, Clean> cancels = new LinkedHashMap<>(decisions);
        if (closing != null) {
            for (Charges.OpenCharge c : charges.openOfModality(org, rowId)) {
                if (c.afterRequest()) cancels.put(c.id(), AFTER_REQUEST_REASON);
            }
        }
        String previous = jdbc.sql("select status from enrollment_modality where organization_id = :org and id = :id").param("org", org).param("id", rowId)
                .query(String.class).single();
        jdbc.sql("update enrollment_modality set status = 'ENDED', ended_at = :now, end_reason = :why, end_reason_text = :text, end_note = :note where organization_id = :org and id = :id")
                .param("now", endedAt).param("why", reason.code()).param("text", reason.text()).param("note", note).param("org", org).param("id", rowId).update();
        benefitWrite.endModalityBenefits(org, actor, rowId, ip);
        ChargeLocks.lock(jdbc, org, cancels.entrySet().stream().filter(c -> c.getValue() != null).map(Map.Entry::getKey).toList());
        cancels.forEach((id, why) -> {
            if (why != null) chargeActions.cancelLocked(org, actor, id, why, ip);
        });
        Map<String, Object> before = new LinkedHashMap<>(), after = new LinkedHashMap<>();
        before.put("modalityRowId", rowId.toString());
        before.put("status", previous);
        after.put("modalityRowId", rowId.toString());
        after.put("status", "ENDED");
        after.put("reason", reason.code());
        after.put("hasNote", note != null);
        audit.record(AuditEntry.coded(actor, "student.modality_ended", "student", studentId.toString(), unitId, before, after, reason, ip));
        PortalRequests.Saved closed = closing == null ? null : requests.finish(org, closing, "CLOSED", actor, "portal_request.closed", ip);
        requests.closeOpen(org, rowId, actor, ip);
        // RN-INA-10, RF-POR-06 (#1288): com pedido do portal o desfecho dele é o aviso; sem ele, o da situação.
        if (closed != null) requests.noticeOf(org, closed);
        else notice.record(org, studentId, rowId, SituationNotice.Change.ENDED);
        return closed;
    }

    /** RN-MAT-17 (R6): leitura do que a janela de encerramento mostra; não grava nem audita. */
    public EndPreview endPreview(AccountPrincipal who, UUID studentId, UUID rowId) {
        return transactions.execute(() -> {
            lockRow(who, studentId, rowId, OPEN);
            return new EndPreview(charges.openOfModality(who.organizationId(), rowId));
        });
    }

    /** R6: a matrícula do aluno; sem matrícula, situação NONE e lista vazia. */
    public Enrollment get(AccountPrincipal who, UUID studentId) {
        students.requireAccess(who);
        return transactions.execute(() -> {
            students.detail(who, studentId);
            return read(who, studentId);
        });
    }

    private Enrollment read(AccountPrincipal who, UUID studentId) {
        UUID org = who.organizationId();
        var header = jdbc.sql("select id, enrolled_at, reopened_at from enrollment where organization_id = :org and student_id = :s").param("org", org)
                .param("s", studentId).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class),
                        rs.getObject(3, OffsetDateTime.class)}).optional();
        if (header.isEmpty()) return new Enrollment(null, "NONE", null, null, List.of());
        Map<UUID, List<Named>> others = new HashMap<>();
        jdbc.sql("select x.modality_row_id, c.id, c.name from enrollment_modality_class x join training_class c on c.organization_id = x.organization_id "
                + "and c.id = x.class_id where x.organization_id = :org and x.modality_row_id in (select id from enrollment_modality "
                + "where organization_id = :org and student_id = :s) order by c.name_key, c.id").param("org", org).param("s", studentId)
                .query((rs, n) -> {
                    others.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>()).add(new Named(rs.getObject(2, UUID.class), rs.getString(3)));
                    return 0;
                }).list();
        Map<UUID, Boolean> editable = new HashMap<>();
        Map<UUID, LocalDate> blocks = blockDates(org, studentId);
        List<ModalityView> views = jdbc.sql("select m.id, m.unit_id, u.name, m.modality_id, md.name, m.primary_class_id, c.name, m.plan_id, p.name, "
                + "m.next_plan_id, np.name, us.due_day, m.status, m.started_at, m.ended_at, (select min(r.created_at) from portal_request r where r.organization_id = m.organization_id "
                + "and r.enrollment_modality_id = m.id and r.kind = 'CLOSURE' and r.status = 'OPEN'), m.blocked_at, "
                + "cast(m.blocked_at at time zone u.timezone as date) + 2 from enrollment_modality m "
                + "join unit u on u.organization_id = m.organization_id and u.id = m.unit_id join unit_settings us on us.unit_id = m.unit_id "
                + "join modality md on md.id = m.modality_id "
                + "join training_class c on c.organization_id = m.organization_id and c.id = m.primary_class_id "
                + "join plan p on p.organization_id = m.organization_id and p.id = m.plan_id "
                + "left join plan np on np.organization_id = m.organization_id and np.id = m.next_plan_id "
                + "where m.organization_id = :org and m.student_id = :s order by m.status, m.started_at, m.id").param("org", org).param("s", studentId)
                .query((rs, n) -> {
                    UUID unit = rs.getObject(2, UUID.class), row = rs.getObject(1, UUID.class);
                    UUID next = rs.getObject(10, UUID.class);
                    boolean edit = editable.computeIfAbsent(unit, k -> permissions.grant(who, Permission.STUDENT_MANAGE, k) != Access.NONE);
                    return new ModalityView(row, new Named(unit, rs.getString(3)), new Named(rs.getObject(4, UUID.class), rs.getString(5)),
                            new Named(rs.getObject(6, UUID.class), rs.getString(7)), others.getOrDefault(row, List.of()),
                            new Named(rs.getObject(8, UUID.class), rs.getString(9)), next == null ? null : new Named(next, rs.getString(11)),
                            rs.getInt(12), rs.getString(13), rs.getObject(14, OffsetDateTime.class), rs.getObject(15, OffsetDateTime.class), edit,
                            rs.getObject(16, OffsetDateTime.class), "ACTIVE".equals(rs.getString(13)) ? blocks.get(row) : null,
                            rs.getObject(17, OffsetDateTime.class), "BLOCKED_MANAGEMENT".equals(rs.getString(13)) ? rs.getObject(18, LocalDate.class) : null);
                }).list();
        String status = views.stream().anyMatch(v -> "ACTIVE".equals(v.status())) ? "ACTIVE"
                : views.stream().anyMatch(v -> !"ENDED".equals(v.status())) ? "INACTIVE" : "FORMER";
        return new Enrollment((UUID) header.get()[0], status, (OffsetDateTime) header.get()[1], (OffsetDateTime) header.get()[2], views);
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }
}
