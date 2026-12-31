package br.com.ctcore.deactivation;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.BlockedCharges;
import br.com.ctcore.billing.ReturnCharges;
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
    /** {@code totalCents}: só na reativação, o total da conta que a tela mostrou; diferente do de agora é 409. */
    public record Input(List<UUID> modalityRowIds, String reason, String reasonText, Long totalCents) {}

    /** O que a reativação de cada modalidade bloqueada vai cobrar. */
    public record ReactivationPreview(List<ReturnCharges.ReturnLine> lines, long totalCents) {}

    public record BatchInput(List<UUID> studentIds, String reason, String reasonText) {}

    public record BatchPreviewInput(List<UUID> studentIds) {}

    public record ReactivationBatchInput(List<UUID> studentIds, String reason, String reasonText, Long totalCents) {}

    public record BatchResult(int changed, int unchanged) {}

    private record Row(UUID id, UUID student, UUID unit, String status, String timezone) {}

    private static final List<String> ACTIVE = List.of("ACTIVE");
    private static final List<String> BLOCKED = List.of("BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT");
    /** O que "Reativar" traz de volta: a bloqueada e a pausada (RN-INA-13), mesmo com a função Pausa desligada. */
    private static final List<String> STOPPED = List.of("BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT", "PAUSED");
    private static final String ROWS = "select m.id, m.student_id, m.unit_id, m.status, u.timezone from enrollment_modality m "
            + "join unit u on u.organization_id = m.organization_id and u.id = m.unit_id where m.organization_id = :org and m.student_id = :s";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final Permissions permissions;
    private final AuditService audit;
    private final SituationNotice notice;
    private final Reactivation reactivation;
    private final BlockedCharges charges;
    private final Clock clock;

    public ManualDeactivation(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, Permissions permissions,
            AuditService audit, SituationNotice notice, Reactivation reactivation, BlockedCharges charges, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.permissions = permissions;
        this.audit = audit;
        this.notice = notice;
        this.reactivation = reactivation;
        this.charges = charges;
        this.clock = clock;
    }

    public void block(AccountPrincipal who, UUID studentId, Input in, String ip) {
        students.requireAccess(who);
        List<UUID> rowIds = BatchIds.require("modalityRowIds", in == null ? null : in.modalityRowIds());
        Clean reason = Reasons.validate(Reasons.Context.BLOCK, in.reason(), in.reasonText());
        List<Row> done = transactions.execute(() -> {
            lock(who.organizationId(), List.of(studentId));
            students.detail(who, studentId);
            students.requireNotAnonymized(who.organizationId(), studentId);
            List<Row> rows = requested(who, studentId, rowIds, ACTIVE);
            blockRows(who, rows, reason, ip);
            return rows;
        });
        done.forEach(r -> notice.send(who.organizationId(), r.student(), r.id(), SituationNotice.Change.BLOCKED));
    }

    /** RNF-13, D7: bloqueia as Ativas dos marcados nas unidades que o chamador gerencia; marcado sem nenhuma conta como sem mudança. */
    public BatchResult blockAll(AccountPrincipal who, BatchInput in, String ip) {
        students.requireAccess(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        Clean reason = Reasons.validate(Reasons.Context.BLOCK, in.reason(), in.reasonText());
        List<List<Row>> done = transactions.execute(() -> {
            lock(who.organizationId(), ids);
            List<List<Row>> marked = marked(who, ids, ACTIVE);
            marked.forEach(rows -> blockRows(who, rows, reason, ip));
            return marked;
        });
        done.forEach(rows -> rows.forEach(r -> notice.queue(who.organizationId(), r.student(), r.id(), SituationNotice.Change.BLOCKED, null)));
        return new BatchResult(done.size(), ids.size() - done.size());
    }

    /** RN-PLA-10: a conta à vista antes de confirmar, por modalidade bloqueada ou pausada nas unidades que o chamador gerencia. Só lê. */
    public ReactivationPreview preview(AccountPrincipal who, UUID studentId) {
        students.requireAccess(who);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            students.detail(who, studentId);
            students.requireNotAnonymized(org, studentId);
            return preview(org, stopped(who, studentId, STOPPED));
        });
    }

    /** RNF-63: a mesma conta para as bloqueadas e pausadas dos marcados. */
    public ReactivationPreview previewAll(AccountPrincipal who, BatchPreviewInput in) {
        students.requireAccess(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        return transactions.execute(() -> preview(who.organizationId(), marked(who, ids, STOPPED).stream().flatMap(List::stream).toList()));
    }

    private ReactivationPreview preview(UUID org, List<Row> rows) {
        List<ReturnCharges.ReturnLine> lines = reactivation.quote(org, rows.stream().map(Row::id).toList());
        return new ReactivationPreview(lines, lines.stream().mapToLong(ReturnCharges.ReturnLine::amountCents).sum());
    }

    /** RN-INA-06: a qualquer hora, mesmo com débito; o prazo de bloqueio recomeça hoje. */
    public void reactivate(AccountPrincipal who, UUID studentId, Input in, String ip) {
        students.requireAccess(who);
        List<UUID> rowIds = BatchIds.require("modalityRowIds", in == null ? null : in.modalityRowIds());
        Clean reason = Reasons.validate(Reasons.Context.REACTIVATE, in.reason(), in.reasonText());
        if (in.totalCents() == null) throw new ApiValidationException("totalCents", "obrigatório");
        List<Reactivation.Line> back = transactions.execute(() -> {
            UUID org = who.organizationId();
            lock(org, List.of(studentId));
            students.detail(who, studentId);
            students.requireNotAnonymized(org, studentId);
            List<Row> rows = requested(who, studentId, rowIds, STOPPED);
            requireSameTotal(org, rows, in.totalCents());
            return bringBack(who, rows, reason, ip);
        });
        back.stream().filter(l -> !l.paused()).forEach(l -> notice.send(who.organizationId(), l.student(), l.back().modalityRowId(), SituationNotice.Change.REACTIVATED, l.back()));
    }

    /** RN-INA-06, RNF-63: o mesmo para as bloqueadas e pausadas de cada marcado, tudo ou nada, com o total da conta conferido. */
    public BatchResult reactivateAll(AccountPrincipal who, ReactivationBatchInput in, String ip) {
        students.requireAccess(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        Clean reason = Reasons.validate(Reasons.Context.REACTIVATE, in.reason(), in.reasonText());
        if (in.totalCents() == null) throw new ApiValidationException("totalCents", "obrigatório");
        List<List<Reactivation.Line>> back = transactions.execute(() -> {
            UUID org = who.organizationId();
            lock(org, ids);
            List<List<Row>> marked = marked(who, ids, STOPPED);
            requireSameTotal(org, marked.stream().flatMap(List::stream).toList(), in.totalCents());
            return marked.stream().map(rows -> bringBack(who, rows, reason, ip)).toList();
        });
        back.stream().flatMap(List::stream).filter(l -> !l.paused())
                .forEach(l -> notice.queue(who.organizationId(), l.student(), l.back().modalityRowId(), SituationNotice.Change.REACTIVATED, l.back()));
        return new BatchResult(back.size(), ids.size() - back.size());
    }

    /** A conta mudou desde que a tela a mostrou: nada é gravado. */
    private void requireSameTotal(UUID org, List<Row> rows, long totalCents) {
        if (preview(org, rows).totalCents() != totalCents) {
            throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("totalCents", "a conta mudou; confira o total de novo")));
        }
    }

    /**
     * A volta à mão de um aluno: o prazo das cobranças que já existiam recomeça hoje (D2) e a dos dias nasce com o próprio. Na pausada vale a data mínima de
     * bloqueio da pausa ({@link PauseEnding}), não o prazo inteiro.
     */
    private List<Reactivation.Line> bringBack(AccountPrincipal who, List<Row> rows, Clean reason, String ip) {
        UUID org = who.organizationId();
        for (Row r : rows.stream().filter(r -> !r.status().equals("PAUSED")).toList()) {
            jdbc.sql("update charge set block_from = :today, block_pause_days = 0, block_not_before = null where organization_id = :org and enrollment_modality_id = :row")
                    .param("today", LocalDate.ofInstant(clock.instant(), ZoneId.of(r.timezone()))).param("org", org).param("row", r.id()).update();
        }
        return reactivation.bringBack(org, rows.stream().map(Row::id).toList(), who.accountId(), actor(who), reason, ip);
    }

    /** Ordem do id (dois lotes que se cruzam não se esperam em círculo); a mesma trava da tarefa de bloqueio e do pagamento. */
    private void lock(UUID org, List<UUID> ids) {
        jdbc.sql("select id from student where organization_id = :org and id in (:ids) order by id for no key update").param("org", org).param("ids", ids)
                .query(UUID.class).list();
    }

    /** As linhas na situação pedida, do aluno, nas unidades que o chamador gerencia. */
    private List<Row> stopped(AccountPrincipal who, UUID studentId, List<String> situations) {
        return rows(who.organizationId(), studentId).stream().filter(r -> situations.contains(r.status()) && manages(who, r.unit())).toList();
    }

    /** Uma lista por marcado que tem o que mudar; aluno fora do alcance (404) ou anonimizado (400) recusa o lote inteiro. */
    private List<List<Row>> marked(AccountPrincipal who, List<UUID> ids, List<String> situations) {
        List<List<Row>> found = new ArrayList<>();
        for (int i = 0; i < ids.size(); i++) {
            if (students.detail(who, ids.get(i)).anonymizedAt() != null) throw new ApiValidationException("studentIds[" + i + "]", "cadastro anonimizado");
            List<Row> rows = stopped(who, ids.get(i), situations);
            if (!rows.isEmpty()) found.add(rows);
        }
        return found;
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
            // RN-INA-05 (D1): o cancelamento é do sistema; não exige a permissão de cancelar cobrança.
            charges.cancelNotStarted(who.organizationId(), r.id(), LocalDate.ofInstant(clock.instant(), ZoneId.of(r.timezone())), actor(who), ip);
        });
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private void record(AccountPrincipal who, Row r, String action, String status, Clean reason, String ip) {
        audit.record(AuditEntry.coded(actor(who), action, "student", r.student().toString(),
                r.unit(), Map.of("status", r.status(), "modalityRowId", r.id().toString()), Map.of("status", status, "modalityRowId", r.id().toString()),
                reason, ip));
    }
}
