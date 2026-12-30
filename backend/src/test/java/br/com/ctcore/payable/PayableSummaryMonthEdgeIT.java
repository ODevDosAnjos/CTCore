package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-CPG-03 (CA11): na virada do ano, o mês corrente é o mais adiantado entre as unidades ao alcance. Relógio fixo em 31/12/2026 12:00 UTC. */
@Import(PayableSummaryMonthEdgeIT.EdgeClock.class)
class PayableSummaryMonthEdgeIT extends OrganizationBase {
    @TestConfiguration
    static class EdgeClock {
        @Bean
        @Primary
        Clock edgeClock() {
            return Clock.fixed(Instant.parse("2026-12-31T12:00:00Z"), ZoneOffset.UTC);
        }
    }

    @Test
    void mostAdvancedMonth() throws Exception {
        var t = tenant();
        UUID second = UUID.randomUUID();
        adminJdbc().update("update unit set timezone = 'Pacific/Kiritimati', created_at = timestamptz '2026-01-01 12:00:00+00' where id = ?", t.unitId());
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, timezone, created_at) values (?, ?, 'Zeta', ?, 'Pacific/Pago_Pago', timestamptz '2026-01-01 12:00:00+00')", second,
                t.orgId(), "z" + second.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), second);
        var who = who(t, Role.COORDINATOR);
        var all = call(MockMvcRequestBuilders.get("/api/v1/payables/summary").accept(MediaType.APPLICATION_JSON), who).getResponse().getContentAsString();
        assertThat(all).contains("\"currentMonth\":\"2027-01\"").contains("\"month\":\"2027-01\"");
        var late = call(MockMvcRequestBuilders.get("/api/v1/payables/summary"), who(new Tenant(t.orgId(), second), Role.ADMINISTRATOR)).getResponse().getContentAsString();
        assertThat(late).contains("\"currentMonth\":\"2026-12\"");
    }

}
