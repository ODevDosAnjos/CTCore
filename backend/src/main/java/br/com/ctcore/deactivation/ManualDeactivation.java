package br.com.ctcore.deactivation;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.student.Students;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INA-02, RN-INA-06 (issues 110 e 1277): a gestão bloqueia (Bloqueada pela gestão) e reativa modalidades, com motivo, de um aluno ou de vários marcados.
 * Permissão de matricular e encerrar na unidade da modalidade. Cada pedido é uma transação, tudo ou nada, com os alunos travados como na tarefa de bloqueio e
 * no pagamento; os e-mails saem depois do commit, os do lote pela fila.
 */
@Service
public class ManualDeactivation {
    public record Input(List<UUID> modalityRowIds, String reason, String reasonText) {}

    public record BatchInput(List<UUID> studentIds, String reason, String reasonText) {}

    public record BatchResult(int changed, int unchanged) {}

    private record Row(UUID id, UUID student, UUID unit, String status, String timezone) {}

    /** O que uma ação grava nas linhas de um aluno, dentro da transação em curso. */
    private interface Apply {
        void to(AccountPrincipal who, List<Row> rows, Clean reason, String ip);
    }

    private static final List<String> ACTIVE = List.of("ACTIVE");
    private static final List<String> BLOCKED = List.of("BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT");
    private static final String ROWS = "select m.id, m.student_id, m.unit_id, m.status, u.timezone from enrollment_modality m "
            + "join unit u on u.organization_id = m.organization_id and u.id = m.unit_id where m.organization_id = :org and m.student_id = :s";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final Permissions permissions;
    private final AuditService audit;
    private final SituationNotice notice;
    private final Reactivation reactivation;
    private final Clock clock;

    public ManualDeactivation(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, Permissions permissions,
            AuditService audit, SituationNotice notice, Reactivation reactivation, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.permissions = permissions;
        this.audit = audit;
        this.notice = notice;
        this.reactivation = reactivation;
        this.clock = clock;
    }

    public void block(AccountPrincipal who, UUID studentId, Input in, String ip) {
        one(who, studentId, in, Reasons.Context.BLOCK, ACTIVE, this::blockRows, SituationNotice.Change.BLOCKED, ip);
    }

    /** RNF-13, D7: bloqueia as Ativas dos marcados nas unidades que o chamador gerencia; marcado sem nenhuma conta como sem mudança. */
    public BatchResult blockAll(AccountPrincipal who, BatchInput in, String ip) {
        return all(who, in, Reasons.Context.BLOCK, ACTIVE, this::blockRows, SituationNotice.Change.BLOCKED, ip);
    }

    /** RN-INA-06: a qualquer hora, mesmo com débito; o prazo de bloqueio recomeça hoje. */
    public void reactivate(AccountPrincipal who, UUID studentId, Input in, String ip) {
        one(who, studentId, in, Reasons.Context.REACTIVATE, BLOCKED, this::bringBack, SituationNotice.Change.REACTIVATED, ip);
    }

    /** RN-INA-06, RNF-63: o mesmo para os bloqueados de cada marcado, nas unidades que o chamador gerencia. */
    public BatchResult reactivateAll(AccountPrincipal who, BatchInput in, String ip) {
        return all(who, in, Reasons.Context.REACTIVATE, BLOCKED, this::bringBack, SituationNotice.Change.REACTIVATED, ip);
    }

    private void one(AccountPrincipal who, UUID studentId, Input in, Reasons.Context context, List<String> from, Apply apply, SituationNotice.Change change, String ip) {
        students.requireAccess(who);
        List<UUID> rowIds = BatchIds.require("modalityRowIds", in == null ? null : in.modalityRowIds());
        Clean reason = Reasons.validate(context, in.reason(), in.reasonText());
        List<Row> done = transactions.execute(() -> {
            lock(who.organizationId(), List.of(studentId));
            students.detail(who, studentId);
            students.requireNotAnonymized(who.organizationId(), studentId);
            List<Row> rows = requested(who, studentId, rowIds, from);
            apply.to(who, rows, reason, ip);
            return rows;
        });
        done.forEach(r -> notice.send(who.organizationId(), r.student(), r.id(), change));
    }

