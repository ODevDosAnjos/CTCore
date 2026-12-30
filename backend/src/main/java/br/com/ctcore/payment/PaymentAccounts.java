package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.deactivation.OverdueBlockFunction;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.CriticalAction;
import br.com.ctcore.identity.CriticalActionGuard;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PAG-01 (RN-PAG-01, 01a, 02, 17): a conta de recebimento da academia (conectar ou trocar, reconectar, desconectar, expirar) e a chave
 * "Usar pagamento online". Só o Coordenador, e só este serviço grava a chave. A conta trocada fica guardada para os pagamentos que nasceram nela.
 * A referência da conta nunca sai do servidor: nem resposta, nem auditoria, nem log. O alerta urgente sai depois do fato e não o desfaz.
 */
@Service
public class PaymentAccounts {
    public record Account(UUID id, String nickname, String status, OffsetDateTime statusAt, String connectedBy, int pendingPayments) {}

    private record Stored(String nickname, String status) {}

    private record UnitRef(UUID id, String name) {}

    private static final String NICKNAME = "Mercado Pago";

    private final JdbcClient jdbc;
    private final PaymentConfirmations scope;
    private final PaymentGateway gateway;
    private final CriticalActionGuard guard;
    private final AuditService audit;
    private final Notifications notifications;
    private final OverdueBlockFunction block;
    private final Clock clock;

    public PaymentAccounts(@Lazy JdbcClient jdbc, PaymentConfirmations scope, PaymentGateway gateway, CriticalActionGuard guard, AuditService audit,
            Notifications notifications, OverdueBlockFunction block, Clock clock) {
        this.jdbc = jdbc;
        this.scope = scope;
        this.gateway = gateway;
        this.guard = guard;
        this.audit = audit;
        this.notifications = notifications;
        this.block = block;
        this.clock = clock;
    }

    /** A conta em uso, se houver; as trocadas não aparecem. */
    public List<Account> list(AccountPrincipal who) {
        requireCoordinator(who);
        UUID org = who.organizationId();
        return scope.inOrganization(org, () -> inUse(org).map(id -> List.of(account(org, id))).orElse(List.of()));
    }

    /**
     * Conecta uma conta e a põe em uso na mesma transação (conectar e "Trocar de conta"); o apelido é do servidor. A conta anterior continua
     * conectada, para os pagamentos e estornos pendentes. 503 com o provedor desligado, sem gravar nada.
     */
    public Account connect(AccountPrincipal who, String ip) {
        requireCoordinator(who);
        requireEnabled();
        UUID org = who.organizationId();
        return scope.inOrganization(org, () -> {
            lockSettings(org);
            Optional<String> previous = inUse(org).map(id -> stored(org, id).nickname());
            Set<String> taken = Set.copyOf(jdbc.sql("select lower(nickname) from payment_account where organization_id = :org").param("org", org).query(String.class).list());
            String name = NICKNAME;
            for (int n = 2; taken.contains(name.toLowerCase()); n++) name = NICKNAME + " " + n;
            UUID id = UUID.randomUUID();
            int added = jdbc.sql("insert into payment_account (id, organization_id, nickname, reference, status_at, connected_by) "
                    + "values (:id, :org, :name, :ref, :now, :by) on conflict do nothing")
                    .param("id", id).param("org", org).param("name", name).param("ref", gateway.connectAccount(id)).param("now", OffsetDateTime.now(clock))
                    .param("by", personName(who)).update();
            if (added == 0) throw new ApiStatusException(ErrorCode.CONFLICT); // outra conexão ao mesmo tempo
            use(org, id);
            record(actor(who), "payment_account.connected", id, Map.of(), Map.of("nickname", name, "paymentAccount", "CONNECTED"), ip);
            String chosen = name;
            previous.ifPresent(before -> record(actor(who), "payment_account.default_changed", id, Map.of("nickname", before), Map.of("nickname", chosen), ip));
            return account(org, id);
        });
    }

    /** RN-PAG-01a: a academia usa ou não o pagamento online. */
    public boolean onlinePayment(AccountPrincipal who) {
        requireCoordinator(who);
        UUID org = who.organizationId();
        return scope.inOrganization(org, () -> lockSettings(org).stream().noneMatch(Boolean::booleanValue));
    }

