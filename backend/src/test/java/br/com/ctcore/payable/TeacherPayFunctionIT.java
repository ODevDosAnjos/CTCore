package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ORG-18 and RN-PRO-10 (#1274): with contas a pagar off the teacher pay is hidden and refused, and what is stored stays. */
class TeacherPayFunctionIT extends PayableBase {
    @AfterEach
    void cleanTeachers() {
        adminJdbc().execute("truncate payable, teacher cascade");
    }

    private Map<String, Object> fixed(Tenant t, long amount) {
        return new LinkedHashMap<String, Object>(Map.of("kind", "FIXED", "amountCents", amount, "dueDay", 15, "unitId", t.unitId()));
    }

    private MockHttpServletResponse teachers(HttpMethod method, String path, Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(method, "/api/v1/teachers" + path);
        if (body != null) request.contentType("application/json").content(json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    private MockHttpServletResponse put(Tenant t, UUID teacher, Map<String, Object> remuneration, AccountPrincipal who) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", "Prof Sintético");
        body.put("unitIds", List.of(t.unitId()));
        if (remuneration != null) body.put("remuneration", remuneration);
        return teachers(HttpMethod.PUT, "/" + teacher, body, who);
    }

    private void turn(boolean on, AccountPrincipal owner) throws Exception {
        var request = MockMvcRequestBuilders.put("/api/v1/organization/functions/payables").contentType("application/json").content("{\"enabled\":" + on + "}");
        ok(call(request, owner).getResponse(), 200);
    }

    private long amountOf(UUID teacher) {
        return adminJdbc().queryForObject("select pay_amount_cents from teacher where id = ?", Long.class, teacher);
    }

    @Test
    @DisplayName("RN-ORG-18: hidden and refused while off; omitting keeps what is stored; turning on shows it again")
    void hiddenWhileOff() throws Exception {
        var t = tenant();
        var owner = staff(t, Role.COORDINATOR);
        UUID teacher = teacher(t, "ACTIVE");
        ok(put(t, teacher, fixed(t, 180000), owner), 200);
        turn(false, owner);

        assertThat(ok(teachers(HttpMethod.GET, "/" + teacher, null, owner), 200).get("remuneration").isNull()).isTrue();
        var refused = put(t, teacher, fixed(t, 999), owner);
        assertThat(refused.getStatus()).isEqualTo(403);
        assertThat(refused.getContentAsString()).contains("FUNCTION_DISABLED");
        ok(put(t, teacher, null, owner), 200);
        assertThat(amountOf(teacher)).isEqualTo(180000);
        // The other academy still sees and writes the pay; the assistant never does.
        var other = tenant();
        var otherOwner = staff(other, Role.COORDINATOR);
        UUID theirs = teacher(other, "ACTIVE");
        assertThat(ok(put(other, theirs, fixed(other, 500), otherOwner), 200).at("/remuneration/amountCents").asLong()).isEqualTo(500);
        assertThat(ok(teachers(HttpMethod.GET, "/" + theirs, null, staff(other, Role.ADMINISTRATOR)), 200).get("remuneration").isNull()).isTrue();

        turn(true, owner);
        assertThat(ok(teachers(HttpMethod.GET, "/" + teacher, null, owner), 200).at("/remuneration/amountCents").asLong()).isEqualTo(180000);
    }

    @Test
    @DisplayName("RN-PRO-10: inactivating while off still ends the chain, and turning on creates nothing for that teacher")
    void inactivatedWhileOff() throws Exception {
        var t = tenant();
        var owner = staff(t, Role.COORDINATOR);
        UUID teacher = teacher(t, "ACTIVE");
        ok(put(t, teacher, fixed(t, 180000), owner), 200);
        turn(false, owner);
        ok(teachers(HttpMethod.POST, "/" + teacher + "/deactivate", Map.of("reason", "RESIGNED"), owner), 200);
        assertThat(count("select count(*) from payable where teacher_id = ? and recurrence_active", teacher)).isZero();

        turn(true, owner);
        assertThat(count("select count(*) from payable where teacher_id = ?", teacher)).isEqualTo(1);
    }
}
