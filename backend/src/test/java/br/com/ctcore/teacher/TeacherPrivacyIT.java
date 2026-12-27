package br.com.ctcore.teacher;

import static br.com.ctcore.TestText.withoutRandom;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PRO-04 (#660): CPF e endereço do professor só saem para a gestão com alcance, em GET /teachers/{id} e nas respostas de POST e PUT. */
class TeacherPrivacyIT extends OrganizationBase {
    private static final String CPF = "52998224725";
    private static final String STREET = "Rua Reservada Fictícia";

    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        PostgresIT.truncateCascade(adminJdbc(), "organization", "account");
    }

    private String get(String path, AccountPrincipal who) throws Exception {
        var r = call(MockMvcRequestBuilders.get("/api/v1" + path), who).getResponse();
        return r.getStatus() + " " + r.getContentAsString();
    }

    @Test
    @DisplayName("CA5, CA6: CPF e endereço ficam fora da lista, da agenda, das turmas, do portal, da exportação e de quem não é da gestão; só a gestão com alcance os lê")
    void onlyManagementSeesCpfAndAddress() throws Exception {
        var t = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        UUID judo = adminJdbc().queryForObject("select id from modality where name = 'Judô'", UUID.class);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active, graduation_enabled) values (?, ?, true, false) "
                + "on conflict (organization_id, modality_id) do nothing", t.orgId(), judo);
        ObjectNode body = json.createObjectNode().put("name", "Ana Reservada").put("cpf", CPF).put("postalCode", "01310100").put("street", STREET)
                .put("number", "12").put("district", "Centro").put("city", "São Paulo").put("state", "SP");
        body.putArray("unitIds").add(t.unitId().toString());
        body.putArray("modalities").addObject().put("modalityId", judo.toString()).putNull("levelId").putNull("degree");
        var created = call(MockMvcRequestBuilders.request(HttpMethod.POST, "/api/v1/teachers").contentType("application/json").content(body.toString()),
                coordinator).getResponse();
        assertThat(created.getStatus()).isEqualTo(201);
        assertThat(created.getContentAsString()).contains(CPF).contains(STREET);
        String id = json.readTree(created.getContentAsString()).get("id").asText();

        UUID turma = UUID.randomUUID();
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) "
                + "values (?, ?, ?, 'Judô Adulto', 'judo adulto', ?, ?, 'ACTIVE')", turma, t.orgId(), t.unitId(), judo, UUID.fromString(id));

        // gestão com alcance: Coordenador e Administrador da unidade leem; o detalhe traz os dois
        assertThat(get("/teachers/" + id, coordinator)).startsWith("200").contains(CPF).contains(STREET);
        var admin = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(t.unitId()));
        assertThat(get("/teachers/" + id, admin)).startsWith("200").contains(CPF);
        var outside = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        assertThat(get("/teachers/" + id, outside)).startsWith("404").doesNotContain(CPF, STREET);

        // quem não é da gestão recebe 403 no detalhe, e nada do que o professor tem sai nas demais respostas
        List<String> paths = List.of("/teachers/" + id, "/teachers", "/teachers?q=Ana", "/teachers/options", "/classes", "/classes/" + turma, "/agenda",
                "/portal/students", "/portal/shell", "/portal/home", "/portal/info", "/portal/schedule", "/portal/announcements", "/portal-requests");
        for (Role role : List.of(Role.TEACHER, Role.STUDENT, Role.GUARDIAN)) {
            var other = who(t, role);
            assertThat(get("/teachers/" + id, other)).as(role.name()).startsWith("403");
            for (String path : paths) assertThat(withoutRandom(get(path, other))).as(role + " " + path).doesNotContain(CPF, STREET, "01310100");
        }
        for (String path : paths.subList(1, 6)) assertThat(get(path, coordinator)).as("coordenador " + path).startsWith("200").doesNotContain(CPF, STREET);
        assertThat(get("/agenda", coordinator)).doesNotContain(CPF, STREET);

        // exportação de dados da conta do próprio professor: só consentimento do diretório
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, password_hash, status) values (?, 'ana@privacidade.example', 'Ana', 'x', 'ACTIVE')", account);
        adminJdbc().update("update teacher set account_id = ? where id = ?", account, UUID.fromString(id));
        var self = new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.TEACHER, Set.of(t.unitId()));
        assertThat(withoutRandom(get("/auth/data-export", self))).doesNotContain(CPF, STREET, "01310100");

        // CA6: a auditoria diz só "informado" e "alterado", nunca o valor
        var logs = adminJdbc().queryForList("select coalesce(before_data::text, '') || coalesce(after_data::text, '') from audit_log where organization_id = ?",
                String.class, t.orgId());
        assertThat(logs).isNotEmpty().allSatisfy(l -> assertThat(withoutRandom(l)).doesNotContain(CPF, STREET, "01310100"));
        assertThat(logs).anySatisfy(l -> assertThat(l).contains("\"cpf\": \"informado\""));
    }
}
