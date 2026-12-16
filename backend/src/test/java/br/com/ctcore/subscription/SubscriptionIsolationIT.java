package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ASS-17 e 18 (CA15): perfis nas quatro rotas, isolamento entre organizações e RLS das tabelas da assinatura. */
class SubscriptionIsolationIT extends SubscriptionBase {
    @org.junit.jupiter.api.BeforeEach
    void realDay() {
        clock.now = java.time.Instant.now(); // as rotas usam o relógio real da aplicação
    }

    private org.springframework.mock.web.MockHttpServletResponse send(String method, String path, String json, br.com.ctcore.identity.AccountPrincipal who, String... headers) throws Exception {
        var request = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), path).contentType("application/json");
        if (json != null) request.content(json);
        for (int i = 0; i < headers.length; i += 2) request.header(headers[i], headers[i + 1]);
        return call(request, who).getResponse();
    }

    @Test
    @DisplayName("CA15: o Coordenador lê a assinatura, as faturas e paga; o Administrador lê só a situação e o aviso; os demais perfis e o anônimo são recusados")
    void roles() throws Exception {
        var t = opened();
        var coordinator = coordinator(t);
        var view = send("GET", "/api/v1/subscription", null, coordinator).getContentAsString();
        assertThat(view).contains("\"status\":\"AWAITING_PAYMENT\"").contains("\"nextInvoice\"").contains("\"totalCents\":15000");
        var list = send("GET", "/api/v1/subscription/invoices", null, coordinator);
        assertThat(list.getStatus()).isEqualTo(200);
        assertThat(list.getContentAsString()).contains("\"totalCents\":15000").contains("\"status\":\"OPEN\"");
        UUID invoice = invoice(t, 0);
        String pay = "{\"method\":\"PIX\",\"renewAutomatically\":false}";
        assertThat(send("POST", "/api/v1/subscription/invoices/" + invoice + "/payments", pay, coordinator).getStatus()).as("sem chave").isEqualTo(400);
        var paid = send("POST", "/api/v1/subscription/invoices/" + invoice + "/payments", pay, coordinator, "Idempotency-Key", "http-1");
        assertThat(paid.getStatus()).isEqualTo(200);
        assertThat(paid.getContentAsString()).contains("\"status\":\"PENDING\"").contains("SIMULADOR-PIX-");

        var admin = who(t, Role.ADMINISTRATOR);
        var notice = send("GET", "/api/v1/subscription", null, admin);
        assertThat(notice.getStatus()).isEqualTo(200);
        assertThat(notice.getContentAsString()).contains("\"status\"").doesNotContain("nextInvoice\":{").doesNotContain("totalCents");
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var who = who(t, role);
            assertThat(send("GET", "/api/v1/subscription/invoices", null, who).getStatus()).as(role + " faturas").isEqualTo(403);
            assertThat(send("POST", "/api/v1/subscription/invoices/" + invoice + "/payments", pay, who, "Idempotency-Key", "x").getStatus()).as(role + " paga").isEqualTo(403);
            assertThat(send("POST", "/api/v1/subscription/cancel", "{\"confirmation\":\"CANCELAR\"}", who, "X-Reauth-Token", "x").getStatus()).as(role + " cancela").isEqualTo(403);
        }
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(send("GET", "/api/v1/subscription", null, who(t, role)).getStatus()).as(role + " vê").isEqualTo(403);
        }
        assertThat(send("GET", "/api/v1/subscription", null, null).getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("CA16 (RF-ASS-03): cancelar pela rota devolve as datas; sem token ou com a palavra errada, 4xx e nada muda")
    void cancel() throws Exception {
        var t = opened();
        var coordinator = coordinator(t);
        assertThat(send("POST", "/api/v1/subscription/cancel", "{\"confirmation\":\"CANCELAR\"}", coordinator).getStatus()).isEqualTo(403);
        assertThat(send("POST", "/api/v1/subscription/cancel", "{\"confirmation\":\"x\"}", coordinator, "X-Reauth-Token", reauth(coordinator)).getStatus()).isEqualTo(400);
        assertThat(status(t)).isEqualTo("AWAITING_PAYMENT");
        var done = send("POST", "/api/v1/subscription/cancel", "{\"confirmation\":\"CANCELAR\"}", coordinator, "X-Reauth-Token", reauth(coordinator));
        assertThat(done.getStatus()).isEqualTo(200);
        assertThat(done.getContentAsString()).contains("accessUntil").contains("exportUntil");
        assertThat(status(t)).isEqualTo("CANCEL_SCHEDULED");
    }

    @Test
    @DisplayName("CA15 e CA20: o Coordenador da organização B não vê, não paga e não cancela nada da A; organização sem assinatura recebe 404")
    void betweenOrganizations() throws Exception {
        var a = opened();
        var b = opened();
        var other = tenant();
        var coordinatorB = coordinator(b);
        var coordinatorOther = coordinator(other);
        var invoicesB = send("GET", "/api/v1/subscription/invoices", null, coordinatorB).getContentAsString();
        assertThat(invoicesB).contains(invoice(b, 0).toString()).doesNotContain(invoice(a, 0).toString());
        assertThat(send("POST", "/api/v1/subscription/invoices/" + invoice(a, 0) + "/payments", "{\"method\":\"PIX\"}", coordinatorB, "Idempotency-Key", "z").getStatus()).isEqualTo(404);
        assertThat(column(a, "status")).isEqualTo("AWAITING_PAYMENT");
        assertThat(send("GET", "/api/v1/subscription", null, coordinatorOther).getStatus()).isEqualTo(404);
        assertThat(send("GET", "/api/v1/subscription/invoices", null, coordinatorOther).getContentAsString()).isEqualTo("[]");
    }

    private String column(Tenant t, String column) {
        return adminJdbc().queryForObject("select " + column + " from subscription where organization_id = ?", String.class, t.orgId());
    }

    @Test
    @DisplayName("RN-ASS-18: com o papel operacional, as tabelas da assinatura só mostram a organização do escopo e sem escopo não mostram nada; o registro de vagas e as devoluções não aceitam alteração")
    void rls() {
        var a = opened();
        var b = opened();
        for (String table : new String[] {"subscription", "subscription_invoice", "subscription_discount", "subscription_refund"}) {
            assertThat(jdbc.sql("select count(*) from " + table).query(Integer.class).single()).as(table + " sem escopo").isZero();
        }
        assertThat(Scope.run(tx, a.orgId(), () -> jdbc.sql("select count(*) from subscription").query(Integer.class).single())).isEqualTo(1);
        assertThat(Scope.run(tx, a.orgId(), () -> jdbc.sql("select count(*) from subscription_invoice where organization_id = :b").param("b", b.orgId()).query(Integer.class).single())).isZero();
        adminJdbc().update("insert into admin_seat_log (organization_id, seats) values (?, 1)", a.orgId());
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> Scope.run(tx, a.orgId(), () -> jdbc.sql("update admin_seat_log set seats = 9").update())).isInstanceOf(RuntimeException.class);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> Scope.run(tx, a.orgId(), () -> jdbc.sql("insert into admin_seat_log (organization_id, seats) values (:o, 5)")
                .param("o", a.orgId()).update())).isInstanceOf(RuntimeException.class);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> Scope.run(tx, a.orgId(), () -> jdbc.sql("delete from subscription_refund").update())).isInstanceOf(RuntimeException.class);
        assertThat(count("select count(*) from subscription_price")).isGreaterThanOrEqualTo(1);
    }
}
