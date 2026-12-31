package br.com.ctcore.billing;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INA-02, RN-INA-06 (issue 1277): cancela as cobranças acumuladas (vencidas em aberto, de qualquer tipo) de vários alunos marcados, com um motivo, tudo ou
 * nada. A regra é a do cancelamento em lote (RN-COB-10): {@code COLLECTIONS} completo na unidade da cobrança e, no Auxiliar, a chave de cancelar
 * (RN-ACE-32). Cobrança de unidade fora do alcance não entra.
 */
@Service
public class AccumulatedCharges {
    public record PreviewInput(List<UUID> studentIds) {}

    /** {@code totalCents}: o total que a prévia mostrou; se mudou, nada é cancelado. */
    public record CancelInput(List<UUID> studentIds, Long totalCents, String reason, String reasonText) {}

    public record Line(UUID studentId, String name, int count, long totalCents) {}

    /** {@code students}: só quem tem cobrança acumulada, por nome. */
    public record Preview(List<Line> students, int count, long totalCents) {}

    public record Canceled(int canceled, int students) {}

    private record Due(UUID id, UUID unit, UUID student, String name, long cents) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final ChargeActions actions;
    private final Clock clock;

    public AccumulatedCharges(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, ChargeActions actions, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.actions = actions;
        this.clock = clock;
    }

    public Preview preview(AccountPrincipal who, PreviewInput in) {
        requireCollections(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        return transactions.execute(() -> {
            requireStudents(who.organizationId(), ids);
            Map<UUID, Line> lines = new LinkedHashMap<>();
            long total = 0;
            List<Due> due = overdue(who, ids, false);
            for (Due d : due) {
                lines.merge(d.student(), new Line(d.student(), d.name(), 1, d.cents()),
                        (a, b) -> new Line(a.studentId(), a.name(), a.count() + 1, a.totalCents() + b.totalCents()));
                total += d.cents();
            }
            return new Preview(new ArrayList<>(lines.values()), due.size(), total);
        });
    }

    public Canceled cancel(AccountPrincipal who, CancelInput in, String ip) {
        requireCollections(who);
        List<UUID> ids = BatchIds.require("studentIds", in == null ? null : in.studentIds());
        Clean why = Reasons.validate(Reasons.Context.CANCEL_CHARGE, in.reason(), in.reasonText());
        if (in.totalCents() == null) throw new ApiValidationException("totalCents", "obrigatório");
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            requireStudents(org, ids);
            // A ordem das travas do dinheiro (ChargeLocks): os alunos antes das cobranças.
            jdbc.sql("select id from student where organization_id = :org and id in (:ids) order by id for no key update").param("org", org).param("ids", ids)
                    .query(UUID.class).list();
            List<Due> due = overdue(who, ids, true);
            if (due.stream().mapToLong(Due::cents).sum() != in.totalCents()) {
                throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("totalCents", "as cobranças mudaram; confira o total de novo")));
            }
            AuditActor actor = new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
            due.forEach(d -> actions.cancelLocked(org, actor, d.id(), why, ip));
            return new Canceled(due.size(), (int) due.stream().map(Due::student).distinct().count());
        });
    }

    private void requireCollections(AccountPrincipal who) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    /** Aluno de outra organização ou que não existe: 404, sem dizer qual. */
    private void requireStudents(UUID org, List<UUID> ids) {
        int found = jdbc.sql("select count(*) from student where organization_id = :org and id in (:ids)").param("org", org).param("ids", ids)
                .query(Integer.class).single();
        if (found != ids.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    /** As vencidas em aberto dos marcados nas unidades em que o chamador mexe em cobranças; a chave de cancelar é pedida por unidade. */
    private List<Due> overdue(AccountPrincipal who, List<UUID> ids, boolean lock) {
        List<Due> due = jdbc.sql("select c.id, c.unit_id, c.student_id, s.name, c.amount_cents from charge c "
                + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                + "where c.organization_id = :org and c.student_id in (:ids) and " + Charges.overdue("c", "u") + " order by s.name_key, s.name, s.id, c.id"
                + (lock ? " for update of c" : "")).param("org", who.organizationId()).param("ids", ids).param("now", OffsetDateTime.now(clock))
                .query((rs, n) -> new Due(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getString(4), rs.getLong(5))).list();
        List<Due> reached = due.stream().filter(d -> permissions.grant(who, Permission.COLLECTIONS, d.unit()) == Access.FULL).toList();
        reached.stream().map(Due::unit).distinct().forEach(unit -> permissions.require(who, Permission.CHARGE_CANCEL, unit));
        return reached;
    }
}
