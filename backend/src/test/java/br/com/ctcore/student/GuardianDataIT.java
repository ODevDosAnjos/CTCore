package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-RSP-08, RN-ACE-29 (issue 1178): a gestão corrige os dados do responsável e tira o acesso dele, com aceite e sessão de verdade. */
class GuardianDataIT extends AdultPortalBase {
    @Autowired EmailProblems problems;
    @Autowired MajorityNoticeJob majority;

    private UUID guardian(UUID student) {
        return adminJdbc().queryForObject("select guardian_id from student_guardian where student_id = ?", UUID.class, student);
    }

    private static String path(UUID student, UUID guardian, String rest) {
        return "/students/" + student + "/guardians/" + guardian + rest;
    }

    private JsonNode data(AccountPrincipal who, UUID student) throws Exception {
        return api(who, "GET", path(student, guardian(student), "/data"), null, 200);
    }

    private ObjectNode body(AccountPrincipal who, UUID student, String... fields) throws Exception {
        JsonNode now = data(who, student);
        ObjectNode put = json.createObjectNode();
        for (String f : List.of("name", "cpf", "email", "phone")) put.set(f, now.get(f));
        for (int i = 0; i < fields.length; i += 2) put.put(fields[i], fields[i + 1]);
        return put;
    }

    private JsonNode correct(AccountPrincipal who, UUID student, int status, String... fields) throws Exception {
        return api(who, "PUT", path(student, guardian(student), "/data"), body(who, student, fields), status);
    }

    private JsonNode remove(AccountPrincipal who, UUID student, int status) throws Exception {
        return api(who, "POST", path(student, guardian(student), "/access/remove"), null, status);
    }

    private int resend(AccountPrincipal who, UUID student) throws Exception {
        return call(at("POST", path(student, guardian(student), "/invite"), null), who).getResponse().getStatus();
    }

    private ObjectNode linking(String cpf, String email) {
        return json.createObjectNode().put("name", "Responsável Fictício").put("cpf", cpf).put("email", email).put("phone", "11987654322").put("reason", "GUARDIAN_ADDED");
    }

    private JsonNode link(AccountPrincipal who, UUID student, String cpf, String email, int status) throws Exception {
        return api(who, "POST", "/students/" + student + "/guardians", linking(cpf, email), status);
    }

    private String guardianAccess(AccountPrincipal who, UUID student) throws Exception {
        return api(who, "GET", "/students/" + student + "/record", null, 200).at("/guardians/0/access").asText();
    }

    private List<String> mails(String email) {
        return adminJdbc().queryForList("select template from email_message where lower(to_email) = lower(?) and status <> 'SKIPPED' order by created_at, id", String.class, email);
    }

    @Test
    @DisplayName("CA8: nome, celular e CPF corrigidos valem para todos os alunos, com auditoria sem dado pessoal em cada um; sem mudança nada é gravado")
    void correctsNamePhoneAndCpf() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "mae@familia.example", cpf = cpf(), next = cpf();
        UUID one = student(enrollChild(c, o, "Filha Um", cpf, email)), two = student(enrollChild(c, o, "Filha Dois", cpf, email));
        acceptMailed(email);

        JsonNode before = data(c, one);
        assertThat(before.get("cpf").asText()).isEqualTo(cpf);
        assertThat(before.get("otherStudents").asInt()).isEqualTo(1);
        assertThat(before.get("canChangeIdentity").asBoolean()).isTrue();
        assertThat(call(at("GET", path(one, guardian(one), "/data"), null), c).getResponse().getHeader("Cache-Control")).contains("no-store");
        correct(c, one, 200);
        assertThat(audited(one, "student.guardian_updated")).isEmpty();

