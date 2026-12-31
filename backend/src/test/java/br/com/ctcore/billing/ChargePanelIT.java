package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;

/** RF-COB-02 (CA1, CA2, CA3 leitura): o painel da cobrança e o filtro por aluno de GET /charges. */
@Import(ChargePanelIT.FixedClock.class)
class ChargePanelIT extends ChargeActionsBase {
    /** Meio-dia de 20/10/2026 em São Paulo: o teste não depende da data da JVM nem da do banco (#698). */
    static final Instant NOW = Instant.parse("2026-10-20T15:00:00Z");

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Autowired MonthlyGeneration generation;
    @Autowired OrganizationTransactions transactions;

    @Override
    protected LocalDate today() {
        return LocalDate.ofInstant(NOW, ZoneId.of("America/Sao_Paulo"));
    }

    @Test
    @DisplayName("CA1: mensalidade paga em dinheiro traz composição, pagamento com quem lançou, recibo e lembretes vazios")
    void paid() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t);
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, 10, 15000);
        UUID plan = adminJdbc().queryForObject("select plan_id from enrollment_modality where id = ?", UUID.class, row);
        UUID benefit = BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), s, row, "PERCENT", 10, "2030-01-01", "ACTIVE");
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, plan_id, benefit_id, reference_month, due_on, "
                + "plan_cents, benefit_cents, amount_cents, status, benefit_type, benefit_value, period_start, period_end, full_months) "
                + "values (?, ?, ?, ?, 'MONTHLY', ?, ?, ?, date '2026-10-01', date '2026-10-10', 15000, 1500, 13500, 'OPEN', 'PERCENT', 10, "
                + "date '2026-10-10', date '2026-11-10', 1)",
                id, t.orgId(), t.unitId(), s, row, plan, benefit);
        assertThat(ok(send(HttpMethod.POST, "/charges/" + id + "/payments", "{\"method\":\"CASH\",\"observation\":\"balcão\"}", admin), 201).get("receipt")).isNotNull();

        adminJdbc().update("update charge set created_at = ? where id = ?", OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC), id);
        adminJdbc().update("update student set email = 'pagador@example.com' where id = ?", s);
        JsonNode d = ok(send(HttpMethod.GET, "/charges/" + id, null, admin), 200);
        assertThat(d.get("charge").get("status").asText()).isIn("PAID", "PAID_LATE");
        assertThat(d.get("composition").get("planCents").asLong()).isEqualTo(15000);
        assertThat(d.get("composition").get("benefitCents").asLong()).isEqualTo(1500);
        assertThat(d.get("composition").get("benefitType").asText()).isEqualTo("PERCENT");
        assertThat(d.get("composition").get("amountCents").asLong()).isEqualTo(13500);
        assertThat(d.get("composition").get("plan").get("id").asText()).isEqualTo(plan.toString());
        assertThat(d.get("payer").get("kind").asText()).isEqualTo("STUDENT");
        assertThat(d.get("payer").get("email").asText()).isEqualTo("pagador@example.com");
        assertThat(d.get("createdOn").asText()).isEqualTo(LocalDate.ofInstant(NOW, ZoneId.of(adminJdbc().queryForObject("select timezone from unit where id = ?", String.class, t.unitId()))).toString());
        assertThat(d.get("payments")).hasSize(1);
        JsonNode p = d.get("payments").get(0);
        assertThat(p.get("method").asText()).isEqualTo("CASH");
        assertThat(p.get("registeredBy").get("name").asText()).isEqualTo("Gestora Sintética");
        assertThat(p.get("receipt").get("number").asInt()).isEqualTo(1);
        assertThat(p.get("receipt").get("code").asText()).hasSize(16);
        // Issue 104 (CA1): a paga libera o estorno; recibo vigente sem sufixo, nada estornado ainda.
        assertThat(p.get("receipt").get("suffix").asText()).isEmpty();
        assertThat(p.get("receipt").get("canceled").asBoolean()).isFalse();
        assertThat(p.get("refundedCents").asLong()).isZero();
        assertThat(d.get("refunds")).isEmpty();
        assertThat(d.get("actions").get("refund").asBoolean()).isTrue();
        assertThat(d.get("reminders")).isEmpty();
        assertThat(d.get("origin").isNull()).isTrue();
        assertThat(d.get("replacedBy")).isEmpty();
        assertThat(d.get("actions").get("cancel").asBoolean()).isFalse();
        assertThat(d.get("actions").get("registerPayment").asBoolean()).isFalse();
        assertThat(d.get("canceledBy").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA2: parcela traz a origem; a original renegociada traz as parcelas e o motivo; responsável financeiro aparece como pagador")
    void origin() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t);
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), s, true);
        UUID original = open(t, s, 10000);
        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", guardian, original);
        String first = today().plusDays(3).toString();
        JsonNode created = ok(send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(original), null, first, 2, "OTHER|Dificuldade"), admin), 201);
        UUID parcela = UUID.fromString(created.get(0).get("id").asText());

        JsonNode o = ok(send(HttpMethod.GET, "/charges/" + original, null, admin), 200);
        assertThat(o.get("charge").get("status").asText()).isEqualTo("RENEGOTIATED");
        assertThat(o.get("reasonText").asText()).isEqualTo("Dificuldade");
        assertThat(o.get("replacedBy")).hasSize(2);
        assertThat(o.get("replacedBy").get(0).get("status").asText()).isEqualTo("OPEN");
        assertThat(o.get("payer").get("kind").asText()).isEqualTo("GUARDIAN");
        assertThat(o.get("payer").get("name").asText()).isEqualTo("Responsável");
        JsonNode p = ok(send(HttpMethod.GET, "/charges/" + parcela, null, admin), 200);
        assertThat(p.get("origin").get("id").asText()).isEqualTo(original.toString());
        assertThat(p.get("charge").get("type").asText()).isEqualTo("INSTALLMENT");
        assertThat(p.get("replacedBy")).isEmpty();
        assertThat(p.get("actions").get("renegotiate").asBoolean()).isTrue();
        assertThat(p.get("actions").get("refund").asBoolean()).isFalse();
        assertThat(o.get("actions").get("refund").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("RN-PLA-05: a diferença de reajuste já gravada abre no painel com a cobrança de origem e aceita pagamento")
    void oldReadjustmentDifference() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t);
        UUID original = open(t, s, 10000);
        adminJdbc().update("update charge set status = 'PAID' where id = ?", original);
        UUID diff = open(t, s, 500);
        adminJdbc().update("update charge set type = 'READJUSTMENT_DIFF', origin = 'READJUSTMENT', origin_charge_id = ? where id = ?", original, diff);

        JsonNode d = ok(send(HttpMethod.GET, "/charges/" + diff, null, admin), 200);
        assertThat(d.get("charge").get("type").asText()).isEqualTo("READJUSTMENT_DIFF");
        assertThat(d.get("origin").get("id").asText()).isEqualTo(original.toString());
        assertThat(d.get("actions").get("registerPayment").asBoolean()).isTrue();

        ok(send(HttpMethod.POST, "/charges/" + diff + "/payments", "{\"method\":\"CASH\"}", admin), 201);
        assertThat(status(diff)).isEqualTo("PAID");
    }

    @Test
    @DisplayName("913 CA3, CA4: a avulsa em aberto traz o aviso de cobrança nova sem remetente, e actions não tem sendReminder")
    void notice() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID id = open(t, student(t), 10000);
        adminJdbc().update("insert into charge_reminder (id, organization_id, charge_id, kind, channel, status, created_at) values (?, ?, ?, 'CHARGE_CREATED', 'EMAIL', 'SENT', ?)", UUID.randomUUID(), t.orgId(), id, OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC));
        JsonNode d = ok(send(HttpMethod.GET, "/charges/" + id, null, admin), 200);
        assertThat(d.get("reminders")).hasSize(1);
        assertThat(d.get("reminders").get(0).get("kind").asText()).isEqualTo("CHARGE_CREATED");
        assertThat(d.get("reminders").get(0).get("sentBy").isNull()).isTrue();
        assertThat(d.get("actions").has("sendReminder")).isFalse();
        assertThat(d.get("actions").get("registerPayment").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("Cancelada traz quem cancelou, quando e o motivo; GET /charges filtra por aluno e o aluno inexistente dá 404")
    void canceledAndFilter() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t), other = student(t);
        UUID id = open(t, s, 5000);
        open(t, other, 7000);
        send(HttpMethod.POST, "/charges/" + id + "/cancel", "{\"reason\":\"OTHER\",\"reasonText\":\"Mudou\"}", admin);
        JsonNode d = ok(send(HttpMethod.GET, "/charges/" + id, null, admin), 200);
        assertThat(d.get("canceledBy").get("name").asText()).isEqualTo("Gestora Sintética");
        assertThat(d.get("canceledAt").isNull()).isFalse();
        assertThat(d.get("reasonText").asText()).isEqualTo("Mudou");
        assertThat(d.get("actions").get("refund").asBoolean()).isFalse();

        JsonNode list = ok(send(HttpMethod.GET, "/charges?studentId=" + s, null, admin), 200);
        assertThat(list.get("items")).hasSize(1);
        assertThat(list.get("items").get(0).get("id").asText()).isEqualTo(id.toString());
        assertThat(send(HttpMethod.GET, "/charges?studentId=" + UUID.randomUUID(), null, admin).getStatus()).isEqualTo(404);
        assertThat(send(HttpMethod.GET, "/charges/" + UUID.randomUUID(), null, admin).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("Issue 1057 CA5: menor sem pagador gravado: o pagador exibido é o responsável financeiro")
    void minorPayerIsGuardian() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Menor Sintetico", "2018-01-01");
        adminJdbc().update("update student set email = 'menor-gaveta@example.com' where id = ?", s);
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), s, true);
        JsonNode payer = ok(send(HttpMethod.GET, "/charges/" + open(t, s, 10000), null, admin), 200).get("payer");
        assertThat(payer.get("kind").asText()).isEqualTo("GUARDIAN");
        assertThat(payer.get("id").asText()).isEqualTo(guardian.toString());
        assertThat(payer.get("name").asText()).isEqualTo("Responsável");
        assertThat(payer.get("email").asText()).startsWith("gen-");
    }

    @Test
    @DisplayName("Issue 1147 CA1: adulto com responsável desligado na cobrança: a gaveta mostra o aluno como pagador")
    void adultFormerPayerIsStudent() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t);
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), s, true);
        UUID id = open(t, s, 10000);
        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", guardian, id);
        adminJdbc().update("delete from student_guardian where student_id = ?", s);
        JsonNode payer = ok(send(HttpMethod.GET, "/charges/" + id, null, admin), 200).get("payer");
        assertThat(payer.get("kind").asText()).isEqualTo("STUDENT");
        assertThat(payer.get("id").asText()).isEqualTo(s.toString());
    }

    @Test
    @DisplayName("#1174 CA5: a mensalidade gerada com bolsa continua PERCENT na gaveta depois que o benefício vira desconto em reais; sem benefício, nulo")
    void benefitTypeOfTheCharge() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t), other = student(t);
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, 28, 15000);
        UUID plain = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), other, 28, 15000);
        UUID benefit = BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), s, row, "PERCENT", 10, null, "ACTIVE");
        BillingFixtures.nextDue(adminJdbc(), row, "2026-10-28");
        BillingFixtures.nextDue(adminJdbc(), plain, "2026-10-28");
        transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId()));
        String charge = "select id from charge where enrollment_modality_id = ?";
        ok(send(HttpMethod.PUT, "/benefits/" + benefit, "{\"type\":\"AMOUNT\",\"value\":3000,\"reason\":\"PROMOTION\"}", admin), 200);

        JsonNode composition = ok(send(HttpMethod.GET, "/charges/" + adminJdbc().queryForObject(charge, UUID.class, row), null, admin), 200).get("composition");
        assertThat(composition.get("benefitType").asText()).isEqualTo("PERCENT");
        assertThat(composition.get("benefitCents").asLong()).isEqualTo(1500);
        assertThat(ok(send(HttpMethod.GET, "/charges/" + adminJdbc().queryForObject(charge, UUID.class, plain), null, admin), 200).get("composition").get("benefitType").isNull()).isTrue();
    }
}
