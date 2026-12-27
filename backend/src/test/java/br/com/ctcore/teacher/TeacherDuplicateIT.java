package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** Issue 1184 (RN-PRO-01, RN-PRO-02, RN-PRO-03): um cadastro ativo por pessoa, o e-mail do convite e a modalidade desativada. */
class TeacherDuplicateIT extends TeacherPeopleBase {
    private static final String CPF = "52998224725", OTHER_CPF = "11144477735";

    private Map<String, Object> withCpf(String name, String email, String cpf, UUID... units) {
        Map<String, Object> m = input(name, email, units);
        m.put("cpf", cpf);
        return m;
    }

    private org.springframework.mock.web.MockHttpServletResponse create(Map<String, Object> input, AccountPrincipal who) throws Exception {
        return send(HttpMethod.POST, "/teachers", input, who);
    }

    private void cpf(UUID teacher, String cpf) {
        adminJdbc().update("update teacher set cpf = ? where id = ?", cpf, teacher);
    }

    private int teachers(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from teacher where organization_id = ?", Integer.class, t.orgId());
    }

    @Test
    @DisplayName("CA16: a modalidade desativada na academia fica no cadastro com a graduação, venha ou não no pedido, e volta ao reativar; a que ele não tinha segue 400")
    void inactiveModalityStays() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        UUID judo = modality(t, "Judô"), boxe = modality(t, "Boxe"), jj = modality(t, "Jiu-Jitsu");
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ? and modality_id = ?", t.orgId(), jj);
        UUID blue = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, 900, 'Azul Teste', '#112233', 4, false)", blue, t.orgId(), jj);
        UUID ana = teacher(t, "Ana", email(), t.unitId());
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, ?, 3)", t.orgId(), ana, jj, blue);
        adminJdbc().update("update organization_modality set active = false where organization_id = ? and modality_id in (?, ?)", t.orgId(), jj, boxe);
        String kept = "select count(*) from teacher_modality where teacher_id = ? and modality_id = ? and level_id = ? and degree = 3";

        Map<String, Object> without = input("Ana Maria", null, t.unitId());
        without.put("modalities", List.of(Map.of("modalityId", judo)));
        assertThat(body(put(ana, without, c), 200).get("modalities").findValuesAsText("name")).containsExactly("Jiu-Jitsu", "Judô");
        assertThat(adminJdbc().queryForObject(kept, Integer.class, ana, jj, blue)).isEqualTo(1);
        Map<String, Object> with = input("Ana Maria", null, t.unitId());
        with.put("modalities", List.of(Map.of("modalityId", jj)));
        body(put(ana, with, c), 200);
        assertThat(adminJdbc().queryForObject(kept, Integer.class, ana, jj, blue)).isEqualTo(1);

        with.put("modalities", List.of(Map.of("modalityId", boxe)));
        assertThat(body(put(ana, with, c), 400).toString()).contains("modalities");
        assertThat(create(with, c).getStatus()).isEqualTo(400);

        adminJdbc().update("update organization_modality set active = true where organization_id = ? and modality_id = ?", t.orgId(), jj);
        var back = body(send(HttpMethod.GET, "/teachers/" + ana, null, c), 200).get("modalities").get(0);
        assertThat(back.get("level").asText()).isEqualTo("Azul Teste");
        assertThat(back.get("degree").asInt()).isEqualTo(3);
    }

    @Test
    @DisplayName("CA17: CPF, e-mail em qualquer caixa e e-mail da conta de outro professor ativo dão 409 no campo, ao criar e ao editar; em outra academia, não")
    void refused() throws Exception {
        var t = tenant();
        var other = tenant();
        var c = coordinator(t);
        var ana = person(t, "Ana Lima", t.unitId());
        cpf(ana.teacher(), CPF);
        String contact = email();
        adminJdbc().update("update teacher set email = ? where id = ?", contact, ana.teacher());
        UUID beto = teacher(t, "Beto", email(), t.unitId());
        record Case(String field, Map<String, Object> input) {}
        for (Case k : List.of(new Case("cpf", withCpf("Caio", email(), "529.982.247-25", t.unitId())), new Case("email", input("Caio", contact.toUpperCase(), t.unitId())),
                new Case("email", input("Caio", ana.email(), t.unitId())))) {
            for (var r : List.of(create(k.input(), c), put(beto, k.input(), c))) {
                var body = body(r, 409);
                assertThat(body.get("code").asText()).isEqualTo("CONFLICT");
                assertThat(body.get("fields").findValuesAsText("field")).containsExactly(k.field());
                assertThat(body.get("fields").get(0).get("message").asText()).contains("Ana Lima");
            }
        }
        var both = body(create(withCpf("Caio", contact, CPF, t.unitId()), c), 409);
        assertThat(both.get("fields").findValuesAsText("field")).containsExactly("cpf", "email");
        assertThat(teachers(t)).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select name from teacher where id = ?", String.class, beto)).isEqualTo("Beto");

        body(create(withCpf("Caio", contact, CPF, other.unitId()), coordinator(other)), 201);
        body(put(ana.teacher(), withCpf("Ana Lima", contact, CPF, t.unitId()), c), 200); // o próprio cadastro não conta
    }

    @Test
    @DisplayName("CA17: dois cadastros iguais ao mesmo tempo: um entra e o outro é recusado no campo")
    void sameTime() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var r = crossing("unit", t.unitId(), () -> create(withCpf("Ana", email(), CPF, t.unitId()), c), () -> create(withCpf("Ana", email(), CPF, t.unitId()), c));
        assertThat(r.first().getStatus()).isEqualTo(201);
        assertThat(body(r.second(), 409).get("fields").findValuesAsText("field")).containsExactly("cpf");
        assertThat(teachers(t)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA18: quem não alcança o outro professor é mandado ao Coordenador, sem nome nem unidade; quem alcança vê o nome")
    void messageFollowsReach() throws Exception {
        var t = tenant();
        UUID b = unit(t, "Zona Sul");
        UUID ana = teacher(t, "Ana Lima", email(), b);
        cpf(ana, CPF);
        String hidden = body(create(withCpf("Caio", email(), CPF, t.unitId()), administrator(t, t.unitId())), 409).toString();
        assertThat(hidden).contains("Coordenador").doesNotContain("Ana Lima", "Zona Sul");
        assertThat(body(create(withCpf("Caio", email(), CPF, b), administrator(t, b)), 409).toString()).contains("Ana Lima");
    }

    @Test
    @DisplayName("CA19: quem foi inativado volta com cadastro e convite novos; os acessos antigos não voltam")
    void comesBack() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        administrator(t, t.unitId());
        var ana = person(t, "Ana", t.unitId());
        cpf(ana.teacher(), CPF);
        UUID teaching = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId()), managing = link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        body(deactivate(ana.teacher(), c), 200);
        UUID back = UUID.fromString(body(create(withCpf("Ana", ana.email(), CPF, t.unitId()), c), 201).get("id").asText());
        assertThat(List.of(status(teaching), status(managing))).containsExactly("ENDED", "ENDED");
        assertThat(body(send(HttpMethod.POST, "/teachers/" + back + "/access", Map.of(), c), 200).get("access").asText()).isEqualTo("PENDING");
        assertThat(List.of(status(teaching), status(managing))).containsExactly("PENDING", "ENDED");
        assertThat(adminJdbc().queryForObject("select account_id from teacher where id = ?", UUID.class, back)).isEqualTo(ana.account());
        assertThat(adminJdbc().queryForObject("select account_id from teacher where id = ?", UUID.class, ana.teacher())).isNull();
        assertThat(body(send(HttpMethod.GET, "/teachers/" + ana.teacher(), null, c), 200).get("access").asText()).isEqualTo("NONE");
    }

    @Test
    @DisplayName("CA20: trocar o e-mail antes do aceite cancela o convite; o acesso novo vai ao endereço novo; só a caixa das letras não cancela")
    void emailChangeCancelsInvite() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var ana = person(t, "Ana", t.unitId());
        UUID link = link(t, ana.account(), Role.TEACHER, "PENDING", t.unitId()), managing = link(t, ana.account(), Role.ADMINISTRATOR, "PENDING", t.unitId());
        String code = invite(t, ana.account(), link), second = invite(t, ana.account(), managing);
        body(put(ana.teacher(), input("Ana", ana.email().toUpperCase(), t.unitId()), c), 200);
        assertThat(inviteStatus(code)).isEqualTo(200);

        String fresh = email();
        assertThat(body(put(ana.teacher(), input("Ana", fresh, t.unitId()), c), 200).get("access").asText()).isEqualTo("NONE");
        assertThat(List.of(inviteStatus(code), inviteStatus(second))).containsExactly(410, 410);
        assertThat(List.of(status(link), status(managing))).containsExactly("ENDED", "ENDED");
        assertThat(body(send(HttpMethod.POST, "/teachers/" + ana.teacher() + "/access", Map.of(), c), 200).get("access").asText()).isEqualTo("PENDING");
        assertThat(adminJdbc().queryForObject("select a.email from teacher t join account a on a.id = t.account_id where t.id = ?", String.class, ana.teacher())).isEqualTo(fresh);
    }

    @Test
    @DisplayName("CA20: com o acesso aceito, trocar o contato não mexe no acesso; com ele removido, o próximo convite vai ao endereço novo")
    void emailChangeAfterAcceptance() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var ana = person(t, "Ana", t.unitId());
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId());
        assertThat(body(put(ana.teacher(), input("Ana", email(), t.unitId()), c), 200).get("access").asText()).isEqualTo("ACTIVE");
        assertThat(status(link)).isEqualTo("ACTIVE");
        body(send(HttpMethod.DELETE, "/teachers/" + ana.teacher() + "/access", null, c), 200);
        body(put(ana.teacher(), input("Ana", email(), t.unitId()), c), 200);
        assertThat(body(send(HttpMethod.POST, "/teachers/" + ana.teacher() + "/access", Map.of(), c), 200).get("access").asText()).isEqualTo("PENDING");
        assertThat(status(link)).isEqualTo("ENDED");
    }

    @Test
    @DisplayName("CA20: trocar o contato na mesma gravação que encerra o acesso também libera o próximo convite")
    void emailChangeThatEndsAccess() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        UUID b = unit(t, "B");
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", b);
        body(put(ana.teacher(), input("Ana", email(), t.unitId()), c), 200);
        assertThat(status(link)).isEqualTo("ENDED");
        assertThat(body(send(HttpMethod.POST, "/teachers/" + ana.teacher() + "/access", Map.of(), c), 200).get("access").asText()).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("CA21: CPF e e-mail de professor que também atua fora do alcance só o Coordenador muda; nome e celular, o Administrador também")
    void identityOfSharedTeacher() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        String email = email();
        UUID ana = teacher(t, "Ana", email, t.unitId(), b);
        cpf(ana, CPF);
        var admin = administrator(t, t.unitId());
        assertThat(put(ana, withCpf("Outra", email(), CPF, t.unitId()), admin).getStatus()).isEqualTo(403);
        assertThat(put(ana, withCpf("Outra", email, OTHER_CPF, t.unitId()), admin).getStatus()).isEqualTo(403);
        assertThat(adminJdbc().queryForMap("select name, email, cpf from teacher where id = ?", ana)).containsEntry("name", "Ana").containsEntry("email", email).containsEntry("cpf", CPF);
        Map<String, Object> phone = withCpf("Ana Maria", email, CPF, t.unitId());
        phone.put("phone", "11988887777");
        var saved = body(put(ana, phone, admin), 200);
        assertThat(saved.get("phone").asText()).isEqualTo("11988887777");
        assertThat(saved.path("canChangeIdentity").asBoolean(true)).isFalse();
        assertThat(body(put(ana, withCpf("Ana", email(), OTHER_CPF, t.unitId(), b), coordinator(t)), 200).path("canChangeIdentity").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("CA22: repetido antigo continua editável; quando a repetição acaba, a marca sai e o índice volta a valer")
    void oldDuplicate() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        UUID ana = teacher(t, "Ana", email(), t.unitId()), twin = teacher(t, "Ana Lima", email(), t.unitId());
        cpf(ana, CPF);
        adminJdbc().update("update teacher set cpf = ?, legacy_duplicate = true where id = ?", CPF, twin);
        String mark = "select legacy_duplicate from teacher where id = ?";
        Map<String, Object> phone = withCpf("Ana Lima", email(), CPF, t.unitId());
        phone.put("phone", "11988887777");
        body(put(twin, phone, c), 200);
        assertThat(adminJdbc().queryForObject(mark, Boolean.class, twin)).isTrue();
        body(put(twin, withCpf("Ana Lima", email(), OTHER_CPF, t.unitId()), c), 200);
        assertThat(adminJdbc().queryForObject(mark, Boolean.class, twin)).isFalse();
        assertThat(put(twin, withCpf("Ana Lima", email(), CPF, t.unitId()), c).getStatus()).isEqualTo(409);
    }

    @Test
    @DisplayName("CA23: cadastrar e dar acesso: 401, 403 e 404; o CPF ou o e-mail de professor de outra academia nunca aparece")
    void permissionsAndIsolation() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID b = unit(t, "B");
        String email = email();
        UUID ana = teacher(t, "Ana Lima", email, t.unitId());
        cpf(ana, CPF);
        record Case(AccountPrincipal who, int create, int grant) {}
        for (Case k : List.of(new Case(null, 401, 401), new Case(who(t, Role.TEACHER), 403, 403), new Case(who(t, Role.STUDENT), 403, 403), new Case(who(t, Role.GUARDIAN), 403, 403),
                new Case(administrator(t, b), 403, 404), new Case(coordinator(other), 400, 404))) {
            assertThat(create(input("Caio", email(), t.unitId()), k.who()).getStatus()).isEqualTo(k.create());
            assertThat(send(HttpMethod.POST, "/teachers/" + ana + "/access", Map.of(), k.who()).getStatus()).isEqualTo(k.grant());
        }
        assertThat(teachers(t)).isEqualTo(1);
        assertThat(body(create(withCpf("Caio", email, CPF, other.unitId()), administrator(other, other.unitId())), 201).toString()).doesNotContain("Ana Lima", ana.toString());
    }
}
