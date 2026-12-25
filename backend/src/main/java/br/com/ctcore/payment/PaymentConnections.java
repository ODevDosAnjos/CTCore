package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.CriticalAction;
import br.com.ctcore.identity.CriticalActionGuard;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.organization.UnitSettings;
import br.com.ctcore.permission.Access;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PAG-01 (RN-PAG-01, RN-PAG-02, RN-PAG-17): conecta, reconecta, desconecta e expira a conta de pagamentos de uma unidade.
 * A situação é derivada: referência preenchida é conectada; senão vale o motivo da perda; senão nunca conectada (D2). A referência da
 * conta nunca sai do servidor: nem resposta, nem auditoria, nem log. O alerta urgente sai depois do fato e não o desfaz.
 */
@Service
public class PaymentConnections {
    public record Connection(String paymentAccount, OffsetDateTime paymentAccountAt, String paymentAccountBy) {}

    private final JdbcClient jdbc;
    private final PaymentConfirmations scope;
    private final UnitSettings units;
    private final PaymentGateway gateway;
    private final CriticalActionGuard guard;
    private final AuditService audit;
    private final Notifications notifications;
    private final Clock clock;

    public PaymentConnections(@Lazy JdbcClient jdbc, PaymentConfirmations scope, UnitSettings units, PaymentGateway gateway, CriticalActionGuard guard,
            AuditService audit, Notifications notifications, Clock clock) {
        this.jdbc = jdbc;
        this.scope = scope;
        this.units = units;
        this.gateway = gateway;
        this.guard = guard;
        this.audit = audit;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** Conecta ou reconecta (D3): instantâneo no simulador. 404 de outra organização, 403 sem acesso completo, 503 com o provedor desligado. */
    public Connection connect(AccountPrincipal who, UUID unitId, String ip) {
        requireFull(who, unitId);
        if (!gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
        return scope.inOrganization(who.organizationId(), () -> {
            String before = state(unitId);
            String name = jdbc.sql("select name from account where id = :id").param("id", who.accountId()).query(String.class).optional().orElse(null);
            // A conta que a unidade escolheu; sem escolha, uma conta só dela, que não vira padrão.
            UUID own = jdbc.sql("select payment_account_id from unit_settings where unit_id = :unit").param("unit", unitId)
                    .query((rs, n) -> Optional.ofNullable(rs.getObject(1, UUID.class))).single().orElse(null);
            UUID account = own != null ? own : UUID.randomUUID();
            var params = Map.of("id", account, "org", who.organizationId(), "unit", unitId, "ref", gateway.connectAccount(account), "now", OffsetDateTime.now(clock));
            if (own == null) {
                jdbc.sql("insert into payment_account (id, organization_id, nickname, reference, status_at, connected_by) "
                        + "select :id, :org, left(name, 23) || ' ' || cast(:id as text), :ref, :now, :by from unit where id = :unit")
                        .params(params).param("by", name).update();
                jdbc.sql("update unit_settings set payment_account_id = :id, payment_online_disabled = false where unit_id = :unit and organization_id = :org").params(params).update();
            } else {
                jdbc.sql("update payment_account set reference = :ref, lost_reason = null, status_at = :now, connected_by = :by where id = :id and organization_id = :org")
                        .params(params).param("by", name).update();
            }
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "unit.payment_connected", "unit",
                    unitId.toString(), unitId, Map.of("paymentAccount", before), Map.of("paymentAccount", "CONNECTED"), null, ip));
            return read(unitId);
        });
    }

    /** Desconecta com a reautenticação (D4). 409 se a unidade já não está conectada. */
    public void disconnect(AccountPrincipal who, UUID unitId, String reauthToken, String ip) {
        requireFull(who, unitId);
        scope.inOrganization(who.organizationId(), () -> {
            if (!"CONNECTED".equals(state(unitId))) throw new ApiStatusException(ErrorCode.CONFLICT);
            return null;
        });
        guard.consume(who, CriticalAction.DISCONNECT_MERCADO_PAGO, reauthToken);
        lose(who.organizationId(), unitId, "DISCONNECTED", "unit.payment_disconnected",
                new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), ip)
                .orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
    }

    /** Operação interna (D5): o adaptador real chama ao receber a recusa de autorização. Devolve falso se a unidade não estava conectada. */
    public boolean expire(UUID organizationId, UUID unitId) {
        return lose(organizationId, unitId, "TOKEN_EXPIRED", "unit.payment_expired", new AuditActor(AuditActor.Type.SYSTEM, null, null), null).isPresent();
    }

    private Optional<String> lose(UUID org, UUID unitId, String reason, String action, AuditActor actor, String ip) {
        Optional<String> unitName = scope.inOrganization(org, () -> {
            int changed = jdbc.sql("update payment_account set reference = null, lost_reason = :reason, status_at = :now, connected_by = null "
                    + "where id = (select account_id from unit_payment_account where unit_id = :unit) and organization_id = :org and reference is not null")
                    .param("reason", reason).param("now", OffsetDateTime.now(clock)).param("unit", unitId).param("org", org).update();
            if (changed == 0) return Optional.<String>empty();
            audit.record(new AuditEntry(actor, action, "unit", unitId.toString(), unitId, Map.of("paymentAccount", "CONNECTED"), Map.of("paymentAccount", reason), null, ip));
            return jdbc.sql("select name from unit where id = :unit and organization_id = :org").param("unit", unitId).param("org", org).query(String.class).optional();
        });
        // RN-PAG-17 (D9): depois do commit; cada evento tem ref_id novo, senão o índice de repetidos engoliria o segundo alerta da unidade.
        unitName.ifPresent(n -> notifications.publish(org, unitId, NotificationType.MP_DISCONNECTED, "unit", UUID.randomUUID(),
                Map.of("unitId", unitId.toString(), "unitName", n)));
        return unitName;
    }

    private void requireFull(AccountPrincipal who, UUID unitId) {
        if (units.access(who, unitId) != Access.FULL) throw new AccessDeniedException("Permission denied");
    }

    private String state(UUID unitId) {
        return read(unitId).paymentAccount();
    }

    private Connection read(UUID unitId) {
        return jdbc.sql("select state, status_at, connected_by from unit_payment_account where unit_id = :unit").param("unit", unitId)
                .query((rs, n) -> new Connection(rs.getString(1), rs.getObject(2, OffsetDateTime.class), "CONNECTED".equals(rs.getString(1)) ? rs.getString(3) : null))
                .single();
    }
}
