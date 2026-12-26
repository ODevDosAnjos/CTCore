package br.com.ctcore.plan;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PLA-04, RN-PLA-05: contagens reais do plano, reajuste das cobranças em aberto e diferença das pagas futuras, tudo ou nada e auditoria. */
@Import(RepricingIT.FixedClock.class)
class RepricingIT extends OrganizationBase {
    /** Meio-dia de 20/10/2026 em São Paulo: vencimentos e referências não dependem da data da JVM nem da do banco (#698). */
    private static final Instant NOW = Instant.parse("2026-10-20T15:00:00Z");
    private static final LocalDate TODAY = LocalDate.ofInstant(NOW, ZoneId.of("America/Sao_Paulo"));

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Autowired ObjectMapper json;
    @Autowired MonthlyGeneration generation;
    @Autowired OrganizationTransactions transactions;

    /** Plano de R$ 200,00 com três alunos ativos nele. */
    private record Setup(Tenant t, UUID plan, UUID[] rows) {}

    private Setup setup() {
        var t = tenant();
        UUID[] rows = new UUID[3];
        for (int i = 0; i < 3; i++) {
            rows[i] = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"), 10, 20000);
        }
        UUID plan = adminJdbc().queryForObject("select plan_id from enrollment_modality where id = ?", UUID.class, rows[0]);
        br.com.ctcore.student.EnrollmentFixtures.classesEverySixDays(adminJdbc(), t.orgId(), adminJdbc().queryForObject("select modality_id from plan where id = ?", UUID.class, plan));
        adminJdbc().update("update enrollment_modality set plan_id = ? where id in (?, ?)", plan, rows[1], rows[2]);
        adminJdbc().update("update plan set value_cents = 20000 where id = ?", plan);
        return new Setup(t, plan, rows);
    }

