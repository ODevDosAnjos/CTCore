package br.com.ctcore.api;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** #1196 (R4): data fora de 1900 a 2199 é erro no campo, em todas as formas de receber data, e nada é gravado. */
class DateLimitsIT extends OrganizationBase {
    private static final String HUGE = "+999999999-12-31";

    @Autowired ObjectMapper json;
    Tenant t;
    AccountPrincipal who;
    UUID student;
    UUID row;

    @BeforeEach
    void setup() {
        t = tenant();
        who = linked(t.orgId(), Role.COORDINATOR, "datas-", t.unitId());
        student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Sintético");
        row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 15, 20000);
    }

    private static Map<String, Object> map(Object... pairs) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) m.put((String) pairs[i], pairs[i + 1]);
        return m;
    }

    private MockHttpServletResponse post(String path, Map<String, Object> body) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1" + path).contentType("application/json").content(json.writeValueAsString(body)), who).getResponse();
    }

    private void refused(String path, Map<String, Object> body, String table, String field) throws Exception {
        long before = count(table);
        var r = post(path, body);
        assertThat(r.getStatus()).as(path + " " + r.getContentAsString()).isEqualTo(400);
        var error = json.readTree(r.getContentAsString());
        assertThat(error.get("code").asText()).as(path).isEqualTo("VALIDATION_ERROR");
        assertThat(error.get("fields").findValuesAsText("field")).as(path).containsExactly(field);
        assertThat(count(table)).as(path).isEqualTo(before);
    }

    private long count(String table) {
        return adminJdbc().queryForObject("select count(*) from " + table, Long.class);
    }

    private Map<String, Object> payable(String dueOn) {
        return map("unitId", t.unitId(), "description", "Aluguel da sala", "category", "RENT", "amountCents", 150000, "dueOn", dueOn, "kind", "ONE_TIME");
    }

    private Map<String, Object> newStudent(String birthDate) {
        return map("registeredUnitId", t.unitId(), "name", "Aluno Fictício", "birthDate", birthDate, "postalCode", "01001-000", "street", "Rua Fictícia", "number", "10",
                "district", "Centro", "city", "São Paulo", "state", "SP", "cpf", "52998224725", "email", "aluno@datas.example", "phone", "(11) 91234-5678");
    }

    @Test
    @DisplayName("#1196 CA10: a data que o banco gravaria como infinita é recusada com o campo, sem gravar, em cobranças, contas, agenda, benefício e nascimento")
    void huge() throws Exception {
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 15000, "OPEN");
        UUID teacher = adminJdbc().queryForObject("select id from teacher where organization_id = ? limit 1", UUID.class, t.orgId());
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, row);

        refused("/students/" + student + "/charges", map("unitId", t.unitId(), "description", "Kimono", "amountCents", 25000, "dueOn", HUGE), "charge", "dueOn");
        refused("/charges/renegotiate", map("chargeIds", List.of(charge), "firstDueOn", HUGE, "installments", 1, "reason", "DUE_DATE_CHANGE"), "charge", "firstDueOn");
        refused("/payables", payable(HUGE), "payable", "dueOn");
        refused("/agenda/events", map("unitId", t.unitId(), "kind", "SEMINAR", "title", "Seminário", "date", HUGE, "startsAt", "10:00", "endsAt", "12:00"), "agenda_event", "date");
        refused("/agenda/lessons", map("unitId", t.unitId(), "modalityId", modality, "date", HUGE, "startsAt", "10:00", "endsAt", "11:30", "teacherId", teacher), "lesson", "date");
        refused("/no-class-days", map("unitIds", List.of(t.unitId()), "startsOn", HUGE, "endsOn", HUGE, "reason", "OTHER", "reasonText", "Obra"), "no_class_day", "startsOn");
        refused("/benefits", map("studentId", student, "modalityRowId", row, "type", "PERCENT", "value", 10, "reason", "FAMILY", "validUntil", HUGE), "benefit", "validUntil");
        refused("/students", newStudent(HUGE), "student", "birthDate");
    }

    @Test
    @DisplayName("#1196 CA10: data e hora fora do intervalo e campo dentro de lista também dizem qual é o campo")
    void dateTimeAndNestedField() throws Exception {
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 15000, "OPEN");
        refused("/charges/" + charge + "/payments", map("method", "CASH", "paidAt", "0001-01-01T10:00:00Z"), "payment", "paidAt");
        var response = post("/students/quick-registration", map("unitId", t.unitId(), "rows", List.of(map("name", "Aluno Fictício", "birthDate", HUGE))));
        assertThat(response.getStatus()).isEqualTo(400);
        assertThat(json.readTree(response.getContentAsString()).get("fields").findValuesAsText("field")).containsExactly("rows[0].birthDate");
    }

    @Test
    @DisplayName("#1196 CA11: vencimento no ano 1 é erro em dueOn; data mal escrita continua sendo pedido malformado (D4)")
    void yearOne() throws Exception {
        refused("/payables", payable("0001-01-01"), "payable", "dueOn");
        var r = post("/payables", payable("2026-13-45"));
        assertThat(r.getStatus()).isEqualTo(400);
        assertThat(r.getContentAsString()).contains("MALFORMED_REQUEST");
    }

    @Test
    @DisplayName("#1196 CA12: data antiga legítima continua aceita: nascimento em 01/01/1900")
    void oldButReal() throws Exception {
        var r = post("/students", newStudent("1900-01-01"));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(adminJdbc().queryForObject("select count(*) from student where birth_date = date '1900-01-01'", Integer.class)).isEqualTo(1);
    }
}
