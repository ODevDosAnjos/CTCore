package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ASS-14 (CA14, CA22): a API da gestão e do portal conforme a situação gravada da assinatura. */
class SubscriptionGuardIT extends SubscriptionBase {
    private int status(Tenant t, Role role, String method, String path) throws Exception {
        var request = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), path).contentType("application/json").content("{}");
        return call(request, who(t, role)).getResponse().getStatus();
    }

    private String body(Tenant t, Role role, String method, String path) throws Exception {
        var request = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), path).contentType("application/json").content("{}");
        return call(request, who(t, role)).getResponse().getContentAsString();
    }

    @Test
    @DisplayName("CA6 (#1177): a trava da assinatura lê o caminho real, seja qual for o cabeçalho de proxy")
    void proxyHeadersDoNotMoveThePath() throws Exception {
        var t = opened();
        set(t, "SUSPENDED");
        var request = MockMvcRequestBuilders.get("/api/v1/organization").header("X-Forwarded-Proto", "https").header("X-Forwarded-Prefix", "/api/v1/subscription");
        assertThat(call(request, who(t, Role.COORDINATOR)).getResponse().getContentAsString()).contains("SUBSCRIPTION_SUSPENDED");
    }

    @Test
    @DisplayName("RN-ASS-14 (#1196): o prefixo público só libera rota pública; endereço que começa por ele e aponta para outra rota não passa")
    void publicPrefixReachesOnlyPublicRoutes() throws Exception {
        var t = opened();
        var who = coordinator(t);
        set(t, "SUSPENDED");
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/public/signup/options"), who).getResponse().getStatus()).isEqualTo(200);
        for (String path : new String[] {"/api/v1/public/../organization", "/api/v1/public/%2e%2e/organization", "/api/v1/public/..;/organization",
                "/api/v1/public/..%2forganization", "/api/v1/public//../organization", "/api/v1/public/organization"}) {
            var r = call(MockMvcRequestBuilders.get(java.net.URI.create(path)), who).getResponse();
            assertThat(r.getStatus()).as(path).isIn(400, 404);
            assertThat(r.getContentAsString()).as(path).doesNotContain(t.orgId().toString(), "Synthetic");
        }
    }

    private void set(Tenant t, String status) {
        adminJdbc().update("update subscription set status = ? where organization_id = ?", status, t.orgId());
    }

    @Test
    @DisplayName("CA14: Somente leitura barra a escrita da gestão com SUBSCRIPTION_READ_ONLY; a leitura, o portal e a tela da assinatura seguem")
    void readOnly() throws Exception {
        var t = opened();
        coordinator(t);
        set(t, "READ_ONLY");
        assertThat(status(t, Role.ADMINISTRATOR, "PATCH", "/api/v1/organization")).isEqualTo(403);
        assertThat(body(t, Role.ADMINISTRATOR, "PATCH", "/api/v1/organization")).contains("SUBSCRIPTION_READ_ONLY");
        assertThat(body(t, Role.COORDINATOR, "POST", "/api/v1/units")).contains("SUBSCRIPTION_READ_ONLY");
        assertThat(body(t, Role.COORDINATOR, "GET", "/api/v1/organization")).doesNotContain("SUBSCRIPTION_");
        assertThat(status(t, Role.COORDINATOR, "GET", "/api/v1/organization")).isEqualTo(200);
        assertThat(body(t, Role.STUDENT, "POST", "/api/v1/portal/charges/00000000-0000-0000-0000-000000000000/payments")).doesNotContain("SUBSCRIPTION_");
        assertThat(body(t, Role.COORDINATOR, "POST", "/api/v1/subscription/cancel")).doesNotContain("SUBSCRIPTION_");
        assertThat(status(t, Role.COORDINATOR, "GET", "/api/v1/subscription")).isEqualTo(200);
    }

    @Test
    @DisplayName("RF-ASS-05 (CA7, CA8): Somente leitura de uma organização não atinge outra; /auth segue; o Administrador não lê faturas")
    void readOnlyIsolationAndAdminInvoices() throws Exception {
        var t = opened();
        var other = opened();
        set(t, "READ_ONLY");
        assertThat(body(t, Role.ADMINISTRATOR, "DELETE", "/api/v1/units/00000000-0000-0000-0000-000000000000")).contains("SUBSCRIPTION_READ_ONLY");
        assertThat(body(other, Role.COORDINATOR, "PATCH", "/api/v1/organization")).doesNotContain("SUBSCRIPTION_");
        assertThat(body(t, Role.COORDINATOR, "POST", "/api/v1/auth/logout")).doesNotContain("SUBSCRIPTION_");
        assertThat(status(t, Role.ADMINISTRATOR, "GET", "/api/v1/subscription/invoices")).isEqualTo(403);
    }

    @Test
    @DisplayName("CA14: Suspensa, Cancelada e Encerrada barram a gestão e o portal com SUBSCRIPTION_SUSPENDED, menos a assinatura, a sessão e o aviso do provedor")
    void suspended() throws Exception {
        var t = opened();
        for (String s : new String[] {"SUSPENDED", "CANCELED", "CLOSED"}) {
            set(t, s);
            assertThat(body(t, Role.COORDINATOR, "GET", "/api/v1/organization")).as(s).contains("SUBSCRIPTION_SUSPENDED");
            assertThat(body(t, Role.STUDENT, "GET", "/api/v1/portal/me")).as(s).contains("SUBSCRIPTION_SUSPENDED");
            assertThat(status(t, Role.COORDINATOR, "GET", "/api/v1/subscription")).as(s).isEqualTo(200);
            assertThat(body(t, Role.COORDINATOR, "GET", "/api/v1/auth/session")).as(s).doesNotContain("SUBSCRIPTION_");
        }
        assertThat(body(t, null, "POST", "/api/v1/webhooks/payments")).doesNotContain("SUBSCRIPTION_");
    }

    @Test
    @DisplayName("CA22 (D3): organização sem linha de assinatura não sofre restrição; Ativa, Em atraso e Cancelamento agendado também não")
    void unrestricted() throws Exception {
        var none = tenant();
        assertThat(body(none, Role.COORDINATOR, "PATCH", "/api/v1/organization")).doesNotContain("SUBSCRIPTION_");
        var t = opened();
        for (String s : new String[] {"ACTIVE", "OVERDUE", "CANCEL_SCHEDULED", "COURTESY", "AWAITING_PAYMENT"}) {
            set(t, s);
            assertThat(body(t, Role.COORDINATOR, "PATCH", "/api/v1/organization")).as(s).doesNotContain("SUBSCRIPTION_");
        }
    }
}
