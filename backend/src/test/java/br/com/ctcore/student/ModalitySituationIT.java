package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.annotation.Import;

/** RF-INA-01, RN-INA-04 e RN-INA-08 (issue 109): situação calculada, matrícula em aberto, data de bloqueio e portal reduzido. */
@Import(PortalClock.class)
class ModalitySituationIT extends SituationBase {
    private JsonNode row(JsonNode list, UUID student) {
        for (JsonNode r : list.get("items")) if (r.get("id").asText().equals(student.toString())) return r;
        throw new AssertionError(list.toString());
    }

    private JsonNode modality(JsonNode enrollment, UUID row) {
        for (JsonNode m : enrollment.get("modalities")) if (m.get("id").asText().equals(row.toString())) return m;
        throw new AssertionError(enrollment.toString());
    }

    private static List<String> names(JsonNode items) {
        List<String> out = new ArrayList<>();
        items.forEach(i -> out.add(i.get("name").asText() + ":" + i.get("blocked").asBoolean()));
        return out;
    }

    @ParameterizedTest
    @ValueSource(strings = {"BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT"})
    @DisplayName("CA1, CA4: ativo com bloqueada e ativa; inativo só com bloqueada e encerrada; ex-aluno só encerrada; filtro, contagem e alcance")
    void situations(String blocked) throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID mixed = student(t, "Aluno Misto", "1990-01-01", null);
        status(setup(t, mixed, 0).row(), blocked);
        setup(t, mixed, 1);
        UUID inactive = student(t, "Aluno Inativo", "1990-01-01", null);
        Setup only = setup(t, inactive, 0);
        status(only.row(), blocked);
        status(setup(t, inactive, 1).row(), "ENDED");
        UUID former = student(t, "Aluno Antigo", "1990-01-01", null);
        status(setup(t, former, 0).row(), "ENDED");
        UUID elsewhere = student(t, "Aluno De Outra Unidade", "1990-01-01", null);
        UUID unit = secondUnit(t);
        status(setup(t, elsewhere, unit, 0).row(), blocked);
        var coord = coordinator(t);

