package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-CPG-01 (CA4, CA13, CA19): lista com filtros, situação derivada da data da unidade, contagens por aba, total, ordem e alcance. Relógio fixo em 08/12/2026. */
class PayableListIT extends PayableBase {
    /** {@code foreign} é de outra academia: criada por último, apareceria primeiro em qualquer lista que a deixasse passar. */
    private record Fx(Tenant t, Tenant other, UUID overdue, UUID today, UUID later, UUID paidNow, UUID paidBefore, UUID canceled, UUID variable, UUID latest, UUID foreign) {}

    private Fx data() {
        var t = tenant();
        var other = tenant();
        UUID overdue = payable(t, "ONE_TIME", 1000L, "2026-12-07", "PAYABLE");
        UUID today = payable(t, "FIXED", 2000L, "2026-12-08", "PAYABLE");
        UUID later = payable(t, "FIXED", 3000L, "2026-12-20", "PAYABLE");
        UUID paidNow = payable(t, "ONE_TIME", 4000L, "2026-12-01", "PAID");
        UUID paidBefore = payable(t, "ONE_TIME", 5000L, "2026-11-10", "PAID");
        UUID canceled = payable(t, "ONE_TIME", 6000L, "2026-12-02", "CANCELED");
        UUID variable = payable(t, "VARIABLE", null, "2026-12-25", "PAYABLE");
        UUID latest = payable(t, "ONE_TIME", 7000L, "2026-12-30", "PAYABLE");
        UUID foreign = payable(other, "ONE_TIME", 9999L, "2026-12-30", "PAYABLE");
        adminJdbc().update("update payable set category = 'ENERGY' where id = ?", overdue);
        adminJdbc().update("update payable set category = 'WATER' where id = ?", later);
        return new Fx(t, other, overdue, today, later, paidNow, paidBefore, canceled, variable, latest, foreign);
    }

    private List<UUID> ids(JsonNode list) {
        List<UUID> out = new ArrayList<>();
        list.get("items").forEach(i -> out.add(UUID.fromString(i.get("id").asText())));
        return out;
    }

    private JsonNode list(Fx f, String query, int status) throws Exception {
        return ok(send(HttpMethod.GET, query, null, staff(f.t(), Role.COORDINATOR)), status);
    }

    @Test
    @DisplayName("CA4, CA19: o Coordenador vê as contas da academia, das mais recentes às mais antigas, com unitName, contagens por aba e total em centavos")
    void everything() throws Exception {
        var f = data();
        JsonNode all = list(f, "", 200);
        assertThat(ids(all)).containsExactly(f.latest(), f.variable(), f.canceled(), f.paidBefore(), f.paidNow(), f.later(), f.today(), f.overdue());
        assertThat(all.get("items").get(0).get("unitName").asText()).isEqualTo("Unit");
        assertThat(all.get("page").asInt()).isEqualTo(1);
        assertThat(all.get("size").asInt()).isEqualTo(25);
        assertThat(all.get("total").asInt()).isEqualTo(8);
        var counts = all.get("counts");
        assertThat(counts.get("payable").asInt()).isEqualTo(4);
        assertThat(counts.get("overdue").asInt()).isEqualTo(1);
        assertThat(counts.get("paidThisMonth").asInt()).isEqualTo(1);
        assertThat(counts.get("all").asInt()).isEqualTo(8);
        assertThat(all.get("totalCents").asLong()).isEqualTo(28000);
        assertThat(list(f, "?page=2", 200).get("items")).isEmpty();
        assertThat(list(f, "?size=100", 200).get("size").asInt()).isEqualTo(100);
    }

    @Test
    @DisplayName("CA13: vencida é a conta a pagar com vencimento anterior à data da unidade; vencimento hoje continua a pagar; o filtro de situação separa as duas")
    void overdue() throws Exception {
        var f = data();
        JsonNode overdue = list(f, "?status=OVERDUE", 200);
        assertThat(ids(overdue)).containsExactly(f.overdue());
        assertThat(overdue.get("items").get(0).get("status").asText()).isEqualTo("OVERDUE");
        assertThat(overdue.get("totalCents").asLong()).isEqualTo(1000);
        assertThat(overdue.get("counts").get("all").asInt()).isEqualTo(8);
        JsonNode payable = list(f, "?status=PAYABLE", 200);
        assertThat(ids(payable)).containsExactly(f.latest(), f.variable(), f.later(), f.today());
        assertThat(payable.get("totalCents").asLong()).isEqualTo(12000);
        assertThat(ids(list(f, "?status=PAID", 200))).containsExactly(f.paidBefore(), f.paidNow());
        assertThat(ids(list(f, "?status=CANCELED", 200))).containsExactly(f.canceled());
        assertThat(ok(send(HttpMethod.GET, "/" + f.overdue(), null, staff(f.t(), Role.COORDINATOR)), 200).get("status").asText()).isEqualTo("OVERDUE");
        assertThat(ok(send(HttpMethod.GET, "/" + f.today(), null, staff(f.t(), Role.COORDINATOR)), 200).get("status").asText()).isEqualTo("PAYABLE");
        assertThat(adminJdbc().queryForObject("select status from payable where id = ?", String.class, f.overdue())).isEqualTo("PAYABLE");
    }

