package br.com.ctcore.trainingclass;

import br.com.ctcore.agenda.FutureLessons;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.communication.ClassNotices;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RN-TUR-03: desativar a turma muda a situação e retira as aulas que ainda não começaram; só se nenhum aluno a tem como turma principal. */
@Service
public class TrainingClassDeactivation {
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final TrainingClasses classes;
    private final AuditService audit;
    private final FutureLessons future;
    private final ClassNotices notices;

    public TrainingClassDeactivation(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, TrainingClasses classes, AuditService audit,
            FutureLessons future, ClassNotices notices) {
        this.notices = notices;
        this.future = future;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.classes = classes;
        this.audit = audit;
    }

    public TrainingClasses.Detail deactivate(AccountPrincipal who, UUID id, String ip) {
        return transactions.execute(() -> {
            future.lock(who.organizationId());
            jdbc.sql("select id from training_class where id = :id and organization_id = :org for update")
                    .param("id", id).param("org", who.organizationId()).query(UUID.class).optional();
            TrainingClasses.Detail before = classes.get(who, id); // permissão, alcance e 404
            UUID unit = before.unit().id();
            if (before.status().equals("INACTIVE")) throw new ApiStatusException(ErrorCode.CONFLICT);
            int blocking = classes.primaryStudents(id);
            if (blocking > 0) {
                List<ApiError.Field> fields = new ArrayList<>(List.of(new ApiError.Field("primaryStudents", String.valueOf(blocking))));
                classes.primaryStudentList(id, TrainingClasses.BLOCKERS).forEach(b -> fields.add(new ApiError.Field("student", b.name() + " · " + b.modality())));
                throw new ApiStatusException(ErrorCode.HAS_PRIMARY_STUDENTS, fields);
            }
            jdbc.sql("update training_class set status = 'INACTIVE' where id = :id and organization_id = :org")
                    .param("id", id).param("org", who.organizationId()).update();
            int removed = future.classDeactivated(who.organizationId(), unit, id);
            if (removed > 0) notices.classClosed(who.organizationId(), id); // RN-TUR-03: um e-mail só, não um por aula
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "class.deactivated",
                    "training_class", id.toString(), unit, Map.of("status", "ACTIVE"), Map.of("status", "INACTIVE", "removedLessons", removed), null, ip));
            return classes.get(who, id);
        });
    }
}
