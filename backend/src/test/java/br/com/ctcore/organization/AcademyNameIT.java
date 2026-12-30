package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Issue 1268: a academia tem um nome só, mudado pelo Dono em PATCH /organization; a unidade muda junto. */
class AcademyNameIT extends UnitBase {
    private AccountPrincipal account(Tenant t, Role role) {
        AccountPrincipal who = who(t, role);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Synthetic', 'ACTIVE')", who.accountId(),
                who.accountId() + "@synthetic.example");
        return who;
    }

    private String organizationName(UUID id) {
        return adminJdbc().queryForObject("select name from organization where id = ?", String.class, id);
    }

    private String unitName(UUID id) {
        return adminJdbc().queryForObject("select name from unit where id = ?", String.class, id);
    }

    @Test
    @DisplayName("o Dono muda o nome: organização e unidade ficam iguais; outra academia não muda")
    void renamesBoth() throws Exception {
        var a = tenant();
        var b = tenant();
        var coordinator = account(a, Role.COORDINATOR);
        assertThat(call(patch("{\"name\":\"Academia Nova\"}"), coordinator).getResponse().getStatus()).isEqualTo(200);
        assertThat(organizationName(a.orgId())).isEqualTo("Academia Nova");
        assertThat(unitName(a.unitId())).isEqualTo("Academia Nova");
        assertThat(body(call(current(), coordinator).getResponse()).path("name").asText()).isEqualTo("Academia Nova");
        assertThat(body(call(read(a.unitId()), coordinator).getResponse()).path("name").asText()).isEqualTo("Academia Nova");
        assertThat(audit(a, "organization.update")).hasSize(1);
        assertThat(unitName(b.unitId())).isEqualTo("Unit");
        assertThat(organizationName(b.orgId())).isNotEqualTo("Academia Nova");
    }

    @Test
    @DisplayName("Administrador e Professor não mudam o nome (403) e o PUT da unidade ignora name e instagram")
    void onlyTheOwner() throws Exception {
        var a = tenant();
        String before = organizationName(a.orgId());
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER}) {
            assertThat(call(patch("{\"name\":\"Invadida\"}").header("If-Match", "0"), who(a, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        ObjectNode body = payload().put("name", "Invadida").put("instagram", "https://instagram.com/invadida");
        assertThat(call(put(a.unitId(), body), account(a, Role.ADMINISTRATOR)).getResponse().getStatus()).isEqualTo(200);
        assertThat(organizationName(a.orgId())).isEqualTo(before);
        assertThat(unitName(a.unitId())).isEqualTo("Unit");
        assertThat(adminJdbc().queryForObject("select instagram from unit where id = ?", String.class, a.unitId())).isNull();
    }
}