    @Test
    @DisplayName("CA19: filtros por categoria (várias), período de vencimento e período de pagamento")
    void filters() throws Exception {
        var f = data();
        assertThat(ids(list(f, "?category=ENERGY,WATER", 200))).containsExactly(f.later(), f.overdue());
        assertThat(ids(list(f, "?category=WATER", 200))).containsExactly(f.later());
        assertThat(ids(list(f, "?dueFrom=2026-12-07&dueTo=2026-12-08", 200))).containsExactly(f.today(), f.overdue());
        assertThat(ids(list(f, "?dueFrom=2026-12-25", 200))).containsExactly(f.latest(), f.variable());
        assertThat(ids(list(f, "?paidFrom=2026-12-01&paidTo=2026-12-31", 200))).containsExactly(f.paidNow());
        assertThat(ids(list(f, "?paidTo=2026-11-30", 200))).containsExactly(f.paidBefore());
    }

    @Test
    @DisplayName("RN-CPG-07: a conta desfeita sai de Pagas no mês, da contagem e do filtro por data de pagamento, e volta a ser Vencida")
    void undonePaymentLeavesThePaidFilters() throws Exception {
        var f = data();
        ok(send(HttpMethod.POST, "/" + f.paidNow() + "/undo-payment", java.util.Map.of("reason", "PAID_WRONG_VALUE"), staff(f.t(), Role.COORDINATOR)), 200);
        assertThat(ids(list(f, "?status=PAID", 200))).containsExactly(f.paidBefore());
        assertThat(ids(list(f, "?paidFrom=2026-12-01&paidTo=2026-12-31", 200))).isEmpty();
        assertThat(ids(list(f, "?status=OVERDUE", 200))).containsExactly(f.paidNow(), f.overdue());
        assertThat(list(f, "", 200).get("counts").get("paidThisMonth").asInt()).isZero();
        assertThat(list(f, "", 200).get("items").get(0).has("undonePayments")).isFalse();
    }

    @Test
    @DisplayName("Parâmetro inválido dá 400 com o campo")
    void invalid() throws Exception {
        var f = data();
        for (String bad : new String[] {"?size=10", "?page=0", "?status=LATE", "?category=NOPE", "?dueFrom=ontem", "?paidTo=31-12-2026"}) list(f, bad, 400);
    }

    @Test
    @DisplayName("CA2, CA19: o Administrador vê só o que está no alcance; unidade de fora na URL não entra e a conta de fora dá 404")
    void administratorReach() throws Exception {
        var f = data();
        var admin = staff(f.t(), Role.ADMINISTRATOR);
        JsonNode mine = ok(send(HttpMethod.GET, "", null, admin), 200);
        assertThat(mine.get("total").asInt()).isEqualTo(8);
        assertThat(ids(mine)).doesNotContain(f.foreign());
        JsonNode crafted = ok(send(HttpMethod.GET, "?unitId=" + f.other().unitId(), null, admin), 200);
        assertThat(crafted.get("total").asInt()).isEqualTo(8);
        assertThat(ids(crafted)).doesNotContain(f.foreign());
        var nobody = withoutUnit(f.t());
        assertThat(ok(send(HttpMethod.GET, "", null, nobody), 200).get("items")).isEmpty();
        assertThat(ok(send(HttpMethod.GET, "", null, staff(f.t(), Role.ADMINISTRATOR, f.other().unitId())), 200).get("items")).isEmpty();
        assertThat(send(HttpMethod.GET, "/" + f.today(), null, nobody).getStatus()).isEqualTo(404);
        assertThat(send(HttpMethod.GET, "/" + f.foreign(), null, admin).getStatus()).isEqualTo(404);
        assertThat(send(HttpMethod.GET, "/" + f.today(), null, admin).getStatus()).isEqualTo(200);
        assertThat(send(HttpMethod.GET, "/" + UUID.randomUUID(), null, admin).getStatus()).isEqualTo(404);
    }
}
