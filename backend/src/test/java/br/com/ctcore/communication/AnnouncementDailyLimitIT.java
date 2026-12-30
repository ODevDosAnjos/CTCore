package br.com.ctcore.communication;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-COM-01 (#491, CA7; issue 1268): contagem do dia local da academia (enviados e agendados, sem os cancelados), um limite só. */
class AnnouncementDailyLimitIT extends AnnouncementBase {
    private static String now() {
        return Instant.now().toString();
    }

    private int used(AccountPrincipal who) throws Exception {
        return ok(send(HttpMethod.GET, "/announcements/daily-limit", who), 200).get("used").asInt();
    }

    @Test
    @DisplayName("CA7: conta enviados e agendados de hoje, de qualquer destino; não conta ontem nem cancelado; limite 20")
    void academy() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        announcement(t, coordinator, "UNIT", t.unitId(), null, "GENERAL", "Enviado", null, now());
        UUID scheduled = announcement(t, coordinator, "UNIT", t.unitId(), null, "GENERAL", "Agendado", now(), null);
        announcement(t, coordinator, "UNIT", t.unitId(), null, "GENERAL", "Ontem", null, Instant.now().minusSeconds(3 * 86400).toString());
        announcement(t, coordinator, "ORGANIZATION", null, null, "GENERAL", "Academia", null, now());

        JsonNode body = ok(send(HttpMethod.GET, "/announcements/daily-limit", coordinator), 200);
        assertThat(body.get("used").asInt()).isEqualTo(3);
        assertThat(body.get("limit").asInt()).isEqualTo(20);

        ok(send(HttpMethod.DELETE, "/announcements/" + scheduled, coordinator), 204);
        assertThat(used(coordinator)).isEqualTo(2);
    }

    @Test
    @DisplayName("Issue 1268: o Administrador vê a mesma contagem da academia; sem unidade no vínculo é 403")
    void administrator() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        announcement(t, coordinator, "ORGANIZATION", null, null, "GENERAL", "Academia", null, now());
        assertThat(used(accountIn(t, Role.ADMINISTRATOR, t.unitId()))).isEqualTo(1);
        assertThat(send(HttpMethod.GET, "/announcements/daily-limit", accountIn(t, Role.ADMINISTRATOR)).getStatus()).isEqualTo(403);
    }
}
