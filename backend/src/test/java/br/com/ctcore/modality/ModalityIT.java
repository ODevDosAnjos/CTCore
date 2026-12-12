package br.com.ctcore.modality;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-MOD-01: listagem, ativação, pedidos, permissões, isolamento e auditoria, com banco real e a porta de uso simulada. */
class ModalityIT extends OrganizationBase {
    @Autowired ObjectMapper json;
    @MockitoBean ModalityUsage usage;

    /** O banco é compartilhado: pedidos prendem a conta por chave estrangeira e quebrariam os testes que apagam contas. */
    @AfterEach
    void cleanModalityTables() {
        adminJdbc().update("delete from modality_request");
        adminJdbc().update("delete from unit_modality");
        adminJdbc().update("delete from graduation_level");
        adminJdbc().update("delete from organization_modality");
    }

    private static MockHttpServletRequestBuilder list() {
        return MockMvcRequestBuilders.get("/api/v1/modalities");
    }

    private static MockHttpServletRequestBuilder activate(UUID id, String body) {
        return MockMvcRequestBuilders.put("/api/v1/modalities/" + id + "/activation").contentType("application/json").content(body);
    }

    private static MockHttpServletRequestBuilder requests() {
        return MockMvcRequestBuilders.get("/api/v1/modalities/requests");
    }

    private static MockHttpServletRequestBuilder ask(String body) {
        return MockMvcRequestBuilders.post("/api/v1/modalities/requests").contentType("application/json").content(body);
    }

