package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-26 (#1270): sem a confirmação da quantidade e do total nada é salvo; o servidor refaz a conta. */
class ChargeConfirmationIT extends ScheduleBase {
    private Object written() {
        return adminJdbc().queryForMap("select (select count(*) from student) s, (select count(*) from enrollment) e, (select count(*) from enrollment_modality) m, "
                + "(select count(*) from charge) c, (select count(*) from enrollment_start) es, (select count(*) from audit_log where action like 'student.%' "
                + "or action like 'charge.%') a");
    }

    private static String with(String body, Integer count, Long total) {
        return count == null ? body : body.substring(0, body.length() - 1) + ",\"confirmedCharges\":{\"count\":" + count + ",\"totalCents\":" + total + "}}";
    }

    private void conclude(String url, String body, br.com.ctcore.identity.AccountPrincipal who, int status, String code) throws Exception {
        var r = call(MockMvcRequestBuilders.post("/api/v1" + url).contentType("application/json").content(body), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        if (code != null) assertThat(json.readTree(r.getContentAsString()).get("code").asText()).isEqualTo(code);
    }

    @Test
    @DisplayName("aluno existente: sem a confirmação, com outro número ou com o plano alterado depois da prévia, 409 e nada é gravado")
    void existingStudent() throws Exception {
        var t = tenant();
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer o = offer(t, 0, 16000);
        String body = request(t, o, null), url = "/students/" + s + "/enrollment/conclude";
        JsonNode forecast = enrollment(s, "preview", body, who, 200).get("forecast");
        int count = forecast.get("count").asInt();
        long total = forecast.get("totalCents").asLong();
        assertThat(count).isEqualTo(1);
        assertThat(total).isEqualTo(16000);
        Object before = written();

        conclude(url, body, who, 409, "CHARGES_NOT_CONFIRMED");
        conclude(url, with(body, count + 1, total), who, 409, "CHARGES_NOT_CONFIRMED");
        conclude(url, with(body, count, total - 1), who, 409, "CHARGES_NOT_CONFIRMED");
        adminJdbc().update("update plan set value_cents = 17000 where id = ?", o.plan());
        conclude(url, with(body, count, total), who, 409, "CHARGES_NOT_CONFIRMED");
        assertThat(written()).isEqualTo(before);
        conclude(url, with(body, count, 17000L), who, 201, null);
    }

    @Test
    @DisplayName("aluno novo: 409 não cria nem o aluno, com a marca e sem ela")
    void newStudent() throws Exception {
        var t = tenant();
        var who = account(t, Role.COORDINATOR);
        Offer o = offer(t, 0, 16000);
        for (boolean marked : new boolean[] {false, true}) {
            ObjectNode body = (ObjectNode) json.readTree(request(t, o, null));
            ObjectNode student = body.putObject("student").put("name", "Pessoa Fictícia").put("birthDate", "1990-01-01").put("cpf", "52998224725")
                    .put("email", UUID.randomUUID() + "@new.example").put("phone", "11987654321");
            assertThat(student.isEmpty()).isFalse();
            if (marked) body.put("alreadyTraining", true).put("nextDueOn", "2027-03-20");
            Object before = written();
            conclude("/enrollments/conclude", body.toString(), who, 409, "CHARGES_NOT_CONFIRMED");
            conclude("/enrollments/conclude", with(body.toString(), 0, 0L), who, 409, "CHARGES_NOT_CONFIRMED");
            assertThat(written()).isEqualTo(before);
        }
    }
}