    private BatchResult all(AccountPrincipal who, BatchInput in, Reasons.Context context, List<String> from, Apply apply, SituationNotice.Change change, String ip) {
        students.requireAccess(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        Clean reason = Reasons.validate(context, in.reason(), in.reasonText());
        List<Row> done = new ArrayList<>();
        int changed = transactions.execute(() -> {
            UUID org = who.organizationId();
            lock(org, ids);
            int n = 0;
            for (int i = 0; i < ids.size(); i++) {
                UUID student = ids.get(i);
                if (students.detail(who, student).anonymizedAt() != null) {
                    throw new ApiValidationException("studentIds[" + i + "]", "cadastro anonimizado");
                }
                List<Row> rows = rows(org, student).stream().filter(r -> from.contains(r.status()) && manages(who, r.unit())).toList();
                if (rows.isEmpty()) continue;
                apply.to(who, rows, reason, ip);
                done.addAll(rows);
                n++;
            }
            return n;
        });
        done.forEach(r -> notice.queue(who.organizationId(), r.student(), r.id(), change));
        return new BatchResult(changed, ids.size() - changed);
    }

    /** Ponto único da volta à mão, de um ou de vários: a modalidade volta a Ativa e o prazo das cobranças dela recomeça hoje (D2). */
    private void bringBack(AccountPrincipal who, List<Row> rows, Clean reason, String ip) {
        UUID org = who.organizationId();
        reactivation.activate(org, rows.stream().map(Row::id).toList(), OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
        for (Row r : rows) {
            jdbc.sql("update charge set block_from = :today, block_pause_days = 0, block_not_before = null where organization_id = :org and enrollment_modality_id = :row")
                    .param("today", LocalDate.ofInstant(clock.instant(), ZoneId.of(r.timezone()))).param("org", org).param("row", r.id()).update();
            record(who, r, "student.modality_reactivated", "ACTIVE", reason, ip);
            notice.record(org, r.student(), r.id(), SituationNotice.Change.REACTIVATED);
        }
    }

    /** Ordem do id (dois lotes que se cruzam não se esperam em círculo); a mesma trava da tarefa de bloqueio e do pagamento. */
    private void lock(UUID org, List<UUID> ids) {
        jdbc.sql("select id from student where organization_id = :org and id in (:ids) order by id for no key update").param("org", org).param("ids", ids)
                .query(UUID.class).list();
    }

    private List<Row> rows(UUID org, UUID studentId) {
        return jdbc.sql(ROWS).param("org", org).param("s", studentId)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getString(4),
                        rs.getString(5))).list();
    }

    /** As linhas pedidas, do aluno (404), de unidade que o chamador gerencia (403) e na situação exigida (409). */
    private List<Row> requested(AccountPrincipal who, UUID studentId, List<UUID> rowIds, List<String> situations) {
        List<Row> found = rows(who.organizationId(), studentId).stream().filter(r -> rowIds.contains(r.id())).toList();
        if (found.size() != rowIds.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        for (Row r : found) {
            if (!manages(who, r.unit())) throw new AccessDeniedException("Permission denied");
        }
        if (!found.stream().allMatch(r -> situations.contains(r.status()))) {
            throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("modalityRowIds", "a situação da modalidade mudou")));
        }
        return found;
    }

    private boolean manages(AccountPrincipal who, UUID unit) {
        return permissions.grant(who, Permission.STUDENT_MANAGE, unit) != Access.NONE;
    }

    private void blockRows(AccountPrincipal who, List<Row> rows, Clean reason, String ip) {
        jdbc.sql("update enrollment_modality set status = 'BLOCKED_MANAGEMENT', blocked_at = :now where organization_id = :org and id in (:ids)")
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("org", who.organizationId())
                .param("ids", rows.stream().map(Row::id).toList()).update();
        rows.forEach(r -> {
            record(who, r, "student.modality_inactivated", "BLOCKED_MANAGEMENT", reason, ip);
            notice.record(who.organizationId(), r.student(), r.id(), SituationNotice.Change.BLOCKED);
        });
    }

    private void record(AccountPrincipal who, Row r, String action, String status, Clean reason, String ip) {
        audit.record(AuditEntry.coded(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), action, "student", r.student().toString(),
                r.unit(), Map.of("status", r.status(), "modalityRowId", r.id().toString()), Map.of("status", status, "modalityRowId", r.id().toString()),
                reason, ip));
    }
}
