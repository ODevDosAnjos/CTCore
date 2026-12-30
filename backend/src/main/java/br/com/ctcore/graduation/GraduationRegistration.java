package br.com.ctcore.graduation;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.plan.Plans;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.student.PayerEmail;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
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
 * RF-GRA-02: registro de uma graduação pela gestão. A atual é a mesma da lista (data, origem depois, criação); a anterior não é gravada.
 * Não altera matrícula, mensalidade nem cobrança (RN-GRA-08).
 */
@Service
public class GraduationRegistration {
    private static final Logger LOG = LoggerFactory.getLogger(GraduationRegistration.class);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final int MAX_NOTE = 500;
    private static final int MAX_BATCH = 200;

    public record Level(UUID id, String name, String color, String secondaryColor, int position, int maxDegree, Integer minAge, Integer maxAge) {}

    public record Current(UUID levelId, int degree, LocalDate achievedOn) {}

    public record Teacher(UUID id, String name) {}

    public record ModalityContext(UUID id, String name, LocalDate today, Current current, List<Level> levels, List<Teacher> teachers) {}

    public record Context(UUID studentId, String name, LocalDate birthDate, boolean notifyDefault, List<ModalityContext> modalities) {}

    public record Input(UUID studentId, UUID modalityId, UUID levelId, Integer degree, LocalDate achievedOn, UUID teacherId, String note,
            @JsonProperty("notify") Boolean notifyStudent, String reason, String reasonText) {}

    public record CorrectionInput(UUID levelId, Integer degree, LocalDate achievedOn, String reason, String reasonText) {}

    /** O registro que se corrige, como está gravado. */
    private record Wrong(UUID modalityId, UUID levelId, int degree, LocalDate achievedOn, boolean origin, boolean hasProof, String proofFile, UUID teacherId,
            String note, boolean corrected) {}

    public record Created(UUID id) {}

    public record BatchClass(UUID id, String name, UUID unitId) {}

    public record BatchModality(UUID id, String name) {}

    public record BatchStudent(UUID id, String name, Current current) {}

    public record BatchContext(@JsonProperty("class") BatchClass trainingClass, BatchModality modality, LocalDate today, boolean notifyDefault,
            List<Level> levels, List<Teacher> teachers, List<BatchStudent> students) {}

    public record BatchItem(UUID studentId, UUID fromLevelId, Integer fromDegree, String action) {}

    public record BatchInput(UUID classId, LocalDate achievedOn, UUID teacherId, @JsonProperty("notify") Boolean notifyStudents, List<BatchItem> items) {}

    public record BatchCreated(List<UUID> ids) {}

    private record ClassRow(UUID id, String name, UUID unitId, UUID modalityId, String modalityName, String zone, boolean graduation) {}

    private record Person(UUID id, String name) {}

    private record Student(String name, LocalDate birthDate) {}

    /** O que o e-mail precisa, lido dentro da transação para sair depois do commit. */
    private record Notice(String student, String modality, String belt, String date) {}

    private record Saved(UUID id, Notice notice) {}

    /** Modalidade ativa do aluno com graduação ligada (RN-GRA-11) e a unidade da matrícula nela. */
    private record Enrolled(UUID modalityId, String name, UUID unitId, String zone) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Plans plans;
    private final AuditService audit;
    private final Clock clock;
    private final PayerEmail payers;
    private final EmailService email;
    private final PortalNotices portalNotices;

    public GraduationRegistration(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Plans plans,
            AuditService audit, Clock clock, PayerEmail payers, EmailService email, PortalNotices portalNotices) {
        this.portalNotices = portalNotices;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.plans = plans;
        this.audit = audit;
        this.clock = clock;
        this.payers = payers;
        this.email = email;
    }

