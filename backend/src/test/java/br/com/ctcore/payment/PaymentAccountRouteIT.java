package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;

import br.com.ctcore.db.OverdueBlockFixtures;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1006 (RF-PAG-01): as rotas de conta, com perfis, isolamento, validação e sem a referência da conta em lugar nenhum. */
class PaymentAccountRouteIT extends PaymentAccountBase {
    @Test
    @DisplayName("CA1, CA7: conectar põe a conta em uso, com o apelido do servidor; resposta e auditoria sem a referência")
    void connectsAndIsInUse() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());

        var response = send(connect(), coordinator.principal());

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        assertThat(response.getContentAsString()).contains("\"nickname\":\"Mercado Pago\"", "\"status\":\"CONNECTED\"", "\"connectedBy\":\"Coord\"", "\"pendingPayments\":0")
                .doesNotContain("isDefault");
        UUID account = accountOfUnit(t.unitId());
        assertThat(send(list(), coordinator.principal()).getContentAsString()).contains(account.toString()).doesNotContain(reference(account));
        assertThat(audits(t, "payment_account.connected")).isEqualTo(1);
        assertThat(audits(t, "payment_account.default_changed")).isZero();
        assertThat(auditText(t)).contains("Mercado Pago").doesNotContain(reference(account));
        var unit = send(MockMvcRequestBuilders.get("/api/v1/units/" + t.unitId()), coordinator.principal()).getContentAsString();
        assertThat(unit).contains("\"paymentChoice\":\"DEFAULT\"", "\"paymentAccountId\":\"" + account + "\"", "\"paymentAccountName\":\"Mercado Pago\"").doesNotContain(reference(account));
    }

    @Test
    @DisplayName("Issue 1268: trocar de conta põe a nova em uso e só ela aparece; a anterior segue conectada para os pendentes")
    void changesTheAccountInUse() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID first = connectedAccount(coordinator);

        UUID second = connectedAccount(coordinator);

        assertThat(second).isNotEqualTo(first);
        assertThat(accountOfUnit(t.unitId())).isEqualTo(second);
        var listed = send(list(), coordinator.principal()).getContentAsString();
        assertThat(listed).contains(second.toString(), "Mercado Pago 2").doesNotContain(first.toString(), reference(first), reference(second));
        assertThat(reference(first)).isNotNull();
        assertThat(audits(t, "payment_account.connected")).isEqualTo(2);
        assertThat(audits(t, "payment_account.default_changed")).isEqualTo(1);
        assertThat(auditText(t)).contains("Mercado Pago 2").doesNotContain(reference(first), reference(second));
    }

    @Test
    @DisplayName("CA6: provedor desligado responde 503 ao conectar e ao reconectar, sem gravar nada")
    void providerOff() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator);
        assertThat(send(disconnect(account, coordinator.reauth), coordinator.principal()).getStatus()).isEqualTo(204);
        doReturn(false).when(gateway).isEnabled();

        for (var request : java.util.List.of(connect(), reconnect(account))) {
            var off = send(request, coordinator.principal());
            assertThat(off.getStatus()).isEqualTo(503);
            assertThat(off.getContentAsString()).contains("PAYMENT_UNAVAILABLE");
        }
        assertThat(count("select count(*) from payment_account")).isEqualTo(1);
        assertThat(reference(account)).isNull();
    }

    @Test
    @DisplayName("CA6: apelido tomado no meio de outra conexão responde 409 e não troca a conta em uso")
    void concurrentConnection() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        org.mockito.Mockito.doAnswer(call -> {
            adminJdbc().update("insert into payment_account (id, organization_id, nickname, reference, status_at) values (?, ?, 'Mercado Pago', 'acct-race', now())",
                    UUID.randomUUID(), t.orgId());
            return "acct-lost";
        }).when(gateway).connectAccount(org.mockito.ArgumentMatchers.any());

        assertThat(send(connect(), coordinator.principal()).getStatus()).isEqualTo(409);

        assertThat(count("select count(*) from payment_account")).isEqualTo(1);
        assertThat(count("select count(*) from payment_account where is_default")).isZero();
        assertThat(audits(t, "payment_account.connected")).isZero();
    }

    @Test
    @DisplayName("CA7, CA8: desconectar exige o token; conta caída não desconecta de novo (409, token guardado); reconectar volta")
    void disconnectAndReconnect() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator);

        assertThat(send(disconnect(account, null), coordinator.principal()).getStatus()).isEqualTo(403);
        assertThat(send(disconnect(account, "token-errado"), coordinator.principal()).getStatus()).isEqualTo(403);
        assertThat(reference(account)).isNotNull();
        assertThat(send(disconnect(account, coordinator.reauth), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(reference(account)).isNull();
        assertThat(stateOf(t.unitId())).isEqualTo("DISCONNECTED");
        coordinator.token("outro-token");
        assertThat(send(disconnect(account, "outro-token"), coordinator.principal()).getStatus()).isEqualTo(409);
        assertThat(count("select count(*) from reauth_token where account_id = ? and used_at is null", coordinator.account)).isEqualTo(1);
        assertThat(audits(t, "payment_account.disconnected")).isEqualTo(1);

        var back = send(reconnect(account), coordinator.principal());
        assertThat(back.getStatus()).isEqualTo(200);
        assertThat(back.getContentAsString()).contains("\"status\":\"CONNECTED\"").doesNotContain(reference(account));
        assertThat(stateOf(t.unitId())).isEqualTo("CONNECTED");
        assertThat(audits(t, "payment_account.reconnected")).isEqualTo(1);
        assertThat(auditText(t)).doesNotContain(reference(account));
    }

    @Test
    @DisplayName("CA8: a lista conta os pendentes da conta: link válido e boleto gerado; link vencido sem boleto não")
    void pendingPayments() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        connectedAccount(coordinator);
        start(t, "BOLETO", charge(t, "Maria Souza", 10000, "OPEN"));
        var expired = attempts.start(t.orgId(), t.unitId(), java.util.List.of(charge(t, "João Lima", 5000, "OPEN")), UUID.randomUUID(), SYSTEM, null);
        assertThat(send(list(), coordinator.principal()).getContentAsString()).contains("\"pendingPayments\":2");
        expireLink(expired.id());
        assertThat(send(list(), coordinator.principal()).getContentAsString()).contains("\"pendingPayments\":1");
    }

    @Test
    @DisplayName("Issue 1268: a chave desliga e liga o pagamento online da academia sem trocar a conta; audita só quando muda; sem valor 422")
    void onlinePaymentKey() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator);
        assertThat(send(onlinePayment(), coordinator.principal()).getContentAsString()).isEqualTo("{\"enabled\":true}");

        assertThat(send(setOnlinePayment(false), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(stateOf(t.unitId())).isEqualTo("NOT_USED");
        assertThat(send(onlinePayment(), coordinator.principal()).getContentAsString()).isEqualTo("{\"enabled\":false}");
        assertThat(send(list(), coordinator.principal()).getContentAsString()).contains(account.toString());
        assertThat(send(setOnlinePayment(false), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(audits(t, "organization.online_payment_changed")).as("sem mudança não audita").isEqualTo(1);
        assertThat(auditText(t)).contains("organization.online_payment_changed", "onlinePayment").doesNotContain(reference(account));

        var missing = send(setOnlinePayment(null), coordinator.principal());
        assertThat(missing.getStatus()).isEqualTo(422);
        assertThat(missing.getContentAsString()).contains("\"field\":\"enabled\"");

        assertThat(send(setOnlinePayment(true), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(accountOfUnit(t.unitId())).isEqualTo(account);
        assertThat(stateOf(t.unitId())).isEqualTo("CONNECTED");
        assertThat(audits(t, "organization.online_payment_changed")).isEqualTo(2);
    }

    @Test
    @DisplayName("RN-INA-01 (#1275): turning online payment off with the account disconnected gives the block for overdue a new first day; with the account connected it does not")
    void onlinePaymentOffRestartsTheBlock() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator);
        OverdueBlockFixtures.on(t.orgId());
        String floor = "select block_starts_on::text from organization_settings where organization_id = ?";

        send(setOnlinePayment(false), coordinator.principal());
        assertThat(adminJdbc().queryForObject(floor, String.class, t.orgId())).isNull();
        send(setOnlinePayment(true), coordinator.principal());
        assertThat(send(disconnect(account, coordinator.reauth), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(send(setOnlinePayment(false), coordinator.principal()).getStatus()).isEqualTo(204);

        assertThat(adminJdbc().queryForObject(floor, String.class, t.orgId())).isNotNull();
    }

    @Test
    @DisplayName("Issue 1268: desligar guarda a conta que a unidade usava; sem conta nenhuma também desliga")
    void onlinePaymentKeepsTheAccountInUse() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        connectedAccount(coordinator);
        UUID chosen = UUID.randomUUID();
        adminJdbc().update("insert into payment_account (id, organization_id, nickname, reference, status_at) values (?, ?, 'Antiga escolha', 'acct-b', now())", chosen, t.orgId());
        adminJdbc().update("update unit_settings set payment_account_id = ? where unit_id = ?", chosen, t.unitId());
        send(setOnlinePayment(false), coordinator.principal());
        send(setOnlinePayment(true), coordinator.principal());
        assertThat(accountOfUnit(t.unitId())).isEqualTo(chosen);

        var bare = tenant();
        var other = new Member(bare, Role.COORDINATOR, "Coord Sem Conta", bare.unitId());
        assertThat(send(setOnlinePayment(false), other.principal()).getStatus()).isEqualTo(204);
        assertThat(stateOf(bare.unitId())).isEqualTo("NOT_USED");
    }

    @Test
    @DisplayName("Issue 1268: academia sem as configurações da unidade responde 404 à chave e nada é gravado")
    void onlinePaymentWithoutSettings() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        adminJdbc().update("delete from unit_settings where organization_id = ?", t.orgId());

        assertThat(send(setOnlinePayment(false), coordinator.principal()).getStatus()).isEqualTo(404);
        assertThat(audits(t, "organization.online_payment_changed")).isZero();
    }

    @Test
    @DisplayName("CA5: Administrador, Professor e Aluno 403 em toda rota; Coordenador de outra organização 404 na conta alheia e a chave dele não mexe aqui")
    void profilesAndIsolation() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator);
        var other = tenant();
        var foreign = new Member(other, Role.COORDINATOR, "Coord Fora", other.unitId());
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT}) {
            var who = new Member(t, role, role.name(), t.unitId());
            for (var request : java.util.List.of(list(), connect(), reconnect(account), disconnect(account, who.reauth), onlinePayment(), setOnlinePayment(false))) {
                assertThat(send(request, who.principal()).getStatus()).as(role.name()).isEqualTo(403);
            }
        }
        for (var request : java.util.List.of(reconnect(account), disconnect(account, foreign.reauth))) {
            assertThat(send(request, foreign.principal()).getStatus()).isEqualTo(404);
        }
        assertThat(send(list(), foreign.principal()).getContentAsString()).isEqualTo("[]");
        var body = setOnlinePayment(false).content("{\"enabled\":false,\"organizationId\":\"" + t.orgId() + "\",\"unitId\":\"" + t.unitId() + "\"}");
        assertThat(send(body, foreign.principal()).getStatus()).isEqualTo(204);
        assertThat(stateOf(other.unitId())).isEqualTo("NOT_USED");
        assertThat(send(list(), null).getStatus()).isEqualTo(401);
        assertThat(send(setOnlinePayment(false), null).getStatus()).isEqualTo(401);
        assertThat(reference(account)).isNotNull();
        assertThat(stateOf(t.unitId())).isEqualTo("CONNECTED");
        assertThat(count("select count(*) from payment_account")).isEqualTo(1);
    }
}
