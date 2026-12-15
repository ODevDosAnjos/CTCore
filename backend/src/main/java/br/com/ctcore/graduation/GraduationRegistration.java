package br.com.ctcore.graduation;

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

    public record Level(UUID id, String name, String color, String secondaryColor, int position, int maxDegree, Integer minAge, Integer maxAge) {}

    public record Current(UUID levelId, int degree, LocalDate achievedOn) {}

    public record Teacher(UUID id, String name) {}

    public record ModalityContext(UUID id, String name, LocalDate today, Current current, List<Level> levels, List<Teacher> teachers) {}

    public record Context(UUID studentId, String name, LocalDate birthDate, boolean notifyDefault, List<ModalityContext> modalities) {}

    public record Input(UUID studentId, UUID modalityId, UUID levelId, Integer degree, LocalDate achievedOn, UUID teacherId, String note,
            @JsonProperty("notify") Boolean notifyStudent, String reason, String reasonText) {}

    public record Created(UUID id) {}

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

    public GraduationRegistration(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Plans plans,
            AuditService audit, Clock clock, PayerEmail payers, EmailService email) {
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
            UUID id = UUID.randomUUID();
            jdbc.sql("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, "
                    + "registered_by_account_id, created_at, teacher_id, skip_reason_code, skip_reason_text, note, notify) values (:id, :org, :student, "
                    + ":modality, :level, :degree, :on, false, false, :by, :now, :teacher, :code, :text, :note, :notify)")
                    .param("id", id).param("org", org).param("student", i.studentId()).param("modality", i.modalityId()).param("level", level.id())
                    .param("degree", i.degree()).param("on", i.achievedOn()).param("by", who.accountId())
                    .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("teacher", i.teacherId())
                    .param("code", why == null ? null : why.code()).param("text", why == null ? null : why.text()).param("note", note)
                    .param("notify", notify).update();
            Map<String, Object> before = current == null ? null : new LinkedHashMap<>(Map.of("levelId", current.levelId().toString(), "degree", current.degree()));
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("modalityId", i.modalityId().toString());
            after.put("levelId", level.id().toString());
            after.put("degree", i.degree());
            after.put("achievedOn", i.achievedOn().toString());
            after.put("teacherId", i.teacherId().toString());
            after.put("notify", notify);
            audit.record(AuditEntry.coded(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "student.graduation_registered",
                    "student", i.studentId().toString(), enrolled.unitId(), before, after, why, ip));
            String belt = i.degree() == 0 ? level.name() : level.name() + ", " + i.degree() + "º grau";
            return new Saved(id, notify ? new Notice(student.name(), enrolled.name(), belt, i.achievedOn().format(DATE)) : null);
        });
        if (saved.notice() != null) notify(org, i.studentId(), saved.notice());
        return new Created(saved.id());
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
        return LocalDate.ofInstant(clock.instant(), ZoneId.of(e.zone()));
    }

    private Current current(UUID org, UUID student, UUID modality) {
        return jdbc.sql("select level_id, degree, achieved_on from student_graduation where organization_id = :org and student_id = :student "
                + "and modality_id = :modality order by achieved_on desc nulls last, origin, created_at desc, id desc limit 1")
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