    public Context context(AccountPrincipal who, UUID studentId) {
        requireAccess(who);
        Set<UUID> reach = plans.reach(who, (UUID) null);
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            Student student = student(org, studentId, reach, "");
            boolean notify = jdbc.sql("select notify_graduation from organization_settings where organization_id = :org").param("org", org)
                    .query(Boolean.class).single();
            List<ModalityContext> modalities = enrolled(org, studentId).stream().filter(e -> reach == null || reach.contains(e.unitId()))
                    .map(e -> new ModalityContext(e.modalityId(), e.name(), today(e), current(org, studentId, e.modalityId()), levels(org, e.modalityId()),
                            teachers(org, e.modalityId())))
                    .toList();
            return new Context(studentId, student.name(), student.birthDate(), notify, modalities);
        });
    }

    public Created register(AccountPrincipal who, Input in, String ip) {
        requireAccess(who);
        Input i = in == null ? new Input(null, null, null, null, null, null, null, null, null, null) : in;
        required("studentId", i.studentId());
        required("modalityId", i.modalityId());
        required("levelId", i.levelId());
        required("degree", i.degree());
        required("achievedOn", i.achievedOn());
        required("teacherId", i.teacherId());
        String note = i.note() == null || i.note().isBlank() ? null : i.note().strip();
        if (note != null && note.length() > MAX_NOTE) throw new ApiValidationException("note", "no máximo " + MAX_NOTE + " caracteres");
        Set<UUID> reach = plans.reach(who, (UUID) null);
        UUID org = who.organizationId();
        Saved saved = transactions.execute(() -> {
            // A trava na linha do aluno serializa dois envios: o segundo já vê o registro do primeiro e é recusado.
            Student student = student(org, i.studentId(), reach, " for update");
            Enrolled enrolled = enrolled(org, i.studentId()).stream().filter(e -> e.modalityId().equals(i.modalityId())).findFirst()
                    .orElseThrow(() -> new ApiValidationException("modalityId", "o aluno não tem esta modalidade ativa com graduação"));
            if (reach != null && !reach.contains(enrolled.unitId())) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            List<Level> levels = levels(org, i.modalityId());
            Level level = levels.stream().filter(l -> l.id().equals(i.levelId())).findFirst()
                    .orElseThrow(() -> new ApiValidationException("levelId", "nível de outra modalidade"));
            if (i.degree() < 0 || i.degree() > level.maxDegree()) throw new ApiValidationException("degree", "de 0 a " + level.maxDegree());
            Current current = current(org, i.studentId(), i.modalityId());
            if (i.achievedOn().isAfter(today(enrolled))) throw new ApiValidationException("achievedOn", "a data não pode ser futura");
            if (current != null && current.achievedOn() != null && i.achievedOn().isBefore(current.achievedOn())) {
                throw new ApiValidationException("achievedOn", "a data não pode ser anterior à da graduação atual");
            }
            if (teachers(org, i.modalityId()).stream().noneMatch(t -> t.id().equals(i.teacherId()))) {
                throw new ApiValidationException("teacherId", "escolha um professor ativo que ensine a modalidade");
            }
            if (current != null && current.levelId().equals(level.id()) && i.degree() <= current.degree()) {
                throw new ApiValidationException("degree", "o aluno já tem este grau ou um maior neste nível");
            }
            Reasons.Clean why = current == null || nextStep(levels, current, level, i.degree()) ? null
                    : Reasons.validate(Reasons.Context.SKIP_GRADUATION_STEP, i.reason(), i.reasonText());
            boolean notify = i.notifyStudent() == null || i.notifyStudent();
            return insert(org, who, i.studentId(), student.name(), enrolled, level, i.degree(), i.achievedOn(), i.teacherId(), note, why, notify, current,
                    false, ip);
        });
        if (saved.notice() != null) notify(org, i.studentId(), saved.notice());
        return new Created(saved.id());
    }

    /**
     * RN-GRA-12: corrige um registro errado com um registro novo ({@code corrects_id}) e marca o errado; nada é apagado nem avisado (D6, D7).
     * Vale a data "não futura" e não a "não anterior à atual" (D5); precisa mudar nível, grau ou data.
     */
    public Created correct(AccountPrincipal who, UUID graduationId, CorrectionInput in, String ip) {
        requireAccess(who);
        CorrectionInput i = in == null ? new CorrectionInput(null, null, null, null, null) : in;
        required("levelId", i.levelId());
        required("degree", i.degree());
        required("achievedOn", i.achievedOn());
        Set<UUID> reach = plans.reach(who, (UUID) null);
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            UUID studentId = jdbc.sql("select student_id from student_graduation where organization_id = :org and id = :id").param("org", org)
                    .param("id", graduationId).query(UUID.class).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            // Mesma ordem de travas do registro: primeiro o aluno, depois o registro.
            Student student = student(org, studentId, reach, " for update");
            Wrong old = jdbc.sql("select modality_id, level_id, degree, achieved_on, origin, has_proof, proof_file, teacher_id, note, corrected "
                    + "from student_graduation where organization_id = :org and id = :id for update").param("org", org).param("id", graduationId)
                    .query((rs, n) -> new Wrong(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getInt(3), rs.getObject(4, LocalDate.class),
                            rs.getBoolean(5), rs.getBoolean(6), rs.getString(7), rs.getObject(8, UUID.class), rs.getString(9), rs.getBoolean(10))).single();
            if (old.corrected()) throw new ApiStatusException(ErrorCode.CONFLICT);
            Enrolled enrolled = enrolled(org, studentId).stream().filter(e -> e.modalityId().equals(old.modalityId())).findFirst()
                    .orElseThrow(() -> new ApiValidationException("levelId", "o aluno não tem esta modalidade ativa com graduação"));
            if (reach != null && !reach.contains(enrolled.unitId())) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            Level level = levels(org, old.modalityId()).stream().filter(l -> l.id().equals(i.levelId())).findFirst()
                    .orElseThrow(() -> new ApiValidationException("levelId", "nível de outra modalidade"));
            if (i.degree() < 0 || i.degree() > level.maxDegree()) throw new ApiValidationException("degree", "de 0 a " + level.maxDegree());
            if (i.achievedOn().isAfter(today(enrolled))) throw new ApiValidationException("achievedOn", "a data não pode ser futura");
            if (level.id().equals(old.levelId()) && i.degree() == old.degree() && i.achievedOn().equals(old.achievedOn())) {
                throw new ApiValidationException("levelId", "a correção precisa mudar o nível, o grau ou a data");
            }
            Reasons.Clean why = Reasons.validate(Reasons.Context.CORRECT_GRADUATION, i.reason(), i.reasonText());
            UUID id = UUID.randomUUID();
            jdbc.sql("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, proof_file, "
                    + "registered_by_account_id, created_at, teacher_id, note, notify, corrects_id, correction_reason_code, correction_reason_text) values (:id, :org, "
                    + ":student, :modality, :level, :degree, :on, :origin, :has, :proof, :by, :now, :teacher, :note, false, :corrects, :code, :text)")
                    .param("id", id).param("org", org).param("student", studentId).param("modality", old.modalityId()).param("level", level.id())
                    .param("degree", i.degree()).param("on", i.achievedOn()).param("origin", old.origin()).param("has", old.hasProof()).param("proof", old.proofFile())
                    .param("by", who.accountId()).param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("teacher", old.teacherId())
                    .param("note", old.note()).param("corrects", graduationId).param("code", why.code()).param("text", why.text()).update();
            jdbc.sql("update student_graduation set corrected = true where organization_id = :org and id = :id").param("org", org).param("id", graduationId).update();
            Map<String, Object> before = new LinkedHashMap<>();
            before.put("graduationId", graduationId.toString());
            before.put("levelId", old.levelId().toString());
            before.put("degree", old.degree());
            before.put("achievedOn", old.achievedOn() == null ? null : old.achievedOn().toString());
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("graduationId", id.toString());
            after.put("modalityId", old.modalityId().toString());
            after.put("levelId", level.id().toString());
            after.put("degree", i.degree());
            after.put("achievedOn", i.achievedOn().toString());
            audit.record(AuditEntry.coded(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "student.graduation_corrected",
                    "student", studentId.toString(), enrolled.unitId(), before, after, why, ip));
            return new Created(id);
        });
    }

    /** Grava a graduação, a auditoria e monta o aviso; é o mesmo passo do registro individual e do lote (RN-GRA-08: nada de matrícula ou cobrança). */
    private Saved insert(UUID org, AccountPrincipal who, UUID studentId, String studentName, Enrolled enrolled, Level level, int degree, LocalDate on,
            UUID teacherId, String note, Reasons.Clean why, boolean notify, Current current, boolean batch, String ip) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, "
                + "registered_by_account_id, created_at, teacher_id, skip_reason_code, skip_reason_text, note, notify) values (:id, :org, :student, "
                + ":modality, :level, :degree, :on, false, false, :by, :now, :teacher, :code, :text, :note, :notify)")
                .param("id", id).param("org", org).param("student", studentId).param("modality", enrolled.modalityId()).param("level", level.id())
                .param("degree", degree).param("on", on).param("by", who.accountId())
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("teacher", teacherId)
                .param("code", why == null ? null : why.code()).param("text", why == null ? null : why.text()).param("note", note)
                .param("notify", notify).update();
        Map<String, Object> before = current == null ? null : new LinkedHashMap<>(Map.of("levelId", current.levelId().toString(), "degree", current.degree()));
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("modalityId", enrolled.modalityId().toString());
        after.put("levelId", level.id().toString());
        after.put("degree", degree);
        after.put("achievedOn", on.toString());
        after.put("teacherId", teacherId.toString());
        after.put("notify", notify);
        if (batch) after.put("batch", true);
        audit.record(AuditEntry.coded(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "student.graduation_registered",
                "student", studentId.toString(), enrolled.unitId(), before, after, why, ip));
        String belt = degree == 0 ? level.name() : level.name() + ", " + degree + "º grau";
        // RF-POR-06 (#1288): só com "Avisar" marcado, como o e-mail.
        if (notify) {
            portalNotices.toFollowers(org, List.of(studentId), PortalNoticeType.GRADUATION,
                    portalNotices.text(PortalNoticeType.GRADUATION, enrolled.name(), belt, on.format(DATE)), PortalNotices.About.at(enrolled.unitId(), enrolled.modalityId()));
        }
        return new Saved(id, notify ? new Notice(studentName, enrolled.name(), belt, on.format(DATE)) : null);
    }

    /** RF-GRA-03: a turma, os alunos graduáveis dela (matrícula ativa na modalidade, turma principal, com graduação anterior) e o que a tela precisa. */
    public BatchContext batchContext(AccountPrincipal who, UUID classId) {
        requireAccess(who);
        required("classId", classId);
        Set<UUID> reach = plans.reach(who, (UUID) null);
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            ClassRow c = trainingClass(org, classId, reach);
            boolean notify = jdbc.sql("select notify_graduation from organization_settings where organization_id = :org").param("org", org)
                    .query(Boolean.class).single();
            // ponytail: uma consulta de graduação atual por aluno (no máximo 200); juntar numa só se a lista pesar.
            List<BatchStudent> students = eligible(org, c, null, "").stream()
                    .map(s -> new BatchStudent(s.id(), s.name(), current(org, s.id(), c.modalityId()))).filter(s -> s.current() != null).toList();
            if (students.size() > MAX_BATCH) throw new ApiValidationException("classId", "a turma tem mais de " + MAX_BATCH + " alunos para graduar de uma vez");
            return new BatchContext(new BatchClass(c.id(), c.name(), c.unitId()), new BatchModality(c.modalityId(), c.modalityName()), today(c.zone()), notify,
                    levels(org, c.modalityId()), teachers(org, c.modalityId()), students);
        });
    }

    /** RN-GRA-13: tudo ou nada. A primeira falha, na ordem do envio, desfaz o lote inteiro e aponta o aluno. */
    public BatchCreated registerBatch(AccountPrincipal who, BatchInput in, String ip) {
        requireAccess(who);
        BatchInput b = in == null ? new BatchInput(null, null, null, null, null) : in;
        required("classId", b.classId());
        required("achievedOn", b.achievedOn());
        required("teacherId", b.teacherId());
        if (b.items() == null || b.items().isEmpty() || b.items().size() > MAX_BATCH) {
            throw new ApiValidationException("items", "de 1 a " + MAX_BATCH + " alunos");
        }
        Set<UUID> reach = plans.reach(who, (UUID) null);
        UUID org = who.organizationId();
        boolean notify = b.notifyStudents() == null || b.notifyStudents();
        List<Saved> saved = new ArrayList<>();
        List<UUID> students = new ArrayList<>();
        transactions.execute(() -> {
            ClassRow c = trainingClass(org, b.classId(), reach);
            if (b.achievedOn().isAfter(today(c.zone()))) throw new ApiValidationException("achievedOn", "a data não pode ser futura");
            if (teachers(org, c.modalityId()).stream().noneMatch(t -> t.id().equals(b.teacherId()))) {
                throw new ApiValidationException("teacherId", "escolha um professor ativo que ensine a modalidade");
            }
            List<UUID> ids = new ArrayList<>();
            for (int n = 0; n < b.items().size(); n++) {
                BatchItem item = b.items().get(n);
                if (item == null || item.studentId() == null || item.fromLevelId() == null || item.fromDegree() == null || item.action() == null) {
                    throw new ApiValidationException("items[" + n + "]", "informe aluno, graduação atual e ação");
                }
                if (ids.contains(item.studentId())) throw new ApiValidationException("items[" + n + "]", "aluno repetido no lote");
                ids.add(item.studentId());
            }
            // Travas na ordem do id: dois lotes que se cruzam não se esperam em círculo.
            Map<UUID, String> names = new HashMap<>();
            eligible(org, c, ids, " for update of s").forEach(s -> names.put(s.id(), s.name()));
            List<Level> levels = levels(org, c.modalityId());
            Enrolled enrolled = new Enrolled(c.modalityId(), c.modalityName(), c.unitId(), c.zone());
            for (int n = 0; n < b.items().size(); n++) {
                BatchItem item = b.items().get(n);
                String at = "items[" + n + "]";
                String name = names.get(item.studentId());
                Current current = name == null ? null : current(org, item.studentId(), c.modalityId());
                if (current == null) throw new ApiValidationException(at, "o aluno não está na turma, não tem matrícula ativa ou não tem graduação anterior");
                if (!current.levelId().equals(item.fromLevelId()) || current.degree() != item.fromDegree()) {
                    throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field(at, name + ": a graduação mudou, recarregue a tela")));
                }
                Level now = levels.stream().filter(l -> l.id().equals(current.levelId())).findFirst().orElseThrow();
                Level level;
                int degree;
                if ("NEXT_DEGREE".equals(item.action())) {
                    if (current.degree() >= now.maxDegree()) throw new ApiValidationException(at, name + ": já está no grau máximo do nível");
                    level = now;
                    degree = current.degree() + 1;
                } else if ("NEXT_LEVEL".equals(item.action())) {
                    level = levels.stream().filter(l -> l.position() > now.position()).findFirst()
                            .orElseThrow(() -> new ApiValidationException(at, name + ": já está no último nível"));
                    degree = 0;
                } else {
                    throw new ApiValidationException(at, "ação inválida");
                }
                if (current.achievedOn() != null && b.achievedOn().isBefore(current.achievedOn())) {
                    throw new ApiValidationException("achievedOn", name + ": a data não pode ser anterior à da graduação atual");
                }
                saved.add(insert(org, who, item.studentId(), name, enrolled, level, degree, b.achievedOn(), b.teacherId(), null, null, notify, current, true, ip));
                students.add(item.studentId());
            }
            return null;
        });
        for (int n = 0; n < saved.size(); n++) if (saved.get(n).notice() != null) notify(org, students.get(n), saved.get(n).notice());
        return new BatchCreated(saved.stream().map(Saved::id).toList());
    }

    private ClassRow trainingClass(UUID org, UUID id, Set<UUID> reach) {
        if (reach != null && reach.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        var query = jdbc.sql("select c.id, c.name, c.unit_id, m.id, m.name, u.timezone, exists (select 1 from organization_modality om "
                + "where om.organization_id = c.organization_id and om.modality_id = c.modality_id and om.graduation_enabled) from training_class c "
                + "join modality m on m.id = c.modality_id join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
                + "where c.organization_id = :org and c.id = :id" + (reach == null ? "" : " and c.unit_id in (:reach)")).param("org", org).param("id", id);
        if (reach != null) query = query.param("reach", reach);
        ClassRow c = query.query((rs, n) -> new ClassRow(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class), rs.getObject(4, UUID.class),
                rs.getString(5), rs.getString(6), rs.getBoolean(7))).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (!c.graduation()) throw new ApiValidationException("classId", "a modalidade da turma não tem graduação ligada");
        return c;
    }

    /** Alunos com matrícula ativa na modalidade da turma e ela como principal; com {@code ids}, só esses. Por nome, ou por id quando trava. */
    private List<Person> eligible(UUID org, ClassRow c, List<UUID> ids, String lock) {
        var query = jdbc.sql("select s.id, s.name from student s join enrollment_modality em on em.organization_id = s.organization_id "
                + "and em.student_id = s.id and em.status = 'ACTIVE' and em.modality_id = :modality and em.primary_class_id = :class "
                + "where s.organization_id = :org" + (ids == null ? "" : " and s.id in (:ids)")
                + (lock.isEmpty() ? " order by s.name_key, s.id" : " order by s.id") + lock)
                .param("org", org).param("modality", c.modalityId()).param("class", c.id());
        if (ids != null) query = query.param("ids", ids);
        return query.query((rs, n) -> new Person(rs.getObject(1, UUID.class), rs.getString(2))).list();
    }

    private LocalDate today(String zone) {
        return LocalDate.ofInstant(clock.instant(), ZoneId.of(zone));
    }

    /** RN-COM-11: ao aluno adulto ou ao responsável financeiro do menor; sem endereço, nada. Falha do envio nunca desfaz o registro. */
    private void notify(UUID org, UUID studentId, Notice n) {
        try {
            payers.forStudent(org, studentId).ifPresent(to -> email.send(org, to.strip(), EmailTemplate.GRADUATION, n.student(), n.modality(), n.belt(), n.date()));
        } catch (RuntimeException e) {
            LOG.warn("graduation email failed: {}", e.getClass().getSimpleName());
        }
    }

    /** RN-GRA-06: o grau seguinte do mesmo nível ou, no grau máximo, o nível seguinte pela ordem com "Nenhum". */
    private static boolean nextStep(List<Level> levels, Current current, Level level, int degree) {
        if (current.levelId().equals(level.id())) return degree == current.degree() + 1;
        Level now = levels.stream().filter(l -> l.id().equals(current.levelId())).findFirst().orElse(null);
        if (now == null || degree != 0 || current.degree() < now.maxDegree()) return false;
        return levels.stream().filter(l -> l.position() > now.position()).findFirst().map(l -> l.id().equals(level.id())).orElse(false);
    }

    /** RN-GRA-03: só a gestão (FULL). */
    private void requireAccess(AccountPrincipal who) {
        if (who.role() == null || permissions.effective(who).get(Permission.GRADUATION) != Access.FULL) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    /** RN-ALU-07: fora da organização ou do alcance do Administrador, o mesmo 404. */
    private Student student(UUID org, UUID id, Set<UUID> reach, String lock) {
        if (reach != null && reach.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        String mine = "from enrollment_modality m where m.organization_id = s.organization_id and m.student_id = s.id";
        var query = jdbc.sql("select s.name, s.birth_date from student s where s.organization_id = :org and s.id = :id"
                + (reach == null ? "" : " and (exists (select 1 " + mine + " and m.unit_id in (:reach)) or (not exists (select 1 " + mine
                        + ") and s.registered_unit_id in (:reach)))")
                + lock).param("org", org).param("id", id);
        if (reach != null) query = query.param("reach", reach);
        return query.query((rs, n) -> new Student(rs.getString(1), rs.getObject(2, LocalDate.class))).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private List<Enrolled> enrolled(UUID org, UUID student) {
        return jdbc.sql("select m.id, m.name, u.id, u.timezone from enrollment_modality em "
                + "join organization_modality om on om.organization_id = em.organization_id and om.modality_id = em.modality_id and om.graduation_enabled "
                + "join modality m on m.id = em.modality_id join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
                + "where em.organization_id = :org and em.student_id = :student and em.status = 'ACTIVE' order by m.name")
                .param("org", org).param("student", student)
                .query((rs, n) -> new Enrolled(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class), rs.getString(4))).list();
    }

    private LocalDate today(Enrolled e) {
        return today(e.zone());
    }

    private Current current(UUID org, UUID student, UUID modality) {
        return jdbc.sql("select level_id, degree, achieved_on from student_graduation where organization_id = :org and student_id = :student "
                + "and modality_id = :modality and not corrected order by achieved_on desc nulls last, origin, created_at desc, id desc limit 1")
                .param("org", org).param("student", student).param("modality", modality)
                .query((rs, n) -> new Current(rs.getObject(1, UUID.class), rs.getInt(2), rs.getObject(3, LocalDate.class))).optional().orElse(null);
    }

    private List<Level> levels(UUID org, UUID modality) {
        return jdbc.sql("select id, name, color, secondary_color, position, max_degree, min_age, max_age from graduation_level "
                + "where organization_id = :org and modality_id = :modality order by position").param("org", org).param("modality", modality)
                .query((rs, n) -> new Level(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5), rs.getInt(6),
                        rs.getObject(7, Integer.class), rs.getObject(8, Integer.class))).list();
    }

    /** RN-GRA-14: os professores ativos que dão a modalidade, em qualquer unidade. */
    private List<Teacher> teachers(UUID org, UUID modality) {
        return jdbc.sql("select t.id, t.name from teacher t where t.organization_id = :org and t.status = 'ACTIVE' "
                + "and exists (select 1 from teacher_modality tm where tm.teacher_id = t.id and tm.modality_id = :modality) order by t.name_key, t.id")
                .param("org", org).param("modality", modality).query((rs, n) -> new Teacher(rs.getObject(1, UUID.class), rs.getString(2))).list();
    }

    private static void required(String field, Object value) {
        if (value == null) throw new ApiValidationException(field, "obrigatório");
    }
}
