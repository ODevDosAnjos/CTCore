package br.com.ctcore.features;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.LastChange;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-ORG-11 (RN-ORG-18): the tab Funções. The Owner changes, the assistant only reads; the organization is always the one of the session. */
@Service
public class AcademyFunctionSettings {
    static final String ACTION = "organization.function.update";
    public static final String ENTITY = "organization_function";
    /** RN-INA-01 (#1275): the deadline of the block is the setting of its card; its change is the last change of the tab too. */
    public static final String BLOCK_DAYS_ACTION = "organization.overdue_block_days.update";

    public record Item(String key, boolean enabled, @JsonInclude(JsonInclude.Include.NON_NULL) Integer days,
            @JsonInclude(JsonInclude.Include.NON_NULL) String stopped) {}

    public record View(List<Item> functions, LastChange lastChange) {}

    public record Pending(List<FunctionHooks.Group> groups) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AcademyFunctions functions;
    private final AuditService audit;
    private final Clock clock;
    private final List<FunctionHooks> hooks;

    public AcademyFunctionSettings(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AcademyFunctions functions,
            AuditService audit, Clock clock, List<FunctionHooks> hooks) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.functions = functions;
        this.audit = audit;
        this.clock = clock;
        this.hooks = hooks;
    }

    public View read(AccountPrincipal who) {
        permissions.require(who, Permission.FUNCTIONS, null);
        return transactions.execute(() -> view(who.organizationId()));
    }

    /** What the window of turning off lists. Only for who can turn off. */
    public Pending pending(AccountPrincipal who, String key) {
        requireOwner(who);
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            AcademyFunction function = offered(org, key);
            return new Pending(hooks.stream().filter(h -> h.function() == function).flatMap(h -> h.pending(org).stream()).toList());
        });
    }

    /** The value that already holds records nothing and runs no hook. */
    public View change(AccountPrincipal who, String key, boolean enabled, String ip) {
        requireOwner(who);
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            jdbc.sql("select id from organization where id = :org for update").param("org", org).query(UUID.class).single();
            AcademyFunction function = offered(org, key);
            if (functions.isOn(org, function) != enabled) {
                jdbc.sql("insert into organization_function (organization_id, function_key, enabled, updated_at) values (:org, :key, :enabled, :at) "
                        + "on conflict (organization_id, function_key) do update set enabled = excluded.enabled, updated_at = excluded.updated_at")
                        .param("org", org).param("key", function.key()).param("enabled", enabled).param("at", OffsetDateTime.now(clock)).update();
                audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), ACTION, ENTITY, function.key(), null,
                        Map.of(function.key(), !enabled), Map.of(function.key(), enabled), null, ip));
                for (FunctionHooks hook : hooks) {
                    if (hook.function() != function) continue;
                    if (enabled) hook.switchedOn(org);
                    else hook.switchedOff(org);
                }
            }
            return view(org);
        });
    }

    private void requireOwner(AccountPrincipal who) {
        if (permissions.grant(who, Permission.FUNCTIONS, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
    }

    /** Unknown key, or one the platform keeps back from this academy: 404. */
    private AcademyFunction offered(UUID org, String key) {
        return AcademyFunction.of(key).filter(f -> functions.released(org, f)).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private View view(UUID org) {
        List<Item> items = Arrays.stream(AcademyFunction.values()).filter(f -> functions.released(org, f)).map(f -> item(org, f)).toList();
        return new View(items, LastChange.findByType(jdbc, org, ENTITY, List.of(ACTION, BLOCK_DAYS_ACTION)));
    }

    private Item item(UUID org, AcademyFunction function) {
        FunctionHooks.Setting setting = hooks.stream().filter(h -> h.function() == function).map(h -> h.settings(org)).filter(Objects::nonNull)
                .findFirst().orElse(null);
        return new Item(function.key(), functions.isOn(org, function), setting == null ? null : setting.days(), setting == null ? null : setting.stopped());
    }
}
