package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-ALU-09 (#1270): o menor sem responsável financeiro não derruba a geração nem a prévia; a mensalidade nasce sem pagador gravado. */
class MinorWithoutGuardianIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;

    private MonthlyGeneration generation() {
        return new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc),
                Clock.fixed(Instant.parse("2027-03-05T12:00:00Z"), ZoneOffset.UTC));
    }

    @Test
    @DisplayName("a prévia mostra e a tarefa cria; o responsável cadastrado depois passa a ser o pagador")
    void previewAndJob() {
        var t = tenant();
        UUID minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Menor", "2018-03-03");
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), minor, 10, 16000);
        BillingFixtures.nextDue(adminJdbc(), row, "2027-03-10");
        AccountPrincipal who = who(t, Role.COORDINATOR);
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", who.accountId(), "gen-" + who.accountId() + "@example.com");

        try (var ignored = br.com.ctcore.isolation.OrganizationContext.open(who)) {
            assertThat(generation().preview(who).totalCents()).isEqualTo(16000);
        }
        var run = transactions.provision(t.orgId(), () -> generation().runUnit(t.orgId(), t.unitId()));
        assertThat(run.created()).isEqualTo(1);
        UUID charge = adminJdbc().queryForObject("select id from charge where enrollment_modality_id = ?", UUID.class, row);
        assertThat(adminJdbc().queryForObject("select payer_guardian_id from charge where id = ?", UUID.class, charge)).isNull();

        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        UUID payer = transactions.provision(t.orgId(), () -> jdbc.sql("select " + Charges.payerGuardian("c", "s")
                + " from charge c join student s on s.organization_id = c.organization_id and s.id = c.student_id where c.id = :id")
                .param("now", OffsetDateTime.parse("2027-03-05T12:00:00Z")).param("id", charge).query((rs, n) -> rs.getObject(1, UUID.class)).list().get(0));
        assertThat(payer).isEqualTo(guardian);
    }
}
