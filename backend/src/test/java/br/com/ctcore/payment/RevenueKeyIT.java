package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.ChargeActionsBase;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;

/**
 * RN-ACE-32 (issue 1287, D1 e D2): sem a chave de faturamento o Administrador não lê o Resumo do mês, só lê os recebimentos de hoje e não recebe o total nem o pago
 * da lista de cobranças, para o valor não sair nem por subtração. Relógio fixo em 08/12/2026, 09:00 em Brasília.
 */
@Import(RevenueKeyIT.FixedClock.class)
class RevenueKeyIT extends ChargeActionsBase {
    private static final Instant NOW = Instant.parse("2026-12-08T12:00:00Z");
    private static final AdminKeys WITHOUT = new AdminKeys(true, true, false);
    private static final AdminKeys ONLY_REVENUE = new AdminKeys(false, false, true);

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock revenueKeyClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Override
    protected LocalDate today() {
        return LocalDate.parse("2026-12-08");
    }

    private AccountPrincipal admin(Tenant t, AdminKeys keys) {
        return account(t, Role.ADMINISTRATOR).withKeys(keys);
    }

    /** Organização criada antes do relógio fixo, para os dias anteriores existirem. */
    private Tenant since2026() {
        Tenant t = tenant();
        adminJdbc().update("update unit set created_at = timestamptz '2026-01-01 12:00:00+00' where organization_id = ?", t.orgId());
        return t;
    }

    /** Cobrança avulsa paga, com o pagamento confirmado em {@code paidAt}. */
    private UUID received(Tenant t, long cents, String paidAt) {
        UUID student = student(t);
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, cents, "PAID");
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at, status) "
                + "values (?, ?, ?, ?, ?, ?, 'CASH', 'MANAGEMENT', ?::timestamptz, 'CONFIRMED')", UUID.randomUUID(), t.orgId(), charge, student, t.unitId(), cents, paidAt);
        return student;
    }

    @Test
    @DisplayName("Recebimentos: sem a chave só hoje (ontem e intervalo que alcança ontem são 403); com ela, qualquer período")
    void dailyReceipts() throws Exception {
        Tenant t = since2026();
        received(t, 700, "2026-12-08T11:00:00Z");
        received(t, 900, "2026-12-07T15:00:00Z");
        String url = "/billing/daily-receipts?unitId=" + t.unitId();
        AccountPrincipal blocked = admin(t, WITHOUT);

        assertThat(ok(send(HttpMethod.GET, url, null, blocked), 200).get("totalCents").asLong()).isEqualTo(700);
        assertThat(ok(send(HttpMethod.GET, url + "&from=2026-12-08&to=2026-12-08", null, blocked), 200).get("totalCents").asLong()).isEqualTo(700);
        for (String period : new String[] {"&from=2026-12-07", "&from=2026-12-07&to=2026-12-08", "&to=2026-12-07", "&from=2026-11-01&to=2026-11-30"}) {
            assertThat(send(HttpMethod.GET, url + period, null, blocked).getStatus()).as(period).isEqualTo(403);
        }

        JsonNode both = ok(send(HttpMethod.GET, url + "&from=2026-12-07&to=2026-12-08", null, admin(t, ONLY_REVENUE)), 200);
        assertThat(both.get("totalCents").asLong()).isEqualTo(1600);
    }

    @Test
    @DisplayName("Resumo do mês: sem a chave 403, com e sem unidade; com ela, o recebido do mês; unidade de outra organização continua 404")
    void monthSummary() throws Exception {
        Tenant t = since2026(), other = since2026();
        received(t, 700, "2026-12-08T11:00:00Z");
        received(t, 900, "2026-12-07T15:00:00Z");
        AccountPrincipal blocked = admin(t, WITHOUT);

        assertThat(send(HttpMethod.GET, "/payables/summary", null, blocked).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.GET, "/payables/summary?unitId=" + t.unitId(), null, blocked).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.GET, "/payables/summary?unitId=" + other.unitId(), null, blocked).getStatus()).isEqualTo(404);

        JsonNode summary = ok(send(HttpMethod.GET, "/payables/summary", null, admin(t, ONLY_REVENUE)), 200);
        assertThat(summary.at("/current/receivedCents").asLong()).isEqualTo(1600);
    }

    @Test
    @DisplayName("Lista de cobranças: sem a chave o total e o pago vêm nulos, em qualquer filtro sem aluno; por aluno, com a chave e para o Coordenador, vêm os valores")
    void listTotals() throws Exception {
        Tenant t = since2026();
        UUID student = received(t, 700, "2026-12-08T11:00:00Z");
        open(t, student(t), 500);
        AccountPrincipal blocked = admin(t, WITHOUT);

        for (String query : new String[] {"", "?quick=PAID_MONTH", "?status=PAID", "?unitId=" + t.unitId(), "?q=Aluno"}) {
            JsonNode totals = ok(send(HttpMethod.GET, "/charges" + query, null, blocked), 200).get("totals");
            assertThat(totals.get("amountCents").isNull()).as(query).isTrue();
            assertThat(totals.get("paidCents").isNull()).as(query).isTrue();
        }
        assertThat(ok(send(HttpMethod.GET, "/charges", null, blocked), 200).at("/totals/openCents").asLong()).isEqualTo(500);

        JsonNode own = ok(send(HttpMethod.GET, "/charges?studentId=" + student, null, blocked), 200).get("totals");
        assertThat(own.get("amountCents").asLong()).isEqualTo(700);
        assertThat(own.get("paidCents").asLong()).isEqualTo(700);

        for (AccountPrincipal who : new AccountPrincipal[] {admin(t, ONLY_REVENUE), account(t, Role.COORDINATOR).withKeys(AdminKeys.NONE)}) {
            JsonNode totals = ok(send(HttpMethod.GET, "/charges", null, who), 200).get("totals");
            assertThat(totals.get("amountCents").asLong()).isEqualTo(1200);
            assertThat(totals.get("paidCents").asLong()).isEqualTo(700);
        }
    }
}
