package br.com.ctcore.staff;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-ACE-32 (issue 1287): o Coordenador libera a cada Administrador estornar, cancelar cobrança e ver o faturamento. */
class StaffPermissionsIT extends StaffBase {
    @Test
    @DisplayName("O Coordenador liga e desliga, a lista devolve o estado e a auditoria guarda antes, depois e a conta; repetir não grava")
    void coordinatorChanges() throws Exception {
        var t = tenant();
        var coordinator = coordinator(t);
        var admin = member(t, Role.ADMINISTRATOR, "Ana Admin", "ACTIVE", t.unitId());

        var response = call(permissions(admin.link(), true, false, true), coordinator);
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        assertThat(body(response).at("/permissions/refund").asBoolean()).isTrue();
        assertThat(body(response).at("/permissions/cancelCharge").asBoolean()).isFalse();
        assertThat(body(response).at("/permissions/revenue").asBoolean()).isTrue();
        assertThat(keysOf(admin.link())).containsExactly(true, false, true);
        assertThat(body(call(list(""), coordinator)).get(0).at("/permissions/refund").asBoolean()).isTrue();

        var audit = audit(t, "link.permissions_changed");
        assertThat(audit).hasSize(1);
        assertThat(audit.get(0).get("entity_id").toString()).isEqualTo(admin.link().toString());
        assertThat(audit.get(0).get("actor_id")).isEqualTo(coordinator.account());
        JsonNode before = json.readTree(audit.get(0).get("b").toString()), after = json.readTree(audit.get(0).get("a").toString());
        assertThat(before.get("canRefund").asBoolean()).isFalse();
        assertThat(after.get("canRefund").asBoolean()).isTrue();
        assertThat(after.has("canCancelCharge")).isFalse(); // não mudou: a auditoria guarda só o que mudou
        assertThat(after.get("canSeeRevenue").asBoolean()).isTrue();
        assertThat(after.get("accountId").asText()).isEqualTo(admin.account().toString());

        assertThat(call(permissions(admin.link(), true, false, true), coordinator).getStatus()).isEqualTo(200);
        assertThat(audit(t, "link.permissions_changed")).hasSize(1);
        assertThat(call(permissions(admin.link(), false, false, false), coordinator).getStatus()).isEqualTo(200);
        assertThat(keysOf(admin.link())).containsExactly(false, false, false);
        assertThat(audit(t, "link.permissions_changed")).hasSize(2);
    }

    @Test
    @DisplayName("Convite pendente também pode ser liberado antes do aceite")
    void pendingLink() throws Exception {
        var t = tenant();
        var pending = member(t, Role.ADMINISTRATOR, "Pendente", "PENDING", t.unitId());
        assertThat(call(permissions(pending.link(), false, true, false), coordinator(t)).getStatus()).isEqualTo(200);
        assertThat(keysOf(pending.link())).containsExactly(false, true, false);
    }

    @Test
    @DisplayName("Administrador, mesmo sobre si, Professor e Aluno recebem 403 e nada muda")
    void otherProfilesAreDenied() throws Exception {
        var t = tenant();
        var target = member(t, Role.ADMINISTRATOR, "Ana Admin", "ACTIVE", t.unitId());
        var peer = member(t, Role.ADMINISTRATOR, "Outra", "ACTIVE", t.unitId());
        var teacher = member(t, Role.TEACHER, "Prof", "ACTIVE", t.unitId());
        var student = member(t, Role.STUDENT, "Aluno", "ACTIVE");
        for (var who : new Member[] {target, peer, teacher, student}) {
            assertThat(call(permissions(target.link(), true, true, true), who).getStatus()).as(who.role().name()).isEqualTo(403);
        }
        assertThat(keysOf(target.link())).containsExactly(false, false, false);
        assertThat(audit(t, "link.permissions_changed")).isEmpty();
    }

    @Test
    @DisplayName("Outra organização, vínculo encerrado e vínculo de outro perfil são 404 e nada muda")
    void outOfReach() throws Exception {
        var t = tenant();
        var other = tenant();
        var coordinator = coordinator(t);
        var foreign = member(other, Role.ADMINISTRATOR, "Fora", "ACTIVE", other.unitId());
        var ended = member(t, Role.ADMINISTRATOR, "Saiu", "ENDED", t.unitId());
        var teacher = member(t, Role.TEACHER, "Prof", "ACTIVE", t.unitId());
        for (var target : new Member[] {foreign, ended, teacher, coordinator}) {
            assertThat(call(permissions(target.link(), true, true, true), coordinator).getStatus()).as(target.email()).isEqualTo(404);
            assertThat(keysOf(target.link())).containsExactly(false, false, false);
        }
        assertThat(audit(t, "link.permissions_changed")).isEmpty();
    }

    @Test
    @DisplayName("As três vêm juntas: faltando uma, 400 e nada muda")
    void allThreeAreRequired() throws Exception {
        var t = tenant();
        var coordinator = coordinator(t);
        var admin = member(t, Role.ADMINISTRATOR, "Ana Admin", "ACTIVE", t.unitId());
        for (String body : new String[] {"{}", "{\"refund\":true,\"cancelCharge\":true}", "{\"refund\":true,\"cancelCharge\":null,\"revenue\":true}"}) {
            assertThat(call(permissions(admin.link(), body), coordinator).getStatus()).as(body).isEqualTo(400);
        }
        assertThat(keysOf(admin.link())).containsExactly(false, false, false);
    }
}