    private UUID student(UUID row) {
        return adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, row);
    }

    private UUID charge(Setup s, UUID row, LocalDate due, LocalDate ref, long amount, String status, UUID benefit, long benefitCents) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, plan_id, benefit_id, reference_month, due_on, "
                + "plan_cents, benefit_cents, amount_cents, status, benefit_type, benefit_value) values (?, ?, ?, ?, 'MONTHLY', ?, ?, ?, ?, ?, ?, ?, ?, ?, "
                + "(select type from benefit where id = ?), (select value from benefit where id = ?))",
                id, s.t().orgId(), s.t().unitId(), student(row), row, s.plan(), benefit, ref, due, amount + benefitCents, benefitCents, amount, status, benefit, benefit);
        return id;
    }

    private static LocalDate ref(int monthsAhead) {
        return TODAY.withDayOfMonth(1).plusMonths(monthsAhead);
    }

    private MockHttpServletResponse call(Setup s, String method, String path, Object body) throws Exception {
        return api(s, method, "/plans" + path, body);
    }

    private MockHttpServletResponse api(Setup s, String method, String path, Object body) throws Exception {
        var req = MockMvcRequestBuilders.request(HttpMethod.valueOf(method), "/api/v1" + path);
        if (body != null) req = req.contentType("application/json").content(json.writeValueAsString(body));
        return call(req, coordinator(s)).getResponse();
    }

    private Map<String, Object> reprice(Setup s, long value, String unpaid, boolean diff) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("unitId", s.t().unitId());
        b.put("modalityId", adminJdbc().queryForObject("select modality_id from plan where id = ?", UUID.class, s.plan()));
        b.put("name", adminJdbc().queryForObject("select name from plan where id = ?", String.class, s.plan()));
        b.put("valueCents", value);
        b.put("weeklyFrequency", 2);
        b.put("validOtherUnits", false);
        b.put("unpaidCharges", unpaid);
        b.put("paidFutureDifference", diff);
        return b;
    }

    private br.com.ctcore.identity.AccountPrincipal coordinator(Setup s) {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, "gen-" + account + "@example.com");
        return new br.com.ctcore.identity.AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), s.t().orgId(), Role.COORDINATOR, java.util.Set.of(s.t().unitId()));
    }

    /** A mensalidade do mês corrente, criada pela geração mensal; a unidade passa a vencer no dia 28, porque o dia 10 da fixture já passou em 20/10. */
    private UUID generated(Setup s, UUID row) {
        adminJdbc().update("update unit_settings set due_day = 28 where unit_id = ?", s.t().unitId());
        transactions.provision(s.t().orgId(), () -> generation.runUnit(s.t().orgId(), s.t().unitId()));
        return adminJdbc().queryForObject("select id from charge where enrollment_modality_id = ? and type = 'MONTHLY'", UUID.class, row);
    }

    private UUID benefit(Setup s, UUID row, String type, long value) {
        return BillingFixtures.benefit(adminJdbc(), s.t().orgId(), s.t().unitId(), student(row), row, type, value, null, "ACTIVE");
    }

    private void editBenefit(Setup s, UUID benefit, String type, long value) throws Exception {
        var r = api(s, "PUT", "/benefits/" + benefit, Map.of("type", type, "value", value, "reason", "PROMOTION"));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
    }

    private void repriced(Setup s, long value, String unpaid, boolean diff) throws Exception {
        var r = call(s, "PUT", "/" + s.plan(), reprice(s, value, unpaid, diff));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
    }

    /** "plano - desconto = valor", como está gravado na cobrança. */
    private String composition(UUID charge) {
        return adminJdbc().queryForObject("select plan_cents || ' - ' || benefit_cents || ' = ' || amount_cents from charge where id = ?", String.class, charge);
    }

    private long amount(UUID charge) {
        return adminJdbc().queryForObject("select amount_cents from charge where id = ?", Long.class, charge);
    }

    private String status(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }

    private int audits(Setup s, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, s.t().orgId(), action);
    }

    private JsonNode json(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString());
    }

    @Test
    @DisplayName("CA24: impacto e resumo contam alunos ativos no plano, abertas futuras e pagas de mês futuro; vencida e encerrada não contam")
    void counts() throws Exception {
        var s = setup();
        LocalDate future = TODAY.plusDays(20);
        charge(s, s.rows()[0], future, ref(1), 20000, "OPEN", null, 0);
        charge(s, s.rows()[1], future, ref(2), 20000, "OPEN", null, 0);
        charge(s, s.rows()[1], TODAY.minusDays(40), ref(-1), 20000, "OPEN", null, 0);
        charge(s, s.rows()[2], future, ref(3), 20000, "PAID", null, 0);
        charge(s, s.rows()[2], TODAY, ref(0), 20000, "PAID", null, 0);
        UUID ended = BillingFixtures.modality(adminJdbc(), s.t().orgId(), s.t().unitId(), BillingFixtures.student(adminJdbc(), s.t().orgId(), s.t().unitId(), "Ex", "1990-01-01"), 10, 1);
        adminJdbc().update("update enrollment_modality set plan_id = ?, status = 'ENDED', ended_at = ? where id = ?", s.plan(), OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC), ended);

        var impact = json(call(s, "GET", "/" + s.plan() + "/value-impact?valueCents=25000", null));
        assertThat(impact.get("studentsAffected").asInt()).isEqualTo(3);
        assertThat(impact.get("unpaidCharges").asInt()).isEqualTo(2);
        assertThat(impact.get("paidFutureCharges").asInt()).isEqualTo(1);
        assertThat(json(call(s, "GET", "/summary", null)).get("plans").get("studentsUsing").asInt()).isEqualTo(3);
        assertThat(json(call(s, "GET", "", null)).get("items").findValues("studentsUsing").stream().mapToInt(JsonNode::asInt).sum()).isEqualTo(3);
    }

    @Test
    @DisplayName("CA25: ADJUST recalcula as abertas futuras com o benefício delas; KEEP, a paga e a vencida não mudam")
    void adjust() throws Exception {
        var s = setup();
        UUID benefit = BillingFixtures.benefit(adminJdbc(), s.t().orgId(), s.t().unitId(), student(s.rows()[1]), s.rows()[1], "PERCENT", 25, null, "ACTIVE");
        LocalDate future = TODAY.plusDays(20);
        UUID plain = charge(s, s.rows()[0], future, ref(1), 20000, "OPEN", null, 0);
        UUID discounted = charge(s, s.rows()[1], future, ref(1), 15000, "OPEN", benefit, 5000);
        UUID overdue = charge(s, s.rows()[2], TODAY.minusDays(40), ref(-1), 20000, "OPEN", null, 0);
        UUID paid = charge(s, s.rows()[2], future, ref(0), 20000, "PAID", null, 0);

        assertThat(call(s, "PUT", "/" + s.plan(), reprice(s, 22000, "KEEP", false)).getStatus()).isEqualTo(200);
        assertThat(amount(plain)).isEqualTo(20000);
        assertThat(audits(s, "plan.repriced")).isEqualTo(1);

        var r = call(s, "PUT", "/" + s.plan(), reprice(s, 25000, "ADJUST", false));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(amount(plain)).isEqualTo(25000);
        assertThat(amount(discounted)).isEqualTo(18750);
        var composition = adminJdbc().queryForMap("select plan_cents, benefit_cents from charge where id = ?", discounted);
        assertThat(composition.get("plan_cents")).isEqualTo(25000L);
        assertThat(composition.get("benefit_cents")).isEqualTo(6250L);
        assertThat(amount(overdue)).isEqualTo(20000);
        assertThat(amount(paid)).isEqualTo(20000);
        String after = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.repriced' and after_data->>'valueCents' = '25000'",
                String.class, s.t().orgId());
        assertThat(after).contains(plain.toString(), discounted.toString()).doesNotContain(overdue.toString());

        assertThat(call(s, "PUT", "/" + s.plan(), reprice(s, 25000, "ADJUST", false)).getStatus()).isEqualTo(200);
        assertThat(audits(s, "plan.repriced")).isEqualTo(2); // sem mudar o valor não audita de novo
    }

    @Test
    @DisplayName("CA26: diferença só da parte que falta, uma vez por reajuste, vencendo em 7 dias; redução e padrão falso não geram")
    void difference() throws Exception {
        var s = setup();
        LocalDate ref = ref(2);
        UUID paid = charge(s, s.rows()[0], TODAY.plusDays(20), ref, 20000, "PAID", null, 0);
        charge(s, s.rows()[1], TODAY.plusDays(20), ref(0), 20000, "PAID", null, 0);

        call(s, "PUT", "/" + s.plan(), reprice(s, 25000, "KEEP", false));
        assertThat(adminJdbc().queryForObject("select count(*) from charge where type = 'READJUSTMENT_DIFF'", Integer.class)).isZero();

        var rr = call(s, "PUT", "/" + s.plan(), reprice(s, 26000, "KEEP", true)); assertThat(rr.getStatus()).as(rr.getContentAsString()).isEqualTo(200);
        var diff = adminJdbc().queryForMap("select * from charge where type = 'READJUSTMENT_DIFF'");
        assertThat(diff.get("amount_cents")).isEqualTo(6000L);
        assertThat(diff.get("origin_charge_id")).isEqualTo(paid);
        assertThat(diff.get("due_on").toString()).isEqualTo(TODAY.plusDays(7).toString());
        assertThat(diff.get("description")).asString().startsWith("Diferença de reajuste, referência ").endsWith("/" + ref.getYear());
        assertThat(diff.get("status")).isEqualTo("OPEN");

        call(s, "PUT", "/" + s.plan(), reprice(s, 27000, "KEEP", true));
        assertThat(adminJdbc().queryForList("select amount_cents from charge where type = 'READJUSTMENT_DIFF' order by amount_cents", Long.class)).containsExactly(1000L, 6000L);

        call(s, "PUT", "/" + s.plan(), reprice(s, 19000, "KEEP", true));
        assertThat(adminJdbc().queryForObject("select count(*) from charge where type = 'READJUSTMENT_DIFF'", Integer.class)).isEqualTo(2);
    }

    @Test
    @DisplayName("CA27: falha na terceira diferença desfaz valor, ajustes e diferenças; auditoria com as escolhas; #1174 CA6: e desfaz o cancelamento da zerada")
    void allOrNothing() throws Exception {
        var s = setup();
        UUID open = charge(s, s.rows()[0], TODAY.plusDays(20), ref(1), 20000, "OPEN", null, 0);
        UUID zeroed = charge(s, s.rows()[1], TODAY.plusDays(20), ref(1), 1000, "OPEN", benefit(s, s.rows()[1], "AMOUNT", 30000), 30000);
        for (int i = 1; i <= 3; i++) charge(s, s.rows()[i - 1], TODAY.plusDays(20), ref(1 + i), 20000, "PAID", null, 0);
        var admin = adminJdbc();
        admin.execute("create or replace function fail_third() returns trigger language plpgsql as $f$ begin if (select count(*) from charge where type = 'READJUSTMENT_DIFF') >= 2 "
                + "then raise exception 'forced'; end if; return new; end $f$");
        admin.execute("create trigger fail_third before insert on charge for each row when (new.type = 'READJUSTMENT_DIFF') execute function fail_third()");
        try {
            assertThat(call(s, "PUT", "/" + s.plan(), reprice(s, 25000, "ADJUST", true)).getStatus()).isEqualTo(500);
        } finally {
            admin.execute("drop trigger fail_third on charge");
            admin.execute("drop function fail_third()");
        }
        assertThat(adminJdbc().queryForObject("select value_cents from plan where id = ?", Long.class, s.plan())).isEqualTo(20000L);
        assertThat(amount(open)).isEqualTo(20000);
        assertThat(status(zeroed)).isEqualTo("OPEN");
        assertThat(audits(s, "charge.canceled")).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from charge where type = 'READJUSTMENT_DIFF'", Integer.class)).isZero();

        assertThat(call(s, "PUT", "/" + s.plan(), reprice(s, 25000, "ADJUST", true)).getStatus()).isEqualTo(200);
        String updated = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.updated' order by occurred_at desc limit 1",
                String.class, s.t().orgId());
        assertThat(updated).contains("ADJUST", "\"adjustedCharges\": 1", "\"canceledCharges\": 1", "\"createdCharges\": 3");
        assertThat(audits(s, "plan.repriced")).isEqualTo(1);
    }

    @Test
    @DisplayName("#1174 CA1: mensalidade de R$ 180,00 criada pela geração com bolsa de 10%; a bolsa vira 100% e o plano vai a R$ 250,00 com ajustar: R$ 225,00, não zero")
    void adjustUsesTheBenefitOfTheCharge() throws Exception {
        var s = setup();
        UUID row = s.rows()[0];
        var granted = api(s, "POST", "/benefits", Map.of("studentId", student(row), "modalityRowId", row, "type", "PERCENT", "value", 10, "reason", "PROMOTION"));
        assertThat(granted.getStatus()).as(granted.getContentAsString()).isEqualTo(201);
        UUID benefit = UUID.fromString(json(granted).get("id").asText());
        UUID monthly = generated(s, row);
        assertThat(composition(monthly)).isEqualTo("20000 - 2000 = 18000");

        editBenefit(s, benefit, "PERCENT", 100);
        assertThat(composition(monthly)).isEqualTo("20000 - 2000 = 18000"); // RN-BEN-04
        repriced(s, 25000, "ADJUST", false);
        assertThat(composition(monthly)).isEqualTo("25000 - 2500 = 22500");
    }

    @Test
    @DisplayName("#1174 CA2: mensalidade nascida com desconto de R$ 50,00: benefício editado para 10%, encerrado ou vencido depois dá o mesmo ajuste, R$ 200,00")
    void adjustKeepsTheFixedDiscount() throws Exception {
        var s = setup();
        UUID edited = benefit(s, s.rows()[0], "AMOUNT", 5000), ended = benefit(s, s.rows()[1], "AMOUNT", 5000), expired = benefit(s, s.rows()[2], "AMOUNT", 5000);
        UUID[] monthly = {generated(s, s.rows()[0]), generated(s, s.rows()[1]), generated(s, s.rows()[2])};
        for (UUID c : monthly) assertThat(composition(c)).isEqualTo("20000 - 5000 = 15000");

        editBenefit(s, edited, "PERCENT", 10);
        assertThat(api(s, "POST", "/benefits/" + ended + "/end", Map.of("reason", "CONDITION_CHANGED")).getStatus()).isEqualTo(200);
        adminJdbc().update("update benefit set valid_until = ? where id = ?", TODAY.minusDays(1), expired); // relógio fixo: quem anda é a validade
        repriced(s, 25000, "ADJUST", false);
        for (UUID c : monthly) assertThat(composition(c)).isEqualTo("25000 - 5000 = 20000");
    }

    @Test
    @DisplayName("#1174 CA3: mensalidade futura paga por R$ 180,00 com bolsa de 10%; a bolsa vira 100% e o plano vai a R$ 250,00: diferença de R$ 45,00, com o benefício da original")
    void differenceUsesTheBenefitOfTheCharge() throws Exception {
        var s = setup();
        UUID row = s.rows()[0], benefit = benefit(s, row, "PERCENT", 10);
        UUID paid = charge(s, row, TODAY.plusDays(20), ref(2), 18000, "PAID", benefit, 2000);
        editBenefit(s, benefit, "PERCENT", 100);

        repriced(s, 25000, "KEEP", true);
        var created = adminJdbc().queryForList("select * from charge where type = 'READJUSTMENT_DIFF'");
        assertThat(created).hasSize(1);
        assertThat(created.get(0)).containsEntry("amount_cents", 4500L).containsEntry("origin_charge_id", paid).containsEntry("benefit_id", benefit)
                .containsEntry("benefit_type", "PERCENT").containsEntry("benefit_value", 10L);

        repriced(s, 26000, "KEEP", true);
        assertThat(adminJdbc().queryForList("select amount_cents from charge where type = 'READJUSTMENT_DIFF' order by amount_cents", Long.class)).containsExactly(900L, 4500L);
        assertThat(amount(paid)).isEqualTo(18000);
    }

    @Test
    @DisplayName("#1174 CA6: desconto de R$ 50,00 e plano reduzido a R$ 40,00: a mensalidade é cancelada por quem reajustou, com motivo e data, guarda os R$ 150,00 e vai para a auditoria")
    void zeroedIsCanceled() throws Exception {
        var s = setup();
        benefit(s, s.rows()[0], "AMOUNT", 5000);
        UUID zeroed = generated(s, s.rows()[0]), plain = generated(s, s.rows()[1]);

        repriced(s, 4000, "ADJUST", false);
        assertThat(composition(plain)).isEqualTo("4000 - 0 = 4000");
        assertThat(composition(zeroed)).isEqualTo("20000 - 5000 = 15000");
        String reason = "Valor zerado pelo reajuste do plano";
        var plan = adminJdbc().queryForMap("select actor_id, after_data->>'canceledCharges' as canceled, after_data->>'adjustedCharges' as adjusted from audit_log "
                + "where organization_id = ? and action = 'plan.repriced'", s.t().orgId());
        assertThat(plan.get("canceled")).asString().isEqualTo("[\"" + zeroed + "\"]");
        assertThat(plan.get("adjusted")).asString().contains(plain.toString()).doesNotContain(zeroed.toString());
        assertThat(adminJdbc().queryForMap("select * from charge where id = ?", zeroed)).containsEntry("status", "CANCELED").containsEntry("reason_code", "OTHER")
                .containsEntry("reason", reason).containsEntry("canceled_at", Timestamp.from(NOW)).containsEntry("canceled_by_account_id", plan.get("actor_id"));
        // A auditoria do cancelamento só guarda o que mudou (a situação); o valor de antes fica na cobrança.
        assertThat(adminJdbc().queryForList("select entity_id, unit_id, actor_id, reason_code, reason, before_data::text as before, after_data::text as after from audit_log "
                + "where organization_id = ? and action = 'charge.canceled'", s.t().orgId())).singleElement().satisfies(a -> assertThat(a).containsEntry("entity_id", zeroed.toString())
                .containsEntry("unit_id", s.t().unitId()).containsEntry("actor_id", plan.get("actor_id")).containsEntry("reason_code", "OTHER").containsEntry("reason", reason)
                .containsEntry("before", "{\"status\": \"OPEN\"}").containsEntry("after", "{\"status\": \"CANCELED\"}"));

        var panel = json(api(s, "GET", "/charges/" + zeroed, null));
        assertThat(panel.get("charge").get("status").asText()).isEqualTo("CANCELED");
        assertThat(panel.get("charge").get("amountCents").asLong()).isEqualTo(15000);
        assertThat(panel.get("reasonText").asText()).isEqualTo(reason);
        assertThat(panel.get("canceledBy").get("id").asText()).isEqualTo(plan.get("actor_id").toString());
    }

    @Test
    @DisplayName("#1174 CA7: a mensalidade cancelada por zerar não volta quando o mesmo mês é gerado de novo nem quando o plano sobe")
    void zeroedStaysCanceled() throws Exception {
        var s = setup();
        UUID row = s.rows()[0];
        benefit(s, row, "AMOUNT", 5000);
        UUID zeroed = generated(s, row);
        repriced(s, 4000, "ADJUST", false);

        for (long value : new long[] {4000, 25000}) {
            repriced(s, value, "ADJUST", false);
            adminJdbc().update("update enrollment_modality set next_charge_ref = null where id = ?", row); // o mês corrente volta a ser o próximo a gerar
            assertThat(generated(s, row)).as("única mensalidade com o plano em " + value).isEqualTo(zeroed);
            assertThat(status(zeroed)).isEqualTo("CANCELED");
            assertThat(composition(zeroed)).isEqualTo("20000 - 5000 = 15000");
        }
    }

    @Test
    @DisplayName("#1174 CA8: plano a R$ 50,01 com desconto de R$ 50,00 deixa a mensalidade aberta em 1 centavo; em conferência, paga e vencida não mudam nem abaixo do desconto")
    void oneCentAndUntouched() throws Exception {
        var s = setup();
        UUID row = s.rows()[0], benefit = benefit(s, row, "AMOUNT", 5000);
        UUID open = charge(s, row, TODAY, ref(0), 15000, "OPEN", benefit, 5000);
        Map<UUID, String> untouched = new LinkedHashMap<>();
        untouched.put(charge(s, row, TODAY.plusDays(30), ref(1), 15000, "IN_REVIEW", benefit, 5000), "IN_REVIEW");
        untouched.put(charge(s, row, TODAY.plusDays(60), ref(2), 15000, "PAID", benefit, 5000), "PAID");
        untouched.put(charge(s, row, TODAY.minusDays(1), ref(-1), 15000, "OPEN", benefit, 5000), "OPEN");

        repriced(s, 5001, "ADJUST", true);
        assertThat(composition(open)).isEqualTo("5001 - 5000 = 1");
        assertThat(status(open)).isEqualTo("OPEN");
        repriced(s, 4000, "ADJUST", true);
        untouched.forEach((id, status) -> {
            assertThat(composition(id)).as(status).isEqualTo("20000 - 5000 = 15000");
            assertThat(status(id)).isEqualTo(status);
        });
        assertThat(adminJdbc().queryForObject("select count(*) from charge where type = 'READJUSTMENT_DIFF'", Integer.class)).isZero();
    }

    @Test
    @DisplayName("#1174 CA9: 3 alunos no plano, um deles de saída, e 2 de outro plano com troca pendente para ele: 4 afetados; quem usa o plano continua 3 e o resumo soma os 5")
    void affectedAreTheNextStudents() throws Exception {
        var s = setup();
        UUID leaving = BillingFixtures.otherPlan(adminJdbc(), s.t().orgId(), s.t().unitId(), s.rows()[0], 30000);
        adminJdbc().update("update enrollment_modality set next_plan_id = ? where id = ?", leaving, s.rows()[0]);
        for (int i = 0; i < 2; i++) {
            UUID entering = BillingFixtures.modality(adminJdbc(), s.t().orgId(), s.t().unitId(), BillingFixtures.student(adminJdbc(), s.t().orgId(), s.t().unitId(), "Entra", "1990-01-01"), 10, 9000);
            adminJdbc().update("update enrollment_modality set next_plan_id = ? where id = ?", s.plan(), entering);
        }

        assertThat(json(call(s, "GET", "/" + s.plan() + "/value-impact?valueCents=25000", null)).get("studentsAffected").asInt()).isEqualTo(4);
        assertThat(json(call(s, "GET", "", null)).get("items")).filteredOn(p -> p.get("id").asText().equals(s.plan().toString())).singleElement()
                .satisfies(p -> assertThat(p.get("studentsUsing").asInt()).isEqualTo(3));
        assertThat(json(call(s, "GET", "/summary", null)).get("plans").get("studentsUsing").asInt()).isEqualTo(5);
    }
}
