package br.com.ctcore.deactivation;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.AcademyFunctionSettings;
import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.features.FunctionHooks;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.subscription.AccessRestored;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

/**
 * RN-INA-01 (#1275): the function "block for overdue": its deadline, what turning it on and off does and what each window shows before. Nobody is blocked by
 * surprise: the academy gets a first day to block ({@code block_starts_on}), {@value #FIRST_BLOCK_AFTER_DAYS} days ahead, so the warning goes out the next
 * day, at the hour of the reminders, and the block comes 5 days after it. Whoever turns it on by mistake and off the same day reaches no student.
 */
@Component
public class OverdueBlockFunction implements FunctionHooks {
    public static final int FIRST_BLOCK_AFTER_DAYS = 6;
    private static final int MIN_DAYS = 15;
    private static final int MAX_DAYS = 90;

    /**
     * What the window of turning on (or of changing the deadline) shows: when the warning goes out, when the block comes and who is already there.
     * {@code withoutContact} has neither e-mail nor portal access: the academy has to tell them in person.
     */
    public record Preview(LocalDate warnOn, LocalDate blockOn, long count, long withoutContact, List<Item> items) {}

    private record Person(Item item, boolean reachable) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Clock clock;

    public OverdueBlockFunction(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    public AcademyFunction function() {
        return AcademyFunction.OVERDUE_BLOCK;
    }

    /** {@code stopped}: on or off, the account of online payment is disconnected (or never was), so nobody would be blocked (RN-INA-02). */
    @Override
    public Setting settings(UUID organizationId) {
        boolean stopped = jdbc.sql("select exists (select 1 from unit_payment_account where organization_id = :org and state not in ('CONNECTED', 'NOT_USED'))")
                .param("org", organizationId).query(Boolean.class).single();
        return new Setting(days(organizationId), stopped ? "ACCOUNT_DISCONNECTED" : null);
    }

    @Override
    public void switchedOn(UUID organizationId) {
        jdbc.sql("update organization_settings set block_starts_on = :day where organization_id = :org")
                .param("day", today(organizationId).plusDays(FIRST_BLOCK_AFTER_DAYS)).param("org", organizationId).update();
    }

    /** RN-INA-12: quem já está com 2 mensalidades sem pagar quando o bloqueio é desligado entra no alerta sem aviso no sino: a janela já contou. */
    @Override
    public void switchedOff(UUID organizationId) {
        jdbc.sql("update enrollment_modality m set unpaid_alert_at = case when " + Charges.IN_UNPAID_ALERT + " then cast(:now as timestamptz) end "
                + "where m.organization_id = :org and (m.unpaid_alert_at is not null or " + Charges.IN_UNPAID_ALERT + ")")
                .param("org", organizationId).param("now", OffsetDateTime.now(clock)).update();
    }

    @Override
    public List<Group> pending(UUID organizationId) {
        List<Group> groups = new ArrayList<>();
        add(groups, "BLOCKED_STUDENTS", "select count(distinct m.student_id) from enrollment_modality m where m.organization_id = :org "
                + "and m.status = 'BLOCKED_OVERDUE'", organizationId);
        add(groups, "WARNED_STUDENTS", "select count(distinct c.student_id) from charge c where c.organization_id = :org and c.status = 'OPEN' and "
                + Charges.MODALITY_ACTIVE + " and exists (select 1 from charge_reminder bw where bw.organization_id = c.organization_id and bw.charge_id = c.id "
                + "and bw.kind = 'BLOCK_WARNING' and bw.block_on >= :today)", organizationId);
        add(groups, "UNPAID_STUDENTS", "select count(distinct m.student_id) from enrollment_modality m where m.organization_id = :org and m.status = 'ACTIVE' and "
                + Charges.UNPAID_MONTHS, organizationId);
        return groups;
    }

    private void add(List<Group> groups, String kind, String count, UUID organizationId) {
        long n = jdbc.sql(count).param("org", organizationId).param("now", OffsetDateTime.now(clock)).param("today", today(organizationId))
                .query(Long.class).single();
        if (n > 0) groups.add(new Group(kind, n, null, List.of()));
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

    /** Who turning on, or changing to {@code days}, would reach: the overdue students the first day to block holds. Only for who can do it. Only reads. */
    public Preview preview(AccountPrincipal who, Integer days) {
        requireOwner(who);
        int chosen = checked(days);
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            LocalDate today = today(org);
            LocalDate blockOn = today.plusDays(FIRST_BLOCK_AFTER_DAYS);
            String reachable = "coalesce(" + Charges.payerEmail("c", "s", "ga") + " like '%@%', false) or " + Charges.payerAccount("c", "s", "g") + " is not null";
            List<Person> people = jdbc.sql("select s.id, s.name, min(c.due_on), sum(c.amount_cents), bool_or(" + reachable + ") from charge c "
                    + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
                    + "join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                    + "left join guardian g on g.organization_id = c.organization_id and g.id = " + Charges.payerGuardian("c", "s") + " "
                    + "left join account ga on ga.id = g.account_id "
                    + "where c.organization_id = :org and " + Charges.overdue("c", "u") + " and " + Charges.BLOCKING_TYPE + " and " + Charges.MODALITY_ACTIVE
                    + " and greatest(c.due_on, c.block_from) + cast(:days as int) <= cast(:first as date) "
                    + "group by s.id, s.name order by min(c.due_on), s.name, s.id")
                    .param("org", org).param("now", OffsetDateTime.now(clock)).param("days", chosen).param("first", blockOn)
                    .query((rs, n) -> new Person(new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, LocalDate.class), rs.getLong(4)),
                            rs.getBoolean(5))).list();
            return new Preview(today.plusDays(1), blockOn, people.size(), people.stream().filter(p -> !p.reachable()).count(),
                    people.stream().limit(5).map(Person::item).toList());
        });
    }

    /** RF-ORG-01: the deadline, from 15 to 90 days. With the block on, a new value gets the same protection of turning on (D2). */
    public void changeDays(AccountPrincipal who, Integer days, String ip) {
        requireOwner(who);
        int chosen = checked(days);
        UUID org = who.organizationId();
        transactions.execute(() -> {
            jdbc.sql("select id from organization where id = :org for update").param("org", org).query(UUID.class).single();
            int before = days(org);
            if (before == chosen) return null;
            jdbc.sql("update organization_settings set deactivation_days = :days where organization_id = :org").param("days", chosen).param("org", org).update();
            restart(org);
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), AcademyFunctionSettings.BLOCK_DAYS_ACTION,
                    AcademyFunctionSettings.ENTITY, AcademyFunction.OVERDUE_BLOCK.key(), null, Map.of("deactivationDays", before),
                    Map.of("deactivationDays", chosen), null, ip));
            return null;
        });
    }

    private static int checked(Integer days) {
        if (days == null || days < MIN_DAYS || days > MAX_DAYS) throw new ApiValidationException("days", "use um valor de " + MIN_DAYS + " a " + MAX_DAYS);
        return days;
    }

    private void requireOwner(AccountPrincipal who) {
        if (permissions.grant(who, Permission.FUNCTIONS, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
    }

    private int days(UUID organizationId) {
        return jdbc.sql("select deactivation_days from organization_settings where organization_id = :org").param("org", organizationId)
                .query(Integer.class).single();
    }

    /** Today in the time zone of the academy; in São Paulo while it has no unit yet. */
    private LocalDate today(UUID organizationId) {
        return jdbc.sql("select coalesce((select " + Charges.today("u") + " from unit u where u.organization_id = :org order by u.active desc, u.name, u.id limit 1), "
                + "cast(cast(:now as timestamptz) at time zone 'America/Sao_Paulo' as date))")
                .param("org", organizationId).param("now", OffsetDateTime.now(clock)).query(LocalDate.class).single();
    }
}
