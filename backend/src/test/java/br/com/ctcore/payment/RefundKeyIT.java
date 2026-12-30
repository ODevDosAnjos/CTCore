package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.ChargeActionsBase;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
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

/** RN-ACE-32 (issue 1287): o Administrador só estorna com a chave de estorno; sem ela, 403 e nada é gravado. */
@Import(RefundKeyIT.FixedClock.class)
class RefundKeyIT extends ChargeActionsBase {
    private static final Instant NOW = Instant.parse("2026-12-08T12:00:00Z");

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock refundKeyClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    private static String body(String kind, long amount) {
        return "{\"key\":\"" + UUID.randomUUID() + "\",\"kind\":\"" + kind + "\",\"amountCents\":" + amount + ",\"reason\":\"STUDENT_REQUEST\"}";
    }

    private AccountPrincipal admin(Tenant t, AdminKeys keys) {
        return account(t, Role.ADMINISTRATOR).withKeys(keys);
    }

    private UUID cashPaid(Tenant t, UUID unit, long cents) throws Exception {
        UUID id = charge(t, unit, student(t), LocalDate.parse("2026-12-13"), cents, "OPEN");
        ok(send(HttpMethod.POST, "/charges/" + id + "/payments", "{\"method\":\"CASH\"}", account(t, Role.COORDINATOR)), 201);
        return id;
    }

    @Test
    @DisplayName("Estorno total e parcial: sem a chave 403, a cobrança segue paga e o painel não oferece; com ela, estorna")
    void refund() throws Exception {
        Tenant t = tenant();
        UUID id = cashPaid(t, t.unitId(), 15000);
        AccountPrincipal blocked = admin(t, new AdminKeys(false, true, true));

        assertThat(send(HttpMethod.POST, "/charges/" + id + "/refund", body("TOTAL", 15000), blocked).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.POST, "/charges/" + id + "/refund", body("PARTIAL", 100), blocked).getStatus()).isEqualTo(403);
        assertThat(status(id)).isEqualTo("PAID");
        assertThat(count("select count(*) from payment_refund where charge_id = ?", id)).isZero();
        assertThat(count("select count(*) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", id)).isEqualTo(1);
        assertThat(audits(t, "payment.refunded")).isZero();
        assertThat(ok(send(HttpMethod.GET, "/charges/" + id, null, blocked), 200).at("/actions/refund").asBoolean()).isFalse();

        AccountPrincipal allowed = admin(t, new AdminKeys(true, false, false));
        assertThat(ok(send(HttpMethod.GET, "/charges/" + id, null, allowed), 200).at("/actions/refund").asBoolean()).isTrue();
        ok(send(HttpMethod.POST, "/charges/" + id + "/refund", body("TOTAL", 15000), allowed), 200);
        assertThat(status(id)).isEqualTo("REFUNDED");
    }

    @Test
    @DisplayName("Fora do alcance continua 404: sem a academia no vínculo e outra organização, sem a chave")
    void reachComesFirst() throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID own = cashPaid(t, t.unitId(), 1000), foreign = cashPaid(other, other.unitId(), 1000);
        AccountPrincipal outsideReach = withoutUnit(t).withKeys(AdminKeys.NONE);
        for (UUID id : new UUID[] {own, foreign}) {
            assertThat(send(HttpMethod.POST, "/charges/" + id + "/refund", body("TOTAL", 1000), outsideReach).getStatus()).isEqualTo(404);
            assertThat(status(id)).isEqualTo("PAID");
        }
        assertThat(send(HttpMethod.POST, "/charges/" + foreign + "/refund", body("TOTAL", 1000), admin(t, AdminKeys.NONE)).getStatus()).isEqualTo(404);
        assertThat(status(foreign)).isEqualTo("PAID");
    }
}
