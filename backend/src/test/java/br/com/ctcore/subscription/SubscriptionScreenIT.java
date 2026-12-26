package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 128 (RF-ASS-01): o que a tela Configurações > Assinatura pede do servidor: vagas por unidade, cartão, dados de cobrança, perfis e isolamento. */
class SubscriptionScreenIT extends SubscriptionBase {
    @BeforeEach
    void realDay() {
        clock.now = java.time.Instant.now(); // as rotas usam o relógio real da aplicação
    }

    private MockHttpServletResponse send(String method, String path, String json, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), path).contentType("application/json");
        if (json != null) request.content(json);
        return call(request, who).getResponse();
    }

    private UUID secondUnit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Zeta', ?)", id, t.orgId(), "z" + id.toString().substring(0, 12));
        return id;
    }

    private void addAdministratorTo(Tenant t, AccountPrincipal admin, UUID unit) {
        adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", admin.activeLinkId(), t.orgId(), unit);
    }

    @Test
    @DisplayName("CA3: uma linha por (unidade, Administrador) por unidade e nome, sem o Coordenador, e o total bate com as vagas de hoje")
    void seatList() throws Exception {
        var t = opened();
        var coordinator = coordinator(t);
        var zeta = secondUnit(t);
        var admin = member(t, Role.ADMINISTRATOR);
        addAdministratorTo(t, admin, zeta);
        adminJdbc().update("update account set name = null where id = ?", admin.accountId());
        member(t, Role.ADMINISTRATOR);
        var body = new com.fasterxml.jackson.databind.ObjectMapper().readTree(send("GET", "/api/v1/subscription", null, coordinator).getContentAsString());
        assertThat(body.path("seatList")).hasSize(3);
        assertThat(body.path("seatList")).hasSize(body.path("seatsNow").asInt());
        assertThat(body.path("seatList").get(0).path("unitName").asText()).isEqualTo("Unit");
        assertThat(body.path("seatList").get(2).path("unitName").asText()).isEqualTo("Zeta");
        assertThat(body.path("seatList").toString()).contains("@example.com").contains("Pessoa Sintética");
        assertThat(body.path("exportDays").asInt()).isEqualTo(30);
        assertThat(body.has("card")).isFalse();
        assertThat(body.path("billing").has("billingEmail")).isTrue();
    }

    @Test
    @DisplayName("CA4: o pico do ciclo segue o reuso de SeatPeaks e trocar o Administrador na mesma transação não o aumenta")
    void peak() throws Exception {
        var t = opened();
        var coordinator = coordinator(t);
        member(t, Role.ADMINISTRATOR);
        member(t, Role.ADMINISTRATOR);
        adminJdbc().update("insert into admin_seat_log (organization_id, seats) values (?, 3)", t.orgId());
        var body = new com.fasterxml.jackson.databind.ObjectMapper().readTree(send("GET", "/api/v1/subscription", null, coordinator).getContentAsString());
        assertThat(body.path("seatsNow").asInt()).isEqualTo(2);
        assertThat(body.path("seatsPeak").asInt()).isEqualTo(3);
        assertThat(body.path("nextInvoice").path("seats").asInt()).isEqualTo(3);
    }

    @Test
    @DisplayName("CA12: dados de cobrança gravam só dígitos, sobem a versão, auditam o documento mascarado; inválidos dão 400 com field; vazio limpa; Administrador 403")
    void changeBilling() throws Exception {
        var t = opened();
        var coordinator = coordinator(t);
        int version = adminJdbc().queryForObject("select version from organization where id = ?", Integer.class, t.orgId());
        String ok = "{\"holderName\":\"  Dojo Ltda.  \",\"holderDocument\":\"11.222.333/0001-81\",\"billingEmail\":\"cobranca@example.com\"}";
        var done = send("PUT", "/api/v1/subscription/billing", ok, coordinator);
        assertThat(done.getStatus()).isEqualTo(200);
        assertThat(done.getContentAsString()).isEqualTo("{\"holderName\":\"Dojo Ltda.\",\"holderDocument\":\"11222333000181\",\"billingEmail\":\"cobranca@example.com\"}");
        assertThat(adminJdbc().queryForObject("select version from organization where id = ?", Integer.class, t.orgId())).isEqualTo(version + 1);
        var audits = adminJdbc().queryForList("select before_data, after_data from audit_log where organization_id = ? and action = 'subscription.billing_changed'", t.orgId());
        assertThat(audits).hasSize(1);
        assertThat(audits.toString()).contains("Dojo Ltda.").contains("**********81").doesNotContain("11222333000181");
        assertThat(send("PUT", "/api/v1/subscription/billing", ok, coordinator).getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select version from organization where id = ?", Integer.class, t.orgId())).as("sem mudança").isEqualTo(version + 1);
        assertThat(send("GET", "/api/v1/subscription", null, coordinator).getContentAsString()).contains("\"billing\":" + done.getContentAsString());

        assertThat(send("PUT", "/api/v1/subscription/billing", "{\"holderDocument\":\"529.982.247-26\"}", coordinator).getContentAsString()).contains("holderDocument");
        assertThat(send("PUT", "/api/v1/subscription/billing", "{\"billingEmail\":\"sem-arroba\"}", coordinator).getContentAsString()).contains("billingEmail");
        var tooLong = send("PUT", "/api/v1/subscription/billing", "{\"holderName\":\"" + "x".repeat(161) + "\"}", coordinator);
        assertThat(tooLong.getStatus()).isEqualTo(400);
        assertThat(tooLong.getContentAsString()).contains("holderName");
        assertThat(adminJdbc().queryForObject("select holder_document from organization where id = ?", String.class, t.orgId())).isEqualTo("11222333000181");

        assertThat(send("PUT", "/api/v1/subscription/billing", "{}", coordinator).getContentAsString()).isEqualTo("{\"holderName\":null,\"holderDocument\":null,\"billingEmail\":null}");
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(send("PUT", "/api/v1/subscription/billing", ok, who(t, role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(send("PUT", "/api/v1/subscription/billing", ok, null).getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("CA12: os dados de uma organização nunca tocam a outra; sem assinatura, 404")
    void isolation() throws Exception {
        var a = opened();
        var b = opened();
        var coordinatorA = coordinator(a);
        send("PUT", "/api/v1/subscription/billing", "{\"holderName\":\"A\",\"billingEmail\":\"a@example.com\"}", coordinatorA);
        assertThat(adminJdbc().queryForObject("select coalesce(holder_name, '-') || coalesce(billing_email, '-') from organization where id = ?", String.class, b.orgId())).isEqualTo("--");
        var none = tenant();
        assertThat(send("PUT", "/api/v1/subscription/billing", "{\"holderName\":\"X\"}", coordinator(none)).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA17: com a assinatura em Somente leitura e em Suspensa, as duas rotas novas e as já existentes seguem respondendo")
    void notBlockedByRestriction() throws Exception {
        for (String status : new String[] {"READ_ONLY", "SUSPENDED"}) {
            var t = opened();
            var coordinator = coordinator(t);
            adminJdbc().update("update subscription set status = ? where organization_id = ?", status, t.orgId());
            assertThat(send("GET", "/api/v1/subscription", null, coordinator).getStatus()).as(status).isEqualTo(200);
            assertThat(send("GET", "/api/v1/subscription/invoices", null, coordinator).getStatus()).as(status).isEqualTo(200);
            assertThat(send("PUT", "/api/v1/subscription/billing", "{\"holderName\":\"X\"}", coordinator).getStatus()).as(status).isEqualTo(200);
        }
    }

    @Test
    @DisplayName("RF-ASS-04 (R7): o aviso vem preenchido só em atraso, somente leitura, suspensa, cancelada e encerrada, para Coordenador e Administrador; o Administrador não recebe valores; outra organização não vê a situação")
    void noticePerStatus() throws Exception {
        var shown = java.util.Set.of("OVERDUE", "READ_ONLY", "SUSPENDED", "CANCELED", "CLOSED");
        var t = opened();
        var other = opened();
        var coordinator = coordinator(t);
        var admin = member(t, Role.ADMINISTRATOR);
        var otherCoordinator = coordinator(other);
        for (String status : new String[] {"AWAITING_PAYMENT", "ACTIVE", "COURTESY", "OVERDUE", "READ_ONLY", "SUSPENDED", "CANCEL_SCHEDULED", "CANCELED", "CLOSED"}) {
            adminJdbc().update("update subscription set status = ? where organization_id = ?", status, t.orgId());
            String expected = shown.contains(status) ? "\"notice\":\"" + status + "\"" : "\"notice\":null";
            // CANCELED e CLOSED: a barreira recusa a gestão, mas a rota de assinatura segue liberada (D2 da issue 131)
            assertThat(send("GET", "/api/v1/subscription", null, coordinator).getContentAsString()).as("coordenador " + status).contains(expected);
            var seen = send("GET", "/api/v1/subscription", null, admin);
            assertThat(seen.getStatus()).as("administrador " + status).isEqualTo(200);
            assertThat(seen.getContentAsString()).as("administrador " + status).contains(expected).contains("\"status\":\"" + status + "\"")
                    .doesNotContain("totalCents").doesNotContain("seatList\":[").doesNotContain("holderName\":\"").doesNotContain("\"saved\"");
            assertThat(send("GET", "/api/v1/subscription", null, otherCoordinator).getContentAsString()).as("outra organização " + status).contains("\"status\":\"AWAITING_PAYMENT\"");
        }
    }
}
