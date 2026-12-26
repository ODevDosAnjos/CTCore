package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.Scopes;
import br.com.ctcore.storage.S3FileStorage;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-ORG-05: GET /units/reachable por perfil e por organização, com o banco real. */
class UnitReachableIT extends UnitBase {
    @Autowired S3FileStorage storage;

    private AccountPrincipal as(Tenant t, Role role, UUID... units) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
    }

    private com.fasterxml.jackson.databind.JsonNode reach(AccountPrincipal who) throws Exception {
        var response = call(MockMvcRequestBuilders.get("/api/v1/units/reachable"), who).getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        return body(response);
    }

    @Test
    @DisplayName("CA1 / CA2 / CA3: Coordenador vê as ativas e allUnits; Administrador e Professor só as suas; outra organização não aparece")
    void reachable() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID second = addUnit(a, "Segunda", "segunda-" + a.orgId(), null);
        UUID third = addUnit(a, "Terceira", "terceira-" + a.orgId(), null);
        UUID off = addUnit(a, "Inativa", "inativa-" + a.orgId(), null);
        adminJdbc().update("update unit set active = false where id = ?", off);

        var all = reach(as(a, Role.COORDINATOR));
        assertThat(all.path("allUnits").asBoolean()).isTrue();
        assertThat(all.path("units")).hasSize(3);
        assertThat(all.toString()).doesNotContain(off.toString()).doesNotContain(b.unitId().toString());
        assertThat(all.path("units").get(0).fieldNames().next()).isNotNull();

        var admin = reach(as(a, Role.ADMINISTRATOR, a.unitId(), second));
        assertThat(admin.path("allUnits").asBoolean()).isFalse();
        assertThat(admin.path("units")).hasSize(2);
        assertThat(admin.toString()).doesNotContain(third.toString());

        var teacher = reach(as(a, Role.TEACHER, third, off));
        assertThat(teacher.path("allUnits").asBoolean()).isFalse();
        assertThat(teacher.path("units")).hasSize(1);
        assertThat(teacher.path("units").get(0).path("id").asText()).isEqualTo(third.toString());

        var other = call(MockMvcRequestBuilders.get("/api/v1/units/reachable").param("organizationId", a.orgId().toString()),
                as(b, Role.COORDINATOR)).getResponse();
        assertThat(other.getContentAsString()).contains(b.unitId().toString()).doesNotContain(a.unitId().toString());
    }

    @Test
    @DisplayName("CA4: anônimo 401; Aluno, Responsável e sem vínculo 403")
    void denied() throws Exception {
        var a = tenant();
        var get = MockMvcRequestBuilders.get("/api/v1/units/reachable");
        assertThat(call(get, null).getResponse().getStatus()).isEqualTo(401);
        var noLink = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), null, null, null, Set.of());
        for (AccountPrincipal who : new AccountPrincipal[] {who(a, Role.STUDENT), who(a, Role.GUARDIAN), noLink}) {
            assertThat(call(get, who).getResponse().getStatus()).isEqualTo(403);
        }
    }

    @Test
    @DisplayName("#891 CA6: coverUrl assinada com capa; nula sem capa e com o arquivo ausente (200); nunca traz o nome do arquivo; só a própria organização")
    void coverUrl() throws Exception {
        var a = tenant();
        var b = tenant();
        addUnit(a, "Sem capa", "sem-capa-" + a.orgId(), null);
        UUID lost = addUnit(a, "Sem arquivo", "sem-arquivo-" + a.orgId(), null);
        String file = "cover-" + UUID.randomUUID() + ".png";
        try (var ignored = Scopes.open(a.orgId(), null)) {
            storage.put(file, new byte[] {1, 2, 3}, "image/png");
        }
        adminJdbc().update("update unit set cover_photo = ? where id = ?", file, a.unitId());
        adminJdbc().update("update unit set cover_photo = ? where id = ?", "cover-ausente.png", lost);

        var units = reach(as(a, Role.COORDINATOR)).path("units");
        assertThat(units).hasSize(3);
        for (var u : units) {
            String id = u.path("id").asText();
            if (id.equals(a.unitId().toString())) {
                assertThat(u.path("coverUrl").asText()).startsWith("http").contains(file);
            } else {
                assertThat(u.path("coverUrl").isNull()).as(id).isTrue();
            }
        }
        assertThat(reach(as(b, Role.COORDINATOR)).toString()).doesNotContain(file);
    }
}