        JsonNode all = fetch(coord, "/students");
        assertThat(row(all, mixed).get("status").asText()).isEqualTo("ACTIVE");
        assertThat(row(all, inactive).get("status").asText()).isEqualTo("INACTIVE");
        assertThat(row(all, former).get("status").asText()).isEqualTo("FORMER");
        assertThat(row(all, inactive).get("modalities")).singleElement().satisfies(m -> assertThat(m.get("blocked").asBoolean()).isTrue());
        assertThat(row(all, mixed).get("modalities")).extracting(m -> m.get("blocked").asBoolean()).containsExactlyInAnyOrder(true, false);
        assertThat(all.get("counts").get("blocked").asInt()).isEqualTo(3);
        assertThat(all.get("counts").get("active").asInt()).isEqualTo(1);
        assertThat(fetch(coord, "/students?status=BLOCKED").get("items")).extracting(r -> r.get("id").asText())
                .containsExactlyInAnyOrder(mixed.toString(), inactive.toString(), elsewhere.toString());
        assertThat(fetch(coord, "/students?modalityId=" + only.modality()).get("total").asInt()).isEqualTo(3);
        assertThat(fetch(coord, "/students?classId=" + only.klass()).get("total").asInt()).isZero();

        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(fetch(admin, "/students?status=BLOCKED").get("counts").get("blocked").asInt()).isEqualTo(2);
        assertThat(fetch(coordinator(other), "/students?status=BLOCKED").get("total").asInt()).isZero();
        assertThat(fetch(coord, "/students/" + inactive + "/enrollment").get("status").asText()).isEqualTo("INACTIVE");
        assertThat(fetch(coord, "/students/" + former + "/enrollment").get("status").asText()).isEqualTo("FORMER");
    }

    @Test
    @DisplayName("CA5: a bloqueada continua em aberto: recusa repetir, trocar, transferir, anonimizar e desativar; não conta como ativa; aparece na lista simples; encerra")
    void openEnrollment() throws Exception {
        Tenant t = tenant();
        UUID s = student(t, "Aluno Um", "1990-01-01", null);
        Setup a = setup(t, s, 0);
        status(a.row(), "BLOCKED_OVERDUE");
        var coord = coordinator(t);
        String base = "/students/" + s + "/modalities";
        String one = "{\"unitId\":\"" + t.unitId() + "\",\"modalityId\":\"" + a.modality() + "\",\"primaryClassId\":\"" + a.klass() + "\",\"planId\":\"" + a.plan() + "\"}";

        assertThat(send(coord, "POST", base, "{\"modalities\":[" + one + "]}")).isEqualTo(409);
        assertThat(send(coord, "PUT", base + "/" + a.row() + "/class", "{\"primaryClassId\":\"" + a.otherClass() + "\"}")).isEqualTo(404);
        assertThat(send(coord, "PUT", base + "/" + a.row() + "/plan", "{\"planId\":\"" + a.otherPlan() + "\"}")).isEqualTo(404);
        UUID unit = secondUnit(t);
        assertThat(send(coord, "POST", base + "/" + a.row() + "/transfer", "{\"unitId\":\"" + unit + "\",\"primaryClassId\":\"" + a.klass() + "\",\"planId\":\"" + a.plan() + "\"}"))
                .isEqualTo(404);

        JsonNode check = fetch(coord, "/students/" + s + "/anonymization-check");
        assertThat(check.get("activeModalities").asInt()).isEqualTo(1);
        assertThat(check.get("canAnonymize").asBoolean()).isFalse();
        assertThat(fetch(coord, "/units/" + t.unitId() + "/deactivation-check").get("activeStudents").asInt()).isEqualTo(1);
        assertThat(send(coord, "POST", "/classes/" + a.klass() + "/deactivate", "{}")).isEqualTo(409);
        var offer = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/v1/units/" + t.unitId() + "/modalities/" + a.modality())
                .contentType("application/json").content("{\"offered\":false}"), coord).getResponse();
        assertThat(offer.getStatus()).isEqualTo(409);
        assertThat(body(offer).toString()).contains("{\"field\":\"classStudents\",\"message\":\"1\"}");

        assertThat(names(fetch(coord, "/students/simple?classId=" + a.klass()))).containsExactly("Aluno Um:true");
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality where status = 'ACTIVE' and student_id = ?", Integer.class, s)).isZero();

        assertThat(end(coord, s, a.row())).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select before_data->>'status' from audit_log where action = 'student.modality_ended' and organization_id = ?", String.class, t.orgId()))
                .isEqualTo("BLOCKED_OVERDUE");
        assertThat(names(fetch(coord, "/students/simple?classId=" + a.klass()))).isEmpty();
    }

    @Test
    @DisplayName("CA2: data de bloqueio pela menor cobrança em atraso, nunca antes de hoje; nula sem atraso, sem meio de pagamento, avulsa, em conferência ou retida")
    void blocksOn() throws Exception {
        Tenant t = tenant();
        UUID s = student(t, "Aluno Um", "1990-01-01", null);
        Setup a = setup(t, s, 0);
        var coord = coordinator(t);
        String path = "/students/" + s + "/enrollment";
        adminJdbc().update("update unit_settings set payment_account_reference = 'conta-teste' where unit_id = ?", t.unitId());

        charge(t, s, a.row(), TODAY.plusDays(3));
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, description, due_on, plan_cents, amount_cents, status) "
                + "values (?, ?, ?, ?, 'ONE_OFF', 'Kimono', ?, 100, 100, 'OPEN')", UUID.randomUUID(), t.orgId(), t.unitId(), s, TODAY.minusDays(40));
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").isNull()).isTrue();

        UUID late = charge(t, s, a.row(), TODAY.minusDays(40).withDayOfMonth(1));
        adminJdbc().update("update charge set due_on = ? where id = ?", TODAY.minusDays(10), late);
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").asText()).isEqualTo(TODAY.plusDays(20).toString());
        adminJdbc().update("update charge set block_pause_days = 4 where id = ?", late);
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").asText()).isEqualTo(TODAY.plusDays(24).toString());
        adminJdbc().update("update charge set due_on = ?, block_pause_days = 0 where id = ?", TODAY.minusDays(45), late);
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").asText()).isEqualTo(TODAY.toString());

        adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", late);
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").isNull()).isTrue();
        adminJdbc().update("update charge set status = 'OPEN' where id = ?", late);

        UUID attempt = UUID.randomUUID();
        adminJdbc().update("insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, pix_code, expires_at) values (?, ?, ?, 'PIX', 100, 'p-109', 'code', now())",
                attempt, t.orgId(), t.unitId());
        adminJdbc().update("insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents) values (?, ?, ?, 100)", t.orgId(), attempt, late);
        adminJdbc().update("insert into payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id, kind) "
                + "values (?, ?, ?, ?, ?, 100, 'PIX', 'p-109', 'UNMATCHED')", UUID.randomUUID(), t.orgId(), late, attempt, t.unitId());
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").isNull()).isTrue();
        adminJdbc().update("update payment_duplicate set status = 'SETTLED'");

        adminJdbc().update("update unit_settings set payment_account_reference = null where unit_id = ?", t.unitId());
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").isNull()).isTrue();
        adminJdbc().update("update unit_settings set payment_account_reference = 'conta-teste' where unit_id = ?", t.unitId());
        status(a.row(), "BLOCKED_OVERDUE");
        assertThat(modality(fetch(coord, path), a.row()).get("blocksOn").isNull()).isTrue();

        AccountPrincipal teacher = who(t, Role.TEACHER);
        assertThat(call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1" + path), teacher).getResponse().getStatus()).isEqualTo(403);
        assertThat(call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1" + path), coordinator(tenant())).getResponse().getStatus())
                .isEqualTo(404);
    }

    @Test
    @DisplayName("CA6: conta só com modalidade bloqueada recebe o portal reduzido, com cobranças e carteirinha Inativo")
    void reducedPortal() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        Setup a = setup(t, s, 0);
        accepted(t, s, acc);
        charge(t, s, a.row(), TODAY.minusDays(40));
        status(a.row(), "BLOCKED_OVERDUE");
        UUID link = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'STUDENT', 'ACTIVE')", link, acc, t.orgId());
        var who = new AccountPrincipal(acc, UUID.randomUUID(), link, t.orgId(), Role.STUDENT, java.util.Set.of());

        assertThat(body(get(who, "/shell")).get("reduced").asBoolean()).isTrue();
        assertThat(get(who, "/finance?studentId=" + s).getStatus()).isEqualTo(200);
        assertThat(body(get(who, "/card?studentId=" + s)).get("status").asText()).isEqualTo("INACTIVE");
        JsonNode schedule = body(get(who, "/schedule?studentId=" + s));
        assertThat(schedule.get("reduced").asBoolean()).isTrue();
        assertThat(body(get(who, "/home?studentId=" + s)).toString()).doesNotContain(a.klass().toString());
        assertThat(body(get(who, "/announcements?studentId=" + s)).toString()).contains("\"items\":[]");
        JsonNode info = body(get(who, "/info?studentId=" + s));
        for (String field : new String[] {"trainings", "plans", "graduation"}) assertThat(info.get(field)).as(field).isEmpty();
    }
}
