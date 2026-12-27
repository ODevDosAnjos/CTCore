package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PAG-19 (issue 922): lista e resolução dos casos, com o isolamento entre organizações, unidades e perfis (CA6 e CA8). */
class PaymentCasesRouteIT extends PaymentOnlineBase {
    private static final String URL = "/api/v1/billing/payment-cases";

    @Autowired ObjectMapper json;

    /** Caso aberto na unidade de {@code t}: duplicidade (paga no balcão antes da aprovação) ou sem baixa (cancelada). */
    private UUID openCase(Tenant t, boolean duplicate) {
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        adminJdbc().update("update charge set status = ? where id = ?", duplicate ? "PAID" : "CANCELED", c);
        sim().approve(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        return adminJdbc().queryForObject("select id from payment_duplicate where attempt_id = ?", UUID.class, a.id());
    }

    private JsonNode list(AccountPrincipal who, String query) throws Exception {
        MockHttpServletResponse r = call(MockMvcRequestBuilders.get(URL + query), who).getResponse();
        assertThat(r.getStatus()).isEqualTo(200);
        return json.readTree(r.getContentAsString()).get("items");
    }

    private int resolve(AccountPrincipal who, UUID id, String resolution) throws Exception {
        return call(MockMvcRequestBuilders.post(URL + "/" + id + "/resolve").contentType("application/json")
                .content("{\"resolution\":\"" + resolution + "\"}"), who).getResponse().getStatus();
    }

    @Test
    @DisplayName("CA6: a gestão resolve: sai da lista, com auditoria de quem e como; valor fora da lista é 422 e caso fechado é 409")
    void resolves() throws Exception {
        var t = connected();
        AccountPrincipal admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        UUID duplicate = openCase(t, true);
        UUID unmatched = openCase(t, false);

        JsonNode items = list(admin, "");
        assertThat(items).hasSize(2);
        var first = items.get(0).get("id").asText().equals(duplicate.toString()) ? items.get(0) : items.get(1);
        assertThat(first.get("kind").asText()).isEqualTo("DUPLICATE");
        assertThat(first.get("student").get("name").asText()).isEqualTo("Maria Souza");
        assertThat(first.get("reference").asText()).isEqualTo("Kimono");
        assertThat(first.get("amountCents").asLong()).isEqualTo(10000);
        assertThat(first.get("canResolve").asBoolean()).isTrue();
        assertThat(items.toString()).doesNotContain("cpf", "email", "phone");

        assertThat(resolve(admin, duplicate, "OTHER")).isEqualTo(422);
        assertThat(resolve(admin, duplicate, "SETTLED")).isEqualTo(422);
        assertThat(resolve(admin, duplicate, "CREDITED")).isEqualTo(204);
        assertThat(resolve(admin, duplicate, "REFUNDED")).isEqualTo(409);
        assertThat(resolve(admin, unmatched, "SETTLED")).isEqualTo(204);
        assertThat(list(admin, "")).isEmpty();
        assertThat(count("select count(*) from payment_duplicate where status = 'CREDITED' and resolved_by_account_id = ? and resolved_at is not null", admin.accountId()))
                .isEqualTo(1);
        assertThat(count("select count(*) from audit_log where action = 'payment_case.resolved' and entity_id = ? and actor_type = 'ACCOUNT' "
                + "and after_data->>'status' = 'CREDITED'", duplicate.toString())).isEqualTo(1);
    }

    @Test
    @DisplayName("#1173 CA3: devolvido em parte no provedor, o caso segue na lista com o que falta; devolvido o resto, sai, e fechar à mão é 409")
    void partlyRefunded() throws Exception {
        var t = connected();
        AccountPrincipal admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = start(t, "PIX", c);
        payAtCounter(c);
        sim().approve(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        UUID id = UUID.fromString(list(admin, "").get(0).get("id").asText());

        sim().refund(a.providerId(), 3000, UUID.randomUUID().toString());
        confirmations.apply(t.orgId(), a.id());
        assertThat(list(admin, "")).singleElement().satisfies(i -> assertThat(i.get("amountCents").asLong()).isEqualTo(7000));

        sim().refund(a.providerId(), 7000, UUID.randomUUID().toString());
        confirmations.apply(t.orgId(), a.id());
        assertThat(list(admin, "")).isEmpty();
        assertThat(resolve(admin, id, "REFUNDED")).isEqualTo(409);
    }

    @Test
    @DisplayName("CA8: professor, aluno e responsável: 403; outra organização ou unidade fora do alcance: 404 e nada na lista")
    void isolation() throws Exception {
        var a = connected();
        var b = connected();
        UUID id = openCase(a, false);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            AccountPrincipal who = who(a, role);
            assertThat(call(MockMvcRequestBuilders.get(URL), who).getResponse().getStatus()).as(role.name()).isEqualTo(403);
            assertThat(resolve(who, id, "REFUNDED")).as(role.name()).isEqualTo(403);
        }
        AccountPrincipal foreign = who(b, Role.COORDINATOR);
        assertThat(list(foreign, "")).isEmpty();
        assertThat(list(foreign, "?unitId=" + a.unitId())).isEmpty();
        assertThat(resolve(foreign, id, "REFUNDED")).isEqualTo(404);

        var me = who(a, Role.ADMINISTRATOR);
        AccountPrincipal elsewhere = new AccountPrincipal(me.accountId(), me.sessionId(), me.activeLinkId(), a.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        assertThat(list(elsewhere, "")).isEmpty();
        assertThat(list(elsewhere, "?unitId=" + a.unitId())).isEmpty();
        assertThat(resolve(elsewhere, id, "REFUNDED")).isEqualTo(404);

        assertThat(list(who(a, Role.COORDINATOR), "?unitId=" + a.unitId())).hasSize(1);
        assertThat(adminJdbc().queryForObject("select status from payment_duplicate where id = ?", String.class, id)).isEqualTo("OPEN");
    }
}
