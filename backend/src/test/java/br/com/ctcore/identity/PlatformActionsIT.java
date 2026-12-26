package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;

/** RF-PNL-04: cortesia, desconto, suspensão, cancelamento e reembolso pelas rotas do painel (CA3 a CA9). */
@Import({AuthBase.Config.class})
class PlatformActionsIT extends PlatformActionsBase {
    private static Map<String, Object> pct(int value, Integer cycles) {
        Map<String, Object> m = new java.util.HashMap<>(Map.of("kind", "PERCENT", "value", value));
        m.put("cyclesTotal", cycles);
        return m;
    }

    @Test
    @DisplayName("CA3: cortesia de 10 dias anda o ciclo e o vencimento, audita com PLATFORM_OWNER; 0 e 366, 400 no campo; sem assinatura, 404")
    void courtesy() throws Exception {
        var owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        admin.update("insert into subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, total_cents, status) "
                + "values (?, date '2026-11-01', date '2026-12-01', date '2026-11-11', 15000, 0, 0, 0, 15000, 'OPEN')", org);
        var r = call(HttpMethod.POST, url(org, "/courtesy"), Map.of("days", 10), owner);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(r).path("until").asText()).isEqualTo("2026-11-11");
        assertThat(admin.queryForObject("select cycle_end::text || courtesy_until::text from subscription where organization_id = ?", String.class, org)).isEqualTo("2026-11-112026-11-11");
        assertThat(admin.queryForObject("select due_date::text from subscription_invoice where organization_id = ? and status = 'OPEN'", String.class, org)).isEqualTo("2026-11-21");
        assertThat(audits(org, "subscription.courtesy_granted")).isEqualTo(1);
        assertThat(auditActor(org, "subscription.courtesy_granted")).isEqualTo("PLATFORM_OWNER");
        for (int days : new int[] {0, 366}) {
            var bad = call(HttpMethod.POST, url(org, "/courtesy"), Map.of("days", days), owner);
            assertThat(bad.getResponse().getStatus()).isEqualTo(400);
            assertThat(body(bad).path("fields").toString()).contains("days");
        }
        assertThat(call(HttpMethod.POST, url(org(), "/courtesy"), Map.of("days", 5), owner).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA4, CA5: desconto: conceder (com e sem prazo, fixo), validar, 409 com ativo; trocar e encerrar só o ativo da ficha")
    void discounts() throws Exception {
        var owner = staff("OWNER");
        UUID org = subscribed("Beta");
        var first = call(HttpMethod.POST, url(org, "/discount"), pct(20, 3), owner);
        assertThat(first.getResponse().getStatus()).isEqualTo(201);
        String id = body(first).path("id").asText();
        assertThat(audits(org, "subscription.discount_granted")).isEqualTo(1);
        assertThat(admin.queryForObject("select source from subscription_discount where id = ?::uuid", String.class, id)).isEqualTo("PANEL");
        assertThat(call(HttpMethod.POST, url(org, "/discount"), pct(10, null), owner).getResponse().getStatus()).isEqualTo(409);
        var detail = call(HttpMethod.GET, url(org, ""), null, owner);
        assertThat(body(detail).path("activeDiscount").path("id").asText()).isEqualTo(id);

        var other = Map.<String, Object>of("discountId", UUID.randomUUID().toString(), "kind", "PERCENT", "value", 10);
        assertThat(call(HttpMethod.PUT, url(org, "/discount"), other, owner).getResponse().getStatus()).isEqualTo(409);
        var swap = new java.util.HashMap<>(pct(10, null));
        swap.put("discountId", id);
        var replaced = call(HttpMethod.PUT, url(org, "/discount"), swap, owner);
        assertThat(replaced.getResponse().getStatus()).isEqualTo(200);
        assertThat(audits(org, "subscription.discount_replaced")).isEqualTo(1);
        assertThat(admin.queryForObject("select ended_at is not null from subscription_discount where id = ?::uuid", Boolean.class, id)).isTrue();
        assertThat(call(HttpMethod.DELETE, url(org, "/discount?discountId=" + id), null, owner).getResponse().getStatus()).isEqualTo(409);
        String second = body(replaced).path("id").asText();
        assertThat(call(HttpMethod.DELETE, url(org, "/discount?discountId=" + second), null, owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(audits(org, "subscription.discount_ended")).isGreaterThanOrEqualTo(2);

        assertThat(call(HttpMethod.POST, url(org, "/discount"), Map.of("kind", "FIXED", "value", 5000), owner).getResponse().getStatus()).isEqualTo(201);
        UUID fresh = subscribed("Gama");
        for (Map<String, Object> bad : java.util.List.of(pct(101, null), pct(0, null), pct(10, 0), Map.<String, Object>of("kind", "OUTRO", "value", 5))) {
            var r = call(HttpMethod.POST, url(fresh, "/discount"), bad, owner);
            assertThat(r.getResponse().getStatus()).as(bad.toString()).isEqualTo(400);
            assertThat(body(r).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        }
    }

    @Test
    @DisplayName("CA6, CA7, CA8: suspender barra a API da gestão e reativar volta; cancelar vale mais; erros 400 e 409")
    void suspendAndCancel() throws Exception {
        var owner = staff("OWNER");
        UUID org = subscribed("Delta");
        UUID coordinator = account("coord-delta@x.test");
        link(coordinator, org, "COORDINATOR", "ACTIVE");
        enableTwoFactor(coordinator, "coord-delta@x.test");
        for (String reason : new String[] {"", "abcd"}) {
            assertThat(call(HttpMethod.POST, url(org, "/suspension"), Map.of("reason", reason), owner).getResponse().getStatus()).isEqualTo(400);
        }
        assertThat(call(HttpMethod.POST, url(org, "/suspension"), Map.of("reason", "inadimplência confirmada"), owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(subscriptionStatus(org)).isEqualTo("SUSPENDED");
        assertThat(audits(org, "subscription.suspended")).isEqualTo(1);
        assertThat(admin.queryForObject("select after_data ->> 'reason' from audit_log where organization_id = ? and action = 'subscription.suspended'", String.class, org))
                .isEqualTo("inadimplência confirmada");
        assertThat(audits(org, "subscription.status_changed")).isEqualTo(1);
        assertThat(admin.queryForObject("select count(*) from notification where organization_id = ? and type = 'SUBSCRIPTION_STATUS_CHANGE'", Integer.class, org)).isEqualTo(1);
        var gestao = call(HttpMethod.GET, "/api/v1/organization", null, sessionOf("coord-delta@x.test"));
        assertThat(gestao.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(gestao).path("code").asText()).isEqualTo("SUBSCRIPTION_SUSPENDED");
        assertThat(call(HttpMethod.POST, url(org, "/suspension"), Map.of("reason", "outra vez aqui"), owner).getResponse().getStatus()).isEqualTo(409);

        assertThat(call(HttpMethod.DELETE, url(org, "/suspension"), null, owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(subscriptionStatus(org)).isEqualTo("ACTIVE");
        assertThat(call(HttpMethod.DELETE, url(org, "/suspension"), null, owner).getResponse().getStatus()).isEqualTo(409);

        assertThat(call(HttpMethod.POST, url(org, "/suspension"), Map.of("reason", "suspensa antes de cancelar"), owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(call(HttpMethod.POST, url(org, "/cancellation"), Map.of("reason", "pedido do titular"), owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(subscriptionStatus(org)).isEqualTo("CANCELED");
        assertThat(admin.queryForObject("select (canceled_at at time zone 'America/Sao_Paulo')::date::text from subscription where organization_id = ?", String.class, org)).isEqualTo("2026-10-17");
        assertThat(call(HttpMethod.POST, url(org, "/cancellation"), Map.of("reason", "pedido do titular"), owner).getResponse().getStatus()).isEqualTo(409);
        assertThat(call(HttpMethod.POST, url(org(), "/suspension"), Map.of("reason", "sem assinatura aqui"), owner).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA9: reembolso até 7 dias vira REFUNDED e Cancelada; fora do prazo, documento repetido e sem pagamento, 409; sem documento, 422")
    void refund() throws Exception {
        var owner = staff("OWNER");
        UUID org = subscribed("Epsilon");
        assertThat(call(HttpMethod.POST, url(org, "/refund"), null, owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(admin.queryForObject("select status from subscription_invoice where organization_id = ?", String.class, org)).isEqualTo("REFUNDED");
        assertThat(subscriptionStatus(org)).isEqualTo("CANCELED");
        assertThat(audits(org, "subscription.refund_registered")).isEqualTo(1);

        UUID late = subscribed("Zeta");
        admin.update("update subscription_invoice set paid_at = '2026-10-09T15:00:00Z' where organization_id = ?", late);
        assertThat(call(HttpMethod.POST, url(late, "/refund"), null, owner).getResponse().getStatus()).isEqualTo(409);

        UUID twin = subscribed("Eta");
        admin.update("update organization set holder_document = (select holder_document from organization where id = ?) where id = ?", org, twin);
        assertThat(call(HttpMethod.POST, url(twin, "/refund"), null, owner).getResponse().getStatus()).isEqualTo(409);

        UUID none = subscribed("Teta");
        admin.update("update organization set holder_document = null where id = ?", none);
        assertThat(call(HttpMethod.POST, url(none, "/refund"), null, owner).getResponse().getStatus()).isEqualTo(422);
    }
}
