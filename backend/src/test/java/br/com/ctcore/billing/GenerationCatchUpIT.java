package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-COB-02 (#1269): a tarefa não repete no mesmo dia, põe em dia o que ficou para trás e nunca cria com mais de 10 dias de antecedência. */
class GenerationCatchUpIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;

    /** A rodada das 02:00 de Brasília no dia dado. */
    private MonthlyGeneration.Run run(Tenant t, LocalDate day) {
        var clock = Clock.fixed(day.atTime(5, 0).toInstant(ZoneOffset.UTC), ZoneOffset.UTC);
        var generation = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), clock);
        return transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId()));
    }

    private UUID row(Tenant t, String due) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"),
                LocalDate.parse(due).getDayOfMonth(), 20000);
        BillingFixtures.nextDue(adminJdbc(), row, due);
        return row;
    }

    private List<String> charges(UUID row) {
        return adminJdbc().queryForList("select due_on || ' ' || period_start || ' ' || period_end || ' ' || coalesce(block_from::text, '-') "
                + "from charge where enrollment_modality_id = ? order by due_on", String.class, row);
    }

    @Test
    @DisplayName("Duas vezes no mesmo dia cria uma vez só")
    void twiceTheSameDay() {
        var t = tenant();
        UUID row = row(t, "2027-03-10");
        assertThat(run(t, LocalDate.parse("2027-02-28")).created()).isEqualTo(1);
        assertThat(run(t, LocalDate.parse("2027-02-28")).created()).isZero();
        assertThat(charges(row)).containsExactly("2027-03-10 2027-03-10 2027-04-10 -");
    }

    @Test
    @DisplayName("Parada por 3 dias: cria o que faltou, com o vencimento certo e sem adiar o bloqueio, porque ainda não venceu")
    void stoppedThreeDays() {
        var t = tenant();
        UUID row = row(t, "2027-03-10");
        assertThat(run(t, LocalDate.parse("2027-03-03")).created()).isEqualTo(1);
        assertThat(charges(row)).containsExactly("2027-03-10 2027-03-10 2027-04-10 -");
    }

    @Test
    @DisplayName("Parada por 40 dias: cria os dois meses que faltaram, sem buraco, e o bloqueio conta do dia em que nasceram (RN-INA-01)")
    void stoppedFortyDays() {
        var t = tenant();
        UUID row = row(t, "2027-02-10");
        assertThat(run(t, LocalDate.parse("2027-03-15")).created()).isEqualTo(2);
        assertThat(charges(row)).containsExactly("2027-02-10 2027-02-10 2027-03-10 2027-03-15", "2027-03-10 2027-03-10 2027-04-10 2027-03-15");
    }

    @Test
    @DisplayName("Rodando todo dia, nenhuma nasce com mais de 10 dias de antecedência e nenhuma falta")
    void neverMoreThanTenDaysAhead() {
        var t = tenant();
        UUID row = row(t, "2027-03-10");
        for (LocalDate day = LocalDate.parse("2027-02-20"); day.isBefore(LocalDate.parse("2027-04-05")); day = day.plusDays(1)) {
            run(t, day);
            Long early = adminJdbc().queryForObject("select count(*) from charge where enrollment_modality_id = ? and due_on > ?::date + 10", Long.class, row, day.toString());
            assertThat(early).as(day.toString()).isZero();
        }
        assertThat(charges(row)).extracting(c -> c.substring(0, 10)).containsExactly("2027-03-10", "2027-04-10");
    }

    @Test
    @DisplayName("RN-COB-01: quem vence no dia 28 (matriculado no dia 29, 30 ou 31) tem um vencimento por mês, inclusive em fevereiro")
    void dayTwentyEight() {
        var t = tenant();
        UUID row = row(t, "2027-01-28");
        for (String day : new String[] {"2027-01-18", "2027-02-18", "2027-03-18"}) run(t, LocalDate.parse(day));
        assertThat(charges(row)).containsExactly("2027-01-28 2027-01-28 2027-02-28 -", "2027-02-28 2027-02-28 2027-03-28 -", "2027-03-28 2027-03-28 2027-04-28 -");
    }
}
