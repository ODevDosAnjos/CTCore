package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-CPG-01 (CA1, CA2, CA3, CA4): perfis sem permissão, unidades fora do alcance e outras organizações, em todas as rotas, no código e na RLS. */
class PayableIsolationIT extends PayableBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;

    private int call(String method, UUID id, AccountPrincipal who, Tenant unitOf) throws Exception {
        return switch (method) {
            case "list" -> send(HttpMethod.GET, "", null, who).getStatus();
            case "get" -> send(HttpMethod.GET, "/" + id, null, who).getStatus();
            case "create" -> send(HttpMethod.POST, "", body(unitOf), who).getStatus();
            case "update" -> send(HttpMethod.PUT, "/" + id, body(unitOf), who).getStatus();
            case "confirm" -> send(HttpMethod.POST, "/" + id + "/confirm-amount", Map.of("amountCents", 100), who).getStatus();
            case "pay" -> pay(id, "2026-12-08", "PIX", null, who).getStatus();
            case "cancel" -> send(HttpMethod.POST, "/" + id + "/cancel", Map.of("reason", "DUPLICATE"), who).getStatus();
            case "undo" -> send(HttpMethod.POST, "/" + id + "/undo-payment", Map.of("reason", "PAID_WRONG_VALUE"), who).getStatus();
            default -> send(HttpMethod.POST, "/" + id + "/stop-recurrence", null, who).getStatus();
        };
    }

    private static final String[] ROUTES = {"list", "get", "create", "update", "confirm", "pay", "undo", "cancel", "stop"};

    @Test
    @DisplayName("CA1: Professor, Aluno e Responsável recebem 403 em toda rota, sem valor no corpo")
    void profiles() throws Exception {
        var t = tenant();
        UUID id = payable(t, "VARIABLE", null, "2026-12-20", "PAYABLE");
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var who = staff(t, role);
            for (String route : ROUTES) assertThat(call(route, id, who, t)).as(role + " " + route).isEqualTo(403);
        }
        var body = send(HttpMethod.GET, "/" + id, null, staff(t, Role.TEACHER)).getContentAsString();
        assertThat(body).doesNotContain("amountCents").doesNotContain("Conta sintética");
        assertThat(count("select count(*) from payable where status = 'PAYABLE'")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA2: o Administrador da unidade A não lista, abre, edita, paga nem cancela a conta da B; lançar na B dá 403")
    void units() throws Exception {
        var a = tenant();
        var b = secondUnit(a);
        UUID inB = payable(b, "FIXED", 1000L, "2026-12-20", "PAYABLE");
        var admin = staff(a, Role.ADMINISTRATOR);
        for (String route : new String[] {"get", "update", "confirm", "pay", "undo", "cancel", "stop"}) assertThat(call(route, inB, admin, a)).as(route).isEqualTo(404);
        assertThat(call("create", inB, admin, b)).isEqualTo(403);
        assertThat(send(HttpMethod.GET, "", null, admin).getContentAsString()).doesNotContain(inB.toString());
        assertThat(status(inB)).isEqualTo("PAYABLE");
        assertThat(count("select count(*) from payable")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA3: a organização X recebe 404 na conta da Y por id e nunca a vê na lista; lançar em unidade da Y dá 404; a RLS esconde a linha mesmo sem o filtro do código")
    void organizations() throws Exception {
        var x = tenant();
        var y = tenant();
        UUID inY = payable(y, "FIXED", 1000L, "2026-12-20", "PAYABLE");
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) {
            var who = staff(x, role);
            for (String route : new String[] {"get", "update", "confirm", "pay", "undo", "cancel", "stop"}) assertThat(call(route, inY, who, x)).as(role + " " + route).isEqualTo(404);
            assertThat(call("create", inY, who, y)).as(role + " create").isEqualTo(404);
            assertThat(send(HttpMethod.GET, "", null, who).getContentAsString()).doesNotContain(inY.toString());
        }
        var coordinatorX = staff(x, Role.COORDINATOR);
        try (var ignored = OrganizationContext.open(coordinatorX)) {
            assertThat(transactions.execute(() -> jdbc.sql("select count(*) from payable where id = :id").param("id", inY).query(Long.class).single())).isZero();
            assertThat(transactions.execute(() -> jdbc.sql("update payable set description = 'invadida' where id = :id").param("id", inY).update())).isZero();
        }
        assertThat(adminJdbc().queryForObject("select description from payable where id = ?", String.class, inY)).isEqualTo("Conta sintética");
    }

    @Test
    @DisplayName("RN-CPG-07: o histórico dos pagamentos desfeitos de uma organização não aparece para outra (RLS), e o papel da aplicação não muda nem apaga linha")
    void undoneHistory() throws Exception {
        var x = tenant();
        var y = tenant();
        UUID inY = payable(y, "ONE_TIME", 1000L, "2026-12-20", "PAID");
        var coordinatorY = staff(y, Role.COORDINATOR);
        assertThat(send(HttpMethod.POST, "/" + inY + "/undo-payment", Map.of("reason", "PAID_WRONG_VALUE"), coordinatorY).getStatus()).isEqualTo(200);
        try (var ignored = OrganizationContext.open(staff(x, Role.COORDINATOR))) {
            assertThat(transactions.execute(() -> jdbc.sql("select count(*) from payable_undone_payment").query(Long.class).single())).isZero();
        }
        try (var ignored = OrganizationContext.open(coordinatorY)) {
            assertThat(transactions.execute(() -> jdbc.sql("select count(*) from payable_undone_payment").query(Long.class).single())).isOne();
            for (String denied : new String[] {"update payable_undone_payment set amount_cents = 1", "delete from payable_undone_payment"}) {
                assertThatThrownBy(() -> transactions.execute(() -> jdbc.sql(denied).update())).as(denied).rootCause().hasMessageContaining("permission denied");
            }
        }
        assertThat(count("select count(*) from payable_undone_payment where organization_id = ?", y.orgId())).isOne();
    }

    @Test
    @DisplayName("CA4: sem unidade, lançar é 422 no campo unitId para Coordenador e Administrador; o Coordenador lista as contas de todas as unidades")
    void noUnit() throws Exception {
        var t = tenant();
        var second = secondUnit(t);
        payable(t, "ONE_TIME", 100L, "2026-12-20", "PAYABLE");
        payable(second, "ONE_TIME", 100L, "2026-12-20", "PAYABLE");
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) {
            var body = body(t);
            body.remove("unitId");
            var r = send(HttpMethod.POST, "", body, staff(t, role));
            assertThat(r.getStatus()).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("unitId");
        }
        assertThat(json.readTree(send(HttpMethod.GET, "", null, staff(t, Role.COORDINATOR)).getContentAsString()).get("total").asInt()).isEqualTo(2);
        assertThat(count("select count(*) from payable")).isEqualTo(2);
    }
}
