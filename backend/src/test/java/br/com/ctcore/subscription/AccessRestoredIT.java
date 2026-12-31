package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.MonthlyCharges;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-ASS-08 (#1269): na volta do acesso, os vencimentos que passaram parados não viram cobrança; o resto segue como estava. */
class AccessRestoredIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;

    private UUID row(Tenant t, int day, String due) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"), day, 20000);
        BillingFixtures.nextDue(adminJdbc(), row, due);
        return row;
    }

    private String nextDue(UUID row) {
        return adminJdbc().queryForObject("select next_due_on::text from enrollment_modality where id = ?", String.class, row);
    }

    @Test
    @DisplayName("Volta em 10/09: o dia 12 gera a partir de 12/09, o dia 5 a partir de 05/10; data futura e modalidade encerrada ficam; a outra academia não muda")
    void skipsWhatPassed() {
        var t = tenant();
        var other = tenant();
        UUID twelve = row(t, 12, "2027-06-12"), five = row(t, 5, "2027-07-05"), future = row(t, 20, "2027-10-20"), ended = row(t, 12, "2027-06-12");
        UUID elsewhere = row(other, 12, "2027-06-12");
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where id = ?", ended);
        var generation = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc),
                Clock.fixed(Instant.parse("2027-09-10T12:00:00Z"), ZoneOffset.UTC));

        transactions.provision(t.orgId(), () -> {
            generation.onAccessRestored(new AccessRestored(t.orgId()));
            return null;
        });

        assertThat(nextDue(twelve)).isEqualTo("2027-09-12");
        assertThat(nextDue(five)).isEqualTo("2027-10-05");
        assertThat(nextDue(future)).isEqualTo("2027-10-20");
        assertThat(nextDue(ended)).isEqualTo("2027-06-12");
        assertThat(nextDue(elsewhere)).isEqualTo("2027-06-12");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'charge.dates_skipped'", Long.class, t.orgId())).isEqualTo(1);
        transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId()));
        assertThat(adminJdbc().queryForList("select due_on::text from charge where organization_id = ?", String.class, t.orgId())).containsExactly("2027-09-12");
    }
}
