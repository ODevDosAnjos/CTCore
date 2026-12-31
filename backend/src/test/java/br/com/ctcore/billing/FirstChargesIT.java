package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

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

/** RN-MAT-05, RN-MAT-07, RN-COB-05, RN-MAT-19: a primeira cobrança da conclusão (mensalidade, taxa, ponteiro da segunda) com datas fixas. */
class FirstChargesIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired AuditService audit;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired ScopedAudit scopedAudit;

    private AccountPrincipal admin(Tenant t) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(t.unitId()));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), "gen-" + p.accountId() + "@example.com");
        return p;
    }

    private UUID student(UUID row) {
        return adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, row);
    }

    private UUID start(UUID row, long fee, String second) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into enrollment_start (id, organization_id, enrollment_id, unit_id, concluded_at, fee_cents, second_due_on) "
                + "select ?, organization_id, enrollment_id, unit_id, now(), ?, ?::date from enrollment_modality where id = ?", id, fee, second, row);
        return id;
    }

    private List<FirstCharges.Charge> create(Tenant t, UUID row, UUID start, EnrollmentSchedule.Result schedule, String today, long fee) {
        var terms = new FirstCharges.UnitTerms(t.unitId(), start, LocalDate.parse(today), 5, fee);
        AccountPrincipal who = admin(t);
        try (var ignored = br.com.ctcore.isolation.OrganizationContext.open(who)) {
            return transactions.execute(() -> new FirstCharges(jdbc, audit, new MonthlyCharges(jdbc))
                    .create(who, student(row), List.of(row), List.of(schedule), Map.of(t.unitId(), terms), null));
        }
    }

    /** A matrícula de aluno novo em {@code today}: o mês inteiro, e o dia dele passa a ser o de hoje. */
    private static EnrollmentSchedule.Result fresh(String today) {
        return EnrollmentSchedule.fresh(LocalDate.parse(today), null);
    }

    private MonthlyGeneration.Run generate(Tenant t, String instant) {
        var generation = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
        return transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId()));
    }

    private UUID row(Tenant t, String birth, int dueDay) {
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", birth);
        return BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, dueDay, 20000);
    }

    private String nextDue(UUID row) {
        return adminJdbc().queryForObject("select next_due_on::text from enrollment_modality where id = ?", String.class, row);
    }

    private List<String> periods(UUID row) {
        return adminJdbc().queryForList("select due_on || ' ' || period_start || ' ' || period_end || ' ' || full_months || ' ' || prorated_days || ' ' || amount_cents "
                + "from charge where enrollment_modality_id = ? and type = 'MONTHLY' order by due_on", String.class, row);
    }

    @Test
    @DisplayName("CA18, CA19, CA23, #1269: mensalidade cheia com benefício, taxa ligada ao início, próxima um mês depois e auditoria sem dados pessoais")
    void monthlyFeeAndSecond() {
        var t = tenant();
        UUID row = row(t, "1990-01-01", 21);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(row), row, "PERCENT", 25, null, "ACTIVE");
        UUID start = start(row, 5000, "2026-11-21");
        var charges = create(t, row, start, fresh("2026-10-21"), "2026-10-21", 5000);
        assertThat(charges).extracting(FirstCharges.Charge::type).containsExactly("MONTHLY", "ENROLLMENT_FEE");
        var monthly = adminJdbc().queryForMap("select * from charge where type = 'MONTHLY' and enrollment_modality_id = ?", row);
        assertThat(monthly).containsEntry("plan_cents", 20000L).containsEntry("benefit_cents", 5000L).containsEntry("amount_cents", 15000L)
                .containsEntry("tolerance_days", 5).containsEntry("origin", "ENROLLMENT").containsEntry("status", "OPEN")
                .containsEntry("benefit_type", "PERCENT").containsEntry("benefit_value", 25L); // #1174 CA4
        assertThat(monthly.get("reference_month").toString()).isEqualTo("2026-10-01");
        assertThat(monthly.get("due_on").toString()).isEqualTo("2026-10-21");
        assertThat(monthly.get("payer_guardian_id")).isNull();
        assertThat(periods(row)).containsExactly("2026-10-21 2026-10-21 2026-11-21 1 0 15000");
        var fee = adminJdbc().queryForMap("select * from charge where type = 'ENROLLMENT_FEE'");
        assertThat(fee).containsEntry("amount_cents", 5000L).containsEntry("tolerance_days", 5).containsEntry("enrollment_start_id", start)
                .containsEntry("benefit_type", null).containsEntry("benefit_value", null);
        assertThat(fee.get("due_on").toString()).isEqualTo("2026-10-21");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'charge.created' and organization_id = ? and after_data::text not like '%Aluno%'",
                Long.class, t.orgId())).isEqualTo(2);
        // o mesmo período não é cobrado duas vezes, nem a taxa do mesmo início
        assertThatThrownBy(() -> create(t, row, start, fresh("2026-10-21"), "2026-10-21", 5000)).isInstanceOf(RuntimeException.class);

        // RN-COB-02 (#1269): a segunda nasce 10 dias antes do vencimento; na véspera, nada
        assertThat(generate(t, "2026-11-10T12:00:00Z").created()).isZero();
        assertThat(generate(t, "2026-11-11T05:00:00Z").created()).isEqualTo(1);
        assertThat(periods(row)).containsExactly("2026-10-21 2026-10-21 2026-11-21 1 0 15000", "2026-11-21 2026-11-21 2026-12-21 1 0 15000");
    }

    @Test
    @DisplayName("RN-MAT-22 (#1269): a modalidade a mais cobra só os dias até o vencimento do aluno; o mês seguinte nasce no mesmo mês, sem cruzar períodos")
    void addedModalityChargesOnlyTheDays() {
        var t = tenant();
        UUID row = row(t, "1990-01-01", 10);
        adminJdbc().update("update plan set value_cents = 16000 where id = (select plan_id from enrollment_modality where id = ?)", row);
        var schedule = EnrollmentSchedule.added(LocalDate.parse("2027-04-03"), 10, null);
        create(t, row, start(row, 0, "2027-04-10"), schedule, "2027-04-03", 0);
        assertThat(periods(row)).containsExactly("2027-04-03 2027-04-03 2027-04-10 0 7 3733");
        assertThat(nextDue(row)).isEqualTo("2027-04-10");
        assertThat(generate(t, "2027-04-03T05:00:00Z").created()).isEqualTo(1);
        assertThat(periods(row)).containsExactly("2027-04-03 2027-04-03 2027-04-10 0 7 3733", "2027-04-10 2027-04-10 2027-05-10 1 0 16000");
    }

    @Test
    @DisplayName("RN-COB-01 (#1269): matrícula em 31/01 vence no dia 28; a próxima é 28/02 e nasce em 18/02")
    void dayTwentyEight() {
        var t = tenant();
        UUID row = row(t, "1990-01-01", 28);
        create(t, row, start(row, 0, "2027-02-28"), fresh("2027-01-31"), "2027-01-31", 0);
        assertThat(nextDue(row)).isEqualTo("2027-02-28");
        assertThat(generate(t, "2027-02-17T12:00:00Z").created()).isZero();
        assertThat(generate(t, "2027-02-18T05:00:00Z").created()).isEqualTo(1);
        assertThat(periods(row)).containsExactly("2027-01-31 2027-01-31 2027-02-28 1 0 20000", "2027-02-28 2027-02-28 2027-03-28 1 0 20000");
    }

    @Test
    @DisplayName("CA18: bolsa de 100% não gera a mensalidade, mas a próxima data fica; menor paga pelo responsável financeiro e, sem ele, nasce sem pagador (RN-ALU-09)")
    void zeroAndMinor() {
        var t = tenant();
        UUID full = row(t, "1990-01-01", 21);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(full), full, "PERCENT", 100, null, "ACTIVE");
        assertThat(create(t, full, start(full, 0, "2026-11-21"), fresh("2026-10-21"), "2026-10-21", 0)).isEmpty();
        assertThat(nextDue(full)).isEqualTo("2026-11-21");

        UUID minor = row(t, "2020-01-01", 21);
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), student(minor), true);
        create(t, minor, start(minor, 0, "2026-11-21"), fresh("2026-10-21"), "2026-10-21", 0);
        assertThat(adminJdbc().queryForObject("select payer_guardian_id from charge where enrollment_modality_id = ?", UUID.class, minor)).isEqualTo(guardian);

        UUID orphan = row(t, "2020-01-01", 21);
        assertThat(create(t, orphan, start(orphan, 0, "2026-11-21"), fresh("2026-10-21"), "2026-10-21", 0)).hasSize(1);
        assertThat(adminJdbc().queryForObject("select payer_guardian_id from charge where enrollment_modality_id = ?", UUID.class, orphan)).isNull();
    }
}
