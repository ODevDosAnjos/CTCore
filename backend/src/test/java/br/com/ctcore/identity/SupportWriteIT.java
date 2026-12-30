package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import br.com.ctcore.billing.BillingFixtures;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PNL-03: sem liberação o suporte só consulta; com ela, motivo por ação; os atos do Coordenador, nunca. */
@Import({AuthBase.Config.class})
class SupportWriteIT extends SupportBase {
    private static final String ZERO = "00000000-0000-0000-0000-000000000001";
    private static final Map<String, Object> RANGE = Map.of("name", "Juvenil", "minAge", 12, "maxAge", 15);

    private void grant(Cookie coordinator) throws Exception {
        assertThat(call(HttpMethod.POST, ACCESS, null, coordinator).getResponse().getStatus()).isEqualTo(201);
    }

    private long ranges(UUID org) {
        return count("select count(*) from age_range where organization_id = ?", org);
    }

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA5: sem liberação, encerrada ou vencida, toda escrita é 403 e nada muda")
    void noGrantNoWrite() throws Exception {
        UUID org = subscribed("Alfa");
        Cookie session = supporting(org);
        Cookie coordinator = member("COORDINATOR", org);
        long before = ranges(org);
        for (HttpMethod method : List.of(HttpMethod.POST, HttpMethod.PUT, HttpMethod.PATCH, HttpMethod.DELETE)) {
            var refused = write(method, "/api/v1/age-ranges", RANGE, session, REASON);
            assertThat(refused.getResponse().getStatus()).as(method.name()).isEqualTo(403);
            assertThat(code(refused)).isEqualTo("SUPPORT_ACCESS_REQUIRED");
        }
        admin.update("update subscription set status = 'READ_ONLY' where organization_id = ?", org);
        assertThat(code(write(HttpMethod.POST, "/api/v1/age-ranges", RANGE, session, REASON))).isEqualTo("SUPPORT_ACCESS_REQUIRED");
        admin.update("update subscription set status = 'ACTIVE' where organization_id = ?", org);

        grant(coordinator);
        admin.update("update support_grant set ended_at = granted_at, ended_by_account_id = granted_by_account_id");
        assertThat(code(write(HttpMethod.POST, "/api/v1/age-ranges", RANGE, session, REASON))).isEqualTo("SUPPORT_ACCESS_REQUIRED");
        admin.update("update support_grant set ended_at = null, ended_by_account_id = null, granted_at = granted_at - interval '24 hours', expires_at = expires_at - interval '24 hours'");
        assertThat(code(write(HttpMethod.POST, "/api/v1/age-ranges", RANGE, session, REASON))).isEqualTo("SUPPORT_ACCESS_REQUIRED");
        assertThat(ranges(org)).isEqualTo(before);
        assertThat(actions(org)).doesNotContain("support.changed");
    }

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA6 e CA10: com liberação, o motivo é exigido; a alteração sai na auditoria com o ator da plataforma e o motivo")
    void reasonAndAudit() throws Exception {
        UUID org = subscribed("Alfa");
        Cookie session = supporting(org);
        Cookie coordinator = member("COORDINATOR", org);
        grant(coordinator);
        assertThat(body(get("/api/v1/auth/session", session).andReturn()).path("support").path("canWrite").asBoolean()).isTrue();
        long before = ranges(org);
        for (String bad : new String[] {null, "ab", "x".repeat(501)}) {
            var refused = write(HttpMethod.POST, "/api/v1/age-ranges", RANGE, session, bad);
            assertThat(refused.getResponse().getStatus()).isEqualTo(422);
            assertThat(code(refused)).isEqualTo("SUPPORT_REASON_REQUIRED");
        }
        assertThat(ranges(org)).isEqualTo(before);

        var saved = write(HttpMethod.POST, "/api/v1/age-ranges", RANGE, session, REASON);
        assertThat(saved.getResponse().getStatus()).isEqualTo(201);
        assertThat(ranges(org)).isEqualTo(before + 1);
        // Uma escrita que o módulo recusa não entra como alteração.
        assertThat(write(HttpMethod.POST, "/api/v1/age-ranges", RANGE, session, REASON).getResponse().getStatus()).isEqualTo(409);

        var rows = admin.queryForList("select action, actor_type, reason from audit_log where organization_id = ? and action not in "
                + "('support.access_granted', 'support.entered') order by action", org);
        assertThat(rows).extracting(r -> r.get("action")).contains("support.changed").hasSize(2);
        assertThat(rows).extracting(r -> r.get("actor_type")).containsOnly("PLATFORM_SUPPORT");
        assertThat(rows).extracting(r -> r.get("reason")).containsOnly(REASON);
        var list = body(call(HttpMethod.GET, ACCESS, null, coordinator)).path("items");
        assertThat(list.get(0).path("changes").asLong()).isEqualTo(1);
        var seen = body(call(HttpMethod.GET, "/api/v1/audit?area=ACCESS", null, coordinator)).path("items").toString();
        assertThat(seen).contains("support.changed", "support.entered", "support.access_granted", "PLATFORM_SUPPORT");
    }

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA9: mesmo com liberação e motivo, os atos do Coordenador e as exportações são recusados")
    void forbidden() throws Exception {
        UUID org = subscribed("Alfa");
        Cookie session = supporting(org);
        Cookie coordinator = member("COORDINATOR", org);
        grant(coordinator);
        for (String path : List.of("/api/v1/support-access", "/api/v1/support-access/" + ZERO + "/end", "/api/v1/subscription/cancel",
                "/api/v1/organization/platform-terms", "/api/v1/organization/coordination-transfer", "/api/v1/users/coordinator-appointment",
                "/api/v1/units/" + ZERO + "/deactivation", "/api/v1/students/" + ZERO + "/anonymization", "/api/v1/notifications/read-all")) {
            var refused = write(HttpMethod.POST, path, Map.of(), session, REASON);
            assertThat(refused.getResponse().getStatus()).as(path).isEqualTo(403);
            assertThat(code(refused)).as(path).isEqualTo("SUPPORT_ACTION_FORBIDDEN");
        }
        // Uma letra codificada no caminho não contorna a lista (a rota decodificada é a mesma).
        var encoded = mvc.perform(MockMvcRequestBuilders.post(java.net.URI.create("/api/v1/subscriptio%6E/cancel"))
                .secure(true).with(csrf()).cookie(session)).andReturn();
        assertThat(code(encoded)).isEqualTo("SUPPORT_ACTION_FORBIDDEN");
        assertThat(code(write(HttpMethod.DELETE, "/api/v1/payment-accounts/" + ZERO + "/connection", null, session, REASON)))
                .isEqualTo("SUPPORT_ACTION_FORBIDDEN");
        for (String path : List.of("/api/v1/audit/export", "/api/v1/students/" + ZERO + "/data-export")) {
            assertThat(code(call(HttpMethod.GET, path, null, session))).as(path).isEqualTo("SUPPORT_ACTION_FORBIDDEN");
        }
        assertThat(body(get("/api/v1/permissions", session).andReturn()).toString()).contains("\"EXPORT_LISTS\":\"NONE\"");
        assertThat(count("select count(*) from support_grant where ended_at is null")).isEqualTo(1);
        assertThat(count("select count(*) from account_link")).isEqualTo(1); // só o do Coordenador
        assertThat(actions(org)).doesNotContain("support.changed", "support.viewed");
    }

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA5: com assinatura em somente leitura, o suporte com liberação continua sujeito a ela")
    void subscriptionStillApplies() throws Exception {
        UUID org = subscribed("Alfa");
        Cookie session = supporting(org);
        grant(member("COORDINATOR", org));
        admin.update("update subscription set status = 'READ_ONLY' where organization_id = ?", org);
        assertThat(code(write(HttpMethod.POST, "/api/v1/age-ranges", RANGE, session, REASON))).isEqualTo("SUBSCRIPTION_READ_ONLY");
        assertThat(actions(org)).doesNotContain("support.changed");
    }

