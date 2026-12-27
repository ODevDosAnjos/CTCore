package br.com.ctcore.teacher;

import br.com.ctcore.agenda.FutureLessons;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.LinkService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.payable.TeacherPay;
import br.com.ctcore.staff.StaffUsers;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.trainingclass.TrainingClassWrite;
import br.com.ctcore.trainingclass.TrainingClasses;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PRO-04 / RN-PRO-05: inativar o professor. Muda a situação e encerra os acessos de equipe dele na organização, o de Professor e o de
 * Administrador (e as sessões que dependiam deles); o de Coordenador, com a administração que ele se deu, e os de portal ficam, como a conta e o
 * {@code account_id} do cadastro (D2). O Coordenador inativa qualquer um; o Administrador só quem tem todas as unidades entre as dele (D3) e não
 * faz gestão (RN-ACE-27).
 */
@Service
public class TeacherDeactivation {
    /**
     * {@code managementUnits}: onde ele deixa de administrar; {@code managementName}: de quem é esse acesso, só quando a pessoa foi achada pelo
     * e-mail do cadastro, que pode ser de duas; {@code coordinator}: continua Coordenador. O Administrador recebe os três de unidade e nome vazios.
     */
    public record Preview(List<Teachers.DeactivationClass> headClasses, List<Teachers.AssistantClass> assistantClasses, boolean canDeactivate, Blocked blockedBy,
            List<Teachers.UnitRef> managementUnits, String managementName, List<Teachers.UnitRef> unitsWithoutAdministrator, boolean coordinator) {}

    /** Por que não dá para inativar; nulo quando dá. */
    public enum Blocked { INACTIVE, OUT_OF_REACH, MANAGEMENT, LAST_ADMINISTRATOR }

    /** RN-PRO-05: novo titular de uma turma do professor inativado. */
    public record Replacement(UUID classId, UUID teacherId) {}

    public record Request(String reason, String reasonText, List<Replacement> replacements) {}

    private final TrainingClassWrite classWrite;
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Teachers teachers;
    private final LinkService links;
    private final TeacherAccess access;
    private final StaffUsers staff;
    private final AuditService audit;
    private final TeacherPay pay;
    private final FutureLessons future;
    private final TrainingClasses classes;
    private final Notifications notifications;

