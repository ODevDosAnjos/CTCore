package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PAG-01 (CA1 a CA5): conectar, reconectar e desconectar pelas rotas, com perfis, isolamento e sem a referência da conta em lugar nenhum. */
class PaymentConnectionRouteIT extends PaymentConnectionBase {
    private String text(MockHttpServletResponse r) throws Exception {
        return r.getContentAsString();
    }

    @Test
    @DisplayName("CA1: o Administrador da unidade conecta; a resposta e a leitura trazem a situação, quem e quando, sem a referência; auditoria sem a referência")
    void connects() throws Exception {
        var t = tenant();
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        var response = send(connect(t.unitId()), admin.principal());
        assertThat(response.getStatus()).as(text(response)).isEqualTo(200);
        var body = text(response);
        assertThat(body).contains("\"paymentAccount\":\"CONNECTED\"").contains("\"paymentAccountBy\":\"Ana Admin\"").contains("\"paymentAccountAt\":\"");
        String reference = (String) stored(t.unitId()).get("ref");
        assertThat(reference).isNotBlank();
        var read = send(MockMvcRequestBuilders.get("/api/v1/units/" + t.unitId()), admin.principal());
        assertThat(text(read)).contains("\"paymentAccount\":\"CONNECTED\"").contains("\"paymentAccountBy\":\"Ana Admin\"").doesNotContain(reference);
        assertThat(body).doesNotContain(reference);
        assertThat(audits(t, "unit.payment_connected")).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select before_data::text || after_data::text || coalesce(reason, '') from audit_log where organization_id = ?", String.class, t.orgId()).toString())
                .doesNotContain(reference);
    }

    @Test
    @DisplayName("CA2: reconectar uma unidade desconectada ou com token expirado volta a Conectada, com data nova e sem o motivo da perda")
    void reconnects() throws Exception {
        var t = tenant();
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        for (String reason : new String[] {"DISCONNECTED", "TOKEN_EXPIRED"}) {
            adminJdbc().update("update unit_settings set payment_account_reference = null, payment_lost_reason = ?, payment_status_at = now() - interval '2 days' where unit_id = ?", reason, t.unitId());
            assertThat(text(send(MockMvcRequestBuilders.get("/api/v1/units/" + t.unitId()), admin.principal()))).contains("\"paymentAccount\":\"" + reason + "\"");
            assertThat(send(connect(t.unitId()), admin.principal()).getStatus()).isEqualTo(200);
            assertThat(stored(t.unitId())).containsEntry("reason", null);
            assertThat(stored(t.unitId()).get("ref")).isNotNull();
            assertThat(count("select count(*) from unit_settings where unit_id = ? and payment_status_at = ?", t.unitId(), java.sql.Timestamp.from(NOW))).as("data nova, do relógio fixo").isEqualTo(1);
        }
        assertThat(send(connect(t.unitId()), admin.principal()).getStatus()).as("reconectar conectada").isEqualTo(200);
        assertThat(audits(t, "unit.payment_connected")).isEqualTo(3);
    }

    @Test
    @DisplayName("CA3: com o simulador desligado responde 503 PAYMENT_UNAVAILABLE e nada muda")
    void unavailable() throws Exception {
        var t = tenant();
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        doReturn(false).when(gateway).isEnabled();
        var response = send(connect(t.unitId()), admin.principal());
        assertThat(response.getStatus()).isEqualTo(503);
        assertThat(text(response)).contains("PAYMENT_UNAVAILABLE");
        assertThat(stored(t.unitId())).containsEntry("ref", null).containsEntry("reason", null);
        assertThat(audits(t, "unit.payment_connected")).isZero();
    }

    @Test
    @DisplayName("CA4: desconecta com o token (204), apaga a referência, audita sem ela; sem o token 403 e nada muda; já desconectada 409")
    void disconnects() throws Exception {
        var t = connected();
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        assertThat(send(disconnect(t.unitId(), null), admin.principal()).getStatus()).isEqualTo(403);
        assertThat(stored(t.unitId()).get("ref")).isEqualTo("acct-test");
        assertThat(send(disconnect(t.unitId(), "token-errado"), admin.principal()).getStatus()).isEqualTo(403);
        assertThat(send(disconnect(t.unitId(), admin.reauth), admin.principal()).getStatus()).isEqualTo(204);
        assertThat(stored(t.unitId())).containsEntry("ref", null).containsEntry("reason", "DISCONNECTED");
        assertThat(stored(t.unitId()).get("at")).isNotNull();
        assertThat(audits(t, "unit.payment_disconnected")).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select before_data::text || after_data::text from audit_log where organization_id = ?", String.class, t.orgId()).toString())
                .doesNotContain("acct-test", admin.reauth);
        admin.token("outro-token");
        assertThat(send(disconnect(t.unitId(), "outro-token"), admin.principal()).getStatus()).as("já desconectada").isEqualTo(409);
        assertThat(count("select count(*) from reauth_token where account_id = ? and used_at is null", admin.account)).as("token não gasto").isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: Professor e Administrador de outra unidade recebem 403; Coordenador de outra organização 404; id inexistente 404; a unidade não muda")
    void profilesAndIsolation() throws Exception {
        var t = connected();
        var other = tenant();
        UUID second = adminJdbc().queryForObject("select gen_random_uuid()", UUID.class);
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Segunda', ?)", second, t.orgId(), "segunda-" + second);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), second);
        var teacher = new Member(t, Role.TEACHER, "Professor", t.unitId());
        var adminOfSecond = new Member(t, Role.ADMINISTRATOR, "Outro Admin", second);
        var foreignCoordinator = new Member(other, Role.COORDINATOR, "Coord Fora", other.unitId());
        var student = new Member(t, Role.STUDENT, "Aluno");
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        for (var who : new Member[] {teacher, adminOfSecond, student}) {
            assertThat(send(connect(t.unitId()), who.principal()).getStatus()).as(who.role + " connect").isEqualTo(403);
            assertThat(send(disconnect(t.unitId(), who.reauth), who.principal()).getStatus()).as(who.role + " disconnect").isEqualTo(403);
        }
        for (UUID unit : new UUID[] {t.unitId(), UUID.randomUUID()}) {
            assertThat(send(connect(unit), foreignCoordinator.principal()).getStatus()).isEqualTo(404);
            assertThat(send(disconnect(unit, foreignCoordinator.reauth), foreignCoordinator.principal()).getStatus()).isEqualTo(404);
        }
        assertThat(send(connect(UUID.randomUUID()), coordinator.principal()).getStatus()).isEqualTo(404);
        assertThat(send(connect(t.unitId()), null).getStatus()).isEqualTo(401);
        assertThat(stored(t.unitId())).containsEntry("ref", "acct-test").containsEntry("reason", null);
        assertThat(stored(other.unitId())).containsEntry("ref", null);
        assertThat(audits(t, "unit.payment_disconnected") + audits(t, "unit.payment_connected") + audits(other, "unit.payment_connected")).isZero();
        assertThat(send(connect(second), coordinator.principal()).getStatus()).as("Coordenador conecta qualquer unidade da organização").isEqualTo(200);
    }
}