    /** Principal com conta real, necessária para a chave estrangeira do pedido. */
    private AccountPrincipal member(Tenant t, Role role) {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Synthetic', 'ACTIVE')", account, account + "@synthetic.example");
        return new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(t.unitId()));
    }

    private MockHttpServletResponse send(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        return call(request, who).getResponse();
    }

    private JsonNode body(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString());
    }

    private UUID id(String name) {
        return adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, name);
    }

    private int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }

    @Test
    @DisplayName("CA2, CA3, CA5: lista 14 inativas, ativa duas em ordem, repete sem nova auditoria, desativa; id inexistente 404; sem active 400")
    void listAndActivate() throws Exception {
        var t = tenant();
        var coordinator = member(t, Role.COORDINATOR);
        var first = body(send(list(), coordinator));
        assertThat(first).hasSize(14);
        first.forEach(n -> assertThat(n.get("active").asBoolean()).isFalse());
        assertThat(first.get(0).get("canManage").asBoolean()).isTrue();

        var response = send(activate(id("Judô"), "{\"active\":true}"), coordinator);
        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(body(response).get("active").asBoolean()).isTrue();
        assertThat(send(activate(id("Judô"), "{\"active\":true}"), coordinator).getStatus()).isEqualTo(200);
        assertThat(audits(t, "modality.activated")).isEqualTo(1);
        send(activate(id("Boxe"), "{\"active\":true}"), coordinator);
        var after = body(send(list(), coordinator));
        List<String> active = after.findValues("active").stream().map(JsonNode::asText).toList();
        assertThat(active.stream().filter("true"::equals)).hasSize(2);
        assertThat(after.findValuesAsText("name")).isSorted();

        assertThat(body(send(activate(id("Judô"), "{\"active\":false}"), coordinator)).get("active").asBoolean()).isFalse();
        assertThat(audits(t, "modality.deactivated")).isEqualTo(1);
        assertThat(send(activate(UUID.randomUUID(), "{\"active\":true}"), coordinator).getStatus()).isEqualTo(404);
        assertThat(send(activate(id("Judô"), "{}"), coordinator).getStatus()).isEqualTo(400);
    }

    private JsonNode itemOf(JsonNode list, UUID id) {
        for (JsonNode n : list) if (n.get("id").asText().equals(id.toString())) return n;
        throw new AssertionError("modalidade fora da lista: " + id);
    }

    @Test
    @DisplayName("CA10, D1, D3: a lista traz levelCount e offeredUnits (unidades ativas que oferecem, em ordem de nome); o Administrador só as do alcance dele; outra organização não aparece")
    void levelCountAndOfferedUnits() throws Exception {
        var t = tenant();
        var other = tenant();
        var coordinator = member(t, Role.COORDINATOR);
        UUID judo = id("Judô");
        send(activate(judo, "{\"active\":true}"), coordinator);
        send(activate(judo, "{\"active\":true}"), member(other, Role.COORDINATOR));
        UUID second = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Barra', ?)", second, t.orgId(), "barra-" + second);
        for (UUID unit : new UUID[] {t.unitId(), second}) {
            adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true)", t.orgId(), unit, judo);
        }
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true)", other.orgId(), other.unitId(), judo);
        int levels = adminJdbc().queryForObject("select count(*) from graduation_level where organization_id = ? and modality_id = ?", Integer.class, t.orgId(), judo);

        var mine = itemOf(body(send(list(), coordinator)), judo);
        assertThat(mine.get("levelCount").asInt()).isEqualTo(levels);
        assertThat(json.convertValue(mine.get("offeredUnits"), List.class)).containsExactly("Barra", "Unit");
        var scoped = itemOf(body(send(list(), member(t, Role.ADMINISTRATOR))), judo);
        assertThat(json.convertValue(scoped.get("offeredUnits"), List.class)).containsExactly("Unit");
        var inactive = itemOf(body(send(list(), coordinator)), id("Boxe"));
        assertThat(inactive.get("offeredUnits")).isEmpty();
        assertThat(inactive.get("levelCount").asInt()).isZero();
        assertThat(itemOf(body(send(list(), member(other, Role.COORDINATOR))), judo).get("offeredUnits")).hasSize(1);

        adminJdbc().update("update unit set active = false where id = ?", second);
        assertThat(json.convertValue(itemOf(body(send(list(), coordinator)), judo).get("offeredUnits"), List.class)).containsExactly("Unit");
        assertThat(send(list(), member(t, Role.TEACHER)).getStatus()).isEqualTo(403);
    }

    private UUID student(Tenant t, UUID unit) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Sintético', ?, date '1990-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, t.orgId(), unit, "aluno " + id);
        return id;
    }

    private UUID klass(Tenant t, UUID unit, UUID modality, String status) {
        UUID teacher = UUID.randomUUID(), id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key) values (?, ?, 'Professor', ?)", teacher, t.orgId(), "professor " + teacher);
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, ?)",
                id, t.orgId(), unit, "T" + id, "t" + id, modality, teacher, status);
        return id;
    }

    @Test
    @DisplayName("#633 CA1, D1: activeClasses e activeStudents no alcance do perfil; matrícula encerrada e turma inativa fora; outra organização fora; inativa 0 e 0")
    void activeCounts() throws Exception {
        truncateCascade(adminJdbc(), "enrollment_modality", "enrollment", "student", "plan", "training_class", "teacher");
        try {
            var t = tenant();
            var other = tenant();
            var coordinator = member(t, Role.COORDINATOR);
            UUID judo = id("Judô");
            send(activate(judo, "{\"active\":true}"), coordinator);
            send(activate(judo, "{\"active\":true}"), member(other, Role.COORDINATOR));
            UUID barra = UUID.randomUUID();
            adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Barra', ?)", barra, t.orgId(), "barra-" + barra);
            UUID inUnit = klass(t, t.unitId(), judo, "ACTIVE"), inBarra = klass(t, barra, judo, "ACTIVE");
            klass(t, t.unitId(), judo, "INACTIVE");
            var db = adminJdbc();
            br.com.ctcore.student.EnrollmentFixtures.enroll(db, t.orgId(), student(t, t.unitId()), t.unitId(), "ACTIVE", judo, inUnit, inBarra, null);
            br.com.ctcore.student.EnrollmentFixtures.enroll(db, t.orgId(), student(t, t.unitId()), t.unitId(), "ACTIVE", judo, inUnit, null, null);
            br.com.ctcore.student.EnrollmentFixtures.enroll(db, t.orgId(), student(t, barra), barra, "ACTIVE", judo, inBarra, null, null);
            br.com.ctcore.student.EnrollmentFixtures.enroll(db, t.orgId(), student(t, t.unitId()), t.unitId(), "ENDED", judo, inUnit, null, null);
            UUID foreign = klass(other, other.unitId(), judo, "ACTIVE");
            br.com.ctcore.student.EnrollmentFixtures.enroll(db, other.orgId(), student(other, other.unitId()), other.unitId(), "ACTIVE", judo, foreign, null, null);

            var mine = itemOf(body(send(list(), coordinator)), judo);
            assertThat(mine.get("activeClasses").asInt()).isEqualTo(2);
            assertThat(mine.get("activeStudents").asInt()).isEqualTo(3);
            var scoped = itemOf(body(send(list(), member(t, Role.ADMINISTRATOR))), judo);
            assertThat(scoped.get("activeClasses").asInt()).isEqualTo(1);
            assertThat(scoped.get("activeStudents").asInt()).isEqualTo(2);
            var boxe = itemOf(body(send(list(), coordinator)), id("Boxe"));
            assertThat(boxe.get("activeClasses").asInt()).isZero();
            assertThat(boxe.get("activeStudents").asInt()).isZero();
            var foreignView = itemOf(body(send(list(), member(other, Role.COORDINATOR))), judo);
            assertThat(foreignView.get("activeClasses").asInt()).isEqualTo(1);
            assertThat(foreignView.get("activeStudents").asInt()).isEqualTo(1);
        } finally {
            truncateCascade(adminJdbc(), "enrollment_modality", "enrollment", "student", "plan", "training_class", "teacher");
        }
    }

    @Test
    @DisplayName("CA11, D2: a recusa de desativar traz, além das contagens, um item class por turma ativa")
    void inUseListsClasses() throws Exception {
        var t = tenant();
        var coordinator = member(t, Role.COORDINATOR);
        UUID judo = id("Judô");
        send(activate(judo, "{\"active\":true}"), coordinator);
        when(usage.activeClasses(judo)).thenReturn(2);
        when(usage.activeClassNames(judo)).thenReturn(List.of("Judô Adulto (Unit)", "Judô Kids (Barra)"));
        var refused = body(send(activate(judo, "{\"active\":false}"), coordinator));
        assertThat(refused.get("code").asText()).isEqualTo("MODALITY_IN_USE");
        List<String> fields = new java.util.ArrayList<>();
        refused.get("fields").forEach(f -> fields.add(f.get("field").asText() + "=" + f.get("message").asText()));
        assertThat(fields).containsExactly("activeClasses=2", "activeStudents=0", "class=Judô Adulto (Unit)", "class=Judô Kids (Barra)");
    }

    @Test
    @DisplayName("CA6: turma ou aluno ativo recusa a desativação com 409 e contagens; sem uso desativa")
    void inUse() throws Exception {
        var t = tenant();
        var coordinator = member(t, Role.COORDINATOR);
        UUID judo = id("Judô");
        send(activate(judo, "{\"active\":true}"), coordinator);
        when(usage.activeClasses(judo)).thenReturn(2);
        when(usage.activeStudents(judo)).thenReturn(5);
        var response = send(activate(judo, "{\"active\":false}"), coordinator);
        assertThat(response.getStatus()).isEqualTo(409);
        assertThat(response.getContentAsString()).contains("MODALITY_IN_USE");
        var fields = body(response).findValue("fields");
        assertThat(fields.findParents("field").stream().filter(f -> f.get("field").asText().equals("activeClasses")).findFirst().orElseThrow().get("message").asText()).isEqualTo("2");
        assertThat(fields.findParents("field").stream().filter(f -> f.get("field").asText().equals("activeStudents")).findFirst().orElseThrow().get("message").asText()).isEqualTo("5");
        assertThat(adminJdbc().queryForObject("select active from organization_modality where modality_id = ? and organization_id = ?", Boolean.class, judo, t.orgId())).isTrue();
        when(usage.activeClasses(judo)).thenReturn(0);
        when(usage.activeStudents(judo)).thenReturn(1);
        assertThat(send(activate(judo, "{\"active\":false}"), coordinator).getStatus()).isEqualTo(409);
        when(usage.activeStudents(judo)).thenReturn(0);
        assertThat(send(activate(judo, "{\"active\":false}"), coordinator).getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA7: pedido válido 201 com auditoria; tamanhos 400; duplicado aberto 409; nome do catálogo 409")
    void requestRules() throws Exception {
        var t = tenant();
        var coordinator = member(t, Role.COORDINATOR);
        var created = send(ask("{\"name\":\"Sambo\",\"note\":\"Temos turma\"}"), coordinator);
        assertThat(created.getStatus()).isEqualTo(201);
        assertThat(body(created).get("status").asText()).isEqualTo("OPEN");
        assertThat(audits(t, "modality.requested")).isEqualTo(1);
        assertThat(send(ask("{\"name\":\"a\"}"), coordinator).getStatus()).isEqualTo(400);
        assertThat(send(ask("{\"name\":\"" + "x".repeat(61) + "\"}"), coordinator).getStatus()).isEqualTo(400);
        assertThat(send(ask("{\"name\":\"Sumô\",\"note\":\"" + "x".repeat(301) + "\"}"), coordinator).getStatus()).isEqualTo(400);
        var again = send(ask("{\"name\":\"sambo\"}"), coordinator);
        assertThat(again.getStatus()).isEqualTo(409);
        assertThat(again.getContentAsString()).contains("REQUEST_ALREADY_OPEN");
        for (String name : new String[] {"judô", "Judo", "KARATE"}) {
            var r = send(ask("{\"name\":\"" + name + "\"}"), coordinator);
            assertThat(r.getStatus()).as(name).isEqualTo(409);
            assertThat(r.getContentAsString()).contains("ALREADY_IN_CATALOG");
        }
    }

    @Test
    @DisplayName("CA4: perfis e anônimo; Administrador só lê")
    void permissions() throws Exception {
        var t = tenant();
        var judo = id("Judô");
        assertThat(send(list(), null).getStatus()).isEqualTo(401);
        assertThat(send(activate(judo, "{\"active\":true}"), null).getStatus()).isEqualTo(401);
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var who = member(t, role);
            assertThat(send(activate(judo, "{\"active\":true}"), who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(send(ask("{\"name\":\"Sambo\"}"), who).getStatus()).as(role.name()).isEqualTo(403);
            var read = send(list(), who);
            assertThat(read.getStatus()).as(role.name()).isEqualTo(role == Role.ADMINISTRATOR ? 200 : 403);
            if (role == Role.ADMINISTRATOR) {
                assertThat(body(read).get(0).get("canManage").asBoolean()).isFalse();
                assertThat(send(requests(), who).getStatus()).isEqualTo(200);
            } else {
                assertThat(send(requests(), who).getStatus()).isEqualTo(403);
            }
        }
        assertThat(adminJdbc().queryForObject("select count(*) from organization_modality where organization_id = ?", Integer.class, t.orgId())).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from modality_request where organization_id = ?", Integer.class, t.orgId())).isZero();
    }

    @Test
    @DisplayName("CA8, CA9, CA10: isolamento entre organizações, pedidos do mais novo ao mais antigo, auditoria sem dados pessoais")
    void isolationAndAudit() throws Exception {
        var a = tenant();
        var b = tenant();
        var ca = member(a, Role.COORDINATOR);
        var cb = member(b, Role.COORDINATOR);
        send(activate(id("Judô"), "{\"active\":true}"), ca);
        send(activate(id("Judô"), "{\"active\":true}"), cb);
        send(activate(id("Boxe"), "{\"active\":true}"), cb);
        send(ask("{\"name\":\"Sambo\"}"), ca);
        send(ask("{\"name\":\"Sumô\"}"), ca);
        send(ask("{\"name\":\"Aikido\"}"), cb);
        var mine = body(send(requests(), ca));
        assertThat(mine).hasSize(2);
        assertThat(mine.get(0).get("name").asText()).isEqualTo("Sumô");
        assertThat(mine.get(1).get("name").asText()).isEqualTo("Sambo");
        assertThat(body(send(requests(), member(a, Role.ADMINISTRATOR))).size()).isEqualTo(2);
        assertThat(body(send(list(), ca)).findValues("active").stream().filter(JsonNode::asBoolean).count()).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from organization_modality where organization_id = ?", Integer.class, b.orgId())).isEqualTo(2);
        var audit = adminJdbc().queryForList("select actor_id::text || actor_profile || coalesce(before_data::text, '') || coalesce(after_data::text, '') "
                + "from audit_log where organization_id = ? and action like 'modality.%'", String.class, a.orgId());
        assertThat(audit).hasSize(3);
        audit.forEach(s -> assertThat(s).doesNotContain("@", "password", "token"));
    }
}
