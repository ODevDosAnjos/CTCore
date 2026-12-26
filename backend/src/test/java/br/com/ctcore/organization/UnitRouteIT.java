package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RNF-31 na lista: perfis sem permissão, anônimo e unidade de outra organização por id adivinhado. */
class UnitRouteIT extends UnitBase {
    @Test
    @DisplayName("CA4 / CA5: anônimo 401; Professor, Aluno, Responsável e sem vínculo 403 em GET")
    void deniedProfiles() throws Exception {
        var a = tenant();
        var before = unitRow(a.unitId());
        assertThat(call(list(), null).getResponse().getStatus()).isEqualTo(401);
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            // #746: o Administrador lista as unidades dele (o recorte está no UnitListIT).
            assertThat(call(list(), who(a, role)).getResponse().getStatus()).as(role.name()).isEqualTo(role == Role.ADMINISTRATOR ? 200 : 403);
        }
        var noLink = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), null, null, null, Set.of());
        assertThat(call(list(), noLink).getResponse().getStatus()).isEqualTo(403);
        assertThat(unitRow(a.unitId())).isEqualTo(before);
    }

    @Test
    @DisplayName("CA6: a lista de A não traz B (nem com organização forjada)")
    void crossOrganization() throws Exception {
        var a = tenant();
        var b = tenant();
        var coordinator = who(a, Role.COORDINATOR);
        var list = call(list().header("X-Organization-Id", b.orgId().toString()).param("organizationId", b.orgId().toString()), coordinator).getResponse();
        assertThat(list.getStatus()).isEqualTo(200);
        assertThat(list.getContentAsString()).contains(a.unitId().toString()).doesNotContain(b.unitId().toString());
    }

    @Test
    @DisplayName("#921 CA1: a rota de ajuste do nome curto não existe mais")
    void shortNameRouteGone() throws Exception {
        var a = tenant();
        var before = unitRow(a.unitId());
        var request = MockMvcRequestBuilders.patch("/api/v1/units/" + a.unitId() + "/short-name").contentType("application/json").content("{\"shortName\":\"x\"}");
        assertThat(call(request, who(a, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(404);
        assertThat(unitRow(a.unitId())).isEqualTo(before);
    }
}