    /**
     * RN-PAG-01a: único lugar que grava a chave. Desligada, continua o bloqueio por atraso e não há faixa de conta caída. Não toca em tentativa
     * nem em pagamento: o que já começou segue na conta em que nasceu. Ligada de novo, volta a mesma conta.
     */
    public void setOnlinePayment(AccountPrincipal who, Boolean enabled, String ip) {
        requireCoordinator(who);
        if (enabled == null) throw rule("enabled", "informe se usa o pagamento online");
        UUID org = who.organizationId();
        scope.inOrganization(org, () -> {
            List<Boolean> disabled = lockSettings(org);
            if (disabled.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            boolean before = disabled.stream().noneMatch(Boolean::booleanValue);
            if (before == enabled) return null;
            // #1275: com a conta fora, ninguém era bloqueado; sem pagamento online o bloqueio volta, e não de surpresa.
            boolean stopped = !enabled && jdbc.sql("select exists (select 1 from unit_payment_account where organization_id = :org "
                    + "and state not in ('CONNECTED', 'NOT_USED'))").param("org", org).query(Boolean.class).single();
            if (!enabled) inUse(org).ifPresent(id -> use(org, id));
            jdbc.sql("update unit_settings set payment_online_disabled = :off where organization_id = :org").param("off", !enabled).param("org", org).update();
            audit.record(new AuditEntry(actor(who), "organization.online_payment_changed", "organization", org.toString(), null,
                    Map.of("onlinePayment", before), Map.of("onlinePayment", enabled), null, ip));
            if (stopped) block.restart(org);
            return null;
        });
    }

    /** Trava as configurações da academia e devolve, por unidade, se o pagamento online está desligado. Dentro da transação. */
    private List<Boolean> lockSettings(UUID org) {
        return jdbc.sql("select payment_online_disabled from unit_settings where organization_id = :org order by unit_id for update")
                .param("org", org).query(Boolean.class).list();
    }

    /** A conta em uso: a que a unidade da academia escolheu ou, sem escolha, a padrão. Dentro da transação. */
    private Optional<UUID> inUse(UUID org) {
        return jdbc.sql("select s.payment_account_id from unit_settings s join unit u on u.id = s.unit_id "
                + "where s.organization_id = :org and s.payment_account_id is not null order by u.name, u.id limit 1")
                .param("org", org).query(UUID.class).optional()
                .or(() -> jdbc.sql("select id from payment_account where organization_id = :org and is_default").param("org", org).query(UUID.class).optional());
    }

    /** Põe a conta em uso: vira a padrão e nenhuma unidade fica com outra escolhida. Dentro da transação. */
    private void use(UUID org, UUID id) {
        jdbc.sql("update payment_account set is_default = false where organization_id = :org and is_default and id <> :id").param("org", org).param("id", id).update();
        jdbc.sql("update payment_account set is_default = true where organization_id = :org and id = :id").param("org", org).param("id", id).update();
        jdbc.sql("update unit_settings set payment_account_id = null where organization_id = :org and payment_account_id is not null").param("org", org).update();
    }

    public Account reconnect(AccountPrincipal who, UUID id, String ip) {
        requireCoordinator(who);
        UUID org = who.organizationId();
        return scope.inOrganization(org, () -> {
            Stored before = stored(org, id);
            requireEnabled();
            jdbc.sql("update payment_account set reference = :ref, lost_reason = null, status_at = :now, connected_by = :by where id = :id and organization_id = :org")
                    .param("ref", gateway.connectAccount(id)).param("now", OffsetDateTime.now(clock)).param("by", personName(who)).param("id", id).param("org", org).update();
            record(actor(who), "payment_account.reconnected", id, Map.of("paymentAccount", before.status()),
                    Map.of("nickname", before.nickname(), "paymentAccount", "CONNECTED"), ip);
            return account(org, id);
        });
    }

    /** Com a reautenticação (RN-ACE-21). 409 se a conta já caiu, sem gastar o token. */
    public void disconnect(AccountPrincipal who, UUID id, String reauthToken, String ip) {
        requireCoordinator(who);
        UUID org = who.organizationId();
        if (!"CONNECTED".equals(scope.inOrganization(org, () -> stored(org, id)).status())) throw new ApiStatusException(ErrorCode.CONFLICT);
        guard.consume(who, CriticalAction.DISCONNECT_MERCADO_PAGO, reauthToken);
        if (!lose(org, id, "DISCONNECTED", "payment_account.disconnected", actor(who), ip)) throw new ApiStatusException(ErrorCode.CONFLICT);
    }

    /** Operação interna: o adaptador real chama ao receber a recusa de autorização. Devolve falso se a conta não estava conectada. */
    public boolean expire(UUID organizationId, UUID accountId) {
        return lose(organizationId, accountId, "TOKEN_EXPIRED", "payment_account.expired", new AuditActor(AuditActor.Type.SYSTEM, null, null), null);
    }

    private boolean lose(UUID org, UUID id, String reason, String action, AuditActor actor, String ip) {
        Optional<List<UnitRef>> affected = scope.inOrganization(org, () -> {
            int changed = jdbc.sql("update payment_account set reference = null, lost_reason = :reason, status_at = :now, connected_by = null "
                    + "where id = :id and organization_id = :org and reference is not null")
                    .param("reason", reason).param("now", OffsetDateTime.now(clock)).param("id", id).param("org", org).update();
            if (changed == 0) return Optional.<List<UnitRef>>empty();
            record(actor, action, id, Map.of("paymentAccount", "CONNECTED"), Map.of("nickname", account(org, id).nickname(), "paymentAccount", reason), ip);
            return Optional.of(jdbc.sql("select u.id, u.name from unit_payment_account p join unit u on u.id = p.unit_id "
                    + "where p.organization_id = :org and p.account_id = :id order by u.name, u.id")
                    .param("org", org).param("id", id).query((rs, n) -> new UnitRef(rs.getObject(1, UUID.class), rs.getString(2))).list());
        });
        // RN-PAG-17: depois do commit, o alerta de quem usa a conta; ref_id novo, senão o índice de repetidos engoliria o segundo.
        affected.ifPresent(units -> units.forEach(u -> notifications.publish(org, u.id(), NotificationType.MP_DISCONNECTED, "unit", UUID.randomUUID(),
                Map.of("unitId", u.id().toString(), "unitName", u.name()))));
        return affected.isPresent();
    }

    /** A conta da organização. Dentro da transação. */
    private Account account(UUID org, UUID id) {
        // Pendente: link ainda válido ou boleto gerado que o provedor ainda pode pagar.
        return jdbc.sql("select p.id, p.nickname, coalesce(p.lost_reason, 'CONNECTED'), p.status_at, p.connected_by, "
                + "(select count(*) from payment_attempt a where a.organization_id = p.organization_id and a.payment_account_id = p.id "
                + "and ((a.status = 'CREATED' and a.expires_at > :now) or (a.status in ('CREATED', 'CANCELED') and exists (select 1 from provider_payment pp "
                + "where pp.reference = a.id and pp.status = 'PENDING' and pp.boleto_due_on is not null)))) "
                + "from payment_account p where p.organization_id = :org and p.id = :id")
                .param("org", org).param("now", OffsetDateTime.now(clock)).param("id", id)
                .query((rs, n) -> new Account(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, OffsetDateTime.class), rs.getString(5), rs.getInt(6)))
                .single();
    }

    /** Trava a conta; 404 se não é da organização. Dentro da transação. */
    private Stored stored(UUID org, UUID id) {
        return jdbc.sql("select nickname, coalesce(lost_reason, 'CONNECTED') from payment_account where id = :id and organization_id = :org for update")
                .param("id", id).param("org", org).query((rs, n) -> new Stored(rs.getString(1), rs.getString(2))).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private String personName(AccountPrincipal who) {
        return jdbc.sql("select name from account where id = :id").param("id", who.accountId()).query(String.class).optional().filter(Objects::nonNull).orElse(null);
    }

    private void record(AuditActor actor, String action, UUID accountId, Map<String, Object> before, Map<String, Object> after, String ip) {
        audit.record(new AuditEntry(actor, action, "payment_account", accountId.toString(), null, before, after, null, ip));
    }

    private void requireEnabled() {
        if (!gateway.isEnabled()) throw new ApiStatusException(ErrorCode.PAYMENT_UNAVAILABLE);
    }

    private static void requireCoordinator(AccountPrincipal who) {
        if (who == null || who.organizationId() == null || who.role() != Role.COORDINATOR) throw new AccessDeniedException("Permission denied");
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static ApiStatusException rule(String field, String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field(field, message)));
    }
}
