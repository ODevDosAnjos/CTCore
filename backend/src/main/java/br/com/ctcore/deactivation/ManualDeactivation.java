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
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INA-02, RN-INA-06 e 07 (issue 110): a gestão inativa (Bloqueada pela gestão) e reativa modalidades, com motivo. Permissão de matricular e
 * encerrar na unidade da modalidade. Cada pedido é uma transação, com o aluno travado como na tarefa de bloqueio e no pagamento; os e-mails saem
 * depois do commit.
 */
@Service
public class ManualDeactivation {
    /** {@code totalCents}: só na reativação, o total da conta que a tela mostrou; diferente do de agora é 409. */
    public record Input(List<UUID> modalityRowIds, String reason, String reasonText, Long totalCents) {}

    /** O que a reativação de cada modalidade bloqueada vai cobrar. */
    public record ReactivationPreview(List<ReturnCharges.ReturnLine> lines, long totalCents) {}

    public record BatchInput(List<UUID> studentIds, String reason, String reasonText) {}

    public record BatchResult(int changed, int unchanged) {}

    private record Row(UUID id, UUID student, UUID unit, String status, OffsetDateTime blockedAt, String timezone) {}

    private static final String ROWS = "select m.id, m.student_id, m.unit_id, m.status, m.blocked_at, u.timezone from enrollment_modality m "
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

    public void inactivate(AccountPrincipal who, UUID studentId, Input in, String ip) {
        students.requireAccess(who);
        List<UUID> rowIds = BatchIds.require("modalityRowIds", in == null ? null : in.modalityRowIds());
        Clean reason = Reasons.validate(Reasons.Context.INACTIVATE, in.reason(), in.reasonText());
        List<Row> done = transactions.execute(() -> {
            lock(who.organizationId(), List.of(studentId));
            students.detail(who, studentId);
            students.requireNotAnonymized(who.organizationId(), studentId);
            List<Row> rows = requested(who, studentId, rowIds, List.of("ACTIVE"));
            block(who, rows, reason, ip);
            return rows;
        });
        notify(who.organizationId(), done, SituationNotice.Change.BLOCKED);
    }

    /** RNF-13, D7: tudo ou nada; bloqueia as Ativas dos marcados nas unidades que o chamador gerencia; marcado sem nenhuma conta como sem mudança. */
    public BatchResult inactivateAll(AccountPrincipal who, BatchInput in, String ip) {
        students.requireAccess(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        Clean reason = Reasons.validate(Reasons.Context.INACTIVATE, in.reason(), in.reasonText());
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
                List<Row> rows = rows(org, student).stream().filter(r -> r.status().equals("ACTIVE") && manages(who, r.unit())).toList();
                if (rows.isEmpty()) continue;
                block(who, rows, reason, ip);
                done.addAll(rows);
                n++;
            }
            return n;
        });
        notify(who.organizationId(), done, SituationNotice.Change.BLOCKED);
        return new BatchResult(changed, ids.size() - changed);
    }

    /** RN-PLA-10: a conta à vista antes de confirmar, por modalidade bloqueada nas unidades que o chamador gerencia. Só lê. */
    public ReactivationPreview preview(AccountPrincipal who, UUID studentId) {
        students.requireAccess(who);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            students.detail(who, studentId);
            students.requireNotAnonymized(org, studentId);
            List<UUID> blocked = rows(org, studentId).stream().filter(r -> r.status().startsWith("BLOCKED") && manages(who, r.unit())).map(Row::id).toList();
            List<ReturnCharges.ReturnLine> lines = reactivation.quote(org, blocked);
            return new ReactivationPreview(lines, total(lines));
        });
    }

    /** R2 e R3: a bloqueada pela gestão só a partir de 2 dias de calendário da unidade depois do bloqueio (D4); o prazo de bloqueio recomeça hoje (D2). */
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
            List<Row> rows = requested(who, studentId, rowIds, List.of("BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT"));
            for (Row r : rows) {
                if (!r.status().equals("BLOCKED_MANAGEMENT") || r.blockedAt() == null) continue;
                ZoneId zone = ZoneId.of(r.timezone());
                LocalDate from = r.blockedAt().atZoneSameInstant(zone).toLocalDate().plusDays(2);
                if (LocalDate.ofInstant(clock.instant(), zone).isBefore(from)) {
                    throw new ApiStatusException(ErrorCode.UNPROCESSABLE,
                            List.of(new ApiError.Field("modalityRowIds", "a partir de " + from.format(DateTimeFormatter.ofPattern("dd/MM")))));
                }
            }
            if (total(reactivation.quote(org, rowIds)) != in.totalCents()) throw new ApiStatusException(ErrorCode.CONFLICT);
            // Antes da volta: o prazo das cobranças que já existiam recomeça; a dos dias nasce com o próprio.
            for (Row r : rows) {
                jdbc.sql("update charge set block_from = :today, block_pause_days = 0, block_not_before = null where organization_id = :org and enrollment_modality_id = :row")
                        .param("today", LocalDate.ofInstant(clock.instant(), ZoneId.of(r.timezone()))).param("org", org).param("row", r.id()).update();
            }
            return reactivation.bringBack(org, rowIds, who.accountId(), actor(who), reason, ip);
        });
        back.forEach(l -> notice.send(who.organizationId(), l.student(), l.back().modalityRowId(), SituationNotice.Change.REACTIVATED, l.back()));
    }

    private static long total(List<ReturnCharges.ReturnLine> lines) {
        return lines.stream().mapToLong(ReturnCharges.ReturnLine::amountCents).sum();
    }

    /** Ordem do id (dois lotes que se cruzam não se esperam em círculo); a mesma trava da tarefa de bloqueio e do pagamento. */
    private void lock(UUID org, List<UUID> ids) {
        jdbc.sql("select id from student where organization_id = :org and id in (:ids) order by id for no key update").param("org", org).param("ids", ids)
                .query(UUID.class).list();
    }

    private List<Row> rows(UUID org, UUID studentId) {
        return jdbc.sql(ROWS).param("org", org).param("s", studentId)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getString(4),
                        rs.getObject(5, OffsetDateTime.class), rs.getString(6))).list();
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

    private void block(AccountPrincipal who, List<Row> rows, Clean reason, String ip) {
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

    private void notify(UUID org, List<Row> rows, SituationNotice.Change change) {
        rows.forEach(r -> notice.send(org, r.student(), r.id(), change));
    }
}
