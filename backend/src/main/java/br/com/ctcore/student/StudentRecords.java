package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.LastChange;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-ALU-03: ficha do aluno e histórico. Gestão (STUDENT_MANAGE) com o alcance de {@link Students#detail}; Professor só com a chave
 * "ver ficha do aluno" e só para aluno das suas turmas (D4). A omissão de campos do Professor é montada aqui, no servidor (R4).
 */
@Service
public class StudentRecords {
    public record Contact(String phone, String email, boolean emailProblem) {}

    public record Address(String postalCode, String street, String number, String complement, String district, String city, String state) {}

    public record Emergency(String name, String relationship, String phone) {}

    /** Telefone, e-mail, problema de e-mail, papel financeiro e acesso saem do JSON quando nulos (ficha do Professor). */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Guardian(UUID guardianId, String name, String email, String phone, Boolean financial, String access, Boolean emailProblem) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record RecordView(UUID id, String name, String photoUrl, LocalDate birthDate, int age, boolean minor, Students.UnitRef registeredUnit,
            Students.RangeRef ageRange, List<StudentSeal> seals, Contact contact, String cpf, Address address, Emergency emergency,
            List<Guardian> guardians, LastChange lastChange, OffsetDateTime anonymizedAt, String portalAccess, PendingGuardian pendingGuardian) {}

    /** RF-MAT-06, D3: nome e telefone do responsável digitados no cadastro rápido; somem quando o primeiro responsável é ligado. */
    public record PendingGuardian(String name, String phone) {}

    public record HistoryEntry(String action, OffsetDateTime at, String actor, String actorProfile, String reason, String reasonText) {}

    /** Ações de auditoria que alteram o cadastro do aluno (as de e-mail, aviso e rascunho não contam). */
    static final List<String> LAST_CHANGE_ACTIONS = List.of("student.created", "student.updated", "student.photo_updated", "student.photo_removed",
            "student.modality_added", "student.modality_ended", "student.class_changed", "student.plan_changed", "student.modality_transferred",
            "student.guardian_linked", "student.guardian_unlinked", "student.guardian_financial_changed", "student.guardian_updated",
            "student.enrolled", "student.anonymized");

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Students students;
    private final StudentAccess access;

    private final Clock clock;

    public StudentRecords(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Students students, StudentAccess access, Clock clock) {
        this.clock = clock;
        this.access = access;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.students = students;
    }

    public RecordView record(AccountPrincipal who, UUID id) {
        if (who == null || who.role() == null) throw new AccessDeniedException("Permission denied");
        boolean teacher = who.role() == Role.TEACHER;
        var effective = permissions.effective(who);
        if (teacher ? effective.get(Permission.STUDENT_RECORD) == Access.NONE : effective.get(Permission.STUDENT_MANAGE) == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
        return transactions.execute(() -> {
            boolean contacts = true;
            if (teacher) {
                // R16: aluno de turma ativa dele (404 se não for) e as chaves conferidas na unidade da turma (403 se desligadas lá).
                Set<UUID> units = teacherUnits(who, id);
                if (units.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
                if (units.stream().noneMatch(u -> permissions.grant(who, Permission.STUDENT_RECORD, u) != Access.NONE)) throw new AccessDeniedException("Permission denied");
                contacts = contactsIn(who, units);
            }
            // Administrador fora do alcance: o mesmo 404 de aluno inexistente (RN-ALU-07).
            var detail = students.detail(who, id);
            var row = students.row(who.organizationId(), id).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            // RF-ORG-08: só a gestão vê a última alteração (o Professor não vê o histórico).
            LastChange last = teacher ? null : LastChange.find(jdbc, who.organizationId(), "student", id, LAST_CHANGE_ACTIONS);
            return assemble(row, detail, teacher, contacts, last, teacher ? null : portalAccess(who.organizationId(), detail),
                    teacher ? null : pendingGuardian(who.organizationId(), id));
        });
    }

    /** RF-ALU-06: aniversariantes de hoje para o Início do Administrador e do Professor; só leitura, sem auditoria. */
    public List<Students.Birthday> birthdays(AccountPrincipal who) {
        if (who == null || who.role() == null) throw new AccessDeniedException("Permission denied");
        boolean teacher = who.role() == Role.TEACHER;
        if (!teacher && who.role() != Role.ADMINISTRATOR) throw new AccessDeniedException("Permission denied");
        var effective = permissions.effective(who);
        if (effective.get(teacher ? Permission.STUDENT_VIEW : Permission.STUDENT_MANAGE) == Access.NONE) throw new AccessDeniedException("Permission denied");
        return transactions.execute(() -> students.birthdays(who, teacher ? id -> teacherReach(who, id) : null));
    }

    /** R16: o aluno está em turma ativa do Professor (titular ou auxiliar) com a modalidade ativa ligada a ela (principal ou outro horário). */
    boolean teacherReach(AccountPrincipal who, UUID studentId) {
        return !teacherUnits(who, studentId).isEmpty();
    }

    /** Unidades das turmas ativas do Professor em que o aluno tem modalidade ativa; roda na transação da organização. */
    Set<UUID> teacherUnits(AccountPrincipal who, UUID studentId) {
        return new HashSet<>(jdbc.sql("select distinct c.unit_id from teacher t join training_class c on c.organization_id = t.organization_id and c.status = 'ACTIVE' "
                + "and (c.head_teacher_id = t.id or exists (select 1 from training_class_assistant a where a.organization_id = c.organization_id "
                + "and a.class_id = c.id and a.teacher_id = t.id)) "
                + "join enrollment_modality m on m.organization_id = c.organization_id and m.student_id = :student and m.status = 'ACTIVE' "
                + "and (m.primary_class_id = c.id or exists (select 1 from enrollment_modality_class o where o.organization_id = m.organization_id "
                + "and o.modality_row_id = m.id and o.class_id = c.id)) where t.organization_id = :org and t.account_id = :account")
                .param("org", who.organizationId()).param("account", who.accountId()).param("student", studentId).query(UUID.class).list());
    }

    private boolean contactsIn(AccountPrincipal who, Set<UUID> units) {
        return units.stream().anyMatch(u -> permissions.grant(who, Permission.STUDENT_CONTACTS, u) != Access.NONE);
    }

    /** R4: o corte de campos do Professor; {@code contacts} liga telefone, e-mail e emergência (ver contatos). */
    static RecordView assemble(Students.Row row, Students.Detail d, boolean teacher, boolean contacts, LastChange lastChange, String portalAccess) {
        return assemble(row, d, teacher, contacts, lastChange, portalAccess, null);
    }

    static RecordView assemble(Students.Row row, Students.Detail d, boolean teacher, boolean contacts, LastChange lastChange, String portalAccess,
            PendingGuardian pending) {
        List<Guardian> guardians = d.guardians().stream().map(g -> new Guardian(g.guardianId(), g.name(), contacts ? g.email() : null,
                contacts ? g.phone() : null, teacher ? null : g.financial(), teacher ? null : g.access(), contacts ? g.emailProblem() : null)).toList();
        return new RecordView(row.id(), row.name(), row.photoUrl(), teacher ? null : row.birthDate(), row.age(), row.minor(), row.registeredUnit(),
                row.ageRange(), teacher ? null : row.seals(), contacts ? new Contact(d.phone(), d.email(), d.emailProblem()) : null,
                teacher ? null : d.cpf(),
                teacher ? null : new Address(d.postalCode(), d.street(), d.number(), d.complement(), d.district(), d.city(), d.state()),
                contacts ? new Emergency(d.emergencyName(), d.emergencyRelationship(), d.emergencyPhone()) : null, guardians, lastChange, d.anonymizedAt(), portalAccess,
                pending);
    }

    private PendingGuardian pendingGuardian(UUID org, UUID id) {
        return jdbc.sql("select pending_guardian_name, pending_guardian_phone from student where organization_id = :org and id = :id and pending_guardian_name is not null")
                .param("org", org).param("id", id).query((rs, n) -> new PendingGuardian(rs.getString(1), rs.getString(2))).optional().orElse(null);
    }

    /** RN-ACE-26, RN-ACE-28: situação do acesso próprio do aluno adulto, pela conta ligada ao cadastro; nulo sem acesso. {@code EXPIRED}: encerrado pelo prazo do ex-aluno. */
    private String portalAccess(UUID org, Students.Detail d) {
        if (d.minor()) return null;
        return access.of(org, d.id()).map(StudentAccess.Linked::status).filter(s -> !s.equals("NONE") && !s.equals("ENDED")).orElse(null);
    }

    /** Eventos internos (rascunho da matrícula e limpeza de arquivos pelo sistema): ficam na auditoria e não aparecem no histórico da ficha. */
    static final List<String> INTERNAL_ACTIONS = List.of("student.enrollment_draft_saved", "student.enrollment_draft_discarded", "student.origin_proof_purged", "student.enrollment_draft_purged");

    /** R5: ações auditadas do aluno, da mais recente para a mais antiga, sem os valores antes e depois. */
    public PageResponse<HistoryEntry> history(AccountPrincipal who, UUID id, String area, String period, PageRequest page) {
        students.requireAccess(who);
        if (area != null && !area.equals("FINANCIAL") && !area.equals("STUDENTS")) throw new ApiValidationException("area", "FINANCIAL ou STUDENTS");
        if (period != null && !period.equals("12m") && !period.equals("all")) throw new ApiValidationException("period", "12m ou all");
        // A Área vem do prefixo do código da ação; o que não é de cobrança é "Alunos".
        String filters = (area == null ? "" : " and (split_part(a.action, '.', 1) in ('charge', 'payment', 'reminder')) = " + area.equals("FINANCIAL"))
                + ("all".equals(period) ? "" : " and a.occurred_at >= :since");
        OffsetDateTime since = OffsetDateTime.now(clock).minusDays(365);
        return transactions.execute(() -> {
            students.detail(who, id);
            String from = " from audit_log a left join account c on c.id = a.actor_id where a.organization_id = :org "
                    + "and a.entity_type = 'student' and a.entity_id = :id and a.action not in (:internal)" + filters;
            long total = jdbc.sql("select count(*)" + from).param("org", who.organizationId()).param("id", id.toString()).param("internal", INTERNAL_ACTIONS).param("since", since).query(Long.class).single();
            var items = jdbc.sql("select a.action, a.occurred_at, coalesce(nullif(btrim(c.name), ''), c.email), a.actor_profile, a.reason_code, a.reason" + from
                    + " order by a.occurred_at desc, a.id desc limit :limit offset :offset")
                    .param("org", who.organizationId()).param("id", id.toString()).param("internal", INTERNAL_ACTIONS).param("since", since).param("limit", page.size()).param("offset", page.offset())
                    .query((rs, n) -> new HistoryEntry(rs.getString(1), rs.getObject(2, OffsetDateTime.class), rs.getString(3), rs.getString(4),
                            rs.getString(5), rs.getString(6))).list();
            return PageResponse.of(items, page, total);
        });
    }
}
