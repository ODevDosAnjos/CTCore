package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-CAD-04, RN-CAD-05 (issue 149): progress of the welcome assistant, only for the Coordinator of the organization of the session. */
@Service
class Onboarding {
    static final int STEPS = 7;

    enum Action { SAVE, SKIP, DEFER, CONCLUDE }

    /** {@code open}: not concluded and not deferred in this session, so {@code /} leads to the assistant (D3). */
    record View(boolean available, boolean open, int currentStep, List<Integer> skipped, boolean concluded) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final AuditService audit;
    private final Clock clock;

    Onboarding(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.audit = audit;
        this.clock = clock;
    }

    View read(AccountPrincipal who) {
        requireCoordinator(who);
        return transactions.execute(() -> view(who));
    }

    View update(AccountPrincipal who, Integer step, Action action, String ip) {
        requireCoordinator(who);
        if (step == null || step < 1 || step > STEPS || (action == Action.SKIP && step == STEPS)) throw new ApiValidationException("step", "etapa inválida");
        if (action == null) throw new ApiValidationException("action", "obrigatório");
        return transactions.execute(() -> apply(who, step, action, ip));
    }

    private View apply(AccountPrincipal who, int step, Action action, String ip) {
        if (!view(who).available()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        String set = switch (action) {
            // only an advance takes the step left behind out of the skipped ones; going back keeps them
            case SAVE -> "skipped = case when :step > current_step then array_remove(skipped, :step - 1) else skipped end, current_step = :step";
            case SKIP -> "skipped = array_append(array_remove(skipped, :step), :step), current_step = :step + 1";
            case DEFER -> "deferred_session_id = :session";
            case CONCLUDE -> "concluded_at = coalesce(concluded_at, :now)";
        };
        var update = jdbc.sql("update onboarding set " + set + " where organization_id = :o").param("o", who.organizationId());
        switch (action) {
            case SAVE, SKIP -> update = update.param("step", step);
            case DEFER -> update = update.param("session", who.sessionId());
            case CONCLUDE -> update = update.param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
        }
        update.update();
        String name = switch (action) {
            case SAVE -> "onboarding.step_saved";
            case SKIP -> "onboarding.step_skipped";
            case DEFER -> "onboarding.deferred";
            case CONCLUDE -> "onboarding.concluded";
        };
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), name, "organization",
                who.organizationId().toString(), null, null, Map.of("step", step), null, ip));
        return view(who);
    }

    private static void requireCoordinator(AccountPrincipal who) {
        if (who.role() != Role.COORDINATOR) throw new AccessDeniedException("Permission denied");
    }

    private View view(AccountPrincipal who) {
        return jdbc.sql("select current_step, skipped, concluded_at is not null, deferred_session_id is distinct from :session from onboarding "
                + "where organization_id = :o").param("session", who.sessionId()).param("o", who.organizationId())
                .query((rs, n) -> new View(true, !rs.getBoolean(3) && rs.getBoolean(4), rs.getInt(1),
                        List.of((Integer[]) rs.getArray(2).getArray()).stream().sorted().toList(), rs.getBoolean(3)))
                .optional().orElse(new View(false, false, 1, List.of(), false));
    }
}
