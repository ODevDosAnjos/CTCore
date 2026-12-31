package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-COB-01 (#1269): a gestão muda o dia do aluno, vendo antes o valor da próxima; hoje é 03/04/2027 e o aluno vence no dia 10. */
class DueDayChangeIT extends ScheduleBase {
    record Fx(Tenant t, AccountPrincipal who, UUID student, UUID row) {}

    /** Modalidade de R$ 160,00 já cobrada até 10/04, o próximo vencimento. */
    private Fx fixture() {
        CLOCK.day("2027-04-03");
        Tenant t = tenant();
        UUID s = student(t);
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, 10, 16000);
        BillingFixtures.nextDue(adminJdbc(), row, "2027-04-10");
        return new Fx(t, account(t, Role.COORDINATOR), s, row);
    }

    private MockHttpServletResponse preview(Fx f, String query) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/students/" + f.student() + "/enrollment/due-day" + query), f.who()).getResponse();
    }

    private MockHttpServletResponse change(Fx f, String body) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/students/" + f.student() + "/enrollment/due-day").contentType("application/json").content(body), f.who()).getResponse();
    }

    private JsonNode shown(Fx f, int day) throws Exception {
        var r = preview(f, "?day=" + day);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private String state(Fx f) {
        return adminJdbc().queryForObject("select e.due_day || ' ' || em.next_period_start || ' ' || em.next_due_on from enrollment_modality em "
                + "join enrollment e on e.id = em.enrollment_id where em.id = ?", String.class, f.row());
    }

    private long audits(Fx f) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'student.due_day_changed'", Long.class, f.t().orgId());
    }

    @ParameterizedTest(name = "dia {0}: {1}, {2} dias, {3} centavos")
    @CsvSource({"20, 2027-04-20, 10, 21333", "5, 2027-05-05, 25, 29333", "3, 2027-05-03, 23, 28266", "28, 2027-04-28, 18, 25600"})
    @DisplayName("A próxima vence no primeiro dia novo depois do que já está cobrado e leva os dias da diferença; ver não grava nada")
    void previews(int day, String due, int days, long amount) throws Exception {
        Fx f = fixture();
        JsonNode p = shown(f, day);
        assertThat(p.get("currentDueDay").asInt()).isEqualTo(10);
        assertThat(p.get("dueDay").asInt()).isEqualTo(day);
        assertThat(p.at("/lines/0/currentDueOn").asText()).isEqualTo("2027-04-10");
        assertThat(p.at("/lines/0/newDueOn").asText()).isEqualTo(due);
        assertThat(p.at("/lines/0/proratedDays").asInt()).isEqualTo(days);
        assertThat(p.at("/lines/0/proratedCents").asLong()).isEqualTo(amount - 16000);
        assertThat(p.at("/lines/0/amountCents").asLong()).isEqualTo(amount);
        assertThat(p.get("totalCents").asLong()).isEqualTo(amount);
        assertThat(state(f)).isEqualTo("10 2027-04-10 2027-04-10");
        assertThat(audits(f)).isZero();
    }

    @Test
    @DisplayName("Confirmar muda o dia e a data da próxima, audita, e a tarefa cria a mensalidade com os dias; total diferente do mostrado é 409")
    void changes() throws Exception {
        Fx f = fixture();
        assertThat(change(f, "{\"dueDay\":20,\"totalCents\":16000}").getStatus()).isEqualTo(409);
        assertThat(state(f)).isEqualTo("10 2027-04-10 2027-04-10");
        assertThat(audits(f)).isZero();

        assertThat(change(f, "{\"dueDay\":20,\"totalCents\":21333}").getStatus()).isEqualTo(200);

        assertThat(state(f)).isEqualTo("20 2027-04-10 2027-04-20");
        assertThat(audits(f)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select before_data::text || after_data::text from audit_log where organization_id = ? and action = 'student.due_day_changed'",
                String.class, f.t().orgId())).contains("2027-04-10", "2027-04-20").doesNotContain("Aluno");
        CLOCK.day("2027-04-10");
        generate(f.t());
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, f.row());
        assertThat(monthly(f.student(), modality)).containsExactly("2027-04-20 2027-04-10 2027-05-20 1 10 21333");
    }

    @Test
    @DisplayName("Com o vencimento de hoje ainda por nascer, o novo nunca é hoje nem antes")
    void neverTodayNorBefore() throws Exception {
        Fx f = fixture();
        BillingFixtures.nextDue(adminJdbc(), f.row(), "2027-04-03");
        assertThat(shown(f, 3).at("/lines/0/newDueOn").asText()).isEqualTo("2027-05-03");
    }

    @Test
    @DisplayName("RN-COB-03: o benefício entra antes dos dias")
    void withBenefit() throws Exception {
        Fx f = fixture();
        BillingFixtures.benefit(adminJdbc(), f.t().orgId(), f.t().unitId(), f.student(), f.row(), "PERCENT", 10, null, "ACTIVE");
        assertThat(shown(f, 20).get("totalCents").asLong()).isEqualTo(19200);
    }

    @Test
    @DisplayName("A modalidade bloqueada não entra na conta nem muda de data; o dia do aluno muda")
    void blockedStays() throws Exception {
        Fx f = fixture();
        adminJdbc().update("update enrollment_modality set status = 'BLOCKED_OVERDUE', blocked_at = now() where id = ?", f.row());
        JsonNode p = shown(f, 20);
        assertThat(p.get("lines")).isEmpty();
        assertThat(p.get("totalCents").asLong()).isZero();
        assertThat(change(f, "{\"dueDay\":20,\"totalCents\":0}").getStatus()).isEqualTo(200);
        assertThat(state(f)).isEqualTo("20 2027-04-10 2027-04-10");
    }

    @Test
    @DisplayName("Dia igual, fora de 1 a 28 ou aluno sem modalidade em aberto é 422; sem o dia ou sem o total é 400; nada muda")
    void refused() throws Exception {
        Fx f = fixture();
        for (String day : new String[] {"10", "0", "29"}) {
            var r = preview(f, "?day=" + day);
            assertThat(r.getStatus()).as(day).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("dueDay");
            assertThat(change(f, "{\"dueDay\":" + day + ",\"totalCents\":0}").getStatus()).as(day).isEqualTo(422);
        }
        assertThat(preview(f, "").getStatus()).isEqualTo(400);
        assertThat(change(f, "{\"dueDay\":20}").getStatus()).isEqualTo(400);
        assertThat(change(f, "{\"totalCents\":0}").getStatus()).isEqualTo(400);
        assertThat(state(f)).isEqualTo("10 2027-04-10 2027-04-10");
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where id = ?", f.row());
        assertThat(preview(f, "?day=20").getStatus()).isEqualTo(422);
        assertThat(audits(f)).isZero();
    }
}