    public TeacherDeactivation(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Teachers teachers, LinkService links,
            TeacherAccess access, StaffUsers staff, AuditService audit, TrainingClassWrite classWrite, TeacherPay pay, FutureLessons future,
            TrainingClasses classes, Notifications notifications) {
        this.classes = classes;
        this.notifications = notifications;
        this.future = future;
        this.pay = pay;
        this.classWrite = classWrite;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.teachers = teachers;
        this.links = links;
        this.access = access;
        this.staff = staff;
        this.audit = audit;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    /** O que a inativação encerra ({@code ending}; {@code admin} é o de Administrador entre eles, ou nulo) e o que a impede. */
    private record Plan(List<TeacherAccess.Open> ending, TeacherAccess.Open admin, Set<UUID> withoutAdministrator, boolean coordinator, Blocked blockedBy) {}

    private Plan plan(AccountPrincipal who, Teachers.Basic t) {
        List<TeacherAccess.Open> open = access.open(who, t);
        boolean coordinator = open.stream().anyMatch(l -> l.role() == Role.COORDINATOR);
        List<TeacherAccess.Open> ending = open.stream().filter(l -> l.role() == Role.TEACHER || l.role() == Role.ADMINISTRATOR && !coordinator).toList();
        TeacherAccess.Open admin = ending.stream().filter(l -> l.role() == Role.ADMINISTRATOR).findFirst().orElse(null);
        Set<UUID> without = admin == null || admin.pending() ? Set.of() : staff.leftWithoutAdministrator(who, admin.id(), admin.units());
        Blocked blocked = t.status().equals("INACTIVE") ? Blocked.INACTIVE
                : !teachers.inReach(who, t.id()) ? Blocked.OUT_OF_REACH
                : admin != null && who.role() == Role.ADMINISTRATOR ? Blocked.MANAGEMENT
                : without.isEmpty() ? null : Blocked.LAST_ADMINISTRATOR;
        return new Plan(ending, admin, without, coordinator, blocked);
    }

    public Preview preview(AccountPrincipal who, UUID id) {
        teachers.requireAccess(who);
        return transactions.execute(() -> {
            Teachers.Basic t = teachers.find(who, id);
            Plan p = plan(who, t);
            boolean shows = p.admin() != null && who.role() == Role.COORDINATOR && p.blockedBy() != Blocked.INACTIVE;
            return new Preview(teachers.headClasses(id), teachers.assistantClasses(id), p.blockedBy() == null, p.blockedBy(),
                    shows ? teachers.unitRefs(p.admin().units()) : List.of(), shows && t.accountId() == null ? p.admin().accountName() : null,
                    shows ? teachers.unitRefs(p.withoutAdministrator()) : List.of(), p.coordinator());
        });
    }

    public Teachers.Detail deactivate(AccountPrincipal who, UUID id, Request request, String ip) {
        teachers.requireAccess(who);
        Reasons.Clean reason = Reasons.validate(Reasons.Context.DEACTIVATE_TEACHER, request == null ? null : request.reason(), request == null ? null : request.reasonText());
        List<Replacement> replacements = request.replacements() == null ? List.of() : request.replacements();
        // O fim das sessões audita em outras organizações e por isso roda depois do commit desta.
        record Result(Teachers.Detail detail, LinkService.Before ended, String name, List<TrainingClasses.Orphan> orphans) {}
        Result r = transactions.execute(() -> {
            jdbc.sql("select id from organization where id = :org for update").param("org", who.organizationId()).query(UUID.class).single();
            Teachers.Basic t = teachers.find(who, id);
            Plan p = plan(who, t);
            if (p.blockedBy() == Blocked.INACTIVE) throw new ApiStatusException(ErrorCode.CONFLICT);
            if (p.blockedBy() == Blocked.LAST_ADMINISTRATOR) staff.requireOtherAdministrators(who, p.admin().id(), p.admin().units());
            if (p.blockedBy() != null) throw new AccessDeniedException("Units out of reach or management to end");
            // Tudo é validado e gravado na mesma transação: um erro de campo desfaz até a troca de titular já feita.
            List<Teachers.DeactivationClass> heads = teachers.headClasses(id);
            List<Teachers.AssistantClass> assistants = teachers.assistantClasses(id);
            Set<UUID> headIds = new HashSet<>(heads.stream().map(Teachers.DeactivationClass::id).toList());
            Set<UUID> replaced = new LinkedHashSet<>();
            for (Replacement rep : replacements) {
                if (rep == null || rep.classId() == null || rep.teacherId() == null || rep.teacherId().equals(id) || !headIds.contains(rep.classId()) || !replaced.add(rep.classId())) {
                    throw new ApiValidationException("replacements", "turma ou professor inválido");
                }
                classWrite.replaceHead(who, rep.classId(), rep.teacherId(), ip);
            }
            jdbc.sql("delete from training_class_assistant where organization_id = :org and teacher_id = :id and class_id in (select id from training_class where status = 'ACTIVE')")
                    .param("org", who.organizationId()).param("id", id).update();
            LinkService.Before ended = access.end(who, p.ending());
            pay.stop(who, id, ip);
            jdbc.sql("update teacher set status = 'INACTIVE' where id = :id").param("id", id).update();
            int withoutTeacher = future.teacherLeft(who.organizationId(), id);
            audit.record(AuditEntry.coded(actor(who), "teacher.deactivated", "teacher", id.toString(), null,
                    Map.of("status", "ACTIVE"), Map.of("status", "INACTIVE", "reasonCode", reason.code(), "classesWithoutHead", heads.size() - replaced.size(),
                            "lessonsWithoutTeacher", withoutTeacher,
                            "replacedClassIds", replaced.stream().map(UUID::toString).toList(),
                            "assistantClassIds", assistants.stream().map(a -> a.id().toString()).toList(),
                            "accessEnded", p.ending().stream().anyMatch(l -> l.role() == Role.TEACHER),
                            "managementEnded", p.admin() == null ? List.of() : p.admin().units().stream().map(UUID::toString).sorted().toList()), reason, ip));
            return new Result(teachers.detail(who, id), ended, t.name(), classes.orphansOf(who.organizationId(), id));
        });
        if (r.ended() != null) links.sessionsAfter(actor(who), r.ended());
        // Sem ref_id: a mesma turma pode ficar sem titular de novo, e o índice notification_once engoliria o segundo aviso. Repetir a inativação dá 409.
        for (TrainingClasses.Orphan c : r.orphans()) {
            notifications.publish(who.organizationId(), c.unitId(), NotificationType.CLASS_WITHOUT_TEACHER, "training_class", null,
                    Map.of("classId", c.id().toString(), "className", c.name(), "teacherName", r.name()));
        }
        return r.detail();
    }
}
