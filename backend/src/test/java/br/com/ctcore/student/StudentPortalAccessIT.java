package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-ACE-28, RN-ACE-29 (issue 1178): a gestão convida o aluno adulto pela ficha, tira o acesso dele e corrige o e-mail, com aceite e sessão de verdade. */
class StudentPortalAccessIT extends AdultPortalBase {
    private JsonNode send(AccountPrincipal who, UUID student, int status) throws Exception {
        return api(who, "POST", "/students/" + student + "/portal-invite", null, status);
    }

    private String sent(AccountPrincipal who, UUID student) throws Exception {
        return invite(send(who, student, 200));
    }

    private JsonNode remove(AccountPrincipal who, UUID student, int status) throws Exception {
        return api(who, "POST", "/students/" + student + "/portal-access/remove", null, status);
    }

    @Test
    @DisplayName("CA1: e-mail corrigido, menor que fez 18 e cadastro rápido completado: a ficha convida o e-mail atual e, depois do aceite, o portal mostra só a pessoa")
    void invitesTheAdultWithoutAccess() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());

        UUID corrected = quick(c, t.unitId(), quickRow("Corrigido", "digitado@aluno.example")).get(0);
        edit(c, corrected, "email", "corrigido@aluno.example");

        String parent = "mae@familia.example";
        UUID grown = student(enrollChild(c, o, "Fez Dezoito", cpf(), parent));
        Cookie guardian = acceptMailed(parent);
        edit(c, grown, "email", "dezoito@aluno.example", "cpf", cpf(), "phone", "11987650000", "birthDate", BIRTH);

        UUID completed = quick(c, t.unitId(), quickRow("Completado", null)).get(0);
        assertThat(sent(c, completed)).isEqualTo("NO_EMAIL");
        edit(c, completed, "email", "completado@aluno.example");

        for (var one : List.of(List.of(corrected, "corrigido@aluno.example"), List.of(grown, "dezoito@aluno.example"), List.of(completed, "completado@aluno.example"))) {
            UUID s = (UUID) one.get(0);
            String email = (String) one.get(1);
            assertThat(access(c, s)).as(email).isNull();
            assertThat(sent(c, s)).as(email).isEqualTo("SENT");
            assertThat(codes(email)).as(email).hasSize(1);
            assertThat(count("select count(*) from email_message where to_email = ? and template = 'INVITE'", email)).isEqualTo(1);
            assertThat(linked(s)).isEqualTo(account(email));
            assertThat(access(c, s)).isEqualTo("PENDING");
            send(c, s, 409);
            Cookie session = acceptMailed(email);
            acceptTerms(session);
            assertThat(cards(session)).as(email).containsExactly(s);
            assertThat(granted(s)).last().asString().contains(account(email).toString()).doesNotContain("example");
        }
        acceptTerms(guardian); // RN-RSP-07: nada muda sozinho aos 18 anos
        assertThat(cards(guardian)).containsExactly(grown);
    }

    @Test
    @DisplayName("CA2: trocar o e-mail antes do aceite cancela o convite, encerra o vínculo e tira a marca de problema; só a caixa das letras não fecha nada")
    void emailChangeClosesTheInvite() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String wrong = "errado@aluno.example", right = "certo@aluno.example";
        UUID s = student(enrollAdult(c, offer(t, t.unitId()), "Aluno Adulto", wrong));
        String code = codes(wrong).getLast();
        edit(c, s, "email", "Errado@aluno.example");
        assertThat(invitation(code)).isEqualTo(200);
        assertThat(access(c, s)).isEqualTo("PENDING");

        adminJdbc().update("update student set email_problem_at = now() where id = ?", s);
        assertThat(edit(c, s, "phone", "11911112222").get("emailProblem").asBoolean()).isTrue();
        assertThat(edit(c, s, "email", right).get("emailProblem").asBoolean()).isFalse();
        assertThat(invitation(code)).isEqualTo(410);
        assertThat(accepting(code)).isEqualTo(410);
        assertThat(links(wrong)).isEqualTo("STUDENT:ENDED");
        assertThat(linked(s)).isNull();
        assertThat(access(c, s)).isNull();
        assertThat(sent(c, s)).isEqualTo("SENT");
        Cookie session = acceptMailed(right);
        assertThat(acceptTerms(session)).containsExactly(s);
        assertThat(cards(session)).containsExactly(s);
    }

    @Test
    @DisplayName("CA3: aceite e troca de e-mail ao mesmo tempo: quem chega primeiro vale; o aceite confirmado mantém a ligação e o acesso")
    void acceptMeetsTheEmailChange() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        for (boolean acceptFirst : new boolean[] {true, false}) {
            String email = "corrida-" + acceptFirst + "@aluno.example";
            UUID s = student(enrollAdult(c, o, "Corrida " + acceptFirst, email));
            String code = codes(email).getLast();
            var body = edited(c, s, "email", "depois-" + acceptFirst + "@aluno.example");
            java.util.concurrent.Callable<Integer> accept = () -> accepting(code), change = () -> call(at("PUT", "/students/" + s, body), c).getResponse().getStatus();
            int[] status = acceptFirst ? racing(email, accept, change) : racing(email, change, accept);
            assertThat(status).as("aceite primeiro: " + acceptFirst).containsExactly(200, acceptFirst ? 200 : 410);
            assertThat(links(email)).isEqualTo(acceptFirst ? "STUDENT:ACTIVE" : "STUDENT:ENDED");
            assertThat(linked(s)).isEqualTo(acceptFirst ? account(email) : null);
            assertThat(access(c, s)).isEqualTo(acceptFirst ? "ACTIVE" : null);
        }
    }

    @Test
    @DisplayName("CA4: tirar o acesso ativo vale na requisição seguinte, também para quem é responsável; login e outra academia continuam; o pendente perde o link")
    void removesAccess() throws Exception {
        Tenant a = tenant(), b = tenant();
        var c = coordinator(a);
        var o = offer(a, a.unitId());
        String email = "duas@aluno.example", cpf = cpf();
        UUID child = student(enrollChild(c, o, "Filho Fictício", cpf, email));
        acceptMailed(email);
        UUID self = student(enroll(c, o, person("Responsável Fictício", BIRTH, cpf, email)));
        acceptMailed(email);
        UUID elsewhere = student(enrollAdult(coordinator(b), offer(b, b.unitId()), "Responsável Fictício", email));
        Cookie session = acceptMailed(email);
        choose(session, a.orgId(), "STUDENT");
        acceptTerms(session);
        assertThat(cards(session)).containsExactly(self, child);
        UUID account = account(email), link = adminJdbc().queryForObject("select id from account_link where account_id = ? and organization_id = ? and role = 'STUDENT'", UUID.class,
                account, a.orgId());

        assertThat(id(remove(c, self, 200), "id")).isEqualTo(self);
        web(session, "GET", "/portal/students", null, 403);
        assertThat(linked(self)).isNull();
        assertThat(access(c, self)).isNull();
        assertThat(audited(self, "student.access_removed")).singleElement().asString().contains(account.toString(), link.toString()).doesNotContain("example");
        choose(session, a.orgId(), "GUARDIAN");
        assertThat(cards(session)).containsExactly(child);
        choose(session, b.orgId(), "STUDENT");
        acceptTerms(session);
        assertThat(cards(session)).containsExactly(elsewhere);
        remove(c, self, 409);

        String waiting = "espera@aluno.example";
        UUID pending = student(enrollAdult(c, o, "Convite Pendente", waiting));
        String code = codes(waiting).getLast();
        remove(c, pending, 200);
        assertThat(accepting(code)).isEqualTo(410);
        assertThat(links(waiting)).isEqualTo("STUDENT:ENDED");
        assertThat(access(c, pending)).isNull();
    }

    @Test
    @DisplayName("CA5: depois de tirar o acesso e corrigir o e-mail, só a pessoa nova entra; com o mesmo e-mail, ela volta com a senha que já tem")
    void comesBackByInvite() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String stranger = "estranho@aluno.example", right = "certo@aluno.example";
        UUID s = student(enrollAdult(c, o, "Aluno Adulto", stranger));
        Cookie wrong = acceptMailed(stranger);
        remove(c, s, 200);
        edit(c, s, "email", right);
        assertThat(sent(c, s)).isEqualTo("SENT");
        Cookie session = acceptMailed(right);
        acceptTerms(session);
        assertThat(cards(session)).containsExactly(s);
        web(wrong, "GET", "/portal/students", null, 403);

        remove(c, s, 200);
        assertThat(sent(c, s)).isEqualTo("SENT");
        assertThat(tree(call(at("GET", "/auth/invitations/" + codes(right).getLast(), null), null).getResponse(), 200).get("existingAccount").asBoolean()).isTrue();
        assertThat(cards(acceptMailed(right))).containsExactly(s);
        assertThat(linked(s)).isEqualTo(account(right));
    }

    @Test
    @DisplayName("CA6, CA16: menor, pendente, ativo, encerrado pelo prazo e anonimizado são recusados; e-mail de outra pessoa não convida nem cria conta; o quinto convite em 24 horas dá 429")
    void refusals() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        send(c, student(enrollChild(c, o, "Criança", cpf(), "resp@familia.example")), 409);

        String email = "ativo@aluno.example";
        UUID active = student(enrollAdult(c, o, "Aluno Ativo", email));
        acceptMailed(email);
        send(c, active, 409);
        adminJdbc().update("update account_link set retention_ended_at = now(), status = 'ENDED' where account_id = ?", account(email)); // o que o prazo grava (AdultPortalAccountIT)
        assertThat(access(c, active)).isEqualTo("EXPIRED");
        send(c, active, 409);
        remove(c, active, 409);
        copyLink(c, active, 409);

        UUID other = quick(c, t.unitId(), quickRow("Outra Pessoa", "resp@familia.example")).get(0);
        long accounts = count("select count(*) from account"), invites = count("select count(*) from account_invite");
        assertThat(sent(c, other)).isEqualTo("EMAIL_IN_USE");
        assertThat(count("select count(*) from account")).isEqualTo(accounts);
        assertThat(count("select count(*) from account_invite")).isEqualTo(invites);
        assertThat(linked(other)).isNull();

        UUID many = quick(c, t.unitId(), quickRow("Muitos Convites", null)).get(0);
        edit(c, many, "email", "muitos@aluno.example");
        for (int i = 0; i < 4; i++) {
            assertThat(sent(c, many)).isEqualTo("SENT");
            remove(c, many, 200);
        }
        assertThat(send(c, many, 429).toString()).contains("TOO_MANY_REQUESTS");
        assertThat(codes("muitos@aluno.example")).hasSize(4);
        assertThat(linked(many)).isNull();

        adminJdbc().update("update student set anonymized_at = now() where id = ?", many);
        assertThat(send(c, many, 409).toString()).contains("STUDENT_ANONYMIZED");
        assertThat(remove(c, many, 409).toString()).contains("STUDENT_ANONYMIZED");
    }

    @Test
    @DisplayName("CA7: conta que já existe em outra academia e conta que não existe dão a mesma resposta")
    void doesNotTellWhoHasAnAccount() throws Exception {
        Tenant a = tenant(), b = tenant();
        String known = "conhecida@aluno.example";
        enrollAdult(coordinator(b), offer(b, b.unitId()), "Pessoa De Outra", known);
        acceptMailed(known);
        var c = coordinator(a);
        List<UUID> ids = quick(c, a.unitId(), quickRow("Conhecida", null), quickRow("Desconhecida", null));
        edit(c, ids.get(0), "email", known);
        edit(c, ids.get(1), "email", "desconhecida@aluno.example");
        assertThat(send(c, ids.get(0), 200)).isEqualTo(send(c, ids.get(1), 200)).isEqualTo(json.createObjectNode().put("inviteStatus", "SENT"));
    }

    @Test
    @DisplayName("CA17: convidar e tirar o acesso: sem sessão 401; Professor, Aluno e Responsável 403; fora do alcance e outra academia 404")
    void permissionsAndIsolation() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        List<UUID> ids = quick(c, t.unitId(), quickRow("Sem Acesso", null), quickRow("Pendente", "pendente@aluno.example"));
        edit(c, ids.get(0), "email", "sem@aluno.example");
        long invites = count("select count(*) from account_invite");
        for (String path : List.of("/students/" + ids.get(0) + "/portal-invite", "/students/" + ids.get(1) + "/portal-access/remove")) {
            assertThat(call(at("POST", path, null), null).getResponse().getStatus()).as(path).isEqualTo(401);
            for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) api(as(t, role, t.unitId()), "POST", path, null, 403);
            api(as(t, Role.ADMINISTRATOR, otherUnit(t)), "POST", path, null, 404);
            api(coordinator(tenant()), "POST", path, null, 404);
        }
        assertThat(count("select count(*) from account_invite")).isEqualTo(invites);
        assertThat(access(c, ids.get(1))).isEqualTo("PENDING");

        var admin = as(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(sent(admin, ids.get(0))).isEqualTo("SENT");
        remove(admin, ids.get(1), 200);
    }
}
