package br.com.ctcore.payable;

import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.FunctionHooks;
import br.com.ctcore.organization.Organizations;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-ORG-18 for contas a pagar: what stays open when turned off (nothing is cancelled) and, when turned on again, the account of the current month of each
 * monthly chain, born right away. The months in which it was off are not created (RN-CPG-03 never creates a skipped month).
 */
@Component
class PayableFunction implements FunctionHooks {
    private final JdbcClient jdbc;
    private final RecurringPayables recurring;

    PayableFunction(@Lazy JdbcClient jdbc, RecurringPayables recurring) {
        this.jdbc = jdbc;
        this.recurring = recurring;
    }

    @Override
    public AcademyFunction function() {
        return AcademyFunction.PAYABLES;
    }

    @Override
    public List<Group> pending(UUID org) {
        List<Group> groups = new ArrayList<>();
        Group open = jdbc.sql("select count(*), sum(amount_cents)::bigint from payable where organization_id = :org and status = 'PAYABLE'").param("org", org)
                .query((rs, n) -> new Group("OPEN_PAYABLES", rs.getLong(1), rs.getObject(2, Long.class), List.of())).single();
        if (open.count() > 0) {
            List<Item> oldest = jdbc.sql("select id, description, due_on, amount_cents from payable where organization_id = :org and status = 'PAYABLE' order by due_on, id limit 5")
                    .param("org", org)
                    .query((rs, n) -> new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, LocalDate.class), rs.getObject(4, Long.class))).list();
            groups.add(new Group(open.kind(), open.count(), open.amountCents(), oldest));
        }
        // A chain is alive by its newest account, the same order RecurringPayables follows.
        count(groups, "RECURRING_PAYABLES", org, "select count(*) from (select distinct on (recurrence_id) recurrence_active from payable where organization_id = :org "
                + "and recurrence_id is not null order by recurrence_id, due_on desc, created_at desc) newest where recurrence_active");
        count(groups, "TEACHER_PAY", org, "select count(*) from teacher where organization_id = :org and pay_kind <> 'NONE'");
        return groups;
    }

    @Override
    public void switchedOn(UUID org) {
        Organizations.academyUnit(jdbc, org).ifPresent(unit -> recurring.runUnit(org, unit));
    }

    private void count(List<Group> groups, String kind, UUID org, String sql) {
        long count = jdbc.sql(sql).param("org", org).query(Long.class).single();
        if (count > 0) groups.add(new Group(kind, count, null, List.of()));
    }
}
