package br.com.ctcore.deactivation;

import br.com.ctcore.billing.Charges;
import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.features.FunctionHooks;
import br.com.ctcore.subscription.AccessRestored;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-01 (#1275): what turning the block on and off does. Nobody is blocked by surprise: the academy gets a first day to block
 * ({@code block_starts_on}), {@value #FIRST_BLOCK_AFTER_DAYS} days ahead, so the warning goes out the next day, at the hour of the reminders, and the block
 * comes 5 days after it. Whoever turns it on by mistake and off the same day reaches no student.
 */
@Component
public class OverdueBlockFunction implements FunctionHooks {
    public static final int FIRST_BLOCK_AFTER_DAYS = 6;

    private final JdbcClient jdbc;
    private final Clock clock;

    public OverdueBlockFunction(@Lazy JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public AcademyFunction function() {
        return AcademyFunction.OVERDUE_BLOCK;
    }

    @Override
    public void switchedOn(UUID organizationId) {
        jdbc.sql("update organization_settings set block_starts_on = :day where organization_id = :org")
                .param("day", today(organizationId).plusDays(FIRST_BLOCK_AFTER_DAYS)).param("org", organizationId).update();
    }

    /**
     * The block comes back by surprise when the academy stops using online payment with the account disconnected, or gets its access back: the same first day
     * again, only with the block on. Reconnecting the account does not (RN-INA-02). Inside the organization transaction of the change.
     */
    public void restart(UUID organizationId) {
        jdbc.sql("update organization_settings os set block_starts_on = :day where os.organization_id = :org and "
                + AcademyFunctions.onSql(AcademyFunction.OVERDUE_BLOCK, "os.organization_id"))
                .param("day", today(organizationId).plusDays(FIRST_BLOCK_AFTER_DAYS)).param("org", organizationId).update();
    }

    @EventListener
    public void onAccessRestored(AccessRestored event) {
        restart(event.organizationId());
    }

    /** Today in the time zone of the academy. */
    LocalDate today(UUID organizationId) {
        return jdbc.sql("select " + Charges.today("u") + " from unit u where u.organization_id = :org order by u.active desc, u.name, u.id limit 1")
                .param("org", organizationId).param("now", OffsetDateTime.now(clock)).query(LocalDate.class).single();
    }
}
