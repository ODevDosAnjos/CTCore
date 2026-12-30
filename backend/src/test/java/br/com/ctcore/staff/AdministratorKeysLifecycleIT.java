package br.com.ctcore.staff;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.CoordinationTransfer;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-ACE-32 (issue 1287): o vínculo é uma linha só por conta, organização e perfil, reaproveitada quando a pessoa volta; aqui, cada caminho que o cria,
 * reabre ou muda de perfil. A transferência feita pelo próprio Coordenador está em {@code CoordinationTransferIT}.
 */
class AdministratorKeysLifecycleIT extends StaffBase {
    @Autowired CoordinationTransfer transfer;

    private UUID linkOf(UUID account, Role role) {
        return adminJdbc().queryForObject("select id from account_link where account_id = ? and role = ?", UUID.class, account, role.name());
    }

    @Test
    @DisplayName("Convite novo nasce sem as três; reenviar o convite mantém o que foi liberado")
    void invitationAndResend() throws Exception {
        var t = tenant();
        var coordinator = coordinator(t);
        var response = call(invite(inviteBody("novo-" + UUID.randomUUID() + "@synthetic.example", "Novo", t.unitId())), coordinator);
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        UUID link = UUID.fromString(body(response).path("linkId").asText());
        assertThat(keysOf(link)).containsExactly(false, false, false);

        release(link);
        assertThat(call(resend(link), coordinator).getStatus()).isEqualTo(204);
        assertThat(keysOf(link)).containsExactly(true, true, true);
    }

    @Test
    @DisplayName("Quem saiu e é convidado de novo volta sem as três")
    void invitedAgain() throws Exception {
        var t = tenant();
        var coordinator = coordinator(t);
        var keeper = member(t, Role.ADMINISTRATOR, "Fica", "ACTIVE", t.unitId());
        var admin = member(t, Role.ADMINISTRATOR, "Vai e Volta", "ACTIVE", t.unitId());
        release(admin.link());
        assertThat(call(deactivate(admin.link()), coordinator).getStatus()).isEqualTo(204);

        var response = call(invite(inviteBody(admin.email(), "Vai e Volta", t.unitId())), coordinator);
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        assertThat(body(response).path("linkId").asText()).isEqualTo(admin.link().toString());
        assertThat(keysOf(admin.link())).containsExactly(false, false, false);
        assertThat(keeper.link()).isNotEqualTo(admin.link());
    }

    @Test
    @DisplayName("Trocar as unidades mantém as liberações")
    void changingUnits() throws Exception {
        var t = tenant();
        var b = addUnit(t, "B", true);
        var coordinator = coordinator(t);
        member(t, Role.ADMINISTRATOR, "Fica", "ACTIVE", t.unitId());
        var admin = member(t, Role.ADMINISTRATOR, "Ana", "ACTIVE", t.unitId());
        release(admin.link());
        assertThat(call(units(admin.link(), b), coordinator).getStatus()).isEqualTo(200);
        assertThat(keysOf(admin.link())).containsExactly(true, true, true);
    }

    @Test
    @DisplayName("O Coordenador que se nomeia Administrador fica com as três, no vínculo novo e no reaberto")
    void appointingHimself() throws Exception {
        var t = tenant();
        var coordinator = coordinator(t);
        assertThat(call(appoint(t.unitId()), coordinator).getStatus()).isEqualTo(200);
        UUID link = linkOf(coordinator.account(), Role.ADMINISTRATOR);
        assertThat(keysOf(link)).containsExactly(true, true, true);

        adminJdbc().update("update account_link set status = 'ENDED', can_refund = false, can_cancel_charge = false, can_see_revenue = false where id = ?", link);
        assertThat(call(appoint(t.unitId()), coordinator).getStatus()).isEqualTo(200);
        assertThat(keysOf(link)).containsExactly(true, true, true);
    }

    @Test
    @DisplayName("Também faz gestão: vínculo novo e reaberto começam sem as três; somar unidade a um vínculo aberto mantém")
    void teacherWhoAlsoManages() throws Exception {
        var t = tenant();
        var b = addUnit(t, "B", true);
        var coordinator = coordinator(t);
        member(t, Role.ADMINISTRATOR, "Fica", "ACTIVE", t.unitId(), b);
        var teacher = member(t, Role.TEACHER, "Prof Ana", "ACTIVE", t.unitId(), b);
        UUID teacherId = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, email, status, account_id) values (?, ?, 'Prof Ana', ?, ?, 'ACTIVE', ?)",
                teacherId, t.orgId(), Modalities.normalize("Prof Ana"), teacher.email(), teacher.account());
        for (UUID unit : new UUID[] {t.unitId(), b}) {
            adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), teacherId, unit);
        }

        management(teacherId, t.unitId(), true, coordinator);
        UUID link = linkOf(teacher.account(), Role.ADMINISTRATOR);
        assertThat(keysOf(link)).containsExactly(false, false, false);

        release(link);
        management(teacherId, b, true, coordinator);
        assertThat(keysOf(link)).containsExactly(true, true, true);

        management(teacherId, b, false, coordinator);
        management(teacherId, t.unitId(), false, coordinator);
        assertThat(status(link)).isEqualTo("ENDED");
        management(teacherId, t.unitId(), true, coordinator);
        assertThat(status(link)).isEqualTo("ACTIVE");
        assertThat(keysOf(link)).containsExactly(false, false, false);
    }

    @Test
    @DisplayName("Passar a coordenação pela plataforma: o novo Coordenador fica sem liberações guardadas, para não voltarem ligadas depois")
    void transferByPlatform() throws Exception {
        var t = tenant();
        coordinator(t);
        var target = member(t, Role.ADMINISTRATOR, "Alvo", "ACTIVE", t.unitId());
        member(t, Role.ADMINISTRATOR, "Fica", "ACTIVE", t.unitId());
        release(target.link());

        transfer.transferByPlatform(t.orgId(), target.account(), "Comprovação fictícia", new AuditActor(AuditActor.Type.PLATFORM_OWNER, UUID.randomUUID(), "OWNER"), null);

        assertThat(linkOf(target.account(), Role.COORDINATOR)).isEqualTo(target.link());
        assertThat(keysOf(target.link())).containsExactly(false, false, false);
    }

    private void management(UUID teacher, UUID unit, boolean enabled, Member who) throws Exception {
        var response = call(MockMvcRequestBuilders.put("/api/v1/teachers/" + teacher + "/units/" + unit + "/management").contentType("application/json")
                .content("{\"enabled\":" + enabled + "}"), who);
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
    }
}
