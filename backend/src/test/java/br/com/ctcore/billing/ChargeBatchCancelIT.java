package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** Issue 799 (CA10, CA11): cancelar em lote, tudo ou nada, permissão, unidade e isolamento entre organizações. */
class ChargeBatchCancelIT extends ChargeActionsBase {
    private static String body(UUID... ids) {
        return "{\"chargeIds\":" + ids(ids) + ",\"reason\":\"DUPLICATE\"}";
    }

    @Test
    @DisplayName("CA10: cancela as abertas com o mesmo motivo, audita uma a uma e conta à parte a já cancelada")
    void cancels() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t);
        UUID a = open(t, s, 1000), b = open(t, s, 2000), done = charge(t, t.unitId(), s, today(), 500, "CANCELED");
        var r = ok(send(HttpMethod.POST, "/charges/cancel", body(a, b, done), admin), 200);
        assertThat(r.get("canceled").asInt()).isEqualTo(2);
        assertThat(r.get("alreadyCanceled").asInt()).isEqualTo(1);
        assertThat(status(a) + status(b)).isEqualTo("CANCELEDCANCELED");
        assertThat(audits(t, "charge.canceled")).isEqualTo(2);
        assertThat(ok(send(HttpMethod.POST, "/charges/cancel", body(a, b), admin), 200).get("canceled").asInt()).isZero();
        assertThat(audits(t, "charge.canceled")).isEqualTo(2);
    }

    @Test
    @DisplayName("CA11: uma paga na lista dá 409 em chargeIds[n] e nada muda; lista vazia ou repetida e sem motivo dão 400")
    void allOrNothing() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = student(t);
        UUID a = open(t, s, 1000), paid = charge(t, t.unitId(), s, today(), 500, "PAID");
        var r = ok(send(HttpMethod.POST, "/charges/cancel", body(a, paid), admin), 409);
        assertThat(r.get("fields").get(0).get("field").asText()).isEqualTo("chargeIds[1]");
        assertThat(status(a)).isEqualTo("OPEN");
        assertThat(audits(t, "charge.canceled")).isZero();
        ok(send(HttpMethod.POST, "/charges/cancel", "{\"chargeIds\":[],\"reason\":\"DUPLICATE\"}", admin), 400);
        ok(send(HttpMethod.POST, "/charges/cancel", body(a, a), admin), 400);
        ok(send(HttpMethod.POST, "/charges/cancel", "{\"chargeIds\":" + ids(a) + "}", admin), 400);
        assertThat(status(a)).isEqualTo("OPEN");
    }

    @Test
    @DisplayName("CA11: Professor 403; unidade fora do alcance e outra organização 404, sem cancelar nada")
    void permissions() throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID unit = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, 'Outra', ?, true)", unit, t.orgId(), "u" + unit.toString().substring(0, 12));
        UUID s = student(t);
        UUID mine = open(t, s, 1000), outside = charge(t, unit, s, today(), 1000, "OPEN"), theirs = open(other, student(other), 1000);
        var admin = account(t, Role.ADMINISTRATOR);
        ok(send(HttpMethod.POST, "/charges/cancel", body(mine), account(t, Role.TEACHER)), 403);
        ok(send(HttpMethod.POST, "/charges/cancel", body(mine, outside), admin), 404);
        ok(send(HttpMethod.POST, "/charges/cancel", body(mine, theirs), admin), 404);
        assertThat(status(mine) + status(outside) + status(theirs)).isEqualTo("OPENOPENOPEN");
    }
}
