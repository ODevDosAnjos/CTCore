package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;

/** RF-CPG-03 (CA4 a CA10, CA12): Recebido, Pago, Resultado e A pagar com dados conhecidos, fuso, mês e comparação. Relógio fixo em 08/12/2026 (12h em Brasília). */
class PayableSummaryIT extends PayableBase {
    /** Unidade criada em 2026-01-01, para os meses de 2026 serem escolhíveis. */
    private Tenant tenantSince2026() {
        var t = tenant();
        adminJdbc().update("update unit set created_at = timestamptz '2026-01-01 12:00:00+00' where organization_id = ?", t.orgId());
        return t;
    }

    /** Cobrança avulsa paga de {@code cents}, com pagamento em {@code paidAt} (instante); devolve o pagamento. */
    private UUID received(Tenant t, long cents, String paidAt) {
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Sintético", "2000-01-01");
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, cents, "PAID");
        UUID payment = UUID.randomUUID();
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "values (?, ?, ?, ?, ?, ?, 'CASH', 'MANAGEMENT', ?::timestamptz)", payment, t.orgId(), charge, student, t.unitId(), cents, paidAt);
        return payment;
    }

    private UUID paidOn(Tenant t, long cents, String due, String paidOn, String category) {
        UUID id = payable(t, "ONE_TIME", cents, due, "PAID");
        adminJdbc().update("update payable set paid_on = ?::date, category = ?, category_text = case when ? = 'OTHER' then 'Texto ' || id else null end where id = ?", paidOn, category,
                category, id);
        return id;
    }

    private JsonNode get(AccountPrincipal who, String query) throws Exception {
        return ok(send(HttpMethod.GET, "/summary" + query, null, who), 200);
    }

    @Test
    @DisplayName("CA5 e CA6: Recebido pela data do pagamento no fuso da unidade, não pelo vencimento; o estornado entra e sai na data da devolução")
    void received() throws Exception {
        var t = tenantSince2026();
        received(t, 10000, "2026-12-03T15:00:00Z");
        received(t, 20000, "2026-12-02T15:00:00Z");
        received(t, 5000, "2026-11-30T15:00:00Z");
        // 01h30 UTC de 01/12 é 22h30 de 30/11 em Brasília: conta em novembro.
        received(t, 700, "2026-12-01T01:30:00Z");
        BillingFixtures.refund(adminJdbc(), received(t, 99999, "2026-12-03T15:00:00Z"), 99999, "TOTAL", "2026-12-04T15:00:00Z");
        var who = staff(t, Role.COORDINATOR);
        var december = get(who, "?month=2026-12").get("current");
        assertThat(december.get("receivedCents").asLong()).isEqualTo(30000);
        assertThat(december.get("refundedCents").asLong()).isEqualTo(99999);
        assertThat(december.get("receivedCount").asInt()).isEqualTo(3);
        var november = get(who, "?month=2026-11").get("current");
        assertThat(november.get("receivedCents").asLong()).isEqualTo(5700);
        assertThat(november.get("receivedCount").asInt()).isEqualTo(2);
        assertThat(get(who, "?month=2026-10").get("current").get("receivedCents").asLong()).isZero();
    }

    @Test
    @DisplayName("CA7: Pago por categoria em ordem decrescente, OUTRO numa só; novembro e cancelada ficam de fora; Resultado pode ser negativo")
    void paid() throws Exception {
        var t = tenantSince2026();
        paidOn(t, 150000, "2026-12-05", "2026-12-04", "RENT");
        paidOn(t, 30000, "2026-12-05", "2026-12-06", "ENERGY");
        paidOn(t, 12000, "2026-12-05", "2026-12-07", "OTHER");
        paidOn(t, 8000, "2026-12-05", "2026-12-08", "OTHER");
        paidOn(t, 77700, "2026-11-05", "2026-11-30", "WATER");
        UUID canceled = payable(t, "ONE_TIME", 55500L, "2026-12-03", "CANCELED");
        adminJdbc().update("update payable set canceled_at = timestamptz '2026-12-04 15:00:00+00' where id = ?", canceled);
        received(t, 50000, "2026-12-03T15:00:00Z");
        var who = staff(t, Role.COORDINATOR);
        var current = get(who, "?month=2026-12").get("current");
        assertThat(current.get("paidCents").asLong()).isEqualTo(200000);
        assertThat(current.get("paidCount").asInt()).isEqualTo(4);
        var categories = current.get("paidByCategory");
        assertThat(categories).hasSize(3);
        assertThat(categories.get(0).get("category").asText()).isEqualTo("RENT");
        assertThat(categories.get(1).get("category").asText()).isEqualTo("ENERGY");
        assertThat(categories.get(2).get("category").asText()).isEqualTo("OTHER");
        assertThat(categories.get(2).get("totalCents").asLong()).isEqualTo(20000);
        assertThat(categories.get(2).get("count").asInt()).isEqualTo(2);
        assertThat(current.toString()).doesNotContain("Texto");
        assertThat(current.get("resultCents").asLong()).isEqualTo(-150000);
        var previous = get(who, "?month=2026-12").get("previous");
        assertThat(previous.get("month").asText()).isEqualTo("2026-11");
        assertThat(previous.get("paidCents").asLong()).isEqualTo(77700);
        assertThat(previous.get("resultCents").asLong()).isEqualTo(-77700);
        assertThat(previous.get("paidByCategory").get(0).get("category").asText()).isEqualTo("WATER");
    }

    @Test
    @DisplayName("CA8: A pagar até o fim do mês reconstitui pelo pagamento e pelo cancelamento; variável sem valor é contada à parte")
    void toPay() throws Exception {
        var t = tenantSince2026();
        payable(t, "ONE_TIME", 1000L, "2026-11-25", "PAYABLE");
        payable(t, "ONE_TIME", 2000L, "2026-12-10", "PAYABLE");
        payable(t, "ONE_TIME", 3000L, "2026-12-31", "PAYABLE");
        payable(t, "ONE_TIME", 4000L, "2027-01-02", "PAYABLE");
        paidOn(t, 5000, "2026-12-05", "2026-12-06", "RENT");
        paidOn(t, 6000, "2026-11-05", "2026-12-06", "RENT");
        UUID g = payable(t, "ONE_TIME", 7000L, "2026-12-05", "CANCELED");
        UUID h = payable(t, "ONE_TIME", 9000L, "2026-11-10", "CANCELED");
        adminJdbc().update("update payable set canceled_at = timestamptz '2026-12-07 15:00:00+00' where id = ?", g);
        adminJdbc().update("update payable set canceled_at = timestamptz '2026-12-03 15:00:00+00' where id = ?", h);
        payable(t, "VARIABLE", null, "2026-12-15", "PAYABLE");
        var who = staff(t, Role.COORDINATOR);
        var december = get(who, "?month=2026-12").get("current");
        assertThat(december.get("toPayCents").asLong()).isEqualTo(6000);
        assertThat(december.get("toPayCount").asInt()).isEqualTo(3);
        assertThat(december.get("toConfirmCount").asInt()).isEqualTo(1);
        var november = get(who, "?month=2026-11").get("current");
        assertThat(november.get("toPayCents").asLong()).isEqualTo(16000);
        assertThat(november.get("toPayCount").asInt()).isEqualTo(3);
        assertThat(november.get("toConfirmCount").asInt()).isZero();
    }

    @Test
    @DisplayName("RN-CPG-07: desfeito em dezembro um pagamento de novembro, novembro perde o valor e a categoria e a conta volta a pagar; pago de novo, conta só em dezembro")
    void undonePayment() throws Exception {
        var t = tenantSince2026();
        UUID wrong = paidOn(t, 7000, "2026-11-25", "2026-11-30", "WATER");
        paidOn(t, 1000, "2026-11-05", "2026-11-05", "RENT");
        var who = staff(t, Role.COORDINATOR);
        var before = get(who, "?month=2026-11").get("current");
        assertThat(before.get("paidCents").asLong()).isEqualTo(8000);
        assertThat(before.get("toPayCents").asLong()).isZero();

        ok(send(HttpMethod.POST, "/" + wrong + "/undo-payment", java.util.Map.of("reason", "PAID_WRONG_ACCOUNT"), who), 200);
        var november = get(who, "?month=2026-11").get("current");
        assertThat(november.get("paidCents").asLong()).isEqualTo(1000);
        assertThat(november.get("paidCount").asInt()).isEqualTo(1);
        assertThat(november.get("paidByCategory")).hasSize(1);
        assertThat(november.get("paidByCategory").get(0).get("category").asText()).isEqualTo("RENT");
        assertThat(november.get("resultCents").asLong()).isEqualTo(-1000);
        assertThat(november.get("toPayCents").asLong()).isEqualTo(7000);

        ok(pay(wrong, "2026-12-08", "PIX", null, who), 200);
        assertThat(get(who, "?month=2026-11").get("current").get("paidCents").asLong()).isEqualTo(1000);
        assertThat(get(who, "?month=2026-12").get("current").get("paidCents").asLong()).isEqualTo(7000);
    }

    @Test
    @DisplayName("1265: pago num mês e devolvido no seguinte, o mês do pagamento não muda; o da devolução desconta e pode ficar negativo")
    void refundedLater() throws Exception {
        var t = tenantSince2026();
        UUID total = received(t, 10000, "2026-11-10T15:00:00Z");
        UUID partial = received(t, 8000, "2026-11-11T15:00:00Z");
        var who = staff(t, Role.COORDINATOR);
        var before = get(who, "?month=2026-11").get("current");
        assertThat(before.get("receivedCents").asLong()).isEqualTo(18000);

        BillingFixtures.refund(adminJdbc(), total, 10000, "TOTAL", "2026-12-04T15:00:00Z");
        BillingFixtures.refund(adminJdbc(), partial, 3000, "PARTIAL", "2026-12-05T15:00:00Z");

        var summary = get(who, "?month=2026-12");
        assertThat(summary.get("previous")).isEqualTo(before);
        var december = summary.get("current");
        assertThat(december.get("receivedCents").asLong()).isEqualTo(-13000);
        assertThat(december.get("refundedCents").asLong()).isEqualTo(13000);
        assertThat(december.get("receivedCount").asInt()).isZero();
        assertThat(december.get("resultCents").asLong()).isEqualTo(-13000);
    }

    @Test
    @DisplayName("CA4: soma o que está no alcance; o que é de fora não entra, mesmo na URL; sem a academia no vínculo, 403")
    void units() throws Exception {
        var a = tenantSince2026();
        var b = tenantSince2026();
        paidOn(a, 1000, "2026-12-05", "2026-12-04", "RENT");
        paidOn(b, 2000, "2026-12-05", "2026-12-04", "RENT");
        received(a, 300, "2026-12-03T15:00:00Z");
        received(b, 400, "2026-12-03T15:00:00Z");
        var coordinator = staff(a, Role.COORDINATOR);
        var all = get(coordinator, "").get("current");
        assertThat(all.get("paidCents").asLong()).isEqualTo(1000);
        assertThat(all.get("receivedCents").asLong()).isEqualTo(300);
        // CA3: o Administrador da A soma só a A; sem a unidade dela (ou só com a de outra academia) não soma nada.
        assertThat(send(HttpMethod.GET, "/summary", null, withoutUnit(a)).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.GET, "/summary", null, staff(a, Role.ADMINISTRATOR, b.unitId())).getStatus()).isEqualTo(403);
        var admin = staff(a, Role.ADMINISTRATOR);
        assertThat(get(admin, "").get("current").get("paidCents").asLong()).isEqualTo(1000);
        var crafted = get(admin, "?unitId=" + b.unitId()).get("current");
        assertThat(crafted.get("paidCents").asLong()).isEqualTo(1000);
        assertThat(crafted.get("receivedCents").asLong()).isEqualTo(300);
    }

    @Test
    @DisplayName("CA9: sem month vale o mês corrente da unidade; o mês pedido traz o mesmo número")
    void month() throws Exception {
        var t = tenantSince2026();
        paidOn(t, 1000, "2026-12-05", "2026-12-04", "RENT");
        var who = staff(t, Role.COORDINATOR);
        var plain = get(who, "");
        assertThat(plain.get("month").asText()).isEqualTo("2026-12");
        assertThat(plain.get("currentMonth").asText()).isEqualTo("2026-12");
        assertThat(plain.get("since").asText()).isEqualTo("2026-01");
        assertThat(plain.get("previous").get("month").asText()).isEqualTo("2026-11");
        assertThat(get(who, "?month=2026-12").get("current")).isEqualTo(plain.get("current"));
        assertThat(get(who, "?month=2026-11").get("current")).isEqualTo(plain.get("previous"));
        assertThat(get(who, "?month=2026-11").get("month").asText()).isEqualTo("2026-11");
    }

    @Test
    @DisplayName("CA10: mês futuro, inválido ou anterior à criação dá 422 em month; o mês da criação não tem anterior")
    void invalid() throws Exception {
        var t = tenant();
        adminJdbc().update("update unit set created_at = timestamptz '2026-03-10 12:00:00+00' where organization_id = ?", t.orgId());
        var who = staff(t, Role.COORDINATOR);
        for (String bad : new String[] {"2027-01", "2026-13", "dezembro", "2025-01", "2026-02"}) {
            MockHttpServletResponse r = send(HttpMethod.GET, "/summary?month=" + bad, null, who);
            assertThat(r.getStatus()).as(bad).isEqualTo(422);
            assertThat(r.getContentAsString()).as(bad).contains("month").doesNotContain("receivedCents");
        }
        var first = get(who, "?month=2026-03");
        assertThat(first.get("previous").isNull()).isTrue();
        assertThat(first.get("current").get("month").asText()).isEqualTo("2026-03");
    }

    @Test
    @DisplayName("CA12: a consulta só lê e a resposta só traz totais")
    void readOnly() throws Exception {
        var t = tenantSince2026();
        paidOn(t, 1000, "2026-12-05", "2026-12-04", "RENT");
        received(t, 300, "2026-12-03T15:00:00Z");
        int audits = count("select count(*) from audit_log where organization_id = ?", t.orgId());
        int payables = count("select count(*) from payable");
        String body = send(HttpMethod.GET, "/summary", null, staff(t, Role.COORDINATOR)).getContentAsString();
        assertThat(count("select count(*) from audit_log where organization_id = ?", t.orgId())).isEqualTo(audits);
        assertThat(count("select count(*) from payable")).isEqualTo(payables);
        assertThat(body).doesNotContain("Conta sintética").doesNotContain("Aluno Sintético").doesNotContain("Texto").doesNotContain("receiptFileKey").doesNotContain("description");
    }
}
