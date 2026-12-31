package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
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

/** RN-COB-02 (#1269): o dia em que a mensalidade nasce é o do fuso da unidade, também perto da meia-noite. */
class GenerationTimezoneIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;

    private int run(Tenant t, String instant) {
        var generation = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc),
                Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
        return transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId())).created();
    }

    private Tenant unit(String timezone) {
        Tenant t = tenant();
        adminJdbc().update("update unit set timezone = ? where id = ?", timezone, t.unitId());
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"), 11, 20000);
        BillingFixtures.nextDue(adminJdbc(), row, "2027-03-11");
        return t;
    }

    @Test
    @DisplayName("Às 00:30 de Manaus já é o dia de gerar; em Rio Branco ainda são 23:30 da véspera")
    void nearMidnight() {
        Tenant manaus = unit("America/Manaus"), rioBranco = unit("America/Rio_Branco");
        assertThat(run(manaus, "2027-03-01T04:30:00Z")).isEqualTo(1);
        assertThat(run(rioBranco, "2027-03-01T04:30:00Z")).isZero();
        assertThat(run(rioBranco, "2027-03-01T05:30:00Z")).isEqualTo(1);
    }
}
