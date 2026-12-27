package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1006 (RF-PAG-01): as rotas de conta, com perfis, isolamento, validação e sem a referência da conta em lugar nenhum. */
class PaymentAccountRouteIT extends PaymentAccountBase {
    @Test
    @DisplayName("CA1, CA7: a primeira conta vira a padrão e vale para as unidades, inclusive a criada depois; outra não muda nada; resposta e auditoria sem a referência")
    void connectsAndBecomesDefault() throws Exception {
        var t = tenant();
        UUID second = unit(t, "Segunda");
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());

        var response = send(connect("  Matriz "), coordinator.principal());

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        assertThat(response.getContentAsString()).contains("\"nickname\":\"Matriz\"", "\"status\":\"CONNECTED\"", "\"connectedBy\":\"Coord\"", "\"isDefault\":true", "\"pendingPayments\":0");
        UUID first = accountOfUnit(t.unitId());
        UUID other = connectedAccount(coordinator, "Filial");
        UUID third = unit(t, "Terceira");
        for (UUID unit : new UUID[] {t.unitId(), second, third}) assertThat(accountOfUnit(unit)).isEqualTo(first);
        var listed = send(list(), coordinator.principal()).getContentAsString();
        assertThat(listed).contains("\"Segunda\"", "\"Terceira\"", "\"Filial\"").doesNotContain(reference(first), reference(other));
        assertThat(audits(t, "payment_account.connected")).isEqualTo(2);
        assertThat(auditText(t)).contains("Matriz").doesNotContain(reference(first), reference(other));
        var unit = send(MockMvcRequestBuilders.get("/api/v1/units/" + t.unitId()), coordinator.principal()).getContentAsString();
        assertThat(unit).contains("\"paymentChoice\":\"DEFAULT\"", "\"paymentAccountId\":\"" + first + "\"", "\"paymentAccountName\":\"Matriz\"").doesNotContain(reference(first));
    }

    @Test
    @DisplayName("CA6: apelido vazio, longo ou repetido responde 422 no campo; provedor desligado 503; nada é gravado")
    void invalidNickname() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        connectedAccount(coordinator, "Matriz");
        for (String bad : new String[] {null, "   ", "x".repeat(61), "MATRIZ"}) {
            var response = send(connect(bad), coordinator.principal());
            assertThat(response.getStatus()).as(bad).isEqualTo(422);
            assertThat(response.getContentAsString()).contains("\"field\":\"nickname\"");
        }
        assertThat(send(connect("x".repeat(60)), coordinator.principal()).getStatus()).isEqualTo(201);
        doReturn(false).when(gateway).isEnabled();
        var off = send(connect("Outra"), coordinator.principal());
        assertThat(off.getStatus()).isEqualTo(503);
        assertThat(off.getContentAsString()).contains("PAYMENT_UNAVAILABLE");
        assertThat(count("select count(*) from payment_account")).isEqualTo(2);
    }

    @Test
    @DisplayName("CA7, CA8: desconectar exige o token; conta caída não vira padrão nem desconecta de novo (409, token guardado); reconectar volta")
    void disconnectAndReconnect() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID first = connectedAccount(coordinator, "Matriz");
        UUID second = connectedAccount(coordinator, "Filial");

        assertThat(send(disconnect(second, null), coordinator.principal()).getStatus()).isEqualTo(403);
        assertThat(send(disconnect(second, "token-errado"), coordinator.principal()).getStatus()).isEqualTo(403);
        assertThat(reference(second)).isNotNull();
        assertThat(send(disconnect(second, coordinator.reauth), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(reference(second)).isNull();
        assertThat(send(makeDefault(second), coordinator.principal()).getStatus()).isEqualTo(409);
        coordinator.token("outro-token");
        assertThat(send(disconnect(second, "outro-token"), coordinator.principal()).getStatus()).isEqualTo(409);
        assertThat(count("select count(*) from reauth_token where account_id = ? and used_at is null", coordinator.account)).isEqualTo(1);
        assertThat(audits(t, "payment_account.disconnected")).isEqualTo(1);

        var back = send(reconnect(second), coordinator.principal());
        assertThat(back.getStatus()).isEqualTo(200);
        assertThat(back.getContentAsString()).contains("\"status\":\"CONNECTED\"").doesNotContain(reference(second));
        assertThat(audits(t, "payment_account.reconnected")).isEqualTo(1);

        assertThat(send(makeDefault(second), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(send(makeDefault(second), coordinator.principal()).getStatus()).as("já é a padrão").isEqualTo(204);
        assertThat(accountOfUnit(t.unitId())).isEqualTo(second);
        assertThat(audits(t, "payment_account.default_changed")).isEqualTo(1);
        assertThat(auditText(t)).doesNotContain(reference(first), reference(second));
    }

    @Test
    @DisplayName("CA8: a lista conta os pendentes da conta: link válido e boleto gerado; link vencido sem boleto não")
    void pendingPayments() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        connectedAccount(coordinator, "Matriz");
        start(t, "BOLETO", charge(t, "Maria Souza", 10000, "OPEN"));
        var expired = attempts.start(t.orgId(), t.unitId(), java.util.List.of(charge(t, "João Lima", 5000, "OPEN")), UUID.randomUUID(), SYSTEM, null);
        assertThat(send(list(), coordinator.principal()).getContentAsString()).contains("\"pendingPayments\":2");
        expireLink(expired.id());
        assertThat(send(list(), coordinator.principal()).getContentAsString()).contains("\"pendingPayments\":1");
    }

    @Test
    @DisplayName("CA2, CA4, CA14: o Coordenador escolhe a conta da unidade; conta caída ou sem id 422; auditoria com antes e depois só quando muda")
    void unitChoice() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID first = connectedAccount(coordinator, "Matriz");
        UUID second = connectedAccount(coordinator, "Filial");

        assertThat(send(assign(t.unitId(), "ACCOUNT", second), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(accountOfUnit(t.unitId())).isEqualTo(second);
        assertThat(auditText(t)).contains("unit.payment_account_changed", "Matriz", "Filial", "DEFAULT", "ACCOUNT").doesNotContain(reference(first), reference(second));
        assertThat(send(assign(t.unitId(), "ACCOUNT", second), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(audits(t, "unit.payment_account_changed")).as("sem mudança não audita").isEqualTo(1);

        assertThat(send(assign(t.unitId(), "NONE", null), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(stateOf(t.unitId())).isEqualTo("NOT_USED");

        adminJdbc().update("update payment_account set reference = null, lost_reason = 'TOKEN_EXPIRED' where id = ?", second);
        var down = send(assign(t.unitId(), "ACCOUNT", second), coordinator.principal());
        assertThat(down.getStatus()).isEqualTo(422);
        assertThat(down.getContentAsString()).contains("\"field\":\"accountId\"");
        assertThat(send(assign(t.unitId(), "ACCOUNT", null), coordinator.principal()).getStatus()).isEqualTo(422);
        assertThat(stateOf(t.unitId())).isEqualTo("NOT_USED");
        assertThat(send(assign(t.unitId(), "DEFAULT", null), coordinator.principal()).getStatus()).isEqualTo(204);
        assertThat(accountOfUnit(t.unitId())).isEqualTo(first);
    }

    @Test
    @DisplayName("CA5: Administrador, Professor e Aluno 403 em toda rota; Coordenador de outra organização 404 em conta e unidade alheias; nada muda")
    void profilesAndIsolation() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator, "Matriz");
        var other = tenant();
        var foreign = new Member(other, Role.COORDINATOR, "Coord Fora", other.unitId());
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT}) {
            var who = new Member(t, role, role.name(), t.unitId());
            for (var request : java.util.List.of(list(), connect("Nova"), reconnect(account), disconnect(account, who.reauth), makeDefault(account), assign(t.unitId(), "NONE", null))) {
                assertThat(send(request, who.principal()).getStatus()).as(role.name()).isEqualTo(403);
            }
        }
        for (var request : java.util.List.of(reconnect(account), disconnect(account, foreign.reauth), makeDefault(account), assign(t.unitId(), "NONE", null),
                assign(other.unitId(), "ACCOUNT", account))) {
            assertThat(send(request, foreign.principal()).getStatus()).isEqualTo(404);
        }
        assertThat(send(list(), foreign.principal()).getContentAsString()).isEqualTo("[]");
        assertThat(send(list(), null).getStatus()).isEqualTo(401);
        assertThat(reference(account)).isNotNull();
        assertThat(stateOf(t.unitId())).isEqualTo("CONNECTED");
        assertThat(count("select count(*) from payment_account")).isEqualTo(1);
    }
}
