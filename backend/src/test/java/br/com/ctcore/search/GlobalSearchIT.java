package br.com.ctcore.search;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-BUS-01: busca global da gestão, com banco real e RLS. As quatro permissões que a busca confere são plenas para Coordenador e Administrador (PermissionTable). */
class GlobalSearchIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    @BeforeEach
    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "organization", "account");
    }

    private UUID unit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, ?, ?, true)", id, t.orgId(), name, "u" + id.toString().substring(0, 12));
        return id;
    }

    private UUID student(Tenant t, UUID unit, String name, String cpf, String email, String phone) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, cpf, email, phone, postal_code, street, number, "
                + "district, city, state) values (?, ?, ?, ?, ?, date '2000-05-20', ?, ?, ?, '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')",
                id, t.orgId(), unit, name, Modalities.normalize(name), cpf, email, phone);
        return id;
    }

    private UUID student(Tenant t, UUID unit, String name) {
        return student(t, unit, name, null, null, null);
    }

    private UUID guardian(Tenant t, UUID student, String name, String cpf, String email, String phone) {
        UUID id = UUID.randomUUID(), account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, ?, 'ACTIVE')", account, email, name);
        adminJdbc().update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, ?, ?, ?)", id, t.orgId(), account, name, cpf, phone);
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, true)", t.orgId(), student, id);
        return id;
    }

    private UUID teacher(Tenant t, String name, String email, String phone, UUID... units) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, email, phone) values (?, ?, ?, ?, ?, ?)", id, t.orgId(), name, Modalities.normalize(name), email, phone);
        for (UUID unit : units) adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, unit);
        return id;
    }

    private UUID klass(Tenant t, UUID unit, String name) {
        UUID id = UUID.randomUUID(), teacher = teacher(t, "Mestre " + id, null, null, unit);
        UUID modality = adminJdbc().queryForList("select id from modality order by name", UUID.class).get(0);
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')",
                id, t.orgId(), unit, name, Modalities.normalize(name), modality, teacher);
        return id;
    }

    private UUID charge(Tenant t, UUID unit, UUID student, UUID payer, String due) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, description, due_on, amount_cents, status) "
                + "values (?, ?, ?, ?, ?, 'ONE_OFF', 'Uniforme', date '" + due + "', 15000, 'OPEN')", id, t.orgId(), unit, student, payer);
        return id;
    }

    private AccountPrincipal admin(Tenant t, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    private MockHttpServletResponse get(String query, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/search" + query), who).getResponse();
    }

    private JsonNode ok(String query, AccountPrincipal who) throws Exception {
        MockHttpServletResponse r = get(query, who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private static List<String> names(JsonNode group) {
        List<String> out = new ArrayList<>();
        group.forEach(i -> out.add(i.get("name").asText()));
        return out;
    }

    @Test
    @DisplayName("RF-BUS-01 CA1: acento e caixa não contam; JOA acha os dois")
    void accentAndCase() throws Exception {
        Tenant t = tenant();
        student(t, t.unitId(), "João Évora");
        student(t, t.unitId(), "Joana Silva");
        var c = who(t, Role.COORDINATOR);
        assertThat(names(ok("?q=evora", c).get("people"))).containsExactly("João Évora");
        assertThat(names(ok("?q=ÉVORA", c).get("people"))).containsExactly("João Évora");
        assertThat(names(ok("?q=JOA", c).get("people"))).containsExactlyInAnyOrder("João Évora", "Joana Silva");
    }

    @Test
    @DisplayName("RF-BUS-01 CA2: aluno por CPF (com pontuação, pelo início), e-mail e telefone; o CPF nunca vai na resposta (CA9)")
    void studentByContact() throws Exception {
        Tenant t = tenant();
        student(t, t.unitId(), "Ana Souza", "12345678901", "ana@exemplo.test", "11999990000");
        student(t, t.unitId(), "Bia Souza", "98765432100", "bia@exemplo.test", "11888880000");
        var c = who(t, Role.COORDINATOR);
        for (String q : new String[] {"123.456.789", "ana@exemplo", "99999"}) {
            assertThat(names(ok("?q=" + q, c).get("people"))).as(q).containsExactly("Ana Souza");
        }
        String body = get("?q=123.456.789", c).getContentAsString();
        assertThat(body).doesNotContain("12345678901").doesNotContain("cpf");
        JsonNode person = ok("?q=ana", c).get("people").get(0);
        assertThat(person.get("type").asText()).isEqualTo("STUDENT");
        assertThat(person.get("unitName").asText()).isEqualTo("Unit");
        assertThat(person.get("age").asInt()).isPositive();
    }

    @Test
    @DisplayName("RF-BUS-01 CA3: responsável e professor com o papel certo; 1 caractere dá 200 e tudo vazio")
    void guardianTeacherAndShortTerm() throws Exception {
        Tenant t = tenant();
        UUID s = student(t, t.unitId(), "Pedro Lima");
        guardian(t, s, "Marta Lima", "11144477735", "marta@exemplo.test", "21977770000");
        teacher(t, "Sensei Kato", "kato@exemplo.test", "31966660000", t.unitId());
        var c = who(t, Role.COORDINATOR);
        JsonNode guardian = ok("?q=marta@exemplo", c).get("people").get(0);
        assertThat(guardian.get("type").asText()).isEqualTo("GUARDIAN");
        assertThat(guardian.get("studentId").asText()).isEqualTo(s.toString());
        assertThat(guardian.get("studentName").asText()).isEqualTo("Pedro Lima");
        assertThat(ok("?q=111.444.777", c).get("people").get(0).get("name").asText()).isEqualTo("Marta Lima");
        assertThat(ok("?q=77770", c).get("people").get(0).get("type").asText()).isEqualTo("GUARDIAN");
        assertThat(ok("?q=kato@exemplo", c).get("people").get(0).get("type").asText()).isEqualTo("TEACHER");
        assertThat(ok("?q=66660", c).get("people").get(0).get("name").asText()).isEqualTo("Sensei Kato");
        JsonNode one = ok("?q=m", c);
        assertThat(one.get("people")).isEmpty();
        assertThat(one.get("peopleTotal").asLong() + one.get("classesTotal").asLong() + one.get("chargesTotal").asLong()).isZero();
    }

    @Test
    @DisplayName("RF-BUS-01 CA4: mensalidade pelo nome do aluno e pelo CPF do responsável pagador; turma pelo nome")
    void chargesAndClasses() throws Exception {
        Tenant t = tenant();
        UUID kid = student(t, t.unitId(), "Ana Lima");
        UUID payer = guardian(t, kid, "Rosa Lima", "11144477735", "rosa@exemplo.test", "21977770000");
        UUID charge = charge(t, t.unitId(), kid, payer, "2030-01-10");
        klass(t, t.unitId(), "Jiu-Jitsu Infantil");
        var c = who(t, Role.COORDINATOR);
        for (String q : new String[] {"ana lima", "111.444.777"}) {
            JsonNode charges = ok("?q=" + q, c).get("charges");
            assertThat(charges).as(q).hasSize(1);
            assertThat(charges.get(0).get("id").asText()).isEqualTo(charge.toString());
            assertThat(charges.get(0).get("studentName").asText()).isEqualTo("Ana Lima");
            assertThat(charges.get(0).get("amountCents").asLong()).isEqualTo(15000);
        }
        JsonNode classes = ok("?q=infantil", c).get("classes");
        assertThat(names(classes)).containsExactly("Jiu-Jitsu Infantil");
        assertThat(classes.get(0).get("modalityName").asText()).isNotBlank();
    }

    @Test
    @DisplayName("Issue 1192 CA12: termo com letra não procura em CPF e telefone; número vale com 3 dígitos ou mais, como na lista de Alunos")
    void digitsOnlyWhenTheTermIsANumber() throws Exception {
        Tenant t = tenant();
        UUID kid = student(t, t.unitId(), "Lia Prado", "20133344455", "lia@exemplo.test", "11920129012");
        UUID payer = guardian(t, kid, "Rui Prado", "20266677788", "rui@exemplo.test", "21920129012");
        teacher(t, "Sensei Kato", "kato@exemplo.test", "31920129012", t.unitId());
        UUID charge = charge(t, t.unitId(), kid, payer, "2030-01-10");
        var c = who(t, Role.COORDINATOR);
        for (String q : new String[] {"turma 2", "kids 1", "ana 0", "20", "12"}) {
            JsonNode r = ok("?q=" + q, c);
            assertThat(r.get("peopleTotal").asLong()).as(q).isZero();
            assertThat(r.get("chargesTotal").asLong()).as(q).isZero();
        }
        klass(t, t.unitId(), "Turma 2"); // depois: o professor da turma tem número no nome
        assertThat(names(ok("?q=turma 2", c).get("classes"))).containsExactly("Turma 2");
        for (String q : new String[] {"920129012", "(11) 92012-9012", "201.333.444", "5511920129012"}) {
            JsonNode r = ok("?q=" + q, c);
            assertThat(names(r.get("people"))).as(q).contains("Lia Prado");
            assertThat(r.get("charges").get(0).get("id").asText()).as(q).isEqualTo(charge.toString());
        }
        assertThat(ok("?q=920129012", c).get("peopleTotal").asLong()).isEqualTo(3);
        assertThat(ok("?q=202.666.777", c).get("charges")).hasSize(1);
    }

    @Test
    @DisplayName("RF-BUS-01 CA5: 7 alunos com Silva dão 5 itens e total 7; % e _ não são curinga")
    void limitAndTotal() throws Exception {
        Tenant t = tenant();
        for (int i = 1; i <= 7; i++) student(t, t.unitId(), "Aluno Silva " + i);
        var c = who(t, Role.COORDINATOR);
        JsonNode r = ok("?q=silva", c);
        assertThat(r.get("people")).hasSize(5);
        assertThat(r.get("peopleTotal").asLong()).isEqualTo(7);
        assertThat(ok("?q=%%", c).get("peopleTotal").asLong()).isZero();
        assertThat(ok("?q=__", c).get("peopleTotal").asLong()).isZero();
    }

    @Test
    @DisplayName("RF-BUS-01 CA6: nada de outra organização; o Administrador da unidade A não vê só da B")
    void isolation() throws Exception {
        Tenant a = tenant(), other = tenant();
        UUID b = unit(a, "Unidade B");
        UUID sa = student(a, a.unitId(), "Carlos Alfa");
        UUID sb = student(a, b, "Carlos Beta");
        guardian(a, sa, "Carla Alfa", "52998224725", "carla@exemplo.test", "11911110000");
        guardian(a, sb, "Carla Beta", "11144477735", "carla2@exemplo.test", "11922220000");
        teacher(a, "Carlos Prof A", null, null, a.unitId());
        teacher(a, "Carlos Prof B", null, null, b);
        klass(a, a.unitId(), "Carlos Turma A");
        klass(a, b, "Carlos Turma B");
        charge(a, a.unitId(), sa, null, "2030-01-10");
        charge(a, b, sb, null, "2030-01-10");
        student(other, other.unitId(), "Carlos Intruso");
        klass(other, other.unitId(), "Carlos Turma Alheia");

        JsonNode asCoordinator = ok("?q=carl", who(a, Role.COORDINATOR));
        assertThat(names(asCoordinator.get("people"))).hasSize(5).doesNotContain("Carlos Intruso");
        assertThat(asCoordinator.get("peopleTotal").asLong()).isEqualTo(6);
        assertThat(asCoordinator.get("classesTotal").asLong()).isEqualTo(2);
        assertThat(asCoordinator.get("chargesTotal").asLong()).isEqualTo(2);
        assertThat(get("?q=intruso", who(a, Role.COORDINATOR)).getContentAsString()).doesNotContain("Intruso");

        JsonNode asAdmin = ok("?q=carl", admin(a, a.unitId()));
        assertThat(names(asAdmin.get("people"))).containsExactlyInAnyOrder("Carlos Alfa", "Carla Alfa", "Carlos Prof A");
        assertThat(asAdmin.get("peopleTotal").asLong()).isEqualTo(3);
        assertThat(names(asAdmin.get("classes"))).containsExactly("Carlos Turma A");
        assertThat(asAdmin.get("chargesTotal").asLong()).isEqualTo(1);
        assertThat(get("?q=beta", admin(a, a.unitId())).getContentAsString()).doesNotContain("Beta");
    }

    @Test
    @DisplayName("RF-BUS-01 CA7: Professor, Aluno e Responsável levam 403 e sem sessão 401, sem dado")
    void refusedProfiles() throws Exception {
        Tenant t = tenant();
        student(t, t.unitId(), "Dado Secreto");
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            MockHttpServletResponse r = get("?q=secreto", who(t, role));
            assertThat(r.getStatus()).as(role.name()).isEqualTo(403);
            assertThat(r.getContentAsString()).doesNotContain("Secreto");
        }
        assertThat(get("?q=secreto", null).getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("RF-BUS-01 CA8: a unidade escolhida vem primeiro; unidade fora do alcance ou de outra organização é 404; resposta sem cache")
    void chosenUnitFirst() throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID b = unit(t, "Unidade B");
        student(t, t.unitId(), "Ana Primeira");
        student(t, b, "Ana Segunda");
        var c = who(t, Role.COORDINATOR);
        assertThat(names(ok("?q=ana&unitId=" + b, c).get("people"))).containsExactly("Ana Segunda", "Ana Primeira");
        assertThat(names(ok("?q=ana&unitId=" + t.unitId(), c).get("people"))).containsExactly("Ana Primeira", "Ana Segunda");
        assertThat(get("?q=ana&unitId=" + other.unitId(), c).getStatus()).isEqualTo(404);
        assertThat(get("?q=ana&unitId=" + b, admin(t, t.unitId())).getStatus()).isEqualTo(404);
        assertThat(get("?q=ana&unitId=" + UUID.randomUUID(), c).getStatus()).isEqualTo(404);
        assertThat(get("?q=ana", c).getHeader("Cache-Control")).contains("no-store");
    }
}
