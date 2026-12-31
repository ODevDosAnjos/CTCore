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
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-COB-02, RN-COB-05, RNF-12, RNF-13: a tarefa diária grava tudo ou nada por aluno e não repete com execuções simultâneas. */
class ChargeGenerationJobIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired br.com.ctcore.subscription.OrganizationsInService organizations;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-10-05T12:00:00Z"), ZoneOffset.UTC);

    private ChargeGenerationJob job() {
        return new ChargeGenerationJob(transactions, jdbc, organizations, new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), CLOCK));
    }

    private UUID row(Tenant t, String birth) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", birth), 15, 20000);
        BillingFixtures.nextDue(adminJdbc(), row, "2026-10-15");
        return row;
    }

    private long charges(UUID org) {
        return adminJdbc().queryForObject("select count(*) from charge where organization_id = ?", Long.class, org);
    }

    private long runs(UUID org) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'charge.generation_run' and actor_type = 'SYSTEM'", Long.class, org);
    }

    @Test
    @DisplayName("#651 D2: a tarefa roda todo dia às 02:00 de Brasília")
    void schedule() throws Exception {
        var scheduled = ChargeGenerationJob.class.getMethod("run").getAnnotation(org.springframework.scheduling.annotation.Scheduled.class);
        assertThat(scheduled.cron()).isEqualTo("0 0 2 * * *");
        assertThat(scheduled.zone()).isEqualTo("America/Sao_Paulo");
    }

    @Test
    @DisplayName("CA15, #1269: o aluno com erro não grava nada, os outros gravam e a execução informa as contagens; cada unidade que gravou tem sua auditoria")
    void studentIsAllOrNothing() {
        var good = tenant();
        var bad = tenant();
        row(good, "1990-01-01");
        row(bad, "1990-01-01");
        UUID broken = row(bad, "1990-01-01"); // tão atrasada que os dias não cabem na coluna: o banco recusa a cobrança deste aluno
        adminJdbc().update("update enrollment_modality set next_period_start = date '1900-01-01' where id = ?", broken);

        var result = job().runOnce();

        assertThat(result.failures()).isGreaterThanOrEqualTo(1);
        assertThat(result.created()).isGreaterThanOrEqualTo(2);
        assertThat(charges(good.orgId())).isEqualTo(1);
        assertThat(runs(good.orgId())).isEqualTo(1);
        assertThat(charges(bad.orgId())).isEqualTo(1);
        assertThat(runs(bad.orgId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select next_due_on::text from enrollment_modality where id = ?", String.class, broken)).isEqualTo("2026-10-15");
    }

    @Test
    @DisplayName("#1269: a unidade que falha antes de chegar aos alunos conta como falha e não impede as outras")
    void failingUnitDoesNotStopTheOthers() {
        var good = tenant();
        var bad = tenant();
        row(good, "1990-01-01");
        row(bad, "1990-01-01");
        var generation = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), CLOCK) {
            @Override
            public List<UUID> pendingStudents(UUID org, UUID unit) {
                if (org.equals(bad.orgId())) throw new IllegalStateException("falha sintética");
                return super.pendingStudents(org, unit);
            }
        };

        var result = new ChargeGenerationJob(transactions, jdbc, organizations, generation).runOnce();

        assertThat(result.failures()).isEqualTo(1);
        assertThat(charges(good.orgId())).isEqualTo(1);
        assertThat(charges(bad.orgId())).isZero();
        assertThat(runs(bad.orgId())).isZero();
    }

    @Test
    @DisplayName("CA11: duas execuções simultâneas criam uma mensalidade por modalidade e nenhuma falha; a agendada também roda")
    void concurrentRuns() throws Exception {
        var t = tenant();
        for (int i = 0; i < 12; i++) row(t, "1990-01-01");
        var job = job();
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<MonthlyGeneration.Run>> futures = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                Callable<MonthlyGeneration.Run> call = () -> {
                    start.await();
                    return job.runOnce();
                };
                futures.add(pool.submit(call));
            }
            start.countDown();
            for (var f : futures) f.get();
        } finally {
            pool.shutdownNow();
        }
        assertThat(charges(t.orgId())).isEqualTo(12);
        assertThat(runs(t.orgId())).isBetween(1L, 2L); // a execução que não criou nada não grava auditoria
        assertThat(adminJdbc().queryForObject("select count(distinct (enrollment_modality_id, reference_month)) from charge where organization_id = ?", Long.class, t.orgId())).isEqualTo(12);

        job.run();
        assertThat(charges(t.orgId())).isEqualTo(12);
    }
}
