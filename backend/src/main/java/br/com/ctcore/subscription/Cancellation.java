package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.CriticalAction;
import br.com.ctcore.identity.CriticalActionGuard;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RN-ASS-10 e RN-LGP-09: o Coordenador cancela com a palavra digitada e a senha confirmada; vale até o fim do ciclo pago, sem devolução proporcional. */
@Service
public class Cancellation {
    static final String WORD = "CANCELAR";

    public record Result(LocalDate accessUntil, LocalDate exportUntil) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final CriticalActionGuard guard;
    private final Subscriptions subscriptions;
    private final AuditService audit;
    private final Clock clock;

    public Cancellation(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, CriticalActionGuard guard, Subscriptions subscriptions,
            AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.guard = guard;
        this.subscriptions = subscriptions;
        this.audit = audit;
        this.clock = clock;
    }

    public Result cancel(AccountPrincipal who, String confirmation, String reauthToken, String ip) {
        if (permissions.grant(who, Permission.SUBSCRIPTION, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
        if (confirmation == null || !WORD.equals(confirmation.strip().toUpperCase(Locale.ROOT))) throw new ApiValidationException("confirmation", "digite " + WORD);
        UUID org = who.organizationId();
        Scope.run(transactions, org, () -> {
            Subscriptions.Row row = subscriptions.load(org, false).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (row.cancelRequested() || row.status() == SubscriptionSituation.CANCELED || row.status() == SubscriptionSituation.CLOSED) throw new ApiStatusException(ErrorCode.CONFLICT);
            return null;
        });
        guard.consume(who, CriticalAction.CANCEL_SUBSCRIPTION, reauthToken);
        return Scope.run(transactions, org, () -> {
            Subscriptions.Row row = subscriptions.load(org, true).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            jdbc.sql("update subscription set cancel_requested_at = :now where organization_id = :o").param("now", OffsetDateTime.now(clock)).param("o", org).update();
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "subscription.cancel_requested", "subscription",
                    org.toString(), null, null, Map.of("accessUntil", row.cycleEnd().toString()), null, ip));
            subscriptions.refresh(org, new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), ip);
            return new Result(row.cycleEnd(), row.cycleEnd().plusDays(SubscriptionSituation.EXPORT_DAYS));
        });
    }
}
