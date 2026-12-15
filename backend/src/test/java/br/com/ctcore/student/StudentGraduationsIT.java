package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-GRA-04: linha do tempo de graduações da ficha: ordem, selos, modalidades, perfis, alcance e isolamento entre organizações. */
class StudentGraduationsIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        adminJdbc().execute("truncate student_graduation, graduation_level cascade");
        EnrollmentFixtures.clean(adminJdbc());
        adminJdbc().update("delete from account where email like '%.example'");
    }

    private UUID student(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, ?, '01001000', 'Rua Um', '1', 'Centro', 'São Paulo', 'SP')", id, t.orgId(), t.unitId(), name, Modalities.normalize(name),
                LocalDate.of(1990, 1, 1));
        return id;
    }

    private UUID account(String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, ?, 'ACTIVE')", id, id + "@gestao.example", name);
        return id;
    }

    private UUID level(Tenant t, UUID modality, int position, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, secondary_color, max_degree, kids) "
                + "values (?, ?, ?, ?, ?, '#112233', '#445566', 4, false)", id, t.orgId(), modality, position, name);
        return id;
    }

    private UUID graduation(Tenant t, UUID student, UUID modality, UUID level, int degree, String date, boolean origin, UUID by, String createdAt, String corrects, boolean corrected) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, "
                + "registered_by_account_id, created_at, corrects_id, corrected, correction_reason_code) values (?, ?, ?, ?, ?, ?, ?::date, ?, false, ?, ?::timestamptz, ?::uuid, ?, "
                + "case when ?::uuid is null then null else 'WRONG_DATE' end)", id, t.orgId(), student, modality, level, degree, date, origin, by, createdAt + "T00:00:00Z",
                corrects, corrected, corrects);
        return id;
    }

    private JsonNode get(UUID student, AccountPrincipal who, int status) throws Exception {
        MockHttpServletResponse r = call(MockMvcRequestBuilders.get("/api/v1/students/" + student + "/graduations"), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return status == 200 ? json.readTree(r.getContentAsString()) : null;
    }

    private UUID graduable(Tenant t, int kind) {
        UUID modality = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), kind);
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ? and modality_id = ?", t.orgId(), modality);
        return modality;
    }

    @Test
    @DisplayName("CA1, CA2: modalidades com graduação, da mais recente para a mais antiga, com origem, selos, correção e quem registrou; desligada e sem registro ficam de fora")
    void timeline() throws Exception {
        Tenant t = tenant();
        UUID s = student(t, "Ana");
        UUID by = account("Coordenadora Sintética");
        UUID jiu = graduable(t, 0), judo = graduable(t, 1), off = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 2);
        UUID white = level(t, jiu, 0, "Branca"), blue = level(t, jiu, 1, "Azul"), yellow = level(t, judo, 0, "Amarela"), green = level(t, off, 0, "Verde");
        for (UUID m : new UUID[] {jiu, judo, off}) {
            EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), s, t.unitId(), m == off ? "ENDED" : "ACTIVE", m, EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), m,
                    EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), null)), null, null);
        }
        graduation(t, s, jiu, white, 0, null, true, by, "2020-01-01", null, false);
        UUID wrong = graduation(t, s, jiu, blue, 2, "2027-03-01", false, by, "2027-03-01", null, true);
        UUID fixed = graduation(t, s, jiu, blue, 3, "2027-03-01", false, by, "2027-03-02", wrong.toString(), false);
        graduation(t, s, judo, yellow, 0, "2026-05-01", false, by, "2026-05-01", null, false);
        graduation(t, s, off, green, 0, "2026-05-01", true, by, "2026-05-01", null, false);

        JsonNode body = get(s, who(t, Role.COORDINATOR), 200);
        assertThat(body.get("canCorrect").asBoolean()).isTrue();
        assertThat(body.get("modalities").findValuesAsText("name")).doesNotContain("Verde");
        assertThat(body.get("modalities")).hasSize(2);
        JsonNode items = null;
        for (JsonNode m : body.get("modalities")) if (m.get("modality").get("id").asText().equals(jiu.toString())) items = m.get("items");
        assertThat(items).hasSize(3);
        // Empate de data: a criação mais nova primeiro; a origem sem data por último.
        assertThat(java.util.stream.StreamSupport.stream(items.spliterator(), false).map(i -> i.get("id").asText()).toList()).startsWith(fixed.toString(), wrong.toString());
        assertThat(items.get(0).get("correction").asBoolean()).isTrue();
        assertThat(items.get(0).get("corrected").asBoolean()).isFalse();
        assertThat(items.get(0).get("reason").get("code").asText()).isEqualTo("WRONG_DATE");
        assertThat(items.get(0).get("registeredBy").get("name").asText()).isEqualTo("Coordenadora Sintética");
        assertThat(items.get(0).get("level").get("name").asText()).isEqualTo("Azul");
        assertThat(items.get(1).get("corrected").asBoolean()).isTrue();
        assertThat(items.get(1).get("reason").isNull()).isTrue();
        assertThat(items.get(2).get("origin").asBoolean()).isTrue();
        assertThat(items.get(2).get("hasProof").asBoolean()).isFalse();

        // Aluno sem registro: lista vazia (matrícula encerrada continua consultável).
        assertThat(get(student(t, "Bia"), who(t, Role.COORDINATOR), 200).get("modalities")).isEmpty();
    }

    @Test
    @DisplayName("CA8: Professor com a ficha lê sem corrigir; fora das turmas 404; Aluno e Responsável 403; anônimo 401; Administrador com o alcance; outra organização 404")
    void profiles() throws Exception {
        Tenant t = tenant(), other = tenant();
        adminJdbc().update("update unit_settings set teacher_permissions = '{true,true,true,true,true}'::boolean[] where unit_id = ?", t.unitId());
        UUID s = student(t, "Ana"), loose = student(t, "Solta");
        UUID by = account("Coordenadora Sintética");
        UUID jiu = graduable(t, 0);
        UUID white = level(t, jiu, 0, "Branca");
        AccountPrincipal prof = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.TEACHER, Set.of(t.unitId()));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", prof.accountId(), prof.accountId() + "@prof.example");
        UUID teacher = EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), prof.accountId());
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), s, t.unitId(), "ACTIVE", jiu, EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), jiu, teacher), null, teacher);
        graduation(t, s, jiu, white, 0, "2026-05-01", false, by, "2026-05-01", null, false);

        JsonNode read = get(s, prof, 200);
        assertThat(read.get("canCorrect").asBoolean()).isFalse();
        assertThat(read.get("modalities").get(0).get("items")).hasSize(1);
        get(loose, prof, 404);
        get(s, who(t, Role.STUDENT), 403);
        get(s, who(t, Role.GUARDIAN), 403);
        get(s, null, 401);
        adminJdbc().update("update unit_settings set teacher_permissions = '{false,false,false,false,false}'::boolean[] where unit_id = ?", t.unitId());
        get(s, prof, 403);

        AccountPrincipal admin = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(t.unitId()));
        AccountPrincipal elsewhere = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        assertThat(get(s, admin, 200).get("modalities")).hasSize(1);
        get(s, elsewhere, 404);
        get(s, who(other, Role.COORDINATOR), 404);
        get(UUID.randomUUID(), who(t, Role.COORDINATOR), 404);
    }
}
