package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.CriticalAction;
import br.com.ctcore.identity.CriticalActionGuard;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PAG-01 (RN-PAG-01, 01a, 02, 17): as contas de recebimento da organização (conectar, reconectar, desconectar, expirar, padrão) e a conta de
 * cada unidade. Só o Coordenador. A referência da conta nunca sai do servidor: nem resposta, nem auditoria, nem log. O alerta urgente sai
 * depois do fato e não o desfaz.
 */
@Service
public class PaymentAccounts {
    public record UnitRef(UUID id, String name) {}

    public record Account(UUID id, String nickname, String status, OffsetDateTime statusAt, String connectedBy, @JsonProperty("isDefault") boolean isDefault,
            List<UnitRef> units, int pendingPayments) {}

    public enum Choice { DEFAULT, ACCOUNT, NONE }

    private record Stored(String nickname, String status) {}

    private record UnitAccount(Choice choice, UUID accountId, String nickname, String state) {
        Map<String, Object> audited() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("choice", choice.name());
            m.put("nickname", nickname);
            m.put("paymentAccount", state);
            return m;
        }
    }

    private static final int MAX_NICKNAME = 60;

    private final JdbcClient jdbc;
    private final PaymentConfirmations scope;
    private final PaymentGateway gateway;
    private final CriticalActionGuard guard;
    private final AuditService audit;
    private final Notifications notifications;
    private final Clock clock;

    public PaymentAccounts(@Lazy JdbcClient jdbc, PaymentConfirmations scope, PaymentGateway gateway, CriticalActionGuard guard, AuditService audit,
            Notifications notifications, Clock clock) {
        this.jdbc = jdbc;
        this.scope = scope;
        this.gateway = gateway;
        this.guard = guard;
        this.audit = audit;
        this.notifications = notifications;
        this.clock = clock;
    }

    public List<Account> list(AccountPrincipal who) {
        requireCoordinator(who);
        return scope.inOrganization(who.organizationId(), () -> accounts(who.organizationId(), null));
    }

    /** A primeira conta (organização sem padrão) vira a padrão. 422 no apelido; 503 com o provedor desligado, sem gravar nada. */
    public Account connect(AccountPrincipal who, String nickname, String ip) {
        requireCoordinator(who);
        String name = nickname == null ? "" : nickname.strip();
        if (name.isEmpty() || name.codePointCount(0, name.length()) > MAX_NICKNAME) throw rule("nickname", "de 1 a " + MAX_NICKNAME + " caracteres");
        requireEnabled();
        UUID org = who.organizationId();
        return scope.inOrganization(org, () -> {
            if (jdbc.sql("select count(*) from payment_account where organization_id = :org and lower(nickname) = lower(:name)")
                    .param("org", org).param("name", name).query(Integer.class).single() > 0) {
                throw rule("nickname", "já existe uma conta com este apelido");
            }
            UUID id = UUID.randomUUID();
            int added = jdbc.sql("insert into payment_account (id, organization_id, nickname, reference, status_at, connected_by, is_default) "
                    + "values (:id, :org, :name, :ref, :now, :by, not exists (select 1 from payment_account where organization_id = :org and is_default)) "
                    + "on conflict do nothing")
                    .param("id", id).param("org", org).param("name", name).param("ref", gateway.connectAccount(id)).param("now", OffsetDateTime.now(clock))
                    .param("by", personName(who)).update();
            if (added == 0) throw new ApiStatusException(ErrorCode.CONFLICT); // outra conexão ao mesmo tempo
            record(actor(who), "payment_account.connected", id, Map.of(), Map.of("nickname", name, "paymentAccount", "CONNECTED"), ip);
            return accounts(org, id).get(0);
        });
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
            return accounts(org, id).get(0);
        });
    }

    /** Com a reautenticação (RN-ACE-21). 409 se a conta já caiu, sem gastar o token. A padrão não é trocada por outra. */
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

    /** 409 em conta caída; a que já é a padrão não muda nada. */
    public void makeDefault(AccountPrincipal who, UUID id, String ip) {
        requireCoordinator(who);
        UUID org = who.organizationId();
        scope.inOrganization(org, () -> {
            Stored next = stored(org, id);
            if (!"CONNECTED".equals(next.status())) throw new ApiStatusException(ErrorCode.CONFLICT);
            Optional<Map.Entry<UUID, String>> previous = jdbc.sql("select id, nickname from payment_account where organization_id = :org and is_default for update")
                    .param("org", org).query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getString(2))).optional();
            if (previous.map(p -> p.getKey().equals(id)).orElse(false)) return null;
            jdbc.sql("update payment_account set is_default = false where organization_id = :org and is_default").param("org", org).update();
            jdbc.sql("update payment_account set is_default = true where id = :id and organization_id = :org").param("id", id).param("org", org).update();
            record(actor(who), "payment_account.default_changed", id, previous.map(p -> Map.<String, Object>of("nickname", p.getValue())).orElse(Map.of()),
                    Map.of("nickname", next.nickname()), ip);
            return null;
        });
    }

    /** RN-PAG-01a: a conta padrão, outra conta conectada ou nenhuma. 404 de outra organização; 422 para conta caída que a unidade não usa. */
    public void assign(AccountPrincipal who, UUID unitId, Choice choice, UUID accountId, String ip) {
        requireCoordinator(who);
        if (choice == null) throw rule("choice", "informe a escolha");
        if (choice == Choice.ACCOUNT && accountId == null) throw rule("accountId", "informe a conta");
        UUID org = who.organizationId();
        scope.inOrganization(org, () -> {
            jdbc.sql("select 1 from unit_settings where unit_id = :unit and organization_id = :org for update")
                    .param("unit", unitId).param("org", org).query(Integer.class).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            UnitAccount before = unitAccount(org, unitId);
            UUID chosen = choice == Choice.ACCOUNT ? accountId : null;
            if (chosen != null && !"CONNECTED".equals(stored(org, chosen).status()) && !chosen.equals(before.accountId())) {
                throw rule("accountId", "escolha uma conta conectada");
            }
            if (choice == before.choice() && (chosen == null || chosen.equals(before.accountId()))) return null;
            jdbc.sql("update unit_settings set payment_account_id = :account, payment_online_disabled = :none where unit_id = :unit and organization_id = :org")
                    .param("account", chosen, java.sql.Types.OTHER).param("none", choice == Choice.NONE).param("unit", unitId).param("org", org).update();
            audit.record(new AuditEntry(actor(who), "unit.payment_account_changed", "unit", unitId.toString(), unitId,
                    before.audited(), unitAccount(org, unitId).audited(), null, ip));
            return null;
        });
    }

    private boolean lose(UUID org, UUID id, String reason, String action, AuditActor actor, String ip) {
        Optional<List<UnitRef>> affected = scope.inOrganization(org, () -> {
            int changed = jdbc.sql("update payment_account set reference = null, lost_reason = :reason, status_at = :now, connected_by = null "
                    + "where id = :id and organization_id = :org and reference is not null")
                    .param("reason", reason).param("now", OffsetDateTime.now(clock)).param("id", id).param("org", org).update();
            if (changed == 0) return Optional.<List<UnitRef>>empty();
            Account account = accounts(org, id).get(0);
            record(actor, action, id, Map.of("paymentAccount", "CONNECTED"), Map.of("nickname", account.nickname(), "paymentAccount", reason), ip);
            return Optional.of(account.units());
        });
        // RN-PAG-17: depois do commit, um alerta por unidade que usa a conta; ref_id novo, senão o índice de repetidos engoliria o segundo.
        affected.ifPresent(units -> units.forEach(u -> notifications.publish(org, u.id(), NotificationType.MP_DISCONNECTED, "unit", UUID.randomUUID(),
                Map.of("unitId", u.id().toString(), "unitName", u.name()))));
        return affected.isPresent();
    }

    /** Todas as contas da organização, ou só {@code only}. Dentro da transação. */
    private List<Account> accounts(UUID org, UUID only) {
        Map<UUID, List<UnitRef>> units = jdbc.sql("select p.account_id, u.id, u.name from unit_payment_account p join unit u on u.id = p.unit_id "
                + "where p.organization_id = :org and p.account_id is not null order by u.name, u.id")
                .param("org", org).query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), new UnitRef(rs.getObject(2, UUID.class), rs.getString(3)))).list()
                .stream().collect(Collectors.groupingBy(Map.Entry::getKey, Collectors.mapping(Map.Entry::getValue, Collectors.toList())));
        // Pendente: link ainda válido ou boleto gerado que o provedor ainda pode pagar.
        return jdbc.sql("select p.id, p.nickname, coalesce(p.lost_reason, 'CONNECTED'), p.status_at, p.connected_by, p.is_default, "
                + "(select count(*) from payment_attempt a where a.organization_id = p.organization_id and a.payment_account_id = p.id "
                + "and ((a.status = 'CREATED' and a.expires_at > :now) or (a.status in ('CREATED', 'CANCELED') and exists (select 1 from provider_payment pp "
                + "where pp.reference = a.id and pp.status = 'PENDING' and pp.boleto_due_on is not null)))) "
                + "from payment_account p where p.organization_id = :org and (cast(:only as uuid) is null or p.id = cast(:only as uuid)) order by p.created_at, p.nickname")
                .param("org", org).param("now", OffsetDateTime.now(clock)).param("only", only, java.sql.Types.OTHER)
                .query((rs, n) -> {
                    UUID id = rs.getObject(1, UUID.class);
                    return new Account(id, rs.getString(2), rs.getString(3), rs.getObject(4, OffsetDateTime.class), rs.getString(5), rs.getBoolean(6),
                            units.getOrDefault(id, List.of()), rs.getInt(7));
                }).list();
    }

    /** Trava a conta; 404 se não é da organização. Dentro da transação. */
    private Stored stored(UUID org, UUID id) {
        return jdbc.sql("select nickname, coalesce(lost_reason, 'CONNECTED') from payment_account where id = :id and organization_id = :org for update")
                .param("id", id).param("org", org).query((rs, n) -> new Stored(rs.getString(1), rs.getString(2))).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private UnitAccount unitAccount(UUID org, UUID unitId) {
        return jdbc.sql("select choice, account_id, nickname, state from unit_payment_account where unit_id = :unit and organization_id = :org")
                .param("unit", unitId).param("org", org)
                .query((rs, n) -> new UnitAccount(Choice.valueOf(rs.getString(1)), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4))).single();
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
