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
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-MAT-26, RN-COB-02 e 05 (#1270): quem já treina não é cobrado na matrícula; a tarefa diária cria a primeira mensalidade uma vez só. */
class AlreadyTrainingGenerationIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired AuditService audit;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired ScopedAudit scopedAudit;

    /** Modalidade de um adulto matriculado em 05/01/2027 com a marca, informando {@code informed}: sem cobrança, só as datas. */
    private UUID enrolled(Tenant t, String informed) {
        var date = LocalDate.parse(informed);
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01");
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, DueDates.dayOf(date), 16000);
        UUID start = UUID.randomUUID();
        adminJdbc().update("insert into enrollment_start (id, organization_id, enrollment_id, unit_id, concluded_at, fee_cents, second_due_on) "
                + "select ?, organization_id, enrollment_id, unit_id, now(), 0, ?::date from enrollment_modality where id = ?", start, informed, row);
        AccountPrincipal who = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(t.unitId()));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", who.accountId(), "gen-" + who.accountId() + "@example.com");
        var terms = new FirstCharges.UnitTerms(t.unitId(), start, LocalDate.parse("2027-01-05"), 5, 0);
        try (var ignored = br.com.ctcore.isolation.OrganizationContext.open(who)) {
            var charges = transactions.execute(() -> new FirstCharges(jdbc, audit, new MonthlyCharges(jdbc))
                    .create(who, s, List.of(row), List.of(EnrollmentSchedule.alreadyTraining(date, null, null)), Map.of(t.unitId(), terms), null));
            assertThat(charges).isEmpty();
        }
        return row;
    }

    private int run(Tenant t, String instant) {
        var generation = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc),
                Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
        return transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId())).created();
    }

    private List<String> charges(UUID row) {
        return adminJdbc().queryForList("select due_on || ' ' || period_start || ' ' || period_end || ' ' || amount_cents || ' ' || coalesce(block_from::text, '-') "
                + "from charge where enrollment_modality_id = ? order by due_on", String.class, row);
    }

    @Test
    @DisplayName("nada nasce no dia nem na véspera dos 10 dias; nasce uma vez, 10 dias antes; rodar a tarefa de novo não repete")
    void tenDaysBefore() {
        var t = tenant();
        UUID row = enrolled(t, "2027-01-20");
        assertThat(charges(row)).isEmpty();
        assertThat(run(t, "2027-01-09T12:00:00Z")).isZero();
        assertThat(run(t, "2027-01-10T05:00:00Z")).isEqualTo(1);
        assertThat(run(t, "2027-01-10T05:00:00Z")).isZero();
        assertThat(charges(row)).containsExactly("2027-01-20 2027-01-20 2027-02-20 16000 -");
    }

    @Test
    @DisplayName("vencimento de hoje e a 10 dias nascem na execução seguinte; o de hoje conta o bloqueio de quando nasceu")
    void nextRun() {
        var t = tenant();
        UUID today = enrolled(t, "2027-01-05"), tenDays = enrolled(t, "2027-01-15");
        assertThat(run(t, "2027-01-06T05:00:00Z")).isEqualTo(2);
        assertThat(charges(today)).containsExactly("2027-01-05 2027-01-05 2027-02-05 16000 2027-01-06");
        assertThat(charges(tenDays)).containsExactly("2027-01-15 2027-01-15 2027-02-15 16000 -");
    }

    @Test
    @DisplayName("informado em 31/01: a primeira vence nessa data e nasce em 21/01; a segunda vence no dia 28")
    void dayThirtyOne() {
        var t = tenant();
        UUID row = enrolled(t, "2027-01-31");
        assertThat(run(t, "2027-01-20T12:00:00Z")).isZero();
        assertThat(run(t, "2027-01-21T05:00:00Z")).isEqualTo(1);
        assertThat(run(t, "2027-02-18T05:00:00Z")).isEqualTo(1);
        assertThat(charges(row)).containsExactly("2027-01-31 2027-01-31 2027-02-28 16000 -", "2027-02-28 2027-02-28 2027-03-28 16000 -");
    }
}
