package br.com.ctcore.payment;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Arrays;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio dos testes do pagamento em grupo (issue 1279): contas, cobranças e o corpo do pedido. */
abstract class PaymentBatchBase extends OrganizationBase {
    @Autowired ObjectMapper json;

    record Item(UUID charge, long amount) {}

    AccountPrincipal account(Tenant t, Role role, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role,
                units.length == 0 ? Set.of(t.unitId()) : Set.of(units));
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa Sintética', 'ACTIVE')", p.accountId(), "lote-" + p.accountId() + "@example.com");
        return p;
    }

    /** Administrador sem a academia no vínculo: não alcança nada. */
    AccountPrincipal withoutUnit(Tenant t) {
        AccountPrincipal p = account(t, Role.ADMINISTRATOR);
        return new AccountPrincipal(p.accountId(), p.sessionId(), p.activeLinkId(), p.organizationId(), p.role(), Set.of());
    }

    UUID student(Tenant t, UUID unit, String name) {
        return BillingFixtures.student(adminJdbc(), t.orgId(), unit, name);
    }

    UUID charge(Tenant t, UUID unit, UUID student, long amount, String status) {
        return BillingFixtures.oneOff(adminJdbc(), t.orgId(), unit, student, amount, status);
    }

    Item open(Tenant t, String name, long amount) {
        return new Item(charge(t, t.unitId(), student(t, t.unitId(), name), amount, "OPEN"), amount);
    }

    /** {@code extra}: campos a mais do corpo, começando por vírgula. */
    static String body(UUID request, String extra, Item... items) {
        return "{" + (request == null ? "" : "\"requestId\":\"" + request + "\",") + "\"method\":\"CASH\"" + extra + ",\"items\":"
                + Arrays.stream(items).map(i -> "{\"chargeId\":\"" + i.charge() + "\",\"amountCents\":" + i.amount() + "}").collect(Collectors.joining(",", "[", "]")) + "}";
    }

    MockHttpServletResponse post(String body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/charges/payments").contentType("application/json").content(body), who).getResponse();
    }

    JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        org.assertj.core.api.Assertions.assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    static String status(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }
}
