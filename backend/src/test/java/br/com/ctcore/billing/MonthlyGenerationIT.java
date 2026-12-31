package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.audit.AuditService;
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
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-COB-01, 02 e 05, RN-MAT-15 (#1269): a mensalidade nasce 10 dias antes do vencimento do aluno, com relógio fixo, fuso da unidade, valor zero, plano agendado e pagador. */
class MonthlyGenerationIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;

    private MonthlyGeneration at(String instant) {
        return new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
    }

    private MonthlyGeneration.Run run(MonthlyGeneration generation, Tenant t) {
        return transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId()));
    }

    /** Modalidade de um aluno adulto cuja próxima mensalidade vence em {@code due}. */
    private UUID row(Tenant t, String due, long plan) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"),
                LocalDate.parse(due).getDayOfMonth(), plan);
        BillingFixtures.nextDue(adminJdbc(), row, due);
        return row;
    }

    private UUID student(UUID row) {
        return adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, row);
    }

    private List<Map<String, Object>> charges(UUID row) {
        return adminJdbc().queryForList("select * from charge where enrollment_modality_id = ? order by due_on", row);
    }

    private LocalDate nextDue(UUID row) {
        return adminJdbc().queryForObject("select next_due_on from enrollment_modality where id = ?", LocalDate.class, row);
    }

    @Test
    @DisplayName("RN-COB-02 (#1269): a mensalidade que vence em 10/03 nasce em 28/02, com o período que cobre; na véspera, nada; a próxima passa a 10/04")
    void bornTenDaysBefore() {
        var t = tenant();
        UUID row = row(t, "2027-03-10", 20000);
        assertThat(run(at("2027-02-27T05:00:00Z"), t).created()).isZero();
        assertThat(run(at("2027-02-28T05:00:00Z"), t).created()).isEqualTo(1);
        assertThat(charges(row)).hasSize(1);
        var c = charges(row).get(0);
        assertThat(c.get("reference_month").toString()).isEqualTo("2027-03-01");
        assertThat(c.get("due_on").toString()).isEqualTo("2027-03-10");
        assertThat(c.get("period_start").toString()).isEqualTo("2027-03-10");
        assertThat(c.get("period_end").toString()).isEqualTo("2027-04-10");
        assertThat(c).containsEntry("full_months", 1).containsEntry("prorated_days", 0).containsEntry("block_from", null).containsEntry("origin", "GENERATION");
        assertThat(c.get("unit_id")).isEqualTo(t.unitId());
        assertThat(c.get("type")).isEqualTo("MONTHLY");
        assertThat(c.get("status")).isEqualTo("OPEN");
        assertThat(c.get("plan_cents")).isEqualTo(20000L);
        assertThat(c.get("benefit_cents")).isEqualTo(0L);
        assertThat(c.get("amount_cents")).isEqualTo(20000L);
        assertThat(nextDue(row)).isEqualTo(LocalDate.parse("2027-04-10"));
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'charge.generation_run' and actor_type = 'SYSTEM' and organization_id = ?",
                Long.class, t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-PAG-01 CA14 (RN-PAG-17): unidade desconectada ou com token expirado gera a mensalidade como a conectada")
    void generatesWithoutPaymentConnection() {
        var t = tenant();
        var u = tenant();
        UUID connected = row(t, "2027-03-10", 20000), disconnected = row(u, "2027-03-10", 20000);
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
        br.com.ctcore.db.AccountFixtures.lose(u.unitId(), "TOKEN_EXPIRED");
        assertThat(run(at("2027-02-28T05:00:00Z"), t).created()).isEqualTo(1);
        assertThat(run(at("2027-02-28T05:00:00Z"), u).created()).isEqualTo(1);
        assertThat(charges(disconnected)).hasSize(1);
        assertThat(charges(disconnected).get(0)).containsEntry("due_on", charges(connected).get(0).get("due_on")).containsEntry("amount_cents", 20000L).containsEntry("status", "OPEN");
        br.com.ctcore.db.AccountFixtures.lose(u.unitId(), "DISCONNECTED");
        assertThat(run(at("2027-03-31T05:00:00Z"), u).created()).isEqualTo(1);
        assertThat(charges(disconnected)).hasSize(2);
    }

    @Test
    @DisplayName("#651 CA5: rodar de novo no mesmo dia e no dia seguinte não muda o número de mensalidades")
    void sameDayAgain() {
        var t = tenant();
        UUID row = row(t, "2027-03-10", 20000);
        run(at("2027-02-28T05:00:00Z"), t);
        assertThat(run(at("2027-02-28T05:00:00Z"), t).created()).isZero();
        assertThat(run(at("2027-03-01T05:00:00Z"), t).created()).isZero();
        assertThat(charges(row)).hasSize(1);
    }

    @Test
    @DisplayName("#651 CA7: modalidade cuja próxima mensalidade vence daqui a mais de 10 dias (matrícula recente) não gera nada")
    void futureDateWaits() {
        var t = tenant();
        UUID row = row(t, "2027-04-10", 20000);
        assertThat(run(at("2027-03-01T05:00:00Z"), t).created()).isZero();
        assertThat(charges(row)).isEmpty();
        assertThat(nextDue(row)).isEqualTo(LocalDate.parse("2027-04-10"));
    }

    @Test
    @DisplayName("CA10: o hoje é o do fuso da unidade: a unidade adiantada já está no dia de gerar, a outra ainda não")
    void unitTimezone() {
        var west = tenant();
        var east = tenant();
        adminJdbc().update("update unit set timezone = 'Pacific/Auckland' where id = ?", east.unitId());
        UUID a = row(west, "2026-11-11", 20000), b = row(east, "2026-11-11", 20000);
        var generation = at("2026-10-31T12:00:00Z");
        run(generation, west);
        run(generation, east);
        assertThat(charges(a)).isEmpty();
        assertThat(charges(b)).extracting(c -> c.get("due_on").toString()).containsExactly("2026-11-11");
    }

    @Test
    @DisplayName("CA11: rodar duas vezes cria uma só; a cancelada não é recriada; o banco recusa dois períodos vivos que se cruzam")
    void idempotent() {
        var t = tenant();
        UUID row = row(t, "2026-10-15", 20000);
        var generation = at("2026-10-05T12:00:00Z");
        assertThat(run(generation, t).created()).isEqualTo(1);
        assertThat(run(generation, t).created()).isZero();
        assertThat(charges(row)).hasSize(1);

        adminJdbc().update("update charge set status = 'CANCELED' where enrollment_modality_id = ?", row);
        BillingFixtures.nextDue(adminJdbc(), row, "2026-10-15");
        var again = run(generation, t);
        assertThat(again.created()).isZero();
        assertThat(again.skippedExisting()).isEqualTo(1);
        assertThat(charges(row)).hasSize(1);

        adminJdbc().update("update charge set status = 'OPEN' where enrollment_modality_id = ?", row);
        UUID student = student(row);
        assertThatThrownBy(() -> adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, reference_month, due_on, amount_cents, "
                + "period_start, period_end, full_months) values (?, ?, ?, ?, 'MONTHLY', ?, date '2026-10-01', date '2026-10-20', 1, date '2026-10-20', date '2026-11-20', 1)",
                UUID.randomUUID(), t.orgId(), t.unitId(), student, row))
                .hasMessageContaining("charge_period_once");
    }

    @Test
    @DisplayName("CA12: bolsa de 100%, desconto fixo maior que o plano e modalidade encerrada não geram, a data avança; benefício vencido ou encerrado não desconta")
    void zeroValueAndEnded() {
        var t = tenant();
        String due = "2026-10-15";
        UUID full = row(t, due, 20000), fixed = row(t, due, 20000), ended = row(t, due, 20000), expired = row(t, due, 20000), over = row(t, due, 20000);
        var org = t.orgId();
        BillingFixtures.benefit(adminJdbc(), org, t.unitId(), student(full), full, "PERCENT", 100, null, "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), org, t.unitId(), student(fixed), fixed, "AMOUNT", 25000, null, "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), org, t.unitId(), student(expired), expired, "PERCENT", 50, "2026-10-01", "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), org, t.unitId(), student(over), over, "PERCENT", 50, "2026-12-05", "ENDED");
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where id = ?", ended);

        var result = run(at("2026-10-05T12:00:00Z"), t);
        assertThat(result.created()).isEqualTo(2);
        assertThat(result.skippedZero()).isEqualTo(2);
        assertThat(charges(full)).isEmpty();
        assertThat(adminJdbc().queryForObject("select status from enrollment_modality where id = ?", String.class, full)).isEqualTo("ACTIVE");
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality where student_id = ? and status = 'ACTIVE'", Long.class, student(full))).isPositive();
        assertThat(charges(fixed)).isEmpty();
        assertThat(charges(ended)).isEmpty();
        assertThat(charges(expired).get(0).get("amount_cents")).isEqualTo(20000L);
        assertThat(charges(over).get(0).get("amount_cents")).isEqualTo(20000L);
        for (UUID r : List.of(expired, over)) {
            assertThat(charges(r).get(0)).containsEntry("benefit_id", null).containsEntry("benefit_type", null).containsEntry("benefit_value", null); // #1174 CA4
        }
        assertThat(nextDue(full)).isEqualTo(LocalDate.parse("2026-11-15"));
    }

    @Test
    @DisplayName("CA2, CA12: benefício de 25% válido desconta e grava a composição; #1174 CA4: com o tipo e o valor do benefício")
    void benefitComposition() {
        var t = tenant();
        UUID row = row(t, "2026-10-15", 20000);
        UUID benefit = BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(row), row, "PERCENT", 25, "2026-12-31", "ACTIVE");
        run(at("2026-10-05T12:00:00Z"), t);
        var c = charges(row).get(0);
        assertThat(c.get("plan_cents")).isEqualTo(20000L);
        assertThat(c.get("benefit_cents")).isEqualTo(5000L);
        assertThat(c.get("amount_cents")).isEqualTo(15000L);
        assertThat(c.get("benefit_id")).isEqualTo(benefit);
        assertThat(c).containsEntry("benefit_type", "PERCENT").containsEntry("benefit_value", 25L);
    }

    @Test
    @DisplayName("CA13: troca de plano agendada vale na primeira mensalidade, vira o plano da modalidade e a seguinte usa o novo")
    void scheduledPlan() {
        var t = tenant();
        UUID row = row(t, "2026-10-15", 20000);
        UUID next = BillingFixtures.otherPlan(adminJdbc(), t.orgId(), t.unitId(), row, 30000);
        adminJdbc().update("update enrollment_modality set next_plan_id = ? where id = ?", next, row);
        run(at("2026-10-05T12:00:00Z"), t);
        var c = charges(row).get(0);
        assertThat(c.get("amount_cents")).isEqualTo(30000L);
        assertThat(c.get("plan_id")).isEqualTo(next);
        var m = adminJdbc().queryForMap("select plan_id, next_plan_id from enrollment_modality where id = ?", row);
        assertThat(m.get("plan_id")).isEqualTo(next);
        assertThat(m.get("next_plan_id")).isNull();

        run(at("2026-11-05T12:00:00Z"), t);
        assertThat(charges(row).get(1).get("amount_cents")).isEqualTo(30000L);
        assertThat(charges(row).get(1).get("plan_id")).isEqualTo(next);
    }

    @Test
    @DisplayName("CA14: adulto paga como ele mesmo, menor com dois responsáveis paga pelo financeiro, menor sem responsável financeiro é cobrado sem pagador (RN-ALU-09)")
    void payer() {
        var t = tenant();
        UUID adult = row(t, "2026-10-15", 20000);
        UUID minorStudent = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Menor", "2015-03-03");
        UUID minor = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), minorStudent, 15, 20000);
        BillingFixtures.nextDue(adminJdbc(), minor, "2026-10-15");
        BillingFixtures.guardian(adminJdbc(), t.orgId(), minorStudent, false);
        UUID financial = BillingFixtures.guardian(adminJdbc(), t.orgId(), minorStudent, true);
        run(at("2026-10-05T12:00:00Z"), t);
        assertThat(charges(adult).get(0).get("payer_guardian_id")).isNull();
        assertThat(charges(minor).get(0).get("payer_guardian_id")).isEqualTo(financial);

        UUID orphanStudent = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Sem Responsavel", "2015-03-03");
        UUID orphan = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), orphanStudent, 15, 20000);
        BillingFixtures.nextDue(adminJdbc(), orphan, "2026-11-15");
        run(at("2026-11-05T12:00:00Z"), t);
        assertThat(charges(orphan)).hasSize(1);
        assertThat(charges(orphan).get(0).get("payer_guardian_id")).isNull();
    }
}
