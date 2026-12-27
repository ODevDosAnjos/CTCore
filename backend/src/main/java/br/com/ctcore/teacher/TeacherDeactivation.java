package br.com.ctcore.teacher;

import br.com.ctcore.agenda.FutureLessons;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.identity.LinkService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.payable.TeacherPay;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.trainingclass.TrainingClassWrite;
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
 * RF-PRO-04 / RN-PRO-05: inativar o professor. Muda a situação, encerra o vínculo de Professor (e as sessões que dependiam dele); a
 * conta e o {@code account_id} do cadastro ficam (D2). O Coordenador inativa qualquer um; o Administrador só quem tem todas as
 * unidades entre as dele (D3).
 */
@Service
public class TeacherDeactivation {
    public record Preview(List<Teachers.DeactivationClass> headClasses, List<Teachers.AssistantClass> assistantClasses, boolean canDeactivate) {}

    /** RN-PRO-05: novo titular de uma turma do professor inativado. */
    public record Replacement(UUID classId, UUID teacherId) {}

    public record Request(String reason, String reasonText, List<Replacement> replacements) {}

    private final TrainingClassWrite classWrite;
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Teachers teachers;
    private final LinkService links;
    private final InviteService invites;
    private final AuditService audit;
    private final TeacherPay pay;
    private final FutureLessons future;

    public TeacherDeactivation(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Teachers teachers, LinkService links,
            InviteService invites, AuditService audit, TrainingClassWrite classWrite, TeacherPay pay, FutureLessons future) {
        this.future = future;
        this.pay = pay;
        this.classWrite = classWrite;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.teachers = teachers;
        this.links = links;
        this.invites = invites;
        this.audit = audit;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    /** Coordenador alcança todos; Administrador só se todas as unidades do professor (ativas ou não) forem dele. */
    private boolean inReach(AccountPrincipal who, UUID id) {
        if (who.role() != Role.ADMINISTRATOR) return true;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        return reach.containsAll(jdbc.sql("select unit_id from teacher_unit where organization_id = :org and teacher_id = :id")
                .param("org", who.organizationId()).param("id", id).query(UUID.class).list());
    }

    public Preview preview(AccountPrincipal who, UUID id) {
        teachers.requireAccess(who);
        return transactions.execute(() -> {
            Teachers.Basic t = teachers.find(who, id);
            return new Preview(teachers.headClasses(id), teachers.assistantClasses(id), t.status().equals("ACTIVE") && inReach(who, id));
        });
    }

    public Teachers.Detail deactivate(AccountPrincipal who, UUID id, Request request, String ip) {
        teachers.requireAccess(who);
        Reasons.Clean reason = Reasons.validate(Reasons.Context.DEACTIVATE_TEACHER, request == null ? null : request.reason(), request == null ? null : request.reasonText());
        List<Replacement> replacements = request.replacements() == null ? List.of() : request.replacements();
        Inviter inviter = new Inviter(who.accountId(), who.role(), who.units());
        // O fim das sessões audita em outras organizações e por isso roda depois do commit desta.
        record Result(Teachers.Detail detail, LinkService.Before ended) {}
        Result r = transactions.execute(() -> {
            jdbc.sql("select id from organization where id = :org for update").param("org", who.organizationId()).query(UUID.class).single();
            Teachers.Basic t = teachers.find(who, id);
            if (!inReach(who, id)) throw new AccessDeniedException("Units out of reach");
            if (t.status().equals("INACTIVE")) throw new ApiStatusException(ErrorCode.CONFLICT);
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
            LinkService.Before ended = null;
            if (t.accountId() != null && !t.access().equals("NONE") && !t.access().equals("ENDED")) {
                UUID link = jdbc.sql("select id from account_link where organization_id = :org and account_id = :a and role = 'TEACHER'")
                        .param("org", who.organizationId()).param("a", t.accountId()).query(UUID.class).single();
                if (t.access().equals("PENDING")) invites.cancelTeacher(inviter, who.organizationId(), link);
                else ended = links.endInScope(actor(who), who.organizationId(), link);
            }
            pay.stop(who, id, ip);
            jdbc.sql("update teacher set status = 'INACTIVE' where id = :id").param("id", id).update();
            int withoutTeacher = future.teacherLeft(who.organizationId(), id);
            audit.record(AuditEntry.coded(actor(who), "teacher.deactivated", "teacher", id.toString(), null,
                    Map.of("status", "ACTIVE"), Map.of("status", "INACTIVE", "reasonCode", reason.code(), "classesWithoutHead", heads.size() - replaced.size(),
                            "lessonsWithoutTeacher", withoutTeacher,
                            "replacedClassIds", replaced.stream().map(UUID::toString).toList(),
                            "assistantClassIds", assistants.stream().map(a -> a.id().toString()).toList(),
                            "accessEnded", !t.access().equals("NONE") && !t.access().equals("ENDED")), reason, ip));
            return new Result(teachers.detail(who, id), ended);
        });
        if (r.ended() != null) links.sessionsAfter(actor(who), r.ended());
        return r.detail();
    }
}
