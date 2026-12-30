package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE-27: a chave do professor respeita perfil, organização e as recusas, com banco real e RLS. */
class TeacherManagementIsolationIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    @BeforeEach
    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "organization", "account");
    }

    private record Prof(UUID id, UUID account, String email) {}

    private AccountPrincipal person(Tenant t, Role role, UUID... units) {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Ator', 'ACTIVE')", account, "ator-" + account + "@synthetic.example");
        return new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
    }

    /** linkStatus nulo: professor sem acesso dado (sem conta). */
    private Prof teacher(Tenant t, String linkStatus, String status, UUID... units) {
        UUID id = UUID.randomUUID(), account = linkStatus == null ? null : UUID.randomUUID();
        String email = "prof-" + id + "@synthetic.example";
        if (account != null) {
            adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Ana', 'ACTIVE')", account, email);
        }
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, email, status, account_id) values (?, ?, 'Ana', ?, ?, ?, ?)",
                id, t.orgId(), Modalities.normalize("Ana"), email, status, account);
        UUID link = UUID.randomUUID();
        if (account != null) {
            adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'TEACHER', ?)", link, account, t.orgId(), linkStatus);
        }
        for (UUID unit : units) {
            adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, unit);
            if (account != null) {
                adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, t.orgId(), unit);
            }
        }
        return new Prof(id, account, email);
    }

    private MockHttpServletResponse put(UUID teacher, boolean enabled, AccountPrincipal who) throws Exception {
        return put(teacher, "{\"enabled\":" + enabled + "}", who);
    }

    private MockHttpServletResponse put(UUID teacher, String body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/teachers/" + teacher + "/management").contentType("application/json").content(body), who).getResponse();
    }

    private int adminLinks(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from account_link where organization_id = ? and role = 'ADMINISTRATOR'", Integer.class, t.orgId());
    }

    @Test
    @DisplayName("CA8: Administrador (da unidade), Professor e demais perfis recebem 403 e sem sessão 401; nada é criado")
    void onlyTheCoordinatorChanges() throws Exception {
        var t = tenant();
        var p = teacher(t, "ACTIVE", "ACTIVE", t.unitId());
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(put(p.id(), true, person(t, role, t.unitId())).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(put(p.id(), true, null).getStatus()).isEqualTo(401);
        assertThat(adminLinks(t)).isZero();
    }

    @Test
    @DisplayName("CA9: professor de outra organização é 404 no PUT e no GET e nenhum vínculo nasce; a lista de Administradores não mostra o da outra")
    void otherOrganization() throws Exception {
        var a = tenant();
        var b = tenant();
        var p = teacher(a, "ACTIVE", "ACTIVE", a.unitId());
        var other = person(b, Role.COORDINATOR, b.unitId());
        assertThat(put(p.id(), true, other).getStatus()).isEqualTo(404);
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), other).getResponse().getStatus()).isEqualTo(404);
        assertThat(adminLinks(a)).isZero();
        // liga na organização certa e confere a lista da outra
        // a unidade de outra organização no corpo não tem efeito nem vaza: a gestão entra na da academia da sessão
        var on = put(p.id(), "{\"enabled\":true,\"unitId\":\"" + b.unitId() + "\"}", person(a, Role.COORDINATOR, a.unitId()));
        assertThat(on.getStatus()).isEqualTo(200);
        assertThat(on.getContentAsString()).doesNotContain(b.unitId().toString());
        assertThat(adminJdbc().queryForList("select lu.unit_id from account_link_unit lu join account_link l on l.id = lu.link_id where l.organization_id = ? "
                + "and l.role = 'ADMINISTRATOR'", UUID.class, a.orgId())).containsExactly(a.unitId());
        String list = call(MockMvcRequestBuilders.get("/api/v1/users"), other).getResponse().getContentAsString();
        assertThat(list).doesNotContain(p.email());
    }

    @Test
    @DisplayName("CA10: sem acesso 409 e inativo 409 ao ligar; desligar professor inativo é permitido")
    void refusals() throws Exception {
        var t = tenant();
        var c = person(t, Role.COORDINATOR, t.unitId());
        var none = teacher(t, null, "ACTIVE", t.unitId());
        assertThat(put(none.id(), true, c).getStatus()).isEqualTo(409);
        var inactive = teacher(t, "ACTIVE", "INACTIVE", t.unitId());
        assertThat(put(inactive.id(), true, c).getStatus()).isEqualTo(409);
        assertThat(adminLinks(t)).isZero();
        // liga com o professor ativo; depois o cadastro é inativado e desligar continua permitido
        var p = teacher(t, "ACTIVE", "ACTIVE", t.unitId());
        assertThat(put(p.id(), true, c).getStatus()).isEqualTo(200);
        adminJdbc().update("update teacher set status = 'INACTIVE' where id = ?", p.id());
        assertThat(put(p.id(), false, c).getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA1: o Coordenador lê a chave com canChange; o Administrador só a lê; sem unidade, não alcança; Professor 403")
    void reading() throws Exception {
        var t = tenant();
        var p = teacher(t, "ACTIVE", "ACTIVE", t.unitId());
        var c = person(t, Role.COORDINATOR, t.unitId());
        assertThat(put(p.id(), true, c).getStatus()).isEqualTo(200);
        JsonNode asCoordinator = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), c).getResponse().getContentAsString()).get("management");
        assertThat(asCoordinator.get("canChange").asBoolean()).isTrue();
        assertThat(asCoordinator.get("enabled").asBoolean()).isTrue();
        var admin = person(t, Role.ADMINISTRATOR, t.unitId());
        JsonNode asAdmin = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), admin).getResponse().getContentAsString()).get("management");
        assertThat(asAdmin.get("canChange").asBoolean()).isFalse();
        assertThat(asAdmin.get("enabled").asBoolean()).isTrue();
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), person(t, Role.ADMINISTRATOR)).getResponse().getStatus()).isEqualTo(404);
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), person(t, Role.TEACHER, t.unitId())).getResponse().getStatus()).isEqualTo(403);
        // professor sem acesso: chave desligada
        var none = teacher(t, null, "ACTIVE", t.unitId());
        JsonNode m = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + none.id()), c).getResponse().getContentAsString()).get("management");
        assertThat(m.get("enabled").asBoolean()).isFalse();
    }
}
