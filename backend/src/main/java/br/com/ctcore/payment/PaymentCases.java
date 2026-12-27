package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.student.PortalFinance;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RN-PAG-19 (issue 922): os pagamentos em duplicidade e sem baixa ainda abertos, e o fechamento pela gestão. */
@Service
public class PaymentCases {
    private static final Set<String> RESOLUTIONS = Set.of("REFUNDED", "CREDITED", "SETTLED");

    public record Named(UUID id, String name) {}

    public record Item(UUID id, String kind, Named student, UUID chargeId, String reference, Named unit, long amountCents, String method, OffsetDateTime detectedAt,
            String providerId, boolean canResolve) {}

    public record Listing(List<Item> items) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Clock clock;

    public PaymentCases(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.clock = clock;
    }

    private void requireCollections(AccountPrincipal who) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    /** Mais antigo primeiro; só as unidades do vínculo (ou a de {@code unitId}; fora do alcance, lista vazia). */
    public Listing open(AccountPrincipal who, UUID unitId) {
        requireCollections(who);
        boolean coordinator = who.role() == Role.COORDINATOR;
        if (!coordinator && who.units().isEmpty()) return new Listing(List.of());
        return transactions.execute(() -> {
            // REFERENCE usa a modalidade trazida por PortalFinance.JOIN, sobre o alias c.
            var query = jdbc.sql("select d.id, d.kind, s.id, s.name, c.id, " + PortalFinance.REFERENCE + ", u.id, u.name, d.amount_cents - d.refunded_cents, d.method, d.detected_at, "
                    + "d.provider_id from payment_duplicate d join charge c on c.id = d.charge_id join student s on s.id = c.student_id join unit u on u.id = d.unit_id "
                    + PortalFinance.JOIN + "where d.organization_id = :org and d.status = 'OPEN' and (cast(:unit as uuid) is null or d.unit_id = cast(:unit as uuid)) "
                    + (coordinator ? "" : "and d.unit_id in (:reach) ") + "order by d.detected_at, d.id")
                    .param("org", who.organizationId()).param("unit", unitId, java.sql.Types.OTHER);
            if (!coordinator) query = query.param("reach", who.units());
            return new Listing(query.query((rs, n) -> {
                UUID unit = rs.getObject(7, UUID.class);
                return new Item(rs.getObject(1, UUID.class), rs.getString(2), new Named(rs.getObject(3, UUID.class), rs.getString(4)), rs.getObject(5, UUID.class),
                        rs.getString(6), new Named(unit, rs.getString(8)), rs.getLong(9), rs.getString(10), rs.getObject(11, OffsetDateTime.class), rs.getString(12),
                        permissions.grant(who, Permission.COLLECTIONS, unit) == Access.FULL);
            }).list());
        });
    }

    /** {@code SETTLED} (baixa dada na cobrança certa) só existe no "sem baixa". 404 sem cobranças completo na unidade; 409 se já fechado. */
    public void resolve(AccountPrincipal who, UUID id, String resolution, String ip) {
        requireCollections(who);
        if (resolution == null || !RESOLUTIONS.contains(resolution)) throw invalid();
        transactions.execute(() -> {
            var row = jdbc.sql("select unit_id, status, kind, attempt_id from payment_duplicate where id = :id and organization_id = :org for update")
                    .param("id", id).param("org", who.organizationId())
                    .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, UUID.class)}).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            UUID unit = (UUID) row[0];
            if (permissions.grant(who, Permission.COLLECTIONS, unit) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            if (!"OPEN".equals(row[1])) throw new ApiStatusException(ErrorCode.CONFLICT);
            if ("SETTLED".equals(resolution) && !"UNMATCHED".equals(row[2])) throw invalid();
            jdbc.sql("update payment_duplicate set status = :s, resolved_at = :now, resolved_by_account_id = :by where id = :id")
                    .param("s", resolution).param("now", OffsetDateTime.now(clock)).param("by", who.accountId()).param("id", id).update();
            // RN-PNL-05 (issue 1191): fechado o último caso da tentativa, não há mais o que resolver. A contestação não: quem decide é o banco.
            UUID attempt = (UUID) row[3];
            if (!jdbc.sql("select count(*) > 0 from payment_duplicate where attempt_id = :a and status = 'OPEN'").param("a", attempt).query(Boolean.class).single()) {
                PaymentConfirmations.resolveAlerts(jdbc, attempt, OffsetDateTime.now(clock), "DIVERGENCE", "WEBHOOK_FAILURE");
            }
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "payment_case.resolved", "payment_duplicate",
                    id.toString(), unit, Map.of("status", "OPEN"), Map.of("status", resolution), null, ip));
            return null;
        });
    }

    private static ApiStatusException invalid() {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field("resolution", "valor inválido")));
    }
}
