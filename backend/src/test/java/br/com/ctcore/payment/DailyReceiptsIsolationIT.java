package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.DriverManager;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-COB-08, RN-COB-12: os recebimentos do dia de uma organização não aparecem para a outra, pelo código e pelo banco. */
class DailyReceiptsIsolationIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    private AccountPrincipal admin(Tenant t) {
        AccountPrincipal p = who(t, Role.ADMINISTRATOR);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa Sintética', 'ACTIVE')", p.accountId(), "day-" + p.accountId() + "@example.com");
        return p;
    }

    @Test
    @DisplayName("CA7 / #652 CA11: a organização B não vê o dia da unidade da A nem a data de criação dela, e o papel de execução da B não lê pagamento da A mesmo sem filtro")
    void otherOrganizationSeesNothing() throws Exception {
        var a = tenant();
        var b = tenant();
        var adminA = admin(a);
        var adminB = admin(b);
        DailyReceiptsIT.pay(adminJdbc(), a, "Aluno A", 9000, "CASH", "MANAGEMENT", Instant.now().toString(), adminA.accountId(), "CONFIRMED");
        java.util.UUID payment = adminJdbc().queryForObject("select id from payment where organization_id = ?", java.util.UUID.class, a.orgId());
        BillingFixtures.refund(adminJdbc(), payment, 1000, "PARTIAL", Instant.now().toString());
        String url = "/api/v1/billing/daily-receipts?unitId=" + a.unitId();

        assertThat(json.readTree(call(MockMvcRequestBuilders.get(url), adminA).getResponse().getContentAsString()).get("refundedCents").asLong()).isEqualTo(1000);
        assertThat(json.readTree(call(MockMvcRequestBuilders.get(url), adminA).getResponse().getContentAsString()).get("count").asInt()).isEqualTo(1);
        var foreign = json.readTree(call(MockMvcRequestBuilders.get(url), adminB).getResponse().getContentAsString());
        assertThat(foreign.get("count").asInt()).isZero();
        assertThat(foreign.get("byRegistrar")).isEmpty();
        assertThat(foreign.get("refundedCents").asLong()).isZero();
        // #652 CA11: a data de criação da unidade da A não vaza para a B.
        assertThat(foreign.get("since").asText()).isEqualTo(foreign.get("today").asText());

        try (var app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); var sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + b.orgId() + "', true)");
            try (var rows = sql.executeQuery("select count(*) from payment")) {
                rows.next();
                assertThat(rows.getInt(1)).isZero();
            }
            app.rollback();
        }
    }
}
