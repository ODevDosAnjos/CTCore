package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.CriticalAction;
import br.com.ctcore.identity.CriticalActionGuard;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.storage.FileStorage;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashSet;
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
 * RF-LGP-04 (RN-LGP-05, RN-LGP-06, RN-ACE-21, issue 120): a gestão anonimiza um aluno sem modalidade ativa e sem cobrança em aberto. Os dados pessoais viram valores sem
 * identificação, sem volta; matrícula, cobrança, pagamento e graduação ficam. A palavra e a senha (token de ação crítica) são conferidas no servidor; a gravação trava o aluno
 * e reconfere o estado. Pedido de exclusão do portal (#118) é concluído quando a conta não tem mais ficha por anonimizar na organização.
 */
@Service
public class StudentAnonymization {
    private static final Logger LOG = LoggerFactory.getLogger(StudentAnonymization.class);
    static final String CONFIRMATION = "ANONIMIZAR";
    static final String NAME = "Aluno anonimizado";

    public record Deletion(OffsetDateTime requestedAt, OffsetDateTime dueAt) {}

    public record Check(String name, String status, OffsetDateTime formerSince, int activeModalities, long openDebtCents, Deletion deletionRequest, boolean anonymized,
            boolean canAnonymize) {}

    private record Locked(UUID unitId, String photo) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final CriticalActionGuard guard;
    private final AuditService audit;
    private final FileStorage storage;
    private final Clock clock;

    public StudentAnonymization(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, CriticalActionGuard guard, AuditService audit,
            FileStorage storage, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.guard = guard;
        this.audit = audit;
        this.storage = storage;
        this.clock = clock;
    }

    /** RN-LGP-06: a palavra ANONIMIZAR, sem diferenciar maiúsculas nem espaços nas pontas. */
    static boolean matches(String confirmation) {
        return confirmation != null && CONFIRMATION.equalsIgnoreCase(confirmation.strip());
    }

    private void requirePermission(AccountPrincipal who) {
        if (who == null || (who.role() != Role.COORDINATOR && who.role() != Role.ADMINISTRATOR)) throw new AccessDeniedException("Permission denied");
        students.requireAccess(who);
    }

    public Check check(AccountPrincipal who, UUID id) {
        requirePermission(who);
        return transactions.execute(() -> {
            students.detail(who, id);
            return state(who.organizationId(), id);
        });
    }

    public void anonymize(AccountPrincipal who, UUID id, String confirmation, String reauthToken, String ip) {
        requirePermission(who);
        transactions.execute(() -> {
            students.detail(who, id);
            students.requireNotAnonymized(who.organizationId(), id);
            if (!matches(confirmation)) throw new ApiValidationException("confirmation", "digite ANONIMIZAR");
            refuseIfBlocked(state(who.organizationId(), id));
            return null;
        });
        guard.consume(who, CriticalAction.ANONYMIZE_STUDENT, reauthToken);
        for (String file : transactions.execute(() -> write(who, id, ip))) {
            try {
                storage.delete(file);
            } catch (RuntimeException e) {
                // O comprovante que sobrar sai na rotina da RN-LGP-13.
                LOG.warn("Could not delete anonymized student file: {}", e.getClass().getSimpleName());
            }
        }
    }

    private static void refuseIfBlocked(Check check) {
        if (check.canAnonymize()) return;
        throw new ApiStatusException(ErrorCode.ANONYMIZATION_BLOCKED, List.of(new ApiError.Field("activeModalities", String.valueOf(check.activeModalities())),
                new ApiError.Field("openDebtCents", String.valueOf(check.openDebtCents()))));
    }

    /** Dentro da transação da organização. */
    private Check state(UUID org, UUID id) {
        record Head(String name, String status, OffsetDateTime formerSince, int active, boolean anonymized) {}
        Head head = jdbc.sql("select s.name, " + Students.STATUS + ", (select max(m.ended_at) from enrollment_modality m where m.organization_id = s.organization_id "
                + "and m.student_id = s.id), (select count(*) from enrollment_modality m where m.organization_id = s.organization_id and m.student_id = s.id "
                + "and m.status <> 'ENDED'), s.anonymized_at is not null from student s where s.organization_id = :org and s.id = :id")
                .param("org", org).param("id", id)
                .query((rs, n) -> new Head(rs.getString(1), rs.getString(2), rs.getObject(3, OffsetDateTime.class), rs.getInt(4), rs.getBoolean(5)))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        long debt = jdbc.sql("select coalesce(sum(amount_cents), 0) from charge where organization_id = :org and student_id = :id and status in ('OPEN', 'IN_REVIEW')")
                .param("org", org).param("id", id).query(Long.class).single();
        Set<UUID> linked = accounts(org, id);
        Deletion deletion = jdbc.sql("select requested_at, due_at from account_deletion_request where organization_id = :org and status = 'OPEN' and account_id in (:accounts) "
                + "order by due_at limit 1").param("org", org).param("accounts", linked.isEmpty() ? Set.of(new UUID(0, 0)) : linked)
                .query((rs, n) -> new Deletion(rs.getObject(1, OffsetDateTime.class), rs.getObject(2, OffsetDateTime.class))).optional().orElse(null);
        return new Check(head.anonymized() ? NAME : head.name(), head.status(), head.formerSince(), head.active(), debt, deletion, head.anonymized(),
                !head.anonymized() && head.active() == 0 && debt == 0);
    }

    /** Contas ligadas ao aluno: a dele e a dos responsáveis. */
    private Set<UUID> accounts(UUID org, UUID id) {
        return new LinkedHashSet<>(jdbc.sql("select s.account_id from student s where s.organization_id = :org and s.id = :id and s.account_id is not null "
                + "union select g.account_id from student_guardian sg join guardian g on g.organization_id = sg.organization_id and g.id = sg.guardian_id "
                + "where sg.organization_id = :org and sg.student_id = :id").param("org", org).param("id", id).query(UUID.class).list());
    }

    /** Segunda transação: trava o aluno, reconfere e grava tudo ou nada. Devolve os arquivos (foto e comprovantes) para apagar depois do commit. */
    private List<String> write(AccountPrincipal who, UUID id, String ip) {
        UUID org = who.organizationId();
        Locked row = jdbc.sql("select registered_unit_id, photo from student where organization_id = :org and id = :id for update").param("org", org).param("id", id)
                .query((rs, n) -> new Locked(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        students.requireNotAnonymized(org, id);
        refuseIfBlocked(state(org, id));
        Set<UUID> accounts = accounts(org, id);
        // Antes de limpar o CPF, que é a chave do rascunho (RN-MAT-24).
        jdbc.sql("delete from enrollment_draft d using student s where s.organization_id = :org and s.id = :id and d.organization_id = s.organization_id and d.cpf = s.cpf")
                .param("org", org).param("id", id).update();
        // RN-LGP-06 (issue 925): o histórico de e-mails do aluno e dos responsáveis sem outro aluno, enquanto os endereços ainda existem.
        jdbc.sql("delete from email_message where organization_id = :org and lower(to_email) in (select lower(s.email) from student s where s.organization_id = :org and s.id = :id "
                + "union select lower(a.email) from student_guardian sg join guardian g on g.organization_id = sg.organization_id and g.id = sg.guardian_id "
                + "join account a on a.id = g.account_id where sg.organization_id = :org and sg.student_id = :id and not exists (select 1 from student_guardian o "
                + "where o.organization_id = sg.organization_id and o.guardian_id = sg.guardian_id and o.student_id <> :id))").param("org", org).param("id", id).update();
        jdbc.sql("update student set name = :name, name_key = 'anonimizado-' || id::text, birth_date = make_date(extract(year from birth_date)::int, 1, 1), cpf = null, email = null, "
                + "phone = null, postal_code = '00000000', street = '-', number = '-', complement = null, district = '-', city = '-', state = '-', photo = null, gender = null, "
                + "referral = null, emergency_name = null, emergency_relationship = null, emergency_phone = null, pending_guardian_name = null, pending_guardian_phone = null, account_id = null, email_problem_at = null, "
                + "anonymized_at = :now where organization_id = :org and id = :id")
                .param("name", NAME).param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("org", org).param("id", id).update();
        for (UUID guardian : jdbc.sql("select guardian_id from student_guardian where organization_id = :org and student_id = :id").param("org", org).param("id", id)
                .query(UUID.class).list()) {
            jdbc.sql("select unlink_student_guardian(:s, :g)").param("s", id).param("g", guardian).query(Integer.class).single();
        }
        // A graduação fica (RN-ALU-08), sem o comprovante. Arquivo que outro aluno também referencia não é apagado.
        List<String> files = new ArrayList<>(jdbc.sql("select distinct g.proof_file from student_graduation g where g.organization_id = :org and g.student_id = :id "
                + "and g.proof_file is not null and not exists (select 1 from student_graduation o where o.organization_id = g.organization_id and o.proof_file = g.proof_file "
                + "and o.student_id <> g.student_id)").param("org", org).param("id", id).query(String.class).list());
        jdbc.sql("update student_graduation set proof_file = null, has_proof = false where organization_id = :org and student_id = :id and proof_file is not null")
                .param("org", org).param("id", id).update();
        if (row.photo() != null) files.add(row.photo());
        jdbc.sql("update portal_request set note = null, response = null where organization_id = :org and student_id = :id").param("org", org).param("id", id).update();
        AuditActor actor = new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
        audit.record(new AuditEntry(actor, "student.anonymized", "student", id.toString(), row.unitId(), Map.of("anonymized", false), Map.of("anonymized", true), null, ip));
        for (UUID account : accounts) {
            // Sem ficha ligada por anonimizar na organização (as deste aluno já saíram da ligação), o pedido do portal está cumprido.
            if (jdbc.sql("select exists (select 1 from student s where " + PortalShell.LINKED + " and s.anonymized_at is null)").param("org", org).param("acc", account)
                    .query(Boolean.class).single()) continue;
            for (UUID request : jdbc.sql("update account_deletion_request set status = 'DONE', done_at = :now where organization_id = :org and account_id = :acc and status = 'OPEN' "
                    + "returning id").param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("org", org).param("acc", account).query(UUID.class).list()) {
                audit.record(new AuditEntry(actor, "deletion_request.completed", "deletion_request", request.toString(), null, Map.of(), Map.of("status", "DONE"), null, ip));
            }
        }
        return files;
    }
}
