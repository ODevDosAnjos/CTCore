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

    private UUID unit(Tenant t, String name, boolean active) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, ?, ?, ?)", id, t.orgId(), name,
                "u" + id.toString().substring(0, 12), active);
        return id;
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

    private MockHttpServletResponse put(UUID teacher, UUID unit, boolean enabled, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/teachers/" + teacher + "/units/" + unit + "/management").contentType("application/json")
                .content("{\"enabled\":" + enabled + "}"), who).getResponse();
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
            assertThat(put(p.id(), t.unitId(), true, person(t, role, t.unitId())).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(put(p.id(), t.unitId(), true, null).getStatus()).isEqualTo(401);
        assertThat(adminLinks(t)).isZero();
    }

    @Test
    @DisplayName("CA9: professor de outra organização é 404 no PUT e no GET e nenhum vínculo nasce; a lista de Administradores não mostra o da outra")
    void otherOrganization() throws Exception {
        var a = tenant();
        var b = tenant();
        var p = teacher(a, "ACTIVE", "ACTIVE", a.unitId());
        var other = person(b, Role.COORDINATOR, b.unitId());
        assertThat(put(p.id(), a.unitId(), true, other).getStatus()).isEqualTo(404);
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), other).getResponse().getStatus()).isEqualTo(404);
        assertThat(adminLinks(a)).isZero();
        // liga na organização certa e confere a lista da outra
        assertThat(put(p.id(), a.unitId(), true, person(a, Role.COORDINATOR, a.unitId())).getStatus()).isEqualTo(200);
        String list = call(MockMvcRequestBuilders.get("/api/v1/users"), other).getResponse().getContentAsString();
        assertThat(list).doesNotContain(p.email());
        // a unidade de outra organização é 400, não vaza
        assertThat(put(p.id(), b.unitId(), true, person(a, Role.COORDINATOR, a.unitId())).getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("CA10: sem acesso 409, inativo 409 ao ligar, unidade que não é do professor ou inativa 400; desligar professor inativo é permitido")
    void refusals() throws Exception {
        var t = tenant();
        var c = person(t, Role.COORDINATOR, t.unitId());
        UUID off = unit(t, "Fechada", false), stranger = unit(t, "Alheia", true);
        var none = teacher(t, null, "ACTIVE", t.unitId());
        assertThat(put(none.id(), t.unitId(), true, c).getStatus()).isEqualTo(409);
        var inactive = teacher(t, "ACTIVE", "INACTIVE", t.unitId());
        assertThat(put(inactive.id(), t.unitId(), true, c).getStatus()).isEqualTo(409);
        var p = teacher(t, "ACTIVE", "ACTIVE", t.unitId(), off);
        assertThat(put(p.id(), stranger, true, c).getStatus()).isEqualTo(400);
        assertThat(put(p.id(), off, true, c).getStatus()).isEqualTo(400);
        assertThat(put(p.id(), UUID.randomUUID(), true, c).getStatus()).isEqualTo(400);
        assertThat(adminLinks(t)).isZero();
        // liga com o professor ativo; depois o cadastro é inativado e desligar continua permitido
        assertThat(put(p.id(), t.unitId(), true, c).getStatus()).isEqualTo(200);
        adminJdbc().update("insert into account (id, email, name, status) values (gen_random_uuid(), 'o@synthetic.example', 'O', 'ACTIVE')");
        UUID second = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) select ?, id, ?, 'ADMINISTRATOR', 'ACTIVE' from account where email = 'o@synthetic.example'", second, t.orgId());
        adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", second, t.orgId(), t.unitId());
        adminJdbc().update("update teacher set status = 'INACTIVE' where id = ?", p.id());
        assertThat(put(p.id(), t.unitId(), false, c).getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA1: o Coordenador lê uma chave por unidade com canChange; o Administrador lê só as dele, em leitura; Professor 403")
    void reading() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B", true);
        var p = teacher(t, "ACTIVE", "ACTIVE", t.unitId(), b);
        var c = person(t, Role.COORDINATOR, t.unitId());
        assertThat(put(p.id(), b, true, c).getStatus()).isEqualTo(200);
        JsonNode asCoordinator = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), c).getResponse().getContentAsString()).get("management");
        assertThat(asCoordinator.get("canChange").asBoolean()).isTrue();
        assertThat(asCoordinator.get("units")).hasSize(2);
        var admin = person(t, Role.ADMINISTRATOR, b);
        JsonNode asAdmin = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), admin).getResponse().getContentAsString()).get("management");
        assertThat(asAdmin.get("canChange").asBoolean()).isFalse();
        assertThat(asAdmin.get("units")).hasSize(1);
        assertThat(asAdmin.get("units").get(0).get("unitId").asText()).isEqualTo(b.toString());
        assertThat(asAdmin.get("units").get(0).get("enabled").asBoolean()).isTrue();
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + p.id()), person(t, Role.TEACHER, t.unitId())).getResponse().getStatus()).isEqualTo(403);
        // professor sem acesso: chaves desligadas
        var none = teacher(t, null, "ACTIVE", t.unitId());
        JsonNode m = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/teachers/" + none.id()), c).getResponse().getContentAsString()).get("management");
        assertThat(m.get("units").get(0).get("enabled").asBoolean()).isFalse();
    }
}