        JsonNode detail = correct(c, one, 200, "name", "Nome Corrigido", "phone", "(11) 91234-5678", "cpf", next);
        assertThat(detail.at("/guardians/0/name").asText()).isEqualTo("Nome Corrigido");
        assertThat(detail.at("/guardians/0/access").asText()).isEqualTo("ACTIVE");
        for (UUID s : List.of(one, two)) {
            JsonNode g = api(c, "GET", "/students/" + s + "/record", null, 200).at("/guardians/0");
            assertThat(g.get("name").asText()).isEqualTo("Nome Corrigido");
            assertThat(g.get("phone").asText()).isEqualTo("11912345678");
            assertThat(g.has("cpf")).isFalse();
            assertThat(audited(s, "student.guardian_updated")).singleElement().asString().contains("alterado", guardian(s).toString())
                    .doesNotContain("Corrigido", next, cpf, "91234", "example", "accountId");
        }
        assertThat(data(c, two).get("cpf").asText()).isEqualTo(next);
        assertThat(api(c, "GET", "/students/" + one + "/history", null, 200).toString()).contains("student.guardian_updated");
        for (String[] bad : new String[][] {{"name", "A"}, {"cpf", "11111111111"}, {"email", "sem-arroba"}, {"phone", "123"}, {"cpf", null}}) correct(c, one, 400, bad);
    }

    @Test
    @DisplayName("CA9: com acesso pendente, o e-mail novo recebe o convite e só ele vê os filhos; a conta antiga não muda nem perde a outra academia")
    void correctsThePendingEmail() throws Exception {
        Tenant t = tenant(), other = tenant();
        var c = coordinator(t);
        String wrong = "errado@familia.example", right = "certo@familia.example";
        UUID elsewhere = student(enrollChild(coordinator(other), offer(other, other.unitId()), "Filho De Outra", cpf(), wrong));
        Cookie stranger = acceptMailed(wrong);
        UUID child = student(enrollChild(c, offer(t, t.unitId()), "Filha Fictícia", cpf(), wrong));
        String code = codes(wrong).getLast();
        UUID old = account(wrong);

        JsonNode detail = correct(c, child, 200, "email", right);
        assertThat(detail.at("/guardians/0/email").asText()).isEqualTo(right);
        assertThat(detail.at("/guardians/0/access").asText()).isEqualTo("PENDING");
        assertThat(accepting(code)).isEqualTo(410);
        assertThat(count("select count(*) from account_link where account_id = ? and organization_id = ? and status = 'ENDED'", old, t.orgId())).isEqualTo(1);
        assertThat(account(wrong)).isEqualTo(old);
        assertThat(codes(right)).hasSize(1);
        assertThat(audited(child, "student.guardian_updated")).singleElement().asString().contains(old.toString(), account(right).toString()).doesNotContain("example");

        acceptTerms(stranger);
        assertThat(cards(stranger)).containsExactly(elsewhere);
        Cookie session = acceptMailed(right);
        assertThat(acceptTerms(session)).containsExactly(child);
        assertThat(cards(session)).containsExactly(child);
    }

    @Test
    @DisplayName("CA9: só a caixa das letras não é troca de e-mail; aceite e troca ao mesmo tempo: quem chega primeiro vale e o outro não grava nada")
    void acceptMeetsTheCorrection() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        for (boolean acceptFirst : new boolean[] {true, false}) {
            String email = "corrida-" + acceptFirst + "@familia.example", next = "depois-" + acceptFirst + "@familia.example";
            UUID child = student(enrollChild(c, o, "Criança " + acceptFirst, cpf(), email));
            String code = codes(email).getLast();
            correct(c, child, 200, "email", " " + email.toUpperCase(java.util.Locale.ROOT));
            assertThat(invitation(code)).isEqualTo(200);
            var put = body(c, child, "email", next, "name", "Nome Novo");
            UUID guardian = guardian(child);
            java.util.concurrent.Callable<Integer> accept = () -> accepting(code), change = () -> call(at("PUT", path(child, guardian, "/data"), put), c).getResponse().getStatus();
            int[] status = acceptFirst ? racing(email, accept, change) : racing(email, change, accept);
            assertThat(status).as("aceite primeiro: " + acceptFirst).containsExactly(200, acceptFirst ? 409 : 410);
            JsonNode now = data(c, child);
            assertThat(now.get("email").asText()).isEqualTo(acceptFirst ? email : next);
            assertThat(now.get("name").asText()).isEqualTo(acceptFirst ? "Responsável Fictício" : "Nome Novo");
            assertThat(now.get("access").asText()).isEqualTo(acceptFirst ? "ACTIVE" : "PENDING");
            assertThat(count("select count(*) from account where email = ?", next)).isEqualTo(acceptFirst ? 0 : 1);
        }
    }

    @Test
    @DisplayName("CA10: depois da troca, lembrete, recibo, comunicado e aviso dos 18 anos vão para o endereço novo e a marca de problema sai")
    void everyoneWritesToTheNewAddress() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String wrong = "volta@familia.example", right = "chega@familia.example";
        var done = enrollChild(c, offer(t, t.unitId()), "Filha Fictícia", cpf(), wrong);
        UUID child = student(done);
        String charge = done.at("/charges/0/id").asText();
        problems.mark(t.orgId(), wrong);
        assertThat(api(c, "GET", "/students/" + child + "/record", null, 200).at("/guardians/0/emailProblem").asBoolean()).isTrue();
        long before = mails(wrong).size();

        assertThat(correct(c, child, 200, "email", right).at("/guardians/0/emailProblem").asBoolean()).isFalse();
        var reminder = json.createObjectNode();
        reminder.putArray("chargeIds").add(charge);
        assertThat(api(c, "POST", "/charges/reminders", reminder, 200).toString()).contains("\"SENT\"").doesNotContain("EMAIL_PROBLEM");
        api(c, "POST", "/charges/" + charge + "/payments", json.createObjectNode().put("method", "CASH").put("sendReceipt", true), 201);
        var notice = json.createObjectNode().put("targetKind", "UNIT").put("unitId", t.unitId().toString()).put("type", "GENERAL").put("title", "Aviso").put("body", "Texto do aviso");
        notice.putArray("channels").add("PORTAL").add("EMAIL");
        api(c, "POST", "/announcements", notice, 201);
        adminJdbc().update("update student set birth_date = ?, created_at = ?::timestamptz - interval '1 year' where id = ?",
                java.sql.Date.valueOf(PortalClock.today("America/Sao_Paulo").minusYears(18)), PortalClock.stamp(), child);
        assertThat(majority.runOnce()).isEqualTo(1);

        assertThat(mails(right)).contains("INVITE", "REMINDER_DUE", "PAYMENT_CONFIRMED", "ANNOUNCEMENT", "STUDENT_MAJORITY");
        assertThat(mails(wrong)).hasSize((int) before);
    }

    @Test
    @DisplayName("CA11: com acesso ativo o e-mail é da pessoa: 409 sem gravar nada, nem os outros campos")
    void keepsTheActiveLogin() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "ativa@familia.example";
        UUID child = student(enrollChild(c, offer(t, t.unitId()), "Filha Fictícia", cpf(), email));
        assertThat(data(c, child).get("canChangeEmail").asBoolean()).isTrue();
        assertThat(data(c, child).get("canRemoveAccess").asBoolean()).isFalse();
        acceptMailed(email);
        JsonNode now = data(c, child);
        assertThat(now.get("access").asText()).isEqualTo("ACTIVE");
        assertThat(now.get("canChangeEmail").asBoolean()).isFalse();
        assertThat(now.get("canRemoveAccess").asBoolean()).isTrue();
        assertThat(correct(c, child, 409, "email", "outra@familia.example", "name", "Nome Novo").toString()).contains("\"CONFLICT\"");
        assertThat(data(c, child)).isEqualTo(now);
        assertThat(count("select count(*) from account where email = 'outra@familia.example'")).isZero();
    }

    @Test
    @DisplayName("CA12: CPF ou e-mail de outro responsável, ou de aluno adulto com outro CPF, é recusado ao corrigir e ao vincular; o convite aberto continua; aluno sem CPF passa")
    void neverJoinsTwoPeople() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "mae@familia.example", otherCpf = cpf(), otherEmail = "pai@familia.example", adult = "adulto@aluno.example", father = "rapido@familia.example";
        UUID child = student(enrollChild(c, o, "Filha Fictícia", cpf(), email));
        enrollChild(c, o, "Filho De Outro", otherCpf, otherEmail);
        enrollAdult(c, o, "Aluno Adulto", adult);
        String code = codes(email).getLast();
        JsonNode before = data(c, child);
        for (String[] taken : new String[][] {{"cpf", otherCpf}, {"email", otherEmail}, {"email", adult}, {"cpf", otherCpf, "email", otherEmail}}) {
            assertThat(correct(c, child, 409, taken).toString()).contains("GUARDIAN_CONFLICT").doesNotContain("Filho De Outro", "Aluno Adulto");
        }
        assertThat(data(c, child)).isEqualTo(before);
        assertThat(invitation(code)).isEqualTo(200);
        assertThat(audited(child, "student.guardian_updated")).isEmpty();

        UUID grown = quick(c, t.unitId(), quickRow("Outro Aluno", null), quickRow("Pai Rápido", father)).get(0);
        assertThat(link(c, grown, cpf(), adult, 409).toString()).contains("GUARDIAN_CONFLICT");
        link(c, grown, cpf(), father, 200);
    }

    @Test
    @DisplayName("CA13: o Auxiliar da academia corrige os dados para todos os alunos do responsável; sem academia no vínculo, 404 e nada muda")
    void changesEveryStudent() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "mae@familia.example", cpf = cpf();
        UUID near = student(enrollChild(c, offer(t, t.unitId()), "Filha Um", cpf, email)), away = student(enrollChild(c, offer(t, t.unitId()), "Filho Dois", cpf, email));
        var admin = as(t, Role.ADMINISTRATOR, t.unitId());
        JsonNode seen = data(admin, near);
        assertThat(seen.get("canChangeIdentity").asBoolean()).isTrue();
        assertThat(seen.get("canChangeEmail").asBoolean()).isTrue();
        assertThat(seen.get("otherStudents").asInt()).isEqualTo(1);
        assertThat(seen.toString()).doesNotContain("Filho Dois", away.toString());

        var noUnit = as(t, Role.ADMINISTRATOR);
        for (String[] field : new String[][] {{"cpf", cpf()}, {"email", "nova@familia.example"}}) {
            api(noUnit, "PUT", path(near, guardian(near), "/data"), body(c, near, field[0], field[1], "name", "Não Grava"), 404);
        }
        assertThat(data(c, away).get("name").asText()).isEqualTo("Responsável Fictício");
        correct(admin, near, 200, "name", "Nome Certo", "phone", "11900001111");
        assertThat(data(c, away).get("name").asText()).isEqualTo("Nome Certo");
        correct(admin, near, 200, "cpf", cpf());
        correct(c, near, 200, "email", "nova@familia.example");
        acceptMailed("nova@familia.example");
        remove(noUnit, near, 404);
        assertThat(guardianAccess(c, near)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("CA14: tirar o acesso do único responsável do menor vale na hora e mantém o vínculo; depois o e-mail é corrigido ou o mesmo é convidado de novo")
    void removesTheOnlyGuardiansAccess() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String stranger = "estranho@familia.example", right = "certo@familia.example";
        UUID child = student(enrollChild(c, offer(t, t.unitId()), "Filha Fictícia", cpf(), stranger));
        remove(c, child, 409); // pendente: corrige-se o e-mail
        Cookie wrong = acceptMailed(stranger);
        acceptTerms(wrong);
        assertThat(cards(wrong)).containsExactly(child);

        assertThat(remove(c, child, 200).at("/guardians/0/access").asText()).isEqualTo("ENDED");
        web(wrong, "GET", "/portal/students", null, 403);
        assertThat(count("select count(*) from student_guardian where student_id = ? and financial", child)).isEqualTo(1);
        assertThat(guardianAccess(c, child)).isEqualTo("ENDED");
        assertThat(audited(child, "student.guardian_access_removed")).singleElement().asString().contains(guardian(child).toString()).doesNotContain("example");
        assertThat(call(at("POST", path(child, guardian(child), "/invite/link"), null), c).getResponse().getStatus()).isEqualTo(409);

        assertThat(resend(c, child)).isEqualTo(204);
        assertThat(guardianAccess(c, child)).isEqualTo("PENDING");
        acceptMailed(stranger);
        assertThat(guardianAccess(c, child)).isEqualTo("ACTIVE");
        remove(c, child, 200);
        correct(c, child, 200, "email", right);
        assertThat(cards(acceptWithTerms(right))).containsExactly(child);
        web(wrong, "GET", "/portal/students", null, 403);
    }

    private Cookie acceptWithTerms(String email) throws Exception {
        Cookie session = acceptMailed(email);
        acceptTerms(session);
        return session;
    }

    @Test
    @DisplayName("CA14: o responsável que também treina com a mesma conta não perde os filhos só pelo vínculo: tirar o acesso e trocar o e-mail são recusados")
    void guardianWhoTrains() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "pai@familia.example", cpf = cpf();
        UUID child = student(enrollChild(c, o, "Filho Fictício", cpf, email));
        enroll(c, o, person("Responsável Fictício", BIRTH, cpf, email));
        acceptMailed(email); // como aluno; o convite de responsável segue pendente
        assertThat(data(c, child).get("canChangeEmail").asBoolean()).isFalse();
        correct(c, child, 409, "email", "outro@familia.example");
        accept(codes(email).getFirst());
        assertThat(data(c, child).get("canRemoveAccess").asBoolean()).isFalse();
        remove(c, child, 409);
        assertThat(guardianAccess(c, child)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("CA15: o responsável desligado de todos os alunos volta com o mesmo CPF e outro e-mail; se ainda tem aluno, é conflito")
    void comesBackWithAnotherEmail() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        List<UUID> adults = quick(c, t.unitId(), quickRow("Aluno Um", null), quickRow("Aluno Dois", null));
        String cpf = cpf(), old = "antigo@familia.example", next = "novo@familia.example";
        link(c, adults.get(0), cpf, old, 200);
        UUID guardian = guardian(adults.get(0));
        problems.mark(t.orgId(), old);
        assertThat(link(c, adults.get(1), cpf, next, 409).toString()).contains("GUARDIAN_CONFLICT");
        api(c, "POST", path(adults.get(0), guardian, "/unlink"), json.createObjectNode().put("reason", "GUARDIAN_REMOVED"), 200);

        JsonNode back = link(c, adults.get(1), cpf, next, 200).at("/guardians/0");
        assertThat(back.get("guardianId").asText()).isEqualTo(guardian.toString());
        assertThat(back.get("email").asText()).isEqualTo(next);
        assertThat(back.get("emailProblem").asBoolean()).isFalse();
        assertThat(cards(acceptWithTerms(next))).containsExactly(adults.get(1));
        assertThat(links(old)).isEqualTo("GUARDIAN:ENDED");
    }

    @Test
    @DisplayName("CA16: acesso encerrado pelo prazo do ex-aluno aparece como tal; convidar, trocar o e-mail e tirar o acesso são recusados")
    void endedByRetention() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "ex@familia.example";
        UUID child = student(enrollChild(c, offer(t, t.unitId()), "Ex Aluna", cpf(), email));
        acceptMailed(email);
        end(c, child, api(c, "GET", "/students/" + child + "/enrollment", null, 200).at("/modalities/0/id").asText());
        adminJdbc().update("update enrollment_modality set ended_at = ended_at - interval '13 months', started_at = started_at - interval '14 months' where student_id = ?", child);
        assertThat(retention.runOnce()).isEqualTo(1);

        assertThat(guardianAccess(c, child)).isEqualTo("EXPIRED");
        JsonNode now = data(c, child);
        assertThat(now.get("access").asText()).isEqualTo("EXPIRED");
        assertThat(now.get("canChangeEmail").asBoolean()).isFalse();
        assertThat(now.get("canRemoveAccess").asBoolean()).isFalse();
        assertThat(resend(c, child)).isEqualTo(409);
        correct(c, child, 409, "email", "nova@familia.example");
        remove(c, child, 409);
        correct(c, child, 200, "name", "Nome Certo");
        assertThat(codes(email)).hasSize(1);
    }

    @Test
    @DisplayName("RN-ACE-29: são quatro convites por dia por pessoa na academia, também ao corrigir o e-mail; o quinto dá 429 sem gravar nada")
    void dailyQuota() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String a = "a@familia.example", b = "b@familia.example";
        UUID child = student(enrollChild(c, offer(t, t.unitId()), "Filha Fictícia", cpf(), a));
        for (int i = 0; i < 3; i++) {
            correct(c, child, 200, "email", b);
            correct(c, child, 200, "email", a);
        }
        correct(c, child, 200, "email", b);
        correct(c, child, 429, "email", a, "name", "Não Grava");
        assertThat(data(c, child).get("email").asText()).isEqualTo(b);
        assertThat(data(c, child).get("name").asText()).isEqualTo("Responsável Fictício");
        assertThat(invitation(codes(b).getLast())).isEqualTo(200);
    }

    @Test
    @DisplayName("CA17: rotas do responsável: sem sessão 401; Professor, Aluno e Responsável 403; fora do alcance, outra academia e responsável de outro aluno 404")
    void permissionsAndIsolation() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "mae@familia.example";
        UUID child = student(enrollChild(c, o, "Filha Fictícia", cpf(), email)), other = student(enrollChild(c, o, "Outra Criança", cpf(), "pai@familia.example"));
        ObjectNode put = body(c, child, "name", "Invadido");
        record Route(String method, String rest, JsonNode body) {}
        for (Route r : List.of(new Route("GET", "/data", null), new Route("PUT", "/data", put), new Route("POST", "/access/remove", null), new Route("POST", "/invite", null))) {
            String mine = path(child, guardian(child), r.rest());
            assertThat(call(at(r.method(), mine, r.body()), null).getResponse().getStatus()).as(mine).isEqualTo(401);
            for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) api(as(t, role, t.unitId()), r.method(), mine, r.body(), 403);
            api(as(t, Role.ADMINISTRATOR), r.method(), mine, r.body(), 404);
            api(coordinator(tenant()), r.method(), mine, r.body(), 404);
            api(c, r.method(), path(child, guardian(other), r.rest()), r.body(), 404);
        }
        assertThat(data(c, child).get("name").asText()).isEqualTo("Responsável Fictício");
        assertThat(codes(email)).hasSize(1);
        adminJdbc().update("update student set anonymized_at = now() where id = ?", child);
        assertThat(api(c, "PUT", path(child, guardian(child), "/data"), put, 409).toString()).contains("STUDENT_ANONYMIZED");
    }
}
