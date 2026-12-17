package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RNF-46, R10: quem a lista e o painel da cobrança mostram é a mesma conta do actor_id da auditoria; isolamento do campo novo. */
class WhoDidItAuditIT extends ChargeActionsBase {
    private UUID actor(String action, String entity) {
        return adminJdbc().queryForObject("select actor_id from audit_log where action = ? and entity_id = ?", UUID.class, action, entity);
    }

    @Test
    @DisplayName("CA5, CA10, CA11: createdBy, canceledBy e renegotiatedBy batem com o actor_id da auditoria; cobrança gerada pelo sistema traz createdBy nulo")
    void sameAccountAsAudit() throws Exception {
        Tenant t = tenant();
        var ana = account(t, Role.ADMINISTRATOR);
        var bia = account(t, Role.ADMINISTRATOR);
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Sintético", "1990-01-01");
        BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, 15, 20000);

        JsonNode created = ok(send(HttpMethod.POST, "/students/" + s + "/charges",
                "{\"requestId\":\"" + UUID.randomUUID() + "\",\"unitId\":\"" + t.unitId() + "\",\"description\":\"Kimono\",\"amountCents\":5000,\"dueOn\":\"" + today().plusDays(5) + "\"}", ana), 201);
        String id = created.get("id").asText();
        assertThat(created.get("createdBy").get("id").asText()).isEqualTo(ana.accountId().toString());
        assertThat(actor("charge.created", id)).isEqualTo(ana.accountId());

        JsonNode panel = ok(send(HttpMethod.GET, "/charges/" + id, null, bia), 200);
        assertThat(panel.get("charge").get("createdBy").get("id").asText()).isEqualTo(ana.accountId().toString());
        var listed = ok(send(HttpMethod.GET, "/charges?type=ONE_OFF", null, bia), 200).get("items");
        assertThat(listed).hasSize(1);
        assertThat(listed.get(0).get("createdBy").get("id").asText()).isEqualTo(ana.accountId().toString());

        UUID other = open(t, s, 7000); // inserida sem conta: gerada pelo sistema
        assertThat(ok(send(HttpMethod.GET, "/charges/" + other, null, bia), 200).get("charge").get("createdBy").isNull()).isTrue();

        ok(send(HttpMethod.POST, "/charges/" + id + "/cancel", "{\"reason\":\"OTHER\",\"reasonText\":\"Mudou de cidade\"}", bia), 200);
        JsonNode canceled = ok(send(HttpMethod.GET, "/charges/" + id, null, ana), 200);
        assertThat(canceled.get("canceledBy").get("id").asText()).isEqualTo(bia.accountId().toString());
        assertThat(actor("charge.canceled", id)).isEqualTo(bia.accountId());

        ok(send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(other), null, today().plusDays(10).toString(), 2, "OTHER|Desemprego"), bia), 201);
        JsonNode renegotiated = ok(send(HttpMethod.GET, "/charges/" + other, null, ana), 200);
        assertThat(renegotiated.get("renegotiatedBy").get("id").asText()).isEqualTo(bia.accountId().toString());
        assertThat(renegotiated.get("renegotiatedAt").isNull()).isFalse();
        assertThat(actor("charge.renegotiated", other.toString())).isEqualTo(bia.accountId());
    }

    @Test
    @DisplayName("CA12: outra organização não vê a cobrança nem o nome da conta; perfil sem permissão segue recusado")
    void isolation() throws Exception {
        Tenant a = tenant();
        Tenant b = tenant();
        var adminA = account(a, Role.ADMINISTRATOR);
        UUID id = open(a, student(a), 5000);
        adminJdbc().update("update charge set created_by_account_id = ? where id = ?", adminA.accountId(), id);
        var adminB = account(b, Role.ADMINISTRATOR);
        assertThat(send(HttpMethod.GET, "/charges/" + id, null, adminB).getStatus()).isEqualTo(404);
        assertThat(ok(send(HttpMethod.GET, "/charges", null, adminB), 200).get("items")).isEmpty();
        assertThat(send(HttpMethod.GET, "/charges/" + id, null, who(a, Role.TEACHER)).getStatus()).isEqualTo(403);
    }
}
