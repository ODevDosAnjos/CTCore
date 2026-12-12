package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-ORG-10: GET /organization/overview, só leitura, com as mesmas fontes das abas da unidade. */
class SettingsOverviewIT extends UnitBase {

    @BeforeEach
    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "organization", "account");
    }

    private static MockHttpServletRequestBuilder overview() {
        return MockMvcRequestBuilders.get("/api/v1/organization/overview");
    }

    private JsonNode ok(AccountPrincipal who) throws Exception {
        var response = call(overview(), who).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        return body(response);
    }

    private void offer(Tenant t, UUID unit, String modality) {
        UUID id = adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, modality);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true) on conflict do nothing", t.orgId(), id);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true)", t.orgId(), unit, id);
    }

    private static JsonNode unit(JsonNode view, UUID id) {
        for (JsonNode u : view.path("units")) if (u.path("id").asText().equals(id.toString())) return u;
        throw new AssertionError("unidade ausente: " + id);
    }

    @Test
    @DisplayName("RF-ORG-10: CA1: valores da unidade iguais aos de GET /units/{id} e das modalidades oferecidas")
    void values() throws Exception {
        var a = tenant();
        var second = addUnit(a, "Zeta", "zeta-" + a.orgId(), null);
        var coordinator = who(a, Role.COORDINATOR);
        ObjectNode p = payload();
        ObjectNode s = (ObjectNode) p.path("settings");
        s.put("enrollmentFeeEnabled", true).put("enrollmentFeeCents", 8000).put("dueDay", 10).put("directoryEnabled", true).put("trialLimit", 2);
        ((ObjectNode) s.path("reminders").path("afterSecond")).put("enabled", false);
        ((ObjectNode) s.path("portalRequests")).put("planChange", false);
        s.putObject("teacherPermissions").put("announcements", true).put("agendaEdit", true).put("studentContacts", false)
                .put("trialClasses", false).put("studentRecord", false);
        assertThat(call(put(a.unitId(), p), coordinator).getResponse().getStatus()).isEqualTo(200);
        offer(a, a.unitId(), "Jiu-Jitsu");
        offer(a, a.unitId(), "Judô");

        JsonNode view = ok(coordinator);
        assertThat(view.path("units").valueStream().map(n -> n.path("name").asText()).toList()).containsExactly("Unidade", "Zeta");
        JsonNode u = unit(view, a.unitId());
        assertThat(u.fieldNames()).toIterable().containsExactlyInAnyOrder("id", "name", "shortName", "administratorCount", "enrollmentFeeEnabled",
                "enrollmentFeeCents", "dueDay", "remindersOn", "directoryEnabled", "linksOn", "portalRequestsOn", "trialLimit", "teacherPermissionsOn",
                "modalities");
        assertThat(u.path("enrollmentFeeEnabled").asBoolean()).isTrue();
        assertThat(u.path("enrollmentFeeCents").asLong()).isEqualTo(8000);
        assertThat(u.path("dueDay").asInt()).isEqualTo(10);
        assertThat(u.path("remindersOn").asInt()).isEqualTo(3);
        assertThat(u.path("directoryEnabled").asBoolean()).isTrue();
        assertThat(u.path("linksOn").asInt()).isEqualTo(2);
        assertThat(u.path("portalRequestsOn").asInt()).isEqualTo(2);
        assertThat(u.path("trialLimit").asInt()).isEqualTo(2);
        assertThat(u.path("teacherPermissionsOn").asInt()).isEqualTo(2);
        assertThat(u.path("modalities").findValuesAsText("name")).containsExactly("Jiu-Jitsu", "Judô");
        assertThat(unit(view, second).path("modalities")).isEmpty();

        JsonNode detail = body(call(read(a.unitId()), coordinator).getResponse()).path("settings");
        assertThat(detail.path("enrollmentFeeCents").asLong()).isEqualTo(u.path("enrollmentFeeCents").asLong());
        assertThat(detail.path("dueDay").asInt()).isEqualTo(u.path("dueDay").asInt());
        assertThat(detail.path("trialLimit").asInt()).isEqualTo(u.path("trialLimit").asInt());
        JsonNode offered = body(call(MockMvcRequestBuilders.get("/api/v1/units/" + a.unitId() + "/modalities"), coordinator).getResponse());
        assertThat(u.path("modalities").findValuesAsText("id")).containsExactlyInAnyOrderElementsOf(
                offered.path("items").findParents("offered").stream().filter(m -> m.path("offered").asBoolean()).map(m -> m.path("id").asText()).toList());
        // Só leitura: nada vai para a auditoria além do PUT do preparo.
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ?", Integer.class, a.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-ORG-10: CA2: interruptor geral de lembretes desligado conta 0 lembretes")
    void remindersSwitchOff() throws Exception {
        var a = tenant();
        var coordinator = who(a, Role.COORDINATOR);
        ObjectNode p = payload();
        ((ObjectNode) p.path("settings")).put("remindersEnabled", false);
        assertThat(call(put(a.unitId(), p), coordinator).getResponse().getStatus()).isEqualTo(200);
        assertThat(unit(ok(coordinator), a.unitId()).path("remindersOn").asInt()).isZero();
    }

    @Test
    @DisplayName("RF-ORG-10: CA3: unidade sem Administrador ativo vem com 0; unidade desativada não vem")
    void administratorsAndDeactivated() throws Exception {
        var a = tenant();
        var staffed = addUnit(a, "Beta", "beta-" + a.orgId(), null);
        var closed = addUnit(a, "Gama", "gama-" + a.orgId(), null);
        addAdministrator(a, "Pendente", "PENDING", a.unitId());
        addAdministrator(a, "Ativa", "ACTIVE", staffed);
        adminJdbc().update("update unit set active = false, deactivated_at = now() where id = ?", closed);

        JsonNode view = ok(who(a, Role.COORDINATOR));
        assertThat(view.path("units").findValuesAsText("id")).containsExactlyInAnyOrder(a.unitId().toString(), staffed.toString());
        assertThat(unit(view, a.unitId()).path("administratorCount").asInt()).isZero();
        assertThat(unit(view, staffed).path("administratorCount").asInt()).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-ORG-10: CA4: equipe de gestão com Coordenador primeiro, duas etapas, nunca entrou e sem o encerrado")
    void people() throws Exception {
        var a = tenant();
        var second = addUnit(a, "Beta", "beta-" + a.orgId(), null);
        AccountPrincipal coordinator = linked(a.orgId(), Role.COORDINATOR, "overview-");
        addAdministrator(a, "Ana Admin", "ACTIVE", a.unitId(), second);
        addAdministrator(a, "Zed Encerrado", "ENDED", a.unitId());
        linked(a.orgId(), Role.TEACHER, "overview-", a.unitId());

        JsonNode people = ok(coordinator).path("people");
        assertThat(people).hasSize(2);
        JsonNode first = people.get(0);
        assertThat(first.fieldNames()).toIterable().containsExactlyInAnyOrder("linkId", "name", "role", "units", "twoFactorEnabled", "lastAccessAt");
        assertThat(first.path("linkId").asText()).isEqualTo(coordinator.activeLinkId().toString());
        assertThat(first.path("role").asText()).isEqualTo("COORDINATOR");
        assertThat(first.path("twoFactorEnabled").asBoolean()).isTrue();
        JsonNode admin = people.get(1);
        assertThat(admin.path("name").asText()).isEqualTo("Ana Admin");
        assertThat(admin.path("role").asText()).isEqualTo("ADMINISTRATOR");
        assertThat(admin.path("units").findValuesAsText("name")).containsExactly("Beta", "Unit");
        assertThat(admin.path("twoFactorEnabled").asBoolean()).isFalse();
        assertThat(admin.path("lastAccessAt").isNull()).isTrue();
        assertThat(people.toString()).doesNotContain("Zed Encerrado").doesNotContain("@");
    }

    @Test
    @DisplayName("RF-ORG-10: CA5: o Administrador recebe só a sua unidade e people nulo")
    void administratorReach() throws Exception {
        var a = tenant();
        var other = addUnit(a, "Beta", "beta-" + a.orgId(), null);
        JsonNode view = ok(who(a, Role.ADMINISTRATOR));
        assertThat(view.path("units").findValuesAsText("id")).containsExactly(a.unitId().toString()).doesNotContain(other.toString());
        assertThat(view.has("people")).isTrue();
        assertThat(view.path("people").isNull()).isTrue();
    }

    @Test
    @DisplayName("RF-ORG-10: CA6: nada de outra organização aparece, nem pela rota nem direto sob a sessão (RLS)")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        addAdministrator(b, "Bia de Outra", "ACTIVE", b.unitId());
        AccountPrincipal coordinatorB = linked(b.orgId(), Role.COORDINATOR, "overview-");
        offer(b, b.unitId(), "Judô");

        JsonNode view = ok(linked(a.orgId(), Role.COORDINATOR, "overview-"));
        assertThat(view.path("units").findValuesAsText("id")).containsExactly(a.unitId().toString());
        assertThat(view.toString()).doesNotContain(b.unitId().toString()).doesNotContain("Bia de Outra")
                .doesNotContain(coordinatorB.activeLinkId().toString()).doesNotContain("Judô");

        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            for (String table : new String[] {"unit", "unit_settings", "unit_modality", "account_link", "account_link_unit"}) {
                try (var rows = sql.executeQuery("select count(*) from " + table + " where organization_id = '" + b.orgId() + "'")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).as(table).isZero();
                }
            }
            app.rollback();
        }
    }

    @Test
    @DisplayName("RF-ORG-10: CA7: Professor e portal 403; sem sessão 401")
    void profiles() throws Exception {
        var a = tenant();
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(overview(), who(a, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(raw(overview(), null).getResponse().getStatus()).isEqualTo(401);
    }
}
