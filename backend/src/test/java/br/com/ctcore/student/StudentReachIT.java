package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-ALU-07 (R14, R15, CA21, CA22): o alcance do Administrador sobre o aluno é ter modalidade na academia dele (ativa ou encerrada); sem
 * nenhuma modalidade vale a academia de cadastro; vínculo sem academia não vê nenhum; o Coordenador alcança todos da academia. Lista, ficha e matrícula.
 */
class StudentReachIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    private UUID student(Tenant t, UUID registered, String name, String cpf) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, cpf, email, phone, postal_code, street, number, "
                + "district, city, state) values (?, ?, ?, ?, ?, date '1990-05-20', ?, 'aluno@ficticia.example', '11912345678', '01001000', 'Rua', '1', 'Centro', "
                + "'Cidade', 'SP')", id, t.orgId(), registered, name, Modalities.normalize(name), cpf);
        return id;
    }

    /** Matricula o aluno com uma modalidade (ativa ou encerrada) na unidade, com turma e plano próprios. */
    private UUID enroll(Tenant t, UUID student, UUID unit, String status, int kind) {
        UUID modality = adminJdbc().queryForList("select id from modality order by name", UUID.class).get(kind);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true) on conflict do nothing", t.orgId(), modality);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true) on conflict do nothing", t.orgId(), unit, modality);
        UUID teacher = UUID.randomUUID(), klass = UUID.randomUUID(), plan = UUID.randomUUID(), row = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key) values (?, ?, 'Professor', 'professor')", teacher, t.orgId());
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')",
                klass, t.orgId(), unit, "T" + klass, "t" + klass, modality, teacher);
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 15000, 'ACTIVE')",
                plan, t.orgId(), unit, modality, EnrollmentFixtures.planAgeRange(adminJdbc(), t.orgId(), plan), "P" + plan, "p" + plan);
        UUID enrollment = adminJdbc().queryForList("select id from enrollment where student_id = ?", UUID.class, student).stream().findFirst().orElse(null);
        if (enrollment == null) {
            enrollment = UUID.randomUUID();
            adminJdbc().update("insert into enrollment (id, organization_id, student_id, enrolled_at, due_day) values (?, ?, ?, now(), 10)", enrollment, t.orgId(), student);
        }
        // Uma modalidade ativa por tipo e aluno (D3): a segunda linha do mesmo aluno é encerrada.
        adminJdbc().update("insert into enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, "
                + "status, started_at, ended_at, next_period_start, next_due_on) "
                + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, now(), case when ? = 'ENDED' then now() end, date '2100-01-10', date '2100-01-10')",
                row, t.orgId(), enrollment, student, unit, modality, klass, plan, status, status);
        return row;
    }

    private AccountPrincipal admin(Tenant t, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    private MockHttpServletResponse get(String path, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/students" + path), who).getResponse();
    }

    private List<String> names(String query, AccountPrincipal who) throws Exception {
        MockHttpServletResponse r = get(query, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return java.util.stream.StreamSupport.stream(json.readTree(r.getContentAsString()).get("items").spliterator(), false).map(i -> i.get("name").asText()).sorted().toList(); // a ordem padrão é a criação (D3)
    }

    @Test
    @DisplayName("CA21 (RN-ALU-07): lista e ficha seguem a academia da modalidade ou, sem modalidade, a de cadastro; sem academia no vínculo, nada; Coordenador vê todos da sua")
    void reach() throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID a = t.unitId(), b = other.unitId();
        UUID active = student(t, a, "Com modalidade", "52998224725"), former = student(t, a, "Ex-aluno", "11222333000"),
                none = student(t, a, "Sem modalidade", "39053344705");
        UUID theirs = student(other, b, "Na outra", "11144477735"), theirsNone = student(other, b, "Na outra sem modalidade", "16899535009");
        enroll(t, active, a, "ACTIVE", 0);
        enroll(t, former, a, "ENDED", 0);
        enroll(other, theirs, b, "ACTIVE", 0);
        AccountPrincipal adminA = admin(t, a), adminB = admin(other, b), noUnit = admin(t), coordinator = who(t, Role.COORDINATOR);

        assertThat(names("", adminA)).containsExactly("Com modalidade", "Ex-aluno", "Sem modalidade");
        assertThat(names("", adminB)).containsExactly("Na outra", "Na outra sem modalidade");
        assertThat(names("", coordinator)).containsExactly("Com modalidade", "Ex-aluno", "Sem modalidade");
        // Unidade alheia na URL não amplia o alcance.
        assertThat(names("?unitId=" + b, adminA)).containsExactly("Com modalidade", "Ex-aluno", "Sem modalidade");
        assertThat(names("", noUnit)).isEmpty();

        // Ficha: fora do alcance, o mesmo 404 de quem não existe.
        for (UUID out : new UUID[] {theirs, theirsNone}) assertThat(get("/" + out, adminA).getStatus()).isEqualTo(404);
        for (UUID out : new UUID[] {active, former, none}) {
            assertThat(get("/" + out, noUnit).getStatus()).isEqualTo(404);
            assertThat(get("/" + out, adminB).getStatus()).isEqualTo(404);
        }
        assertThat(get("/" + theirs + "/record", adminA).getStatus()).isEqualTo(404);
        assertThat(get("/" + theirs + "/enrollment", adminA).getStatus()).isEqualTo(404);
        assertThat(get("/" + active + "/record", noUnit).getStatus()).isEqualTo(404);
        assertThat(get("/" + active + "/enrollment", noUnit).getStatus()).isEqualTo(404);
        assertThat(get("/" + theirs, adminB).getStatus()).isEqualTo(200);
        assertThat(get("/" + former, adminA).getStatus()).isEqualTo(200);
        assertThat(get("/" + none, adminA).getStatus()).isEqualTo(200);
        assertThat(get("/" + active, coordinator).getStatus()).isEqualTo(200);
        assertThat(get("/" + theirs, coordinator).getStatus()).isEqualTo(404);
        assertThat(get("/" + active, who(other, Role.COORDINATOR)).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA22 (RN-ALU-07): aluno com duas modalidades: o Administrador da academia vê e edita as duas e os dados pessoais; sem academia no vínculo, 404")
    void viewsBothEditsOwn() throws Exception {
        Tenant t = tenant();
        UUID a = t.unitId();
        UUID s = student(t, a, "Nas duas", "52998224725");
        UUID rowA = enroll(t, s, a, "ACTIVE", 0);
        // Outro tipo de modalidade, ativa (D3: um tipo ativo por aluno).
        UUID rowB = enroll(t, s, a, "ACTIVE", 1);
        AccountPrincipal adminA = admin(t, a), noUnit = admin(t);

        JsonNode enrollment = json.readTree(get("/" + s + "/enrollment", adminA).getContentAsString());
        assertThat(enrollment.get("modalities")).hasSize(2);
        for (JsonNode m : enrollment.get("modalities")) assertThat(m.get("canEdit").asBoolean()).isTrue();
        assertThat(get("/" + s + "/enrollment", noUnit).getStatus()).isEqualTo(404);
        var denied = call(MockMvcRequestBuilders.put("/api/v1/students/" + s + "/modalities/" + rowB + "/plan").contentType("application/json")
                .content("{\"planId\":\"" + adminJdbc().queryForObject("select plan_id from enrollment_modality where id = ?", UUID.class, rowB) + "\"}"), noUnit).getResponse();
        assertThat(denied.getStatus()).isEqualTo(404);
        assertThat(rowA).isNotEqualTo(rowB);

        var edit = call(MockMvcRequestBuilders.put("/api/v1/students/" + s).contentType("application/json").content(
                "{\"name\":\"Nas duas\",\"birthDate\":\"1990-05-20\",\"postalCode\":\"01001-000\",\"street\":\"Rua Nova\",\"number\":\"1\",\"district\":\"Centro\","
                        + "\"city\":\"Cidade\",\"state\":\"SP\",\"cpf\":\"52998224725\",\"email\":\"aluno@ficticia.example\",\"phone\":\"(11) 91234-5678\"}"),
                adminA).getResponse();
        assertThat(edit.getStatus()).as(edit.getContentAsString()).isEqualTo(200);
    }
}
