package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;

/** RN-ACE-28 (issue 1172): da matrícula pela API ao portal do aluno adulto, com aceite e sessão de verdade. */
class AdultPortalAccountIT extends AdultPortalBase {
    @Test
    @DisplayName("CA1, CA13: da matrícula ao portal com termo e cobrança; uma ligação na auditoria, sem dado pessoal, no histórico da ficha")
    void fromEnrollmentToPortal() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "adulto@aluno.example";
        var done = enrollAdult(c, o, "Aluno Adulto", email);
        UUID s = student(done);
        assertThat(invite(done)).isEqualTo("SENT");
        assertThat(access(c, s)).isEqualTo("PENDING");

        Cookie session = acceptMailed(email);
        assertThat(web(session, "GET", "/portal/students", null, 403).toString()).contains("TERM_PENDING");
        assertThat(acceptTerms(session)).containsExactly(s);
        assertThat(cards(session)).containsExactly(s);
        var finance = web(session, "GET", "/portal/finance", null, 200);
        String charge = done.at("/charges/0/id").asText();
        assertThat(charge).isNotBlank();
        assertThat(finance.toString()).contains(charge);
        assertThat(access(c, s)).isEqualTo("ACTIVE");

        assertThat(linked(s)).isEqualTo(account(email));
        String link = adminJdbc().queryForObject("select id::text from account_link where account_id = ?", String.class, account(email));
        assertThat(granted(s)).singleElement().satisfies(row -> assertThat(row).contains("accountId", account(email).toString(), "linkId", link)
                .doesNotContain("example", "cpf"));
        assertThat(api(c, "GET", "/students/" + s + "/history", null, 200).toString()).contains("student.access_granted");
    }

    @Test
    @DisplayName("CA2: a mesma pessoa em duas organizações usa uma conta só, e cada sessão mostra só a ficha dela")
    void twoOrganizations() throws Exception {
        Tenant a = tenant(), b = tenant();
        String email = "duas@aluno.example";
        UUID inA = student(enrollAdult(coordinator(a), offer(a, a.unitId()), "Pessoa Em Duas", email));
        acceptMailed(email);
        var second = enrollAdult(coordinator(b), offer(b, b.unitId()), "Pessoa Em Duas", email);
        UUID inB = student(second);
        assertThat(invite(second)).isEqualTo("SENT");
        Cookie session = acceptMailed(email);

        assertThat(linked(inA)).isNotNull().isEqualTo(linked(inB));
        choose(session, a.orgId(), "STUDENT");
        assertThat(acceptTerms(session)).containsExactly(inA);
        assertThat(cards(session)).containsExactly(inA);
        choose(session, b.orgId(), "STUDENT");
        assertThat(acceptTerms(session)).containsExactly(inB);
        assertThat(cards(session)).containsExactly(inB);
    }

    @Test
    @DisplayName("CA3: o responsável que passa a treinar, com o mesmo CPF e e-mail, vê a si e ao filho nas duas sessões")
    void guardianWhoTrains() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "pai@familia.example", cpf = cpf();
        var childDone = enrollChild(c, o, "Filho Fictício", cpf, email);
        UUID child = student(childDone);
        assertThat(invite(childDone)).isEqualTo("MINOR"); // CA15
        acceptMailed(email);
        var own = enroll(c, o, person("Responsável Fictício", BIRTH, cpf, email));
        UUID self = student(own);
        assertThat(invite(own)).isEqualTo("SENT");
        Cookie session = acceptMailed(email);

        for (String role : List.of("STUDENT", "GUARDIAN")) {
            choose(session, t.orgId(), role);
            acceptTerms(session);
            var cards = web(session, "GET", "/portal/students", null, 200);
            assertThat(cards(session)).as(role).containsExactly(self, child);
            assertThat(cards.get(0).get("self").asBoolean()).isTrue();
            assertThat(cards.get(1).get("self").asBoolean()).isFalse();
        }
    }

    @Test
    @DisplayName("CA4: o cadastro rápido, com e sem modalidade, liga a conta; o link copiado da ficha abre o portal do aluno")
    void quickRegistration() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        ObjectNode enrolled = quickRow("Rápido Com Modalidade", "com@aluno.example").put("modalityId", o.modality().toString())
                .put("classId", o.klass().toString()).put("planId", o.plan().toString());
        List<UUID> ids = quick(c, t.unitId(), quickRow("Rápido Sem Modalidade", "sem@aluno.example"), enrolled);
        assertThat(linked(ids.get(0))).isEqualTo(account("sem@aluno.example"));
        assertThat(linked(ids.get(1))).isEqualTo(account("com@aluno.example"));

        Cookie plain = accept(code(copyLink(c, ids.get(0), 200)));
        assertThat(cards(plain)).containsExactly(ids.get(0));
        Cookie session = accept(code(copyLink(c, ids.get(1), 200)));
        assertThat(acceptTerms(session)).containsExactly(ids.get(1));
        assertThat(cards(session)).containsExactly(ids.get(1));
        assertThat(codes("sem@aluno.example")).isEmpty();
        assertThat(codes("com@aluno.example")).isEmpty();
    }

    @Test
    @DisplayName("CA5: dois adultos com o mesmo e-mail: o segundo é matriculado sem convite, antes e depois do aceite do primeiro, sem dizer de quem é o e-mail")
    void sameEmailTwoAdults() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "casal@aluno.example";
        UUID first = student(enrollAdult(c, o, "Primeira Pessoa", email));
        String code = codes(email).getLast();

        // Quem matricula é o Administrador de outra unidade: a resposta não traz nome, id nem unidade do dono do e-mail (RN-ALU-06).
        UUID unit2 = otherUnit(t);
        var admin2 = as(t, Role.ADMINISTRATOR, unit2);
        var second = enrollAdult(admin2, offer(t, unit2), "Segunda Pessoa", email.toUpperCase(java.util.Locale.ROOT));
        assertThat(invite(second)).isEqualTo("EMAIL_IN_USE");
        assertThat(second.toString()).doesNotContain("Primeira Pessoa", first.toString(), t.unitId().toString());
        assertThat(codes(email)).containsExactly(code);
        assertThat(linked(student(second))).isNull();
        assertThat(access(admin2, student(second))).isNull();
        copyLink(admin2, student(second), 409);
        assertThat(granted(student(second))).isEmpty();
        var described = tree(call(at("GET", "/auth/invitations/" + code, null), null).getResponse(), 200);
        assertThat(described.get("name").asText()).isEqualTo("Primeira Pessoa");

        Cookie session = accept(code);
        var third = enrollAdult(c, o, "Terceira Pessoa", email);
        assertThat(invite(third)).isEqualTo("EMAIL_IN_USE");
        assertThat(access(c, student(third))).isNull();
        copyLink(c, student(third), 409);
        acceptTerms(session);
        assertThat(cards(session)).containsExactly(first);

        List<UUID> batch = quick(c, t.unitId(), quickRow("Lote Um", "lote@aluno.example"), quickRow("Lote Dois", "LOTE@aluno.example"));
        assertThat(linked(batch.get(0))).isEqualTo(account("lote@aluno.example"));
        assertThat(linked(batch.get(1))).isNull();
    }

    @Test
    @DisplayName("CA6: e-mail de responsável com outro CPF, ou sem CPF no cadastro rápido, não convida nem muda a conta do responsável")
    void guardianEmailOfSomeoneElse() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "mae@familia.example";
        UUID child = student(enrollChild(c, o, "Filha Fictícia", cpf(), email));
        Cookie session = acceptMailed(email);
        acceptTerms(session);
        int sent = codes(email).size();

        var done = enrollAdult(c, o, "Outra Pessoa", email);
        assertThat(invite(done)).isEqualTo("EMAIL_IN_USE");
        assertThat(linked(student(done))).isNull();
        assertThat(linked(quick(c, t.unitId(), quickRow("Sem Cpf", email)).get(0))).isNull();
        assertThat(codes(email)).hasSize(sent);
        assertThat(links(email)).isEqualTo("GUARDIAN:ACTIVE");
        assertThat(cards(session)).containsExactly(child);
    }

    @Test
    @DisplayName("CA7: o banco recusa a mesma conta em dois cadastros da organização e aceita em organizações diferentes")
    void onePerOrganization() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID one = quick(coordinator(a), a.unitId(), quickRow("Um", "um@aluno.example")).get(0);
        UUID two = quick(coordinator(a), a.unitId(), quickRow("Dois", null)).get(0);
        UUID elsewhere = quick(coordinator(b), b.unitId(), quickRow("Tres", null)).get(0);
        UUID account = account("um@aluno.example");
        adminJdbc().update("update student set account_id = ? where id = ?", account, one); // único teste que grava a coluna: é o índice que está em prova
        assertThat(adminJdbc().update("update student set account_id = ? where id = ?", account, elsewhere)).isEqualTo(1);
        assertThatThrownBy(() -> adminJdbc().update("update student set account_id = ? where id = ?", account, two)).isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    @DisplayName("CA8: trocar o e-mail na ficha depois do aceite mantém o acesso, a recusa do link e o portal")
    void emailChangedAfterAccepting() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "antes@aluno.example";
        UUID s = student(enrollAdult(c, offer(t, t.unitId()), "Aluno Adulto", email));
        Cookie session = acceptMailed(email);
        acceptTerms(session);
        edit(c, s, "email", "depois@aluno.example");
        assertThat(access(c, s)).isEqualTo("ACTIVE");
        assertThat(copyLink(c, s, 409).toString()).contains("ALREADY_LINKED");
        assertThat(cards(session)).containsExactly(s);
        assertThat(linked(s)).isEqualTo(account(email));
    }

    @Test
    @DisplayName("CA9: trocar o e-mail antes do aceite desfaz a ligação e cancela o convite antigo; a matrícula seguinte convida o e-mail novo")
    void emailChangedBeforeAccepting() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String wrong = "errado@aluno.example", right = "certo@aluno.example";
        UUID s = student(enrollAdult(c, o, "Aluno Adulto", wrong));
        UUID before = account(wrong);
        edit(c, s, "phone", "11911112222");
        assertThat(linked(s)).isEqualTo(before);
        edit(c, s, "email", wrong.toUpperCase(java.util.Locale.ROOT));
        assertThat(linked(s)).isEqualTo(before);

        edit(c, s, "email", right);
        assertThat(linked(s)).isNull();
        assertThat(access(c, s)).isNull();
        String row = adminJdbc().queryForObject("select before_data::text || '|' || after_data::text from audit_log where action = 'student.updated' and entity_id = ? "
                + "and after_data::text like '%accountId%'", String.class, s.toString()); // uma só das três edições
        assertThat(row.substring(0, row.indexOf('|'))).contains("accountId", before.toString());
        assertThat(row.substring(row.indexOf('|'))).contains("accountId").doesNotContain(before.toString(), right, wrong);

        assertThat(accepting(codes(wrong).getLast())).isEqualTo(410); // issue 1178: o convite do endereço anterior é cancelado
        assertThat(links(wrong)).isEqualTo("STUDENT:ENDED");

        String rowId = api(c, "GET", "/students/" + s + "/enrollment", null, 200).at("/modalities/0/id").asText();
        end(c, s, rowId);
        var again = enrollAgain(c, o, s);
        assertThat(invite(again)).isEqualTo("SENT");
        assertThat(linked(s)).isEqualTo(account(right));
        Cookie session = acceptMailed(right);
        assertThat(acceptTerms(session)).containsExactly(s);
        assertThat(cards(session)).containsExactly(s);
    }

    @Test
    @DisplayName("CA10, CA13, CA15: o acesso do ex-aluno adulto acaba no prazo e volta na matrícula nova, sem convite nem outra ligação na auditoria")
    void formerStudent() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "ex@aluno.example";
        UUID s = student(enrollAdult(c, o, "Ex Aluno", email));
        acceptMailed(email);
        end(c, s, api(c, "GET", "/students/" + s + "/enrollment", null, 200).at("/modalities/0/id").asText());

        assertThat(retention.runOnce()).isZero();
        assertThat(links(email)).isEqualTo("STUDENT:ACTIVE");
        adminJdbc().update("update enrollment_modality set ended_at = ended_at - interval '13 months', started_at = started_at - interval '14 months' where student_id = ?", s);
        assertThat(retention.runOnce()).isEqualTo(1);
        assertThat(links(email)).isEqualTo("STUDENT:ENDED");
        assertThat(access(c, s)).isEqualTo("EXPIRED"); // issue 1178: a ficha diz que foi o prazo

        var back = enrollAgain(c, o, s);
        assertThat(invite(back)).isEqualTo("EXISTING_ACCOUNT");
        assertThat(links(email)).isEqualTo("STUDENT:ACTIVE");
        assertThat(codes(email)).hasSize(1);
        assertThat(granted(s)).hasSize(1);
    }

    @Test
    @DisplayName("CA11: a troca de e-mail confirmada pela conta chega ao cadastro e mantém a ligação")
    void confirmedEmailChange() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "velho@aluno.example", next = "novo@aluno.example", code = "codigo-" + UUID.randomUUID();
        UUID s = student(enrollAdult(c, offer(t, t.unitId()), "Aluno Adulto", email));
        Cookie session = acceptMailed(email);
        UUID account = account(email);
        adminJdbc().update("insert into account_email_change (account_id, new_email, code_hash, expires_at) values (?, ?, ?, ?::timestamptz + interval '1 day')",
                account, next, Codes.hash(code), PortalClock.stamp());
        assertThat(call(at("POST", "/auth/email-change/" + code + "/confirm", json.createObjectNode()).cookie(session), null).getResponse().getStatus()).isEqualTo(204);
        assertThat(adminJdbc().queryForObject("select email from student where id = ?", String.class, s)).isEqualTo(next);
        assertThat(linked(s)).isEqualTo(account);
        assertThat(access(c, s)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("CA13, CA15: matricular de novo com a mesma conta pendente reenvia sem outra ligação; sem e-mail, NO_EMAIL; outra organização recebe 404")
    void pendingAgainNoEmailAndIsolation() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        List<UUID> ids = quick(c, t.unitId(), quickRow("Pendente", "pendente@aluno.example"), quickRow("Sem Email", null));
        assertThat(granted(ids.get(0))).hasSize(1);
        var again = enrollAgain(c, o, ids.get(0));
        assertThat(invite(again)).isEqualTo("SENT");
        assertThat(granted(ids.get(0))).hasSize(1);
        assertThat(invite(enrollAgain(c, o, ids.get(1)))).isEqualTo("NO_EMAIL");
        assertThat(linked(ids.get(1))).isNull();

        var outside = coordinator(tenant());
        api(outside, "GET", "/students/" + ids.get(0) + "/record", null, 404);
        copyLink(outside, ids.get(0), 404);
    }
}
