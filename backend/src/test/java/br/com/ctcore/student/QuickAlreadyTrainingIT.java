package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-26, RF-MAT-06 (#1270): a grade com quem já treina; cadastro em 05/01/2027, mensalidade de R$ 160,00 e taxa de R$ 80,00. */
class QuickAlreadyTrainingIT extends ScheduleBase {
    private record Batch(Tenant t, AccountPrincipal who, Offer offer) {}

    private Batch batch() {
        var t = tenant();
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), t.unitId());
        adminJdbc().update("update unit_settings set enrollment_fee_enabled = true, enrollment_fee_cents = 8000 where unit_id = ?", t.unitId());
        CLOCK.day("2027-01-05");
        return new Batch(t, account(t, Role.COORDINATOR), offer(t, 0, 16000));
    }

    private ObjectNode row(Batch b, String name, String nextDueOn) {
        ObjectNode r = json.createObjectNode().put("name", name).put("birthDate", "1990-01-01").put("modalityId", b.offer().modality().toString())
                .put("classId", b.offer().klass().toString()).put("planId", b.offer().plan().toString());
        return nextDueOn == null ? r : r.put("alreadyTraining", true).put("nextDueOn", nextDueOn);
    }

    private ObjectNode body(Batch b, boolean dryRun, ObjectNode... rows) {
        ObjectNode body = json.createObjectNode().put("unitId", b.t().unitId().toString()).put("dryRun", dryRun);
        ArrayNode array = body.putArray("rows");
        for (ObjectNode r : rows) array.add(r);
        return body;
    }

    private JsonNode send(ObjectNode body, AccountPrincipal who, int status) throws Exception {
        MockHttpServletResponse r = call(MockMvcRequestBuilders.post("/api/v1/students/quick-registration").contentType("application/json").content(body.toString()), who)
                .getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    private Object written(Batch b) {
        return adminJdbc().queryForMap("select (select count(*) from student where organization_id = ?) s, (select count(*) from enrollment where organization_id = ?) e, "
                + "(select count(*) from charge where organization_id = ?) c, (select count(*) from audit_log where organization_id = ? and action like 'student.%') a",
                b.t().orgId(), b.t().orgId(), b.t().orgId(), b.t().orgId());
    }

    private ObjectNode[] three(Batch b) {
        return new ObjectNode[] {row(b, "Ana Antiga", "2027-01-20"), row(b, "Bia Nova", null), row(b, "Caio Antigo", "2027-01-31")};
    }

    private static ObjectNode confirm(ObjectNode body, int count, long total) {
        body.putObject("confirmedCharges").put("count", count).put("totalCents", total);
        return body;
    }

    @Test
    @DisplayName("duas já treinando e uma nova: 4 cobranças, R$ 560,00, 2 agora e 2 depois; a gravação só passa com esse número e grava o que anunciou")
    void table() throws Exception {
        Batch b = batch();
        JsonNode check = send(body(b, true, three(b)), b.who(), 200);
        assertThat(List.of(0, 1, 2)).map(i -> check.at("/rows/" + i + "/forecast/count").asInt() + " " + check.at("/rows/" + i + "/forecast/totalCents").asLong())
                .containsExactly("1 16000", "2 24000", "1 16000");
        assertThat(check.at("/rows/0/forecast/charges/0/bornOn").asText()).isEqualTo("2027-01-10");
        assertThat(check.at("/rows/2/forecast/charges/0/bornOn").asText()).isEqualTo("2027-01-21");
        Object before = written(b);

        for (ObjectNode refused : new ObjectNode[] {body(b, false, three(b)), confirm(body(b, false, three(b)), 4, 55999), confirm(body(b, false, three(b)), 3, 56000)}) {
            assertThat(send(refused, b.who(), 409).get("code").asText()).isEqualTo("CHARGES_NOT_CONFIRMED");
        }
        assertThat(written(b)).isEqualTo(before);

        send(confirm(body(b, false, three(b)), 4, 56000), b.who(), 201);
        assertThat(adminJdbc().queryForList("select s.name || ' ' || c.type || ' ' || c.amount_cents from charge c join student s on s.id = c.student_id "
                + "where c.organization_id = ? order by 1", String.class, b.t().orgId())).containsExactly("Bia Nova ENROLLMENT_FEE 8000", "Bia Nova MONTHLY 16000");
        CLOCK.day("2027-01-21");
        generate(b.t());
        assertThat(adminJdbc().queryForList("select s.name || ' ' || c.due_on from charge c join student s on s.id = c.student_id "
                + "where c.organization_id = ? and s.name like '%Antig%' order by 1", String.class, b.t().orgId())).containsExactly("Ana Antiga 2027-01-20", "Caio Antigo 2027-01-31");
    }

    @Test
    @DisplayName("marca sem data, data passada ou a marca sem modalidade: a linha é recusada no campo e nada é gravado")
    void rowErrors() throws Exception {
        Batch b = batch();
        ObjectNode noDate = row(b, "Sem Data", null).put("alreadyTraining", true);
        ObjectNode past = row(b, "Data Passada", "2027-01-04");
        ObjectNode noModality = json.createObjectNode().put("name", "Sem Turma").put("birthDate", "1990-01-01").put("alreadyTraining", true).put("nextDueOn", "2027-01-20");
        ObjectNode noMark = row(b, "Sem Marca", null).put("nextDueOn", "2027-01-20");

        JsonNode refused = send(confirm(body(b, false, noDate, past, noModality, noMark), 0, 0), b.who(), 422);

        assertThat(refused.get("fields").findValuesAsText("field")).containsExactlyInAnyOrder("rows[0].nextDueOn", "rows[1].nextDueOn", "rows[2].alreadyTraining",
                "rows[3].nextDueOn");
        assertThat(adminJdbc().queryForObject("select count(*) from student where organization_id = ?", Long.class, b.t().orgId())).isZero();
    }

    @Test
    @DisplayName("menor já treinando entra sem responsável cadastrado: a mensalidade nasce na tarefa, sem pagador gravado")
    void minor() throws Exception {
        Batch b = batch();
        ObjectNode minor = row(b, "Menor Antigo", "2027-01-15").put("birthDate", "2018-03-03").put("guardianName", "Responsável Fictício").put("guardianPhone", "11977776666");
        send(confirm(body(b, false, minor), 1, 16000), b.who(), 201);
        CLOCK.day("2027-01-06");
        generate(b.t());
        assertThat(adminJdbc().queryForList("select coalesce(payer_guardian_id::text, '-') || ' ' || due_on from charge where organization_id = ?", String.class,
                b.t().orgId())).containsExactly("- 2027-01-15");
    }

    @Test
    @DisplayName("outra organização não acha a unidade e professor, aluno e responsável não passam, com a marca: nada é gravado")
    void isolation() throws Exception {
        Batch b = batch();
        var other = tenant();
        ObjectNode body = confirm(body(b, false, row(b, "Ana Antiga", "2027-01-20")), 1, 16000);
        send(body, account(other, Role.COORDINATOR), 404);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) send(body, account(b.t(), role), 403);
        assertThat(adminJdbc().queryForObject("select count(*) from student where organization_id = ?", Long.class, b.t().orgId())).isZero();
    }
}
