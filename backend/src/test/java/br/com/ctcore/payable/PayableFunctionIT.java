package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.features.RequiresFunction;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** RN-ORG-18 (#1274): contas a pagar turned off and on again. Nothing is erased, the daily job skips the academy, and only the current month comes back. */
class PayableFunctionIT extends PayableBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired FileStorage storage;
    @Autowired ScopedAudit audit;
    @Autowired AcademyFunctions functions;
    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mapping;

    @AfterEach
    void cleanPayables() {
        adminJdbc().execute("truncate payable, teacher cascade");
    }

    private void turn(boolean on, AccountPrincipal owner) throws Exception {
        var request = MockMvcRequestBuilders.put("/api/v1/organization/functions/payables").contentType("application/json").content("{\"enabled\":" + on + "}");
        ok(call(request, owner).getResponse(), 200);
    }

    private JsonNode pending(AccountPrincipal owner) throws Exception {
        return ok(call(MockMvcRequestBuilders.get("/api/v1/organization/functions/payables/pending"), owner).getResponse(), 200).get("groups");
    }

    private PayableGenerationJob job() {
        var recurring = new RecurringPayables(jdbc, new Payables(jdbc, transactions, permissions, storage, Clock.fixed(NOW, ZoneOffset.UTC)), audit);
        return new PayableGenerationJob(transactions, jdbc, recurring, functions);
    }

    private List<Map<String, Object>> rows(Tenant t) {
        return adminJdbc().queryForList("select id, description, amount_cents, due_on, status, recurrence_active from payable where organization_id = ? order by due_on, id", t.orgId());
    }

    @Test
    @DisplayName("RN-ORG-18: every route under /payables carries the function")
    void everyRouteIsMarked() {
        var payables = mapping.getHandlerMethods().entrySet().stream()
                .filter(e -> e.getKey().getPatternValues().stream().anyMatch(p -> p.startsWith("/api/v1/payables"))).toList();
        assertThat(payables).hasSizeGreaterThanOrEqualTo(10);
        for (var e : payables) {
            var method = e.getValue();
            RequiresFunction marked = method.getMethodAnnotation(RequiresFunction.class);
            if (marked == null) marked = method.getBeanType().getAnnotation(RequiresFunction.class);
            assertThat(marked).as(e.getKey().toString()).isNotNull();
            assertThat(marked.value()).isEqualTo(AcademyFunction.PAYABLES);
        }
    }

    @Test
    @DisplayName("RN-ORG-18: turned off, the routes answer 403 FUNCTION_DISABLED with no effect; turned on, the same data is back")
    void routesRefuse() throws Exception {
        var t = tenant();
        var owner = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 1000L, "2026-12-10", "PAYABLE");
        var before = rows(t);
        turn(false, owner);

        List<Map.Entry<HttpMethod, String>> calls = List.of(Map.entry(HttpMethod.GET, ""), Map.entry(HttpMethod.POST, ""), Map.entry(HttpMethod.GET, "/summary"),
                Map.entry(HttpMethod.GET, "/" + id), Map.entry(HttpMethod.PUT, "/" + id), Map.entry(HttpMethod.POST, "/" + id + "/undo-payment"),
                Map.entry(HttpMethod.POST, "/" + id + "/confirm-amount"), Map.entry(HttpMethod.POST, "/" + id + "/cancel"),
                Map.entry(HttpMethod.POST, "/" + id + "/stop-recurrence"));
        for (var c : calls) {
            Object body = c.getKey().equals(HttpMethod.GET) ? null : body(t);
            var r = send(c.getKey(), c.getValue(), body, owner);
            assertThat(r.getStatus()).as(c.toString()).isEqualTo(403);
            assertThat(r.getContentAsString()).contains("FUNCTION_DISABLED");
        }
        var paid = pay(id, "2026-12-08", "PIX", null, owner);
        assertThat(paid.getStatus()).isEqualTo(403);
        assertThat(paid.getContentAsString()).contains("FUNCTION_DISABLED");
        assertThat(rows(t)).isEqualTo(before);
        // The other academy, and its profiles, go on as before.
        var other = tenant();
        ok(send(HttpMethod.GET, "", null, staff(other, Role.ADMINISTRATOR)), 200);
        assertThat(send(HttpMethod.GET, "/" + id, null, staff(other, Role.COORDINATOR)).getStatus()).isEqualTo(404);

        turn(true, owner);
        assertThat(rows(t)).isEqualTo(before);
        ok(send(HttpMethod.GET, "/" + id, null, owner), 200);
    }

    @Test
    @DisplayName("RN-CPG-03: the daily job skips only who turned off; turning on creates the current month once and never the skipped ones")
    void jobAndTurningOn() throws Exception {
        var a = tenant();
        var b = tenant();
        var owner = staff(a, Role.COORDINATOR);
        payable(a, "FIXED", 150000L, "2026-09-05", "PAYABLE");
        payable(b, "FIXED", 150000L, "2026-11-05", "PAYABLE");
        turn(false, owner);

        assertThat(job().runOnce()).isEqualTo(1);
        assertThat(rows(a)).hasSize(1);
        assertThat(rows(b)).hasSize(2);

        turn(true, owner);
        assertThat(rows(a)).extracting(r -> r.get("due_on").toString()).containsExactly("2026-09-05", "2026-12-05");
        turn(false, owner);
        turn(true, owner);
        assertThat(job().runOnce()).isZero();
        assertThat(rows(a)).hasSize(2);
    }

    @Test
    @DisplayName("RF-ORG-11: what stays pending before turning off, only from the academy")
    void whatStaysPending() throws Exception {
        var t = tenant();
        var other = tenant();
        var owner = staff(t, Role.COORDINATOR);
        assertThat(pending(owner)).isEmpty();

        for (int day = 11; day <= 16; day++) payable(t, "ONE_TIME", 1000L, "2026-12-" + day, "PAYABLE");
        payable(t, "FIXED", 500L, "2026-12-10", "PAYABLE");
        payable(t, "ONE_TIME", 9999L, "2026-12-01", "CANCELED");
        payable(other, "FIXED", 500L, "2026-12-10", "PAYABLE");
        UUID teacher = teacher(t, "ACTIVE");
        adminJdbc().update("update teacher set pay_kind = 'FIXED', pay_amount_cents = 1000, pay_due_day = 5, pay_unit_id = ? where id = ?", t.unitId(), teacher);

        var groups = pending(owner);
        assertThat(groups).extracting(g -> g.get("kind").asText()).containsExactly("OPEN_PAYABLES", "RECURRING_PAYABLES", "TEACHER_PAY");
        assertThat(groups.get(0).get("count").asLong()).isEqualTo(7);
        assertThat(groups.get(0).get("amountCents").asLong()).isEqualTo(6500);
        assertThat(groups.get(0).get("items")).hasSize(5);
        assertThat(groups.get(0).at("/items/0/date").asText()).isEqualTo("2026-12-10");
        assertThat(groups.get(1).get("count").asLong()).isEqualTo(1);
        assertThat(groups.get(2).get("count").asLong()).isEqualTo(1);
    }
}