    @Test
    @DisplayName("RN-ASS-28: em somente leitura o suporte registra pagamento com liberação e motivo; sem liberação, não")
    void paymentInReadOnly() throws Exception {
        UUID org = subscribed("Alfa");
        UUID unit = unit(org);
        admin.update("insert into unit_settings (organization_id, unit_id) values (?, ?)", org, unit);
        UUID charge = BillingFixtures.oneOff(admin, org, unit, BillingFixtures.student(admin, org, unit, "Maria Souza"), 5000, "OPEN");
        Cookie session = supporting(org);
        Cookie coordinator = member("COORDINATOR", org);
        String path = "/api/v1/charges/" + charge + "/payments";
        admin.update("update subscription set status = 'READ_ONLY' where organization_id = ?", org);
        assertThat(code(write(HttpMethod.POST, path, Map.of("method", "CASH"), session, REASON))).isEqualTo("SUPPORT_ACCESS_REQUIRED");
        assertThat(count("select count(*) from payment")).isZero();

        // A liberação é dada com a assinatura em dia: criar a liberação continua recusado em somente leitura.
        admin.update("update subscription set status = 'ACTIVE' where organization_id = ?", org);
        grant(coordinator);
        admin.update("update subscription set status = 'READ_ONLY' where organization_id = ?", org);
        assertThat(write(HttpMethod.POST, path, Map.of("method", "CASH"), session, REASON).getResponse().getStatus()).isEqualTo(201);
        assertThat(count("select count(*) from payment where charge_id = ?", charge)).isEqualTo(1);
        assertThat(actions(org)).contains("payment.registered", "support.changed");
    }
}
