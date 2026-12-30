package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.Scopes;
import br.com.ctcore.storage.S3FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1268: GET /units/current por perfil e entre academias, com o banco real. */
class CurrentUnitRouteIT extends UnitBase {
    @Autowired S3FileStorage storage;

    private AccountPrincipal as(Tenant t, Role role, UUID... units) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
    }

    private JsonNode read(AccountPrincipal who) throws Exception {
        var response = call(current(), who).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        return body(response);
    }

    @Test
    @DisplayName("Coordenador (pela organização), Administrador e Professor (pelo vínculo) veem a unidade, com o nome da organização; a conta só vai a quem a configura")
    void perProfile() throws Exception {
        var a = tenant();
        String name = adminJdbc().queryForObject("select name from organization where id = ?", String.class, a.orgId());

        for (AccountPrincipal who : new AccountPrincipal[] {as(a, Role.COORDINATOR), as(a, Role.ADMINISTRATOR, a.unitId())}) {
            var unit = read(who);
            assertThat(unit.path("id").asText()).isEqualTo(a.unitId().toString());
            assertThat(unit.path("name").asText()).isEqualTo(name);
            assertThat(unit.path("coverUrl").isNull()).isTrue();
            assertThat(unit.path("paymentAccount").asText()).isEqualTo("NOT_CONNECTED");
        }
        var teacher = read(as(a, Role.TEACHER, a.unitId()));
        assertThat(teacher.path("id").asText()).isEqualTo(a.unitId().toString());
        assertThat(teacher.path("paymentAccount").isNull()).isTrue();
    }

    @Test
    @DisplayName("RN-ORG-20: vínculo sem unidade não vê nenhuma (404); nunca vale como todas")
    void linkWithoutUnit() throws Exception {
        var a = tenant();
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER}) {
            var response = call(current(), as(a, role)).getResponse();
            assertThat(response.getStatus()).as(role.name()).isEqualTo(404);
            assertThat(response.getContentAsString()).doesNotContain(a.unitId().toString());
        }
    }

    @Test
    @DisplayName("RNF-31: anônimo 401; Aluno, Responsável e sem vínculo 403")
    void denied() throws Exception {
        var a = tenant();
        assertThat(call(current(), null).getResponse().getStatus()).isEqualTo(401);
        var noLink = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), null, null, null, Set.of());
        for (AccountPrincipal who : new AccountPrincipal[] {who(a, Role.STUDENT), who(a, Role.GUARDIAN), noLink}) {
            assertThat(call(current(), who).getResponse().getStatus()).isEqualTo(403);
        }
    }

    @Test
    @DisplayName("RNF-31: outra academia não aparece, nem com organização forjada ou com o id de unidade alheia no vínculo")
    void crossOrganization() throws Exception {
        var a = tenant();
        var b = tenant();
        var forged = call(current().header("X-Organization-Id", b.orgId().toString()).param("organizationId", b.orgId().toString()), who(a, Role.COORDINATOR))
                .getResponse();
        assertThat(forged.getStatus()).isEqualTo(200);
        assertThat(forged.getContentAsString()).contains(a.unitId().toString()).doesNotContain(b.unitId().toString());
        var foreign = call(current(), as(a, Role.ADMINISTRATOR, b.unitId())).getResponse();
        assertThat(foreign.getStatus()).isEqualTo(404);
        assertThat(foreign.getContentAsString()).doesNotContain(b.unitId().toString());
    }

    @Test
    @DisplayName("Unidade desativada nunca é devolvida: com a unidade da academia desativada, a equipe recebe 404")
    void inactiveUnit() throws Exception {
        var a = tenant();
        AccountPrincipal[] staff = {as(a, Role.COORDINATOR), as(a, Role.TEACHER, a.unitId()), as(a, Role.ADMINISTRATOR, a.unitId())};
        for (AccountPrincipal who : staff) {
            assertThat(read(who).path("id").asText()).isEqualTo(a.unitId().toString());
        }
        adminJdbc().update("update unit set active = false where id = ?", a.unitId());
        for (AccountPrincipal who : staff) {
            var response = call(current(), who).getResponse();
            assertThat(response.getStatus()).as(String.valueOf(who.role())).isEqualTo(404);
            assertThat(response.getContentAsString()).doesNotContain(a.unitId().toString());
        }
    }

    @Test
    @DisplayName("#891 CA6: coverUrl assinada com capa; nula sem capa e com o arquivo ausente (200); só a própria organização")
    void coverUrl() throws Exception {
        var a = tenant();
        var b = tenant();
        String file = "cover-" + UUID.randomUUID() + ".png";
        try (var ignored = Scopes.open(a.orgId(), null)) {
            storage.put(file, new byte[] {1, 2, 3}, "image/png");
        }
        adminJdbc().update("update unit set cover_photo = ? where id = ?", file, a.unitId());

        assertThat(read(as(a, Role.COORDINATOR)).path("coverUrl").asText()).startsWith("http").contains(file);
        var other = read(as(b, Role.COORDINATOR));
        assertThat(other.path("coverUrl").isNull()).isTrue();
        assertThat(other.toString()).doesNotContain(file);
        adminJdbc().update("update unit set cover_photo = ? where id = ?", "cover-ausente.png", b.unitId());
        assertThat(read(as(b, Role.COORDINATOR)).path("coverUrl").isNull()).isTrue();
    }
}
