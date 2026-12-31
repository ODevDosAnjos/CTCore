package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-26, RN-MAT-14 (#1270): quem entra com "Já treina aqui" não é aluno novo nem entrada do mês, não tem "Aluno desde" nem recebe boas-vindas. */
class AlreadyTrainingSignalsIT extends ScheduleBase {
    private UUID adult(Tenant t, String name, String email) {
        UUID id = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), name, "1990-01-01");
        adminJdbc().update("update student set email = ? where id = ?", email, id);
        return id;
    }

    private void conclude(Tenant t, UUID student, Offer o, AccountPrincipal who, boolean marked) throws Exception {
        ObjectNode body = (ObjectNode) json.readTree(request(t, o, null));
        if (marked) body.put("alreadyTraining", true).put("nextDueOn", "2027-03-20");
        enrollment(student, "conclude", body.toString(), who, 201);
    }

    private JsonNode get(String url, AccountPrincipal who) throws Exception {
        var r = call(MockMvcRequestBuilders.get("/api/v1" + url), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    /** RN-COM-11 (issue 1289): as boas-vindas vão dentro do primeiro convite; o assunto diz qual dos dois saiu. */
    private String inviteSubject(String email) {
        return adminJdbc().queryForObject("select subject from email_message where template = 'INVITE' and to_email = ?", String.class, email);
    }

    /** A "Nova matrícula" de um menor que ainda não existe: o convite do responsável sai na conclusão. */
    private void enrollChild(Tenant t, Offer o, AccountPrincipal who, String name, String cpf, String email, boolean marked) throws Exception {
        ObjectNode body = (ObjectNode) json.readTree(request(t, o, null));
        if (marked) body.put("alreadyTraining", true).put("nextDueOn", "2027-03-20");
        ObjectNode child = body.putObject("student").put("name", name).put("birthDate", "2018-03-03").put("postalCode", "01001000").put("street", "Rua Fictícia")
                .put("number", "10").put("district", "Centro").put("city", "Cidade").put("state", "SP");
        child.putArray("guardians").addObject().put("name", "Responsável Fictício").put("cpf", cpf).put("email", email).put("phone", "11987654322").put("financial", true);
        var preview = call(MockMvcRequestBuilders.post("/api/v1/enrollments/preview").contentType("application/json")
                .content(Confirmations.newPreview(body.toString())), who).getResponse();
        var r = call(MockMvcRequestBuilders.post("/api/v1/enrollments/conclude").contentType("application/json")
                .content(Confirmations.body(body.toString(), preview)), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
    }

    private JsonNode card(Tenant t, UUID student) throws Exception {
        UUID account = adminJdbc().queryForObject("select account_id from student where id = ?", UUID.class, student);
        var portal = new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.STUDENT, Set.of());
        JsonNode term = get("/portal/term", portal).at("/0/term");
        if (!term.isMissingNode() && !term.isNull()) { // o portal só abre depois do aceite do termo
            var accepted = call(MockMvcRequestBuilders.post("/api/v1/portal/students/" + student + "/term-acceptance").contentType("application/json")
                    .content("{\"version\":" + term.get("version").asInt() + ",\"imageUse\":false,\"hash\":\"" + term.get("hash").asText() + "\"}"), portal).getResponse();
            assertThat(accepted.getStatus()).as(accepted.getContentAsString()).isEqualTo(201);
        }
        return get("/portal/card", portal);
    }

    @Test
    @DisplayName("selo \"Novo\", entradas do mês, \"Aluno desde\" e boas-vindas valem para quem é novo, não para quem já treinava; o convite sai para os dois")
    void signals() throws Exception {
        var t = tenant();
        var who = account(t, Role.COORDINATOR);
        Offer o = offer(t, 0, 16000);
        String old = "antiga-" + UUID.randomUUID() + "@aluno.example", fresh = "nova-" + UUID.randomUUID() + "@aluno.example";
        UUID returning = adult(t, "Ana Antiga", old), newcomer = adult(t, "Bia Nova", fresh);
        conclude(t, returning, o, who, true);
        conclude(t, newcomer, o, who, false);

        JsonNode seals = get("/students?seal=NEW", who).get("items");
        assertThat(seals.findValuesAsText("name")).contains("Bia Nova").doesNotContain("Ana Antiga");
        JsonNode home = get("/home/coordinator", who);
        assertThat(home.get("activeStudents").asInt()).isEqualTo(2);
        assertThat(home.get("studentsIn").asInt()).isEqualTo(1);
        assertThat(home.get("studentsOut").asInt()).isZero();
        assertThat(card(t, returning).get("memberSince").isNull()).isTrue();
        assertThat(card(t, newcomer).get("memberSince").asText()).isEqualTo("2027-03-05");
        assertThat(inviteSubject(old)).doesNotContain("Boas-vindas");
        assertThat(inviteSubject(fresh)).startsWith("Boas-vindas à ");
    }

    @Test
    @DisplayName("menor: o primeiro convite do responsável leva as boas-vindas; o de quem já treina é só o convite")
    void minor() throws Exception {
        var t = tenant();
        var who = account(t, Role.COORDINATOR);
        Offer o = offer(t, 0, 16000);
        String old = "resp-antigo-" + UUID.randomUUID() + "@aluno.example", fresh = "resp-novo-" + UUID.randomUUID() + "@aluno.example";
        enrollChild(t, o, who, "Caio Antigo", "52998224725", old, true);
        enrollChild(t, o, who, "Duda Nova", "11144477735", fresh, false);
        assertThat(inviteSubject(old)).doesNotContain("Boas-vindas");
        assertThat(inviteSubject(fresh)).startsWith("Boas-vindas à ");
    }
}
