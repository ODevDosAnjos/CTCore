package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-MAT-16, RN-MAT-23 (#1181, issue 1281): o portal marca e o servidor recusa a turma e o plano fora da faixa etária do aluno; ao aprovar, a gestão
 * confirma a turma fora da faixa. Hoje é 16/12/2026.
 */
@Import(PortalClock.class)
class PortalRequestAgeIT extends PortalRequestBase {
    private record World(Tenant t, UUID kid, Setup m, AccountPrincipal who) {}

    /** Menor com o responsável financeiro na conta. */
    private World world(String birth) {
        Tenant t = tenant();
        UUID acc = account("financeiro@portal.example");
        UUID kid = student(t, "Filho", birth, null);
        Setup m = setup(t, kid, 0);
        guardian(t, acc, "52998224725", true, kid);
        accepted(t, kid, acc);
        return new World(t, kid, m, portal(t, acc, Role.GUARDIAN));
    }

    private UUID range(Tenant t, int min, Integer max) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, ?, ?, ?, ?)", id, t.orgId(), "Faixa " + id, "faixa " + id, min, max);
        return id;
    }

    private UUID klass(World w, UUID range) {
        UUID id = EnrollmentFixtures.klass(adminJdbc(), w.t().orgId(), w.t().unitId(), w.m().modality(), EnrollmentFixtures.teacher(adminJdbc(), w.t().orgId(), null));
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, id);
        return id;
    }

    private UUID plan(World w, UUID range) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                id, w.t().orgId(), w.t().unitId(), w.m().modality(), range, "P" + id, "p" + id);
        return id;
    }

    /** Id da opção e o motivo ("null" quando pode ser pedida); confere que os dois campos concordam. */
    private Map<String, String> choices(World w, String list) throws Exception {
        Map<String, String> out = new HashMap<>();
        for (JsonNode c : body(get(w.who(), "/students/" + w.kid() + "/request-options")).get("modalities").get(0).get(list)) {
            assertThat(c.get("available").asBoolean()).isEqualTo(c.get("unavailableReason").isNull());
            out.put(c.get("id").asText(), c.get("unavailableReason").asText());
        }
        return out;
    }

    private static String ask(World w, String kind, String field, UUID target) {
        return "{\"kind\":\"" + kind + "\",\"modalityRowId\":\"" + w.m().row() + "\",\"" + field + "\":\"" + target + "\"}";
    }

    private void refused(World w, String kind, String field, UUID target) throws Exception {
        var r = request(w.who(), w.kid(), ask(w, kind, field, target));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(400);
        assertThat(body(r).get("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(r.getContentAsString()).contains(field).contains("faixa etária");
    }

    @Test
    @DisplayName("CA1, CA2: turma e plano 18+ vêm indisponíveis para a criança e o pedido direto à API é recusado sem gravar nada; os da idade dela são aceitos")
    void outOfRange() throws Exception {
        World w = world("2017-03-10");
        UUID adult = range(w.t(), 18, null), kids = range(w.t(), 4, 12);
        UUID adultClass = klass(w, adult), kidsClass = klass(w, kids), adultPlan = plan(w, adult), kidsPlan = plan(w, kids), openPlan = plan(w, null);

        assertThat(choices(w, "classes")).isEqualTo(Map.of(adultClass.toString(), "AGE", kidsClass.toString(), "null", w.m().otherClass().toString(), "null"));
        assertThat(choices(w, "plans")).isEqualTo(Map.of(adultPlan.toString(), "AGE", kidsPlan.toString(), "null", openPlan.toString(), "null", w.m().otherPlan().toString(), "null"));

        int audits = adminJdbc().queryForObject("select count(*) from audit_log", Integer.class);
        refused(w, "CLASS_CHANGE", "targetClassId", adultClass);
        refused(w, "PLAN_CHANGE", "targetPlanId", adultPlan);
        assertThat(requests("true")).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log", Integer.class)).isEqualTo(audits);
        assertThat(adminJdbc().queryForObject("select count(*) from notification where ref_type = 'portal_request'", Integer.class)).isZero();

        assertThat(request(w.who(), w.kid(), ask(w, "CLASS_CHANGE", "targetClassId", kidsClass)).getStatus()).isEqualTo(201);
        assertThat(request(w.who(), w.kid(), ask(w, "PLAN_CHANGE", "targetPlanId", kidsPlan)).getStatus()).isEqualTo(201);
    }

    @Test
    @DisplayName("CA3: a idade igual à mínima ou à máxima cabe, no dia do aniversário já conta, e no fuso da unidade")
    void limits() throws Exception {
        World w = world("2013-12-17"); // faz 13 anos amanhã em São Paulo; em Kiritimati já é dia 17
        UUID upTo12 = klass(w, range(w.t(), 4, 12)), from13 = klass(w, range(w.t(), 13, 17)), from12 = klass(w, range(w.t(), 12, null));
        var today = choices(w, "classes");
        assertThat(today.get(upTo12.toString())).isEqualTo("null");
        assertThat(today.get(from12.toString())).isEqualTo("null");
        assertThat(today.get(from13.toString())).isEqualTo("AGE");

        adminJdbc().update("update unit set timezone = 'Pacific/Kiritimati' where id = ?", w.t().unitId());
        var birthday = choices(w, "classes");
        assertThat(birthday.get(upTo12.toString())).isEqualTo("AGE");
        assertThat(birthday.get(from13.toString())).isEqualTo("null");
        refused(w, "CLASS_CHANGE", "targetClassId", upTo12);
    }

    @Test
    @DisplayName("CA6: pedido antigo de turma fora da faixa só é aprovado com a confirmação e sem ela segue aberto; o de plano fica a critério da gestão")
    void alreadyOpen() throws Exception {
        World w = world("2017-03-10");
        String klass = body(request(w.who(), w.kid(), classChange(w.m()))).get("id").asText(), plan = body(request(w.who(), w.kid(), planChange(w.m()))).get("id").asText();
        UUID adult = range(w.t(), 18, null);
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", adult, w.m().otherClass());
        adminJdbc().update("update plan set age_range_id = ? where id = ?", adult, w.m().otherPlan());
        var admin = manager(w.t(), Role.ADMINISTRATOR, w.t().unitId());

        String base = "/api/v1/students/" + w.kid() + "/modalities/" + w.m().row();
        String change = "{\"primaryClassId\":\"" + w.m().otherClass() + "\",\"otherClassIds\":[],\"portalRequestId\":\"" + klass + "\"%s}";
        var byClass = call(MockMvcRequestBuilders.put(base + "/class").contentType("application/json").content(change.formatted("")), admin).getResponse();
        assertThat(byClass.getStatus()).as(byClass.getContentAsString()).isEqualTo(409);
        assertThat(byClass.getContentAsString()).contains("AGE_RANGE_NOT_CONFIRMED", "primaryClassId", "9 anos, faixa 18 ou mais");
        assertThat(requests("id = ?::uuid and status = 'OPEN'", klass)).isEqualTo(1);
        assertThat(auditsOf("student.class_changed", w.kid().toString())).isZero();

        String seen = ",\"ageConfirmations\":[{\"classId\":\"" + w.m().otherClass() + "\",\"studentAge\":9,\"minAge\":18,\"maxAge\":null}]";
        var confirmed = call(MockMvcRequestBuilders.put(base + "/class").contentType("application/json").content(change.formatted(seen)), admin).getResponse();
        assertThat(confirmed.getStatus()).as(confirmed.getContentAsString()).isEqualTo(200);
        assertThat(requests("id = ?::uuid and status = 'APPROVED'", klass)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select after_data -> 'ageRangeConfirmed' -> 0 ->> 'studentAge' from audit_log where action = 'student.class_changed' "
                + "and entity_id = ?", String.class, w.kid().toString())).isEqualTo("9");

        var byPlan = call(MockMvcRequestBuilders.put(base + "/plan").contentType("application/json")
                .content("{\"planId\":\"" + w.m().otherPlan() + "\",\"portalRequestId\":\"" + plan + "\"}"), admin).getResponse();
        assertThat(byPlan.getStatus()).as(byPlan.getContentAsString()).isEqualTo(200);
        assertThat(requests("id = ?::uuid and status = 'APPROVED'", plan)).isEqualTo(1);
    }
}
