package br.com.ctcore.graduation;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.student.EnrollmentFixtures;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-GRA-01: linhas, anterior, resumo, filtros, alcance, perfis, isolamento e nenhum efeito em valores, com banco real. */
class GraduationListIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        adminJdbc().execute("truncate student_graduation, graduation_level, enrollment_modality, enrollment, student, plan, training_class, teacher, "
                + "unit_modality, organization_modality cascade");
    }

    private UUID account(String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, ?, 'ACTIVE')", id, "gra-" + id + "@example.com", name);
        return id;
    }

    private UUID unit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, t.orgId(), name, "u" + id.toString().substring(0, 12));
        return id;
    }

    private UUID modality(int kind) {
        return adminJdbc().queryForList("select id from modality order by name", UUID.class).get(kind);
    }

    private UUID level(Tenant t, int kind, int position, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true) on conflict do nothing", t.orgId(), modality(kind));
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ? and modality_id = ?", t.orgId(), modality(kind));
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, ?, ?, '#112233', 4, false)",
                id, t.orgId(), modality(kind), position, name);
        return id;
    }

    private UUID student(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, date '1990-01-01', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, t.orgId(), t.unitId(), name, Modalities.normalize(name));
        return id;
    }

    private EnrollmentFixtures.Enrolled enroll(Tenant t, UUID student, UUID unit, String status, int kind) {
        return EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, unit, status, kind, null);
    }

    private void graduation(Tenant t, UUID student, int kind, UUID level, int degree, String date, boolean origin) {
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, registered_by_account_id) "
                + "values (?, ?, ?, ?, ?, ?, ?::date, ?, false, ?)", UUID.randomUUID(), t.orgId(), student, modality(kind), level, degree, date, origin, account("Mestre Sintético"));
    }

    private MockHttpServletResponse send(String path, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/graduations" + path), who).getResponse();
    }

    private JsonNode get(String path, AccountPrincipal who) throws Exception {
        var r = send(path, who);
        assertThat(r.getStatus()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private static List<String> names(JsonNode body) {
        List<String> out = new ArrayList<>();
        body.get("items").forEach(i -> out.add(i.get("student").get("name").asText()));
        return out;
    }

    private static List<Integer> summary(JsonNode body) {
        var s = body.get("summary");
        return List.of(s.get("graduations").asInt(), s.get("degrees").asInt(), s.get("beltChanges").asInt());
    }

    @Test
    @DisplayName("CA1, CA5, CA8: origem não é linha; anterior pela data num histórico só; unidade e turma da matrícula atual; só os campos da linha")
    void rows() throws Exception {
        var t = tenant();
        UUID other = unit(t, "Zona Sul");
        UUID white = level(t, 0, 0, "Branca"), blue = level(t, 0, 1, "Azul");
        UUID ana = student(t, "Ana");
        enroll(t, ana, t.unitId(), "ENDED", 0);
        var current = enroll(t, ana, other, "ACTIVE", 0);
        graduation(t, ana, 0, white, 1, "2024-01-10", true);
        graduation(t, ana, 0, blue, 0, "2025-06-01", false);
        graduation(t, ana, 0, white, 3, "2024-09-01", false); // lançada depois, data anterior
        var body = get("", who(t, Role.COORDINATOR));
        assertThat(body.get("total").asInt()).isEqualTo(2);
        var older = body.get("items").get(0);
        var newer = body.get("items").get(1);
        assertThat(older.get("current").get("degree").asInt()).isEqualTo(3);
        assertThat(older.get("previous").get("degree").asInt()).isEqualTo(1);
        assertThat(newer.get("previous").get("name").asText()).isEqualTo("Branca");
        assertThat(newer.get("previous").get("degree").asInt()).isEqualTo(3);
        assertThat(newer.get("current").get("name").asText()).isEqualTo("Azul");
        assertThat(newer.get("achievedOn").asText()).isEqualTo("2025-06-01");
        assertThat(newer.get("unit").get("name").asText()).isEqualTo("Zona Sul");
        assertThat(newer.get("trainingClass").get("id").asText()).isEqualTo(current.klass().toString());
        assertThat(newer.get("registeredBy").asText()).isEqualTo("Mestre Sintético");
        List<String> fields = new ArrayList<>();
        newer.fieldNames().forEachRemaining(fields::add);
        assertThat(fields).containsExactlyInAnyOrder("id", "student", "unit", "modality", "trainingClass", "previous", "current", "achievedOn", "registeredBy");
    }

    @Test
    @DisplayName("CA2: modalidade com graduação desligada some da lista, do resumo e das opções; religada, volta")
    void disabled() throws Exception {
        var t = tenant();
        UUID white = level(t, 0, 0, "Branca");
        UUID ana = student(t, "Ana");
        graduation(t, ana, 0, white, 1, "2025-01-10", false);
        var coord = who(t, Role.COORDINATOR);
        assertThat(get("/options", coord).get("modalities").get(0).get("levels").get(0).get("name").asText()).isEqualTo("Branca");
        adminJdbc().update("update organization_modality set graduation_enabled = false where organization_id = ?", t.orgId());
        var off = get("", coord);
        assertThat(off.get("items")).isEmpty();
        assertThat(summary(off)).containsExactly(0, 0, 0);
        assertThat(get("/options", coord).get("modalities")).isEmpty();
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ?", t.orgId());
        assertThat(names(get("", coord))).containsExactly("Ana");
    }

    @Test
    @DisplayName("CA3, CA4: resumo do filtro inteiro em qualquer página; filtros q, modalidade, turma, nível e período; inválidos 400")
    void summaryAndFilters() throws Exception {
        var t = tenant();
        UUID white = level(t, 0, 0, "Branca"), blue = level(t, 0, 1, "Azul"), box = level(t, 1, 0, "Cinza");
        UUID joao = student(t, "João"), maria = student(t, "Maria"), pedro = student(t, "Pedro");
        var joaoClass = enroll(t, joao, t.unitId(), "ACTIVE", 0).klass();
        graduation(t, joao, 0, white, 1, "2024-01-01", true);
        graduation(t, joao, 0, white, 2, "2025-03-10", false); // novo grau
        graduation(t, maria, 0, white, 0, "2024-01-01", true);
        graduation(t, maria, 0, blue, 0, "2025-04-10", false); // troca de faixa
        graduation(t, pedro, 1, box, 0, "2025-05-10", false); // primeira, sem anterior
        var coord = who(t, Role.COORDINATOR);
        var all = get("", coord);
        assertThat(names(all)).containsExactly("Pedro", "Maria", "João");
        assertThat(summary(all)).containsExactly(3, 1, 1);
        var second = get("?page=2", coord);
        assertThat(second.get("items")).isEmpty();
        assertThat(summary(second)).containsExactly(3, 1, 1);
        assertThat(all.get("items").get(0).get("previous").isNull()).isTrue();
        assertThat(all.get("items").get(0).get("unit").isNull()).isTrue();
        assertThat(all.get("items").get(0).get("trainingClass").isNull()).isTrue();

        assertThat(names(get("?q=joao", coord))).containsExactly("João");
        assertThat(names(get("?q=%25", coord))).isEmpty();
        assertThat(names(get("?modalityId=" + modality(1), coord))).containsExactly("Pedro");
        assertThat(names(get("?modalityId=" + modality(0) + "," + modality(1), coord))).hasSize(3);
        assertThat(names(get("?classId=" + joaoClass, coord))).containsExactly("João");
        assertThat(names(get("?levelId=" + blue, coord))).containsExactly("Maria");
        assertThat(names(get("?levelId=" + blue + "," + white, coord))).containsExactly("Maria", "João");
        var april = get("?from=2025-04-01&to=2025-04-30", coord);
        assertThat(names(april)).containsExactly("Maria");
        assertThat(summary(april)).containsExactly(1, 0, 1);
        String many = String.join(",", java.util.stream.Stream.generate(() -> UUID.randomUUID().toString()).limit(51).toList());
        for (String bad : new String[] {"?from=2025-10-10&to=2025-10-01", "?from=2024-01-01&to=2025-12-31", "?from=x", "?levelId=" + many, "?classId=" + many}) {
            assertThat(send(bad, coord).getStatus()).as(bad).isEqualTo(400);
        }
    }

    @Test
    @DisplayName("CA6, CA7: Administrador só a unidade dele, também nas opções; Professor, Aluno e Responsável 403; anônimo 401; outra organização nada")
    void reachAndProfiles() throws Exception {
        var t = tenant();
        var stranger = tenant();
        UUID second = unit(t, "Zona Sul");
        UUID white = level(t, 0, 0, "Branca");
        UUID mine = student(t, "Minha"), theirs = student(t, "Alheia");
        var mineClass = enroll(t, mine, t.unitId(), "ACTIVE", 0).klass();
        var otherClass = enroll(t, theirs, second, "ACTIVE", 0).klass();
        graduation(t, mine, 0, white, 1, "2025-01-10", false);
        graduation(t, theirs, 0, white, 1, "2025-01-10", false);
        var admin = who(t, Role.ADMINISTRATOR);
        assertThat(names(get("", admin))).containsExactly("Minha");
        assertThat(summary(get("", admin))).containsExactly(1, 0, 0);
        assertThat(names(get("?unitId=" + second, admin))).containsExactly("Minha"); // a outra unidade na URL não entra
        assertThat(get("?classId=" + otherClass, admin).get("items")).isEmpty();
        assertThat(get("/options", admin).get("classes").findValuesAsText("id")).containsExactly(mineClass.toString());
        assertThat(get("/options?unitId=" + second, admin).get("classes").findValuesAsText("id")).containsExactly(mineClass.toString());
        var coord = who(t, Role.COORDINATOR);
        assertThat(names(get("", coord))).containsExactly("Alheia", "Minha");
        assertThat(get("/options", coord).get("classes")).hasSize(2);
        var nobody = new br.com.ctcore.identity.AccountPrincipal(admin.accountId(), admin.sessionId(), admin.activeLinkId(), t.orgId(), Role.ADMINISTRATOR, Set.of()).withKeys(admin.keys());
        assertThat(get("", nobody).get("items")).isEmpty();
        assertThat(get("/options", nobody).get("classes")).isEmpty();

        for (String path : new String[] {"", "/options"}) {
            for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
                assertThat(send(path, who(t, role)).getStatus()).as(role.name()).isEqualTo(403);
            }
            assertThat(send(path, null).getStatus()).isEqualTo(401);
        }
        var outside = who(stranger, Role.COORDINATOR);
        assertThat(get("", outside).get("items")).isEmpty();
        assertThat(get("?classId=" + mineClass, outside).get("items")).isEmpty();
        assertThat(get("/options", outside).get("modalities")).isEmpty();
        assertThat(get("/options", outside).get("classes")).isEmpty();
        assertThat(get("", new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of())).get("items"))
                .isEmpty();
    }

    @Test
    @DisplayName("CA9, CA10: consultar não mexe em matrícula nem cobrança e não traz valor; matrícula encerrada continua")
    void readOnly() throws Exception {
        var t = tenant();
        UUID white = level(t, 0, 0, "Branca");
        UUID ana = student(t, "Ana");
        enroll(t, ana, t.unitId(), "ENDED", 0);
        graduation(t, ana, 0, white, 1, "2025-01-10", false);
        String state = "select coalesce((select string_agg(e::text, '' order by e.id) from enrollment_modality e), '') || "
                + "coalesce((select string_agg(p::text, '' order by p.id) from plan p), '') || (select count(*) from charge)";
        String before = adminJdbc().queryForObject(state, String.class);
        var coord = who(t, Role.COORDINATOR);
        var body = get("", coord);
        assertThat(names(body)).containsExactly("Ana");
        assertThat(body.toString()).doesNotContainIgnoringCase("cents").doesNotContain("value");
        assertThat(adminJdbc().queryForObject(state, String.class)).isEqualTo(before);
        for (var write : List.of(MockMvcRequestBuilders.put("/api/v1/graduations"),
                MockMvcRequestBuilders.delete("/api/v1/graduations"), MockMvcRequestBuilders.post("/api/v1/graduations/options"))) {
            assertThat(call(write, coord).getResponse().getStatus()).isEqualTo(405);
        }
    }
}
