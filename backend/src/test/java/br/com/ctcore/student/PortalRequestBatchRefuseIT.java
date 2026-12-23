package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Issue 799 (CA9): recusar em lote, tudo ou nada, permissão e isolamento. */
class PortalRequestBatchRefuseIT extends PortalRequestBase {
    private static String body(String... ids) {
        return "{\"requestIds\":[\"" + String.join("\",\"", ids) + "\"],\"reason\":\"NO_VACANCY\"}";
    }

    private String open(Tenant t, int kind) throws Exception {
        String email = "lote-" + UUID.randomUUID() + "@portal.example";
        UUID acc = account(email);
        UUID s = student(t, "Aluno Lote", "1990-01-01", acc);
        Setup m = setup(t, s, kind);
        accepted(t, s, acc);
        return body(request(portal(t, acc, Role.STUDENT), s, classChange(m))).get("id").asText();
    }

    @Test
    @DisplayName("CA9: recusa todos com motivo e data, audita e envia um e-mail por pedido; um já decidido dá 409 em requestIds[n] e nenhum muda")
    void refuses() throws Exception {
        Tenant t = tenant();
        var coordinator = manager(t, Role.ADMINISTRATOR, t.unitId());
        String a = open(t, 0), b = open(t, 1), c = open(t, 2);

        var first = manage("POST", "/refuse", coordinator, body(a));
        assertThat(first.getStatus()).as(first.getContentAsString()).isEqualTo(200);
        var conflict = manage("POST", "/refuse", coordinator, body(b, a));
        assertThat(conflict.getStatus()).isEqualTo(409);
        assertThat(body(conflict).get("fields").get(0).get("field").asText()).isEqualTo("requestIds[1]");
        assertThat(requests("status = 'OPEN'")).isEqualTo(2);

        var ok = manage("POST", "/refuse", coordinator, body(b, c));
        assertThat(ok.getStatus()).isEqualTo(200);
        assertThat(body(ok).get("refused").asInt()).isEqualTo(2);
        assertThat(requests("status = 'REFUSED' and response_code = 'NO_VACANCY' and decided_at is not null")).isEqualTo(3);
        assertThat(auditsOf("portal_request.refused", c)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where to_email like 'lote-%'", Integer.class)).isGreaterThanOrEqualTo(3);
    }

    @Test
    @DisplayName("CA9: sem motivo 400; Professor 403; fora do alcance e outra organização 404; nada muda")
    void permissions() throws Exception {
        Tenant t = tenant(), other = tenant();
        String mine = open(t, 0), theirs = open(other, 0);
        var coordinator = manager(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(manage("POST", "/refuse", coordinator, "{\"requestIds\":[\"" + mine + "\"]}").getStatus()).isEqualTo(400);
        assertThat(manage("POST", "/refuse", manager(t, Role.TEACHER), body(mine)).getStatus()).isEqualTo(403);
        assertThat(manage("POST", "/refuse", manager(t, Role.ADMINISTRATOR, secondUnit(t)), body(mine)).getStatus()).isEqualTo(404);
        assertThat(manage("POST", "/refuse", coordinator, body(mine, theirs)).getStatus()).isEqualTo(404);
        assertThat(requests("status = 'OPEN'")).isEqualTo(2);
    }
}
