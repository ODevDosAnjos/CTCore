package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.home.AdministratorHome;
import br.com.ctcore.home.CoordinatorHome;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.organization.UnitScope;
import br.com.ctcore.payable.PayableSummaries;
import br.com.ctcore.payable.Payables;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.student.Students;
import br.com.ctcore.trainingclass.TrainingClasses;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Issue 1265 (RF-COB-08, RF-CPG-03, RF-INI-01, RF-INI-02): a conta única do recebido, pelo papel operacional (RLS). Fuso das unidades: America/Sao_Paulo. */
class ReceivedMoneyIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired ReceivedMoney money;
    @Autowired Permissions permissions;
    @Autowired Payables payables;
    @Autowired UnitScope scope;
    @Autowired Students students;
    @Autowired TrainingClasses classes;

    private <T> T as(Tenant t, Supplier<T> work) {
        try (var ignored = OrganizationContext.open(who(t, Role.COORDINATOR))) {
            return transactions.execute(work);
        }
    }

    private ReceivedMoney.Sum between(Tenant t, String from, String to) {
        return as(t, () -> money.between(t.orgId(), List.of(t.unitId()), LocalDate.parse(from), LocalDate.parse(to)));
    }

    private static ReceivedMoney.Sum sum(int count, long gross, long refunded) {
        return new ReceivedMoney.Sum(count, gross, refunded);
    }

    /** Cobrança avulsa paga na unidade, com o pagamento em {@code at}; devolve o pagamento. */
    private UUID paid(Tenant t, UUID unit, long amount, String method, String at, UUID by) {
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), unit, "Aluno " + UUID.randomUUID(), "1990-01-01");
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), unit, student, amount, "PAID");
        return payAgain(t, unit, charge, amount, method, at, by);
    }

    private UUID payAgain(Tenant t, UUID unit, UUID charge, long amount, String method, String at, UUID by) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at, registered_by_account_id) "
                + "select ?, organization_id, id, student_id, ?, ?, ?, 'MANAGEMENT', ?::timestamptz, ? from charge where id = ?", id, unit, amount, method, at, by, charge);
        adminJdbc().update("update charge set status = 'PAID' where id = ?", charge);
        return id;
    }

    private UUID account(String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, ?, 'ACTIVE')", id, "money-" + id + "@example.com", name);
        return id;
    }

    private UUID addUnit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Zeta', ?)", id, t.orgId(), "z" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    @Test
    @DisplayName("pago em dezembro e devolvido em janeiro (total e parcial): dezembro não muda e janeiro fica com a saída, negativa")
    void refundStaysInItsOwnMonth() {
        var t = tenant();
        UUID total = paid(t, t.unitId(), 10000, "CASH", "2026-12-10T15:00:00Z", null);
        UUID partial = paid(t, t.unitId(), 8000, "PIX_KEY", "2026-12-11T15:00:00Z", null);
        assertThat(between(t, "2026-12-01", "2026-12-31")).isEqualTo(sum(2, 18000, 0));

        BillingFixtures.refund(adminJdbc(), total, 10000, "TOTAL", "2027-01-05T15:00:00Z");
        BillingFixtures.refund(adminJdbc(), partial, 3000, "PARTIAL", "2027-01-06T15:00:00Z");

        assertThat(between(t, "2026-12-01", "2026-12-31")).isEqualTo(sum(2, 18000, 0));
        var january = between(t, "2027-01-01", "2027-01-31");
        assertThat(january).isEqualTo(sum(0, 0, 13000));
        assertThat(january.netCents()).isEqualTo(-13000);
        assertThat(between(t, "2026-12-01", "2027-01-31").netCents()).isEqualTo(5000);
    }

    @Test
    @DisplayName("duas parciais e o resto em total devolvem exatamente o valor do pagamento")
    void partialsThenTotal() {
        var t = tenant();
        UUID payment = paid(t, t.unitId(), 10000, "CASH", "2026-10-02T15:00:00Z", null);
        BillingFixtures.refund(adminJdbc(), payment, 3000, "PARTIAL", "2026-10-03T15:00:00Z");
        assertThat(between(t, "2026-10-01", "2026-10-31")).isEqualTo(sum(1, 10000, 3000));
        BillingFixtures.refund(adminJdbc(), payment, 2000, "PARTIAL", "2026-10-04T15:00:00Z");
        BillingFixtures.refund(adminJdbc(), payment, 5000, "TOTAL", "2026-10-05T15:00:00Z");

        assertThat(between(t, "2026-10-01", "2026-10-31")).isEqualTo(sum(1, 10000, 10000));
        assertThat(between(t, "2026-10-02", "2026-10-02")).isEqualTo(sum(1, 10000, 0));
    }

    @Test
    @DisplayName("contestação perdida desconta no dia da decisão; a cobrança paga de novo entra na data do novo pagamento")
    void chargeback() {
        var t = tenant();
        UUID first = paid(t, t.unitId(), 5000, "CASH", "2026-10-02T15:00:00Z", null);
        UUID charge = adminJdbc().queryForObject("select charge_id from payment where id = ?", UUID.class, first);
        BillingFixtures.refund(adminJdbc(), first, 5000, "TOTAL", "CHARGEBACK", "2026-10-10T15:00:00Z");
        payAgain(t, t.unitId(), charge, 5000, "CASH", "2026-10-15T15:00:00Z", null);

        assertThat(between(t, "2026-10-10", "2026-10-10")).isEqualTo(sum(0, 0, 5000));
        assertThat(between(t, "2026-10-01", "2026-10-31")).isEqualTo(sum(2, 10000, 5000));
    }

    @Test
    @DisplayName("o dia é o da unidade: pagamento e devolução às 01h30 UTC contam no dia anterior")
    void unitTimezone() {
        var t = tenant();
        UUID payment = paid(t, t.unitId(), 700, "CASH", "2026-10-20T01:30:00Z", null);
        BillingFixtures.refund(adminJdbc(), payment, 200, "PARTIAL", "2026-10-21T01:30:00Z");

        assertThat(between(t, "2026-10-19", "2026-10-19")).isEqualTo(sum(1, 700, 0));
        assertThat(between(t, "2026-10-20", "2026-10-20")).isEqualTo(sum(0, 0, 200));
        assertThat(between(t, "2026-10-21", "2026-10-21")).isEqualTo(ReceivedMoney.Sum.NONE);
    }

    @Test
    @DisplayName("hoje, mês e mês anterior até a mesma data: 31/03 corta em 28/02; a unidade sem movimento não vem")
    void windows() {
        var t = tenant();
        UUID empty = addUnit(t);
        UUID january = paid(t, t.unitId(), 1, "CASH", "2026-01-31T15:00:00Z", null);
        paid(t, t.unitId(), 20, "CASH", "2026-02-28T15:00:00Z", null);
        paid(t, t.unitId(), 300, "CASH", "2026-03-01T15:00:00Z", null);
        paid(t, t.unitId(), 4000, "CASH", "2026-03-31T11:00:00Z", null);
        BillingFixtures.refund(adminJdbc(), january, 1, "TOTAL", "2026-02-10T15:00:00Z");
        Instant now = Instant.parse("2026-03-31T12:00:00Z");
        var units = List.of(t.unitId(), empty);

        Map<ReceivedMoney.Window, Map<UUID, ReceivedMoney.Sum>> found = as(t, () -> Map.of(
                ReceivedMoney.Window.TODAY, money.perUnit(t.orgId(), units, ReceivedMoney.Window.TODAY, now),
                ReceivedMoney.Window.MONTH, money.perUnit(t.orgId(), units, ReceivedMoney.Window.MONTH, now),
                ReceivedMoney.Window.PREVIOUS_MONTH_TO_DATE, money.perUnit(t.orgId(), units, ReceivedMoney.Window.PREVIOUS_MONTH_TO_DATE, now)));

        assertThat(found.get(ReceivedMoney.Window.TODAY)).containsExactly(Map.entry(t.unitId(), sum(1, 4000, 0)));
        assertThat(found.get(ReceivedMoney.Window.MONTH)).containsExactly(Map.entry(t.unitId(), sum(2, 4300, 0)));
        assertThat(found.get(ReceivedMoney.Window.PREVIOUS_MONTH_TO_DATE)).containsExactly(Map.entry(t.unitId(), sum(1, 20, 1)));
    }

    @Test
    @DisplayName("unidade fora da lista e outra organização ficam fora, pelo filtro e pela RLS do papel operacional")
    void scope() {
        var a = tenant();
        var b = tenant();
        UUID other = addUnit(a);
        paid(a, a.unitId(), 100, "CASH", "2026-10-02T15:00:00Z", null);
        paid(a, other, 2000, "CASH", "2026-10-02T15:00:00Z", null);
        UUID foreign = paid(b, b.unitId(), 40000, "CASH", "2026-10-02T15:00:00Z", null);
        BillingFixtures.refund(adminJdbc(), foreign, 40000, "TOTAL", "2026-10-03T15:00:00Z");
        LocalDate first = LocalDate.parse("2026-10-01"), last = LocalDate.parse("2026-10-31");

        assertThat(between(a, "2026-10-01", "2026-10-31")).isEqualTo(sum(1, 100, 0));
        assertThat(as(a, () -> money.between(a.orgId(), List.of(a.unitId(), other, b.unitId()), first, last))).isEqualTo(sum(2, 2100, 0));
        // Sob a sessão de A, pedir a organização B não traz nada: quem segura é a RLS.
        assertThat(as(a, () -> money.between(b.orgId(), List.of(b.unitId()), first, last))).isEqualTo(ReceivedMoney.Sum.NONE);
        assertThat(as(a, () -> jdbc.sql("select count(*) from payment_refund").query(Integer.class).single())).isZero();
        assertThat(between(b, "2026-10-01", "2026-10-31")).isEqualTo(sum(1, 40000, 40000));
    }

    @Test
    @DisplayName("por lançador e meio: a devolução vai ao meio do pagamento e a nenhum lançador; a linha só de devolução vem com quantidade zero, ao fim")
    void lines() {
        var t = tenant();
        UUID ana = account("Ana Caixa");
        UUID old = paid(t, t.unitId(), 1000, "PIX_KEY", "2026-09-20T15:00:00Z", ana);
        UUID today = paid(t, t.unitId(), 5000, "CASH", "2026-10-02T15:00:00Z", ana);
        BillingFixtures.refund(adminJdbc(), old, 1000, "TOTAL", "2026-10-02T18:00:00Z");
        BillingFixtures.refund(adminJdbc(), today, 500, "PARTIAL", "2026-10-02T19:00:00Z");

        var lines = as(t, () -> money.lines(t.orgId(), t.unitId(), LocalDate.parse("2026-10-02"), LocalDate.parse("2026-10-02")));

        assertThat(lines).extracting(ReceivedMoney.Line::by, ReceivedMoney.Line::byName, ReceivedMoney.Line::method, ReceivedMoney.Line::sum).containsExactly(
                tuple(ana, "Ana Caixa", "CASH", sum(1, 5000, 0)),
                tuple(null, null, "CASH", sum(0, 0, 500)),
                tuple(null, null, "PIX_KEY", sum(0, 0, 1000)));
    }

    @Test
    @DisplayName("com total, parcial e contestação perdida, os quatro lugares mostram o mesmo número")
    void fourPlaces() {
        var t = tenant();
        adminJdbc().update("update unit set created_at = timestamptz '2026-01-01T12:00:00Z' where id = ?", t.unitId());
        UUID earlier = paid(t, t.unitId(), 30000, "CASH", "2026-09-10T15:00:00Z", null);
        UUID total = paid(t, t.unitId(), 10000, "CASH", "2026-10-02T15:00:00Z", null);
        UUID partial = paid(t, t.unitId(), 8000, "PIX_KEY", "2026-10-20T13:00:00Z", null);
        UUID disputed = paid(t, t.unitId(), 7000, "PIX_MP", "2026-10-08T14:00:00Z", null);
        BillingFixtures.refund(adminJdbc(), earlier, 2000, "PARTIAL", "2026-10-05T15:00:00Z");
        BillingFixtures.refund(adminJdbc(), total, 10000, "TOTAL", "2026-10-20T13:30:00Z");
        BillingFixtures.refund(adminJdbc(), partial, 1000, "PARTIAL", "2026-10-20T14:30:00Z");
        BillingFixtures.refund(adminJdbc(), disputed, 7000, "TOTAL", "CHARGEBACK", "2026-10-12T15:00:00Z");

        Clock clock = Clock.fixed(Instant.parse("2026-10-20T15:00:00Z"), ZoneOffset.UTC);
        var summaries = new PayableSummaries(jdbc, transactions, permissions, payables, money, clock);
        var receipts = new DailyReceipts(jdbc, transactions, permissions, money, clock);
        var aggregates = new CoordinatorHome(jdbc, transactions, scope, students, classes, money, clock);
        var administratorHome = new AdministratorHome(jdbc, transactions, scope, classes, aggregates, money, clock);
        AccountPrincipal coordinator = who(t, Role.COORDINATOR), administrator = who(t, Role.ADMINISTRATOR);

        PayableSummaries.MonthTotals month;
        DailyReceipts.Day toDate, today;
        CoordinatorHome.View coordinatorView;
        try (var ignored = OrganizationContext.open(coordinator)) {
            month = summaries.summary(coordinator, t.unitId(), "2026-10").current();
            coordinatorView = aggregates.read(coordinator, t.unitId());
        }
        AdministratorHome.View administratorView;
        try (var ignored = OrganizationContext.open(administrator)) {
            toDate = receipts.period(administrator, t.unitId(), "2026-10-01", "2026-10-20");
            today = receipts.period(administrator, t.unitId(), "2026-10-20", null);
            administratorView = administratorHome.read(administrator, t.unitId());
        }

        // Entrou em outubro: 100 + 80 + 70; devolvido: 20 (de setembro) + 100 + 10 + 70.
        assertThat(month.receivedCents()).isEqualTo(5000);
        assertThat(month.refundedCents()).isEqualTo(20000);
        assertThat(month.receivedCount()).isEqualTo(3);
        assertThat(toDate.netCents()).isEqualTo(month.receivedCents());
        assertThat(toDate.refundedCents()).isEqualTo(month.refundedCents());
        assertThat(toDate.count()).isEqualTo(month.receivedCount());
        assertThat(coordinatorView.receivedCents()).isEqualTo(month.receivedCents());
        assertThat(coordinatorView.refundedCents()).isEqualTo(month.refundedCents());
        assertThat(coordinatorView.receivedPreviousCents()).isEqualTo(30000);
        // Hoje: entrou 80, devolvido 100 + 10.
        assertThat(today.netCents()).isEqualTo(-3000);
        assertThat(administratorView.receivedTodayCents()).isEqualTo(today.netCents());
        assertThat(administratorView.refundedTodayCents()).isEqualTo(today.refundedCents()).isEqualTo(11000);
        assertThat(administratorView.receivedTodayCount()).isEqualTo(today.count()).isEqualTo(1);
    }
}
