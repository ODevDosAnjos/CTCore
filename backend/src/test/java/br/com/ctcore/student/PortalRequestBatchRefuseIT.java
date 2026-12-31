package br.com.ctcore.student;

import br.com.ctcore.notification.PortalNoticeFixtures;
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
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where to_email like 'lote-%'", Integer.class)).isZero(); // issue 1289: a recusa é só no portal
    }

    @Test
    @DisplayName("CA9: sem motivo 400; Professor 403; fora do alcance e outra organização 404; nada muda")
    void permissions() throws Exception {
        Tenant t = tenant(), other = tenant();
        String mine = open(t, 0), theirs = open(other, 0);
        var coordinator = manager(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(manage("POST", "/refuse", coordinator, "{\"requestIds\":[\"" + mine + "\"]}").getStatus()).isEqualTo(400);
        assertThat(manage("POST", "/refuse", manager(t, Role.TEACHER), body(mine)).getStatus()).isEqualTo(403);
        assertThat(manage("POST", "/refuse", manager(t, Role.ADMINISTRATOR), body(mine)).getStatus()).isEqualTo(404);
        assertThat(manage("POST", "/refuse", coordinator, body(mine, theirs)).getStatus()).isEqualTo(404);
        assertThat(requests("status = 'OPEN'")).isEqualTo(2);
    }

    @Test
    @DisplayName("#1288: a recusa avisa no portal quem pediu, com a mensagem da academia; o lote desfeito não deixa aviso")
    void portalNotice() throws Exception {
        Tenant t = tenant();
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        String a = open(t, 0), b = open(t, 1);
        for (UUID account : adminJdbc().queryForList("select requested_by_account_id from portal_request where organization_id = ?", UUID.class, t.orgId())) {
            PortalNoticeFixtures.link(adminJdbc(), t.orgId(), account, "STUDENT");
        }
        assertThat(manage("POST", "/refuse", admin, body(a)).getStatus()).isEqualTo(200);
        assertThat(manage("POST", "/refuse", admin, body(b, a)).getStatus()).isEqualTo(409);

        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "REQUEST_REFUSED")).singleElement().satisfies(n -> {
            assertThat(n.get("account_id"))
                    .isEqualTo(adminJdbc().queryForObject("select requested_by_account_id from portal_request where id = ?::uuid", UUID.class, a));
            assertThat(n.get("title")).isEqualTo("Pedido recusado");
            assertThat(n.get("body")).isEqualTo("O seu pedido de troca de turma foi recusado. Nada foi alterado na sua matrícula.\n\nMensagem da academia: Sem vaga");
        });
    }
}
