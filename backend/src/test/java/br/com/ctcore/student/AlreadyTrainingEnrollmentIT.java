package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-26 (#1270): a matrícula de quem já treina, com as datas e os valores fixos; o relógio é o que o teste move. */
class AlreadyTrainingEnrollmentIT extends ScheduleBase {
    private String marked(Tenant t, Offer o, String nextDueOn) throws Exception {
        ObjectNode body = (ObjectNode) json.readTree(request(t, o, null));
        return body.put("alreadyTraining", true).put("nextDueOn", nextDueOn).toString();
    }

    private void fee(Tenant t) {
        adminJdbc().update("update unit_settings set enrollment_fee_enabled = true, enrollment_fee_cents = 8000 where unit_id = ?", t.unitId());
    }

    private Tenant settled() {
        Tenant t = tenant();
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), t.unitId());
        return t;
    }

    private long charges(UUID student) {
        return adminJdbc().queryForObject("select count(*) from charge where student_id = ?", Long.class, student);
    }

    private String enrollmentRow(UUID student) {
        return adminJdbc().queryForObject("select already_training || ' ' || due_day from enrollment where student_id = ?", String.class, student);
    }

    private void refused(UUID student, String body, AccountPrincipal who, String field) throws Exception {
        for (String path : List.of("preview", "conclude")) {
            JsonNode r = enrollment(student, path, body, who, 422);
            assertThat(r.get("fields").findValuesAsText("field")).as(path + " " + r).contains(field);
        }
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment where student_id = ?", Long.class, student)).isZero();
    }

    @Test
    @DisplayName("aluno sem matrícula: nada é cobrado no dia, nem taxa; o dia informado vira o dia dele; a tarefa cria uma vez, 10 dias antes")
    void newEnrollment() throws Exception {
        var t = settled();
        fee(t);
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer o = offer(t, 0, 16000);
        CLOCK.day("2027-01-05");
        String body = marked(t, o, "2027-01-20");

        JsonNode preview = enrollment(s, "preview", body, who, 200);
        assertThat(preview.at("/modalities/0/firstCents").asLong()).isZero();
        assertThat(preview.at("/modalities/0/nextDueOn").asText()).isEqualTo("2027-01-20");
        assertThat(preview.at("/units/0/feeCents").asLong()).isZero();
        assertThat(preview.at("/units/0/dueDay").asInt()).isEqualTo(20);
        assertThat(preview.at("/forecast/count").asInt()).isEqualTo(1);
        assertThat(preview.at("/forecast/totalCents").asLong()).isEqualTo(16000);
        assertThat(preview.at("/forecast/charges/0/bornOn").asText()).isEqualTo("2027-01-10");

        JsonNode done = enrollment(s, "conclude", body, who, 201);
        assertThat(done.get("charges")).isEmpty();
        assertThat(charges(s)).isZero();
        assertThat(enrollmentRow(s)).isEqualTo("true 20");
        assertThat(adminJdbc().queryForObject("select next_period_start || ' ' || next_due_on from enrollment_modality where student_id = ?", String.class, s))
                .isEqualTo("2027-01-20 2027-01-20");
        assertThat(adminJdbc().queryForObject("select (after_data ->> 'alreadyTraining') || ' ' || (after_data ->> 'nextDueOn') from audit_log "
                + "where action = 'student.modality_added' and entity_id = ?", String.class, s.toString())).isEqualTo("true 2027-01-20");

        CLOCK.day("2027-01-09");
        generate(t);
        assertThat(charges(s)).isZero();
        CLOCK.day("2027-01-10");
        generate(t);
        generate(t);
        assertThat(monthly(s, o.modality())).containsExactly("2027-01-20 2027-01-20 2027-02-20 1 0 16000");
    }

    @Test
    @DisplayName("sem data, com data passada ou longe demais, data sem a marca e isenção junto da marca: 422 no campo e nada é gravado")
    void validation() throws Exception {
        var t = settled();
        fee(t);
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer o = offer(t, 0, 16000);
        CLOCK.day("2027-01-05");
        ObjectNode noDate = (ObjectNode) json.readTree(request(t, o, null));
        refused(s, noDate.put("alreadyTraining", true).toString(), who, "nextDueOn");
        refused(s, marked(t, o, "2027-01-04"), who, "nextDueOn");
        refused(s, marked(t, o, "2027-02-06"), who, "nextDueOn");
        ObjectNode noMark = (ObjectNode) json.readTree(request(t, o, null));
        refused(s, noMark.put("nextDueOn", "2027-01-20").toString(), who, "nextDueOn");
        ObjectNode exempt = (ObjectNode) json.readTree(marked(t, o, "2027-01-20"));
        exempt.putArray("units").addObject().put("unitId", t.unitId().toString()).put("feeExempt", true).put("feeExemptReason", "Aluno antigo");
        refused(s, exempt.toString(), who, "feeExemptReason");
    }

    @Test
    @DisplayName("\"hoje\" é o da academia: onde já é dia 06, o dia 05 é passado")
    void unitToday() throws Exception {
        var t = settled();
        adminJdbc().update("update unit set timezone = 'Pacific/Kiritimati' where id = ?", t.unitId());
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer o = offer(t, 0, 16000);
        CLOCK.day("2027-01-05");
        refused(s, marked(t, o, "2027-01-05"), who, "nextDueOn");
        assertThat(enrollment(s, "preview", marked(t, o, "2027-01-06"), who, 200).at("/forecast/charges/0/dueOn").asText()).isEqualTo("2027-01-06");
    }

    @Test
    @DisplayName("aluno com dia 12: o dia continua e os 22 dias de diferença entram na mensalidade de 12/05")
    void anotherModality() throws Exception {
        var t = settled();
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer first = offer(t, 0, 16000), second = offer(t, 1, 16000);
        CLOCK.day("2027-03-12");
        enrollment(s, "conclude", request(t, first, null), who, 201);
        CLOCK.day("2027-04-01");
        String body = marked(t, second, "2027-04-20");

        JsonNode preview = enrollment(s, "preview", body, who, 200);
        assertThat(preview.at("/units/0/dueDay").asInt()).isEqualTo(12);
        assertThat(preview.at("/forecast/charges/0/dueOn").asText()).isEqualTo("2027-05-12");
        assertThat(preview.at("/forecast/charges/0/proratedDays").asInt()).isEqualTo(22);
        assertThat(preview.at("/forecast/totalCents").asLong()).isEqualTo(27733);
        enrollment(s, "conclude", body, who, 201);
        assertThat(enrollmentRow(s)).as("quem entrou pelo sistema continua como entrou").isEqualTo("false 12");
        assertThat(monthly(s, second.modality())).isEmpty();
        CLOCK.day("2027-05-02");
        generate(t);
        assertThat(monthly(s, second.modality())).containsExactly("2027-05-12 2027-04-20 2027-06-12 1 22 27733");
    }

    @Test
    @DisplayName("ex-aluno com período em aberto até 12/04: sem taxa, o que já está cobrado não é cobrado de novo (23 dias na de 05/05); cancelado, vale 05/04 inteiro")
    void formerStudent() throws Exception {
        String[][] cases = {{"OPEN", "2027-05-05", "28266"}, {"CANCELED", "2027-04-05", "16000"}};
        for (String[] c : cases) {
            var t = settled();
            var who = account(t, Role.COORDINATOR);
            var s = student(t);
            Offer o = offer(t, 0, 16000);
            CLOCK.day("2027-03-12");
            enrollment(s, "conclude", request(t, o, null), who, 201);
            adminJdbc().update("update charge set status = ? where student_id = ?", c[0], s);
            adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = timestamptz '2027-03-20T15:00:00Z' where student_id = ?", s);
            fee(t);
            CLOCK.day("2027-03-25");

            JsonNode preview = enrollment(s, "preview", marked(t, o, "2027-04-05"), who, 200);
            assertThat(preview.at("/units/0/feeCents").asLong()).isZero();
            assertThat(preview.at("/forecast/charges/0/dueOn").asText()).as(c[0]).isEqualTo(c[1]);
            assertThat(preview.at("/forecast/totalCents").asText()).as(c[0]).isEqualTo(c[2]);
            enrollment(s, "conclude", marked(t, o, "2027-04-05"), who, 201);
            assertThat(enrollmentRow(s)).isEqualTo("true 5");
            assertThat(charges(s)).isEqualTo(1);
        }
    }

    @Test
    @DisplayName("quem entrou como já treinando não paga taxa na modalidade a mais: 15 dias até o dia 20")
    void laterModalityHasNoFee() throws Exception {
        var t = settled();
        fee(t);
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer first = offer(t, 0, 16000), second = offer(t, 1, 12000);
        CLOCK.day("2027-01-05");
        enrollment(s, "conclude", marked(t, first, "2027-01-20"), who, 201);
        CLOCK.day("2027-02-05");

        JsonNode preview = enrollment(s, "preview", request(t, second, null), who, 200);
        assertThat(preview.at("/units/0/feeCents").asLong()).isZero();
        assertThat(preview.at("/modalities/0/firstCents").asLong()).isEqualTo(6000);
        assertThat(preview.at("/forecast/count").asInt()).isEqualTo(1);
        assertThat(preview.at("/forecast/totalCents").asLong()).isEqualTo(6000);
        enrollment(s, "conclude", request(t, second, null), who, 201);
        assertThat(adminJdbc().queryForObject("select count(*) from charge where student_id = ? and type = 'ENROLLMENT_FEE'", Long.class, s)).isZero();
    }

    @Test
    @DisplayName("bolsa de 100%: nenhuma cobrança vai nascer, e a matrícula conclui confirmando zero")
    void scholarship() throws Exception {
        var t = settled();
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer o = offer(t, 0, 16000);
        ObjectNode body = (ObjectNode) json.readTree(request(t, o, 100));
        body.put("alreadyTraining", true).put("nextDueOn", "2027-03-20");
        JsonNode preview = enrollment(s, "preview", body.toString(), who, 200);
        assertThat(preview.at("/forecast/count").asInt()).isZero();
        assertThat(preview.at("/forecast/charges")).isEmpty();
        enrollment(s, "conclude", body.toString(), who, 201);
        assertThat(charges(s)).isZero();
    }

    @Test
    @DisplayName("com a marca, outra organização não acha o aluno e o professor não passa: nada é gravado")
    void isolation() throws Exception {
        var t = settled();
        var other = settled();
        var s = student(t);
        Offer o = offer(t, 0, 16000);
        String body = marked(t, o, "2027-03-20");
        for (String path : List.of("preview", "conclude")) {
            for (AccountPrincipal who : List.of(account(other, Role.COORDINATOR), account(t, Role.TEACHER), account(t, Role.STUDENT))) {
                int status = call(MockMvcRequestBuilders.post("/api/v1/students/" + s + "/enrollment/" + path).contentType("application/json").content(body), who)
                        .getResponse().getStatus();
                assertThat(status).as(path + " " + who.role()).isIn(403, 404);
            }
        }
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment where student_id = ?", Long.class, s)).isZero();
    }
}
