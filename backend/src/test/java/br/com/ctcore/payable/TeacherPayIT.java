package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PRO-10 (#926): remuneração do professor e a conta a pagar, com relógio fixo em 08/12/2026. */
class TeacherPayIT extends PayableBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired FileStorage storage;
    @Autowired ScopedAudit audit;

    @AfterEach
    void cleanTeachers() {
        adminJdbc().execute("truncate payable, teacher cascade");
    }

    private Map<String, Object> pay(String kind, Long amount, Integer day, UUID unit) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", kind);
        m.put("amountCents", amount);
        m.put("dueDay", day);
        m.put("unitId", unit);
        return m;
    }

    private Map<String, Object> fixed(Tenant t, long amount, int day) {
        return pay("FIXED", amount, day, t.unitId());
    }

    private MockHttpServletResponse teachers(HttpMethod method, String path, Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(method, "/api/v1/teachers" + path);
        if (body != null) request.contentType("application/json").content(json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    private MockHttpServletResponse put(UUID teacher, Map<String, Object> remuneration, AccountPrincipal who, UUID... units) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", "Prof Sintético");
        body.put("unitIds", List.of(units));
        if (remuneration != null) body.put("remuneration", remuneration);
        return teachers(HttpMethod.PUT, "/" + teacher, body, who);
    }

    private JsonNode save(Tenant t, UUID teacher, Map<String, Object> remuneration) throws Exception {
        return ok(put(teacher, remuneration, staff(t, Role.COORDINATOR), t.unitId()), 200);
    }

    private List<Map<String, Object>> accounts(UUID teacher) {
        return adminJdbc().queryForList("select * from payable where teacher_id = ? order by due_on", teacher);
    }

    private Map<String, Object> only(UUID teacher) {
        var rows = accounts(teacher);
        assertThat(rows).hasSize(1);
        return rows.get(0);
    }

    private String kindOf(UUID teacher) {
        return adminJdbc().queryForObject("select pay_kind from teacher where id = ?", String.class, teacher);
    }

    private int generate(Tenant t, String instant) {
        var clock = Clock.fixed(Instant.parse(instant), ZoneOffset.UTC);
        var recurring = new RecurringPayables(jdbc, new Payables(jdbc, transactions, permissions, storage, clock), audit);
        return transactions.provision(t.orgId(), () -> recurring.runUnit(t.orgId(), t.unitId()));
    }

    @Test
    @DisplayName("RN-PRO-10 CA1: fixo lança a conta do próximo vencimento na unidade, e o detalhe devolve a remuneração")
    void fixedCreatesAccount() throws Exception {
        var t = tenant();
        UUID teacher = teacher(t, "ACTIVE");
        var detail = save(t, teacher, fixed(t, 180000, 15));
        assertThat(detail.at("/remuneration/kind").asText()).isEqualTo("FIXED");
        assertThat(detail.at("/remuneration/amountCents").asLong()).isEqualTo(180000);
        assertThat(detail.at("/remuneration/dueDay").asInt()).isEqualTo(15);
        var row = only(teacher);
        assertThat(row).containsEntry("category", "TEACHER_PAY").containsEntry("kind", "FIXED").containsEntry("amount_cents", 180000L)
                .containsEntry("unit_id", t.unitId()).containsEntry("recurrence_active", true).containsEntry("description", "Remuneração · Prof Sintético");
        assertThat(row.get("due_on").toString()).isEqualTo("2026-12-15");

        var body = new LinkedHashMap<String, Object>(Map.of("name", "Novo Sintético", "unitIds", List.of(t.unitId()), "remuneration", fixed(t, 100, 31)));
        var created = ok(teachers(HttpMethod.POST, "", body, staff(t, Role.COORDINATOR)), 201);
        assertThat(only(UUID.fromString(created.get("id").asText())).get("due_on").toString()).isEqualTo("2026-12-31");
    }

    @Test
    @DisplayName("RN-PRO-10 CA2: o primeiro vencimento é o próximo dia a partir de hoje; em mês curto, o último dia")
    void firstDue() throws Exception {
        assertThat(TeacherPay.nextDue(LocalDate.of(2027, 3, 20), 5)).isEqualTo(LocalDate.of(2027, 4, 5));
        assertThat(TeacherPay.nextDue(LocalDate.of(2027, 4, 1), 31)).isEqualTo(LocalDate.of(2027, 4, 30));
        assertThat(TeacherPay.nextDue(LocalDate.of(2027, 3, 20), 20)).isEqualTo(LocalDate.of(2027, 3, 20));
        var t = tenant();
        UUID teacher = teacher(t, "ACTIVE");
        save(t, teacher, fixed(t, 180000, 5));
        assertThat(only(teacher).get("due_on").toString()).isEqualTo("2027-01-05");
    }

    @Test
    @DisplayName("RN-PRO-10 CA3, CA4: a variável nasce sem valor; o gerador cria uma conta por mês, com o valor confirmado de referência")
    void monthly() throws Exception {
        var t = tenant();
        UUID variable = teacher(t, "ACTIVE");
        UUID steady = teacher(t, "ACTIVE");
        save(t, variable, pay("VARIABLE", null, 15, t.unitId()));
        save(t, steady, fixed(t, 180000, 10));
        assertThat(only(variable).get("amount_cents")).isNull();
        assertThat(only(variable).get("reference_amount_cents")).isNull();
        adminJdbc().update("update payable set amount_cents = 99000 where teacher_id = ?", variable);

        assertThat(generate(t, "2027-01-02T15:00:00Z")).isEqualTo(2);
        assertThat(generate(t, "2027-01-02T15:00:00Z")).isZero();
        var next = accounts(variable).get(1);
        assertThat(next.get("amount_cents")).isNull();
        assertThat(next).containsEntry("reference_amount_cents", 99000L).containsEntry("kind", "VARIABLE");
        assertThat(next.get("due_on").toString()).isEqualTo("2027-01-15");
        assertThat(accounts(steady).get(1)).containsEntry("amount_cents", 180000L);
    }

    @Test
    @DisplayName("RN-PRO-10 CA5: campos inválidos dão 400 e nada muda")
    void invalid() throws Exception {
        var t = tenant();
        var other = tenant();
        var outside = secondUnit(t);
        var closed = secondUnit(other);
        UUID teacher = teacher(t, "ACTIVE");
        var coordinator = staff(t, Role.COORDINATOR);
        Map<String, Map<String, Object>> cases = new LinkedHashMap<>();
        cases.put("remuneration.kind", pay("HOURLY", 1L, 1, t.unitId()));
        cases.put("remuneration.amountCents", pay("FIXED", null, 1, t.unitId()));
        cases.put("remuneration.dueDay", pay("FIXED", 1L, 32, t.unitId()));
        cases.put("remuneration.unitId", pay("FIXED", 1L, 1, outside.unitId()));
        for (var one : cases.entrySet()) {
            var error = ok(put(teacher, one.getValue(), coordinator, t.unitId()), 400);
            assertThat(error.toString()).contains(one.getKey());
        }
        ok(put(teacher, pay("VARIABLE", 1L, 1, t.unitId()), coordinator, t.unitId()), 400);
        ok(put(teacher, pay("FIXED", 1L, 0, t.unitId()), coordinator, t.unitId()), 400);
        ok(put(teacher, pay("FIXED", 1L, 1, closed.unitId()), coordinator, t.unitId()), 400);
        adminJdbc().update("update unit set active = false where id = ?", outside.unitId());
        ok(put(teacher, pay("FIXED", 1L, 1, outside.unitId()), coordinator, t.unitId(), outside.unitId()), 400);
        assertThat(kindOf(teacher)).isEqualTo("NONE");
        assertThat(accounts(teacher)).isEmpty();
    }

    @Test
    @DisplayName("RN-PRO-10 CA6: só o Coordenador lê e altera a remuneração")
    void coordinatorOnly() throws Exception {
        var t = tenant();
        UUID teacher = teacher(t, "ACTIVE");
        save(t, teacher, fixed(t, 180000, 15));
        var admin = staff(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(ok(teachers(HttpMethod.GET, "/" + teacher, null, admin), 200).get("remuneration").isNull()).isTrue();
        ok(put(teacher, fixed(t, 1, 1), admin, t.unitId()), 403);
        var body = Map.of("name", "Novo Sintético", "unitIds", List.of(t.unitId()), "remuneration", fixed(t, 1, 1));
        ok(teachers(HttpMethod.POST, "", body, admin), 403);
        ok(put(teacher, null, admin, t.unitId()), 200);
        assertThat(kindOf(teacher)).isEqualTo("FIXED");
        assertThat(only(teacher)).containsEntry("amount_cents", 180000L);
        for (Role role : List.of(Role.TEACHER, Role.STUDENT, Role.GUARDIAN)) {
            ok(put(teacher, fixed(t, 1, 1), staff(t, role), t.unitId()), 403);
        }
    }

    @Test
    @DisplayName("RN-PRO-10 CA7: alterar muda a conta em aberto não vencida; paga ou vencida fica como está")
    void change() throws Exception {
        var t = tenant();
        var second = secondUnit(t);
        UUID teacher = teacher(t, "ACTIVE");
        save(t, teacher, fixed(t, 180000, 15));
        UUID first = (UUID) only(teacher).get("id");

        ok(put(teacher, pay("FIXED", 200000L, 20, second.unitId()), staff(t, Role.COORDINATOR), t.unitId(), second.unitId()), 200);
        assertThat(only(teacher)).containsEntry("id", first).containsEntry("amount_cents", 200000L).containsEntry("unit_id", second.unitId());
        assertThat(only(teacher).get("due_on").toString()).isEqualTo("2026-12-20");

        save(t, teacher, pay("VARIABLE", null, 5, t.unitId()));
        var variable = only(teacher);
        assertThat(variable.get("amount_cents")).isNull();
        assertThat(variable).containsEntry("reference_amount_cents", 200000L).containsEntry("unit_id", t.unitId());
        // O dia 5 de dezembro já passou: o vencimento fica.
        assertThat(variable.get("due_on").toString()).isEqualTo("2026-12-20");

        adminJdbc().update("update payable set due_on = date '2026-12-01' where id = ?", first);
        save(t, teacher, fixed(t, 300000, 15));
        assertThat(only(teacher)).containsEntry("kind", "VARIABLE");
        assertThat(generate(t, "2027-01-02T15:00:00Z")).isEqualTo(1);
        assertThat(accounts(teacher).get(1)).containsEntry("kind", "FIXED").containsEntry("amount_cents", 300000L);
    }

    @Test
    @DisplayName("RN-CPG-07: a remuneração desfeita continua na cadeia, sem conta duplicada ao gravar, gerar ou pagar de novo")
    void undonePayment() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID teacher = teacher(t, "ACTIVE");
        save(t, teacher, fixed(t, 180000, 15));
        UUID first = (UUID) only(teacher).get("id");
        ok(pay(first, "2026-12-08", "PIX", null, who), 200);
        var paidAt = ok(send(HttpMethod.GET, "/" + first, null, who), 200).get("paidAt").asText();
        ok(send(HttpMethod.POST, "/" + first + "/undo-payment", Map.of("paidAt", paidAt, "reason", "PAID_WRONG_ACCOUNT"), who), 200);

        assertThat(only(teacher)).containsEntry("id", first).containsEntry("status", "PAYABLE").containsEntry("recurrence_active", true);
        assertThat(generate(t, "2026-12-09T15:00:00Z")).isZero();
        // A conta desfeita está em aberto e não vencida: a mudança de cadastro volta a valer para ela (RN-PRO-10).
        save(t, teacher, fixed(t, 190000, 15));
        assertThat(only(teacher)).containsEntry("id", first).containsEntry("amount_cents", 190000L);
        ok(pay(first, "2026-12-08", "PIX", null, who), 200);
        assertThat(generate(t, "2027-01-02T15:00:00Z")).isEqualTo(1);
        assertThat(generate(t, "2027-01-02T15:00:00Z")).isZero();
        assertThat(accounts(teacher)).hasSize(2);
    }

    @Test
    @DisplayName("RN-PRO-10 CA8, CA10: gravar sem mudar não mexe na conta, e religar no mês não cria a segunda")
    void unchangedAndResumed() throws Exception {
        var t = tenant();
        UUID teacher = teacher(t, "ACTIVE");
        save(t, teacher, fixed(t, 180000, 15));
        adminJdbc().update("update payable set amount_cents = 170000 where teacher_id = ?", teacher);
        save(t, teacher, fixed(t, 180000, 15));
        assertThat(only(teacher)).containsEntry("amount_cents", 170000L);

        save(t, teacher, pay("NONE", null, null, null));
        assertThat(only(teacher)).containsEntry("recurrence_active", false);
        save(t, teacher, fixed(t, 180000, 15));
        assertThat(only(teacher)).containsEntry("recurrence_active", true).containsEntry("amount_cents", 180000L);
    }

    @Test
    @DisplayName("RN-PRO-10 CA9: desligar, inativar, tirar a unidade ou parar a recorrência encerram a geração")
    void stops() throws Exception {
        var t = tenant();
        var second = secondUnit(t);
        var coordinator = staff(t, Role.COORDINATOR);
        List<UUID> all = List.of(teacher(t, "ACTIVE"), teacher(t, "ACTIVE"), teacher(t, "ACTIVE"), teacher(t, "ACTIVE"), teacher(t, "ACTIVE"));
        for (UUID teacher : all) {
            ok(put(teacher, fixed(t, 180000, 15), coordinator, t.unitId(), second.unitId()), 200);
        }
        ok(put(all.get(0), pay("NONE", null, null, null), coordinator, t.unitId()), 200);
        ok(teachers(HttpMethod.POST, "/" + all.get(1) + "/deactivate", Map.of("reason", "RESIGNED"), coordinator), 200);
        ok(put(all.get(2), null, coordinator, second.unitId()), 200);
        ok(put(all.get(3), null, staff(t, Role.ADMINISTRATOR, t.unitId(), second.unitId()), second.unitId()), 200);
        ok(send(HttpMethod.POST, "/" + only(all.get(4)).get("id") + "/stop-recurrence", null, coordinator), 200);
        for (UUID teacher : all) {
            assertThat(kindOf(teacher)).isEqualTo("NONE");
            assertThat(only(teacher)).containsEntry("recurrence_active", false).containsEntry("status", "PAYABLE");
        }
        assertThat(generate(t, "2027-01-02T15:00:00Z")).isZero();
    }

    @Test
    @DisplayName("RN-PRO-10 CA11: organização A não grava em professor nem com unidade de B; as gravações são auditadas")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID mine = teacher(a, "ACTIVE");
        UUID theirs = teacher(b, "ACTIVE");
        var coordinator = staff(a, Role.COORDINATOR);
        ok(put(theirs, fixed(a, 1, 1), coordinator, a.unitId()), 404);
        ok(put(mine, fixed(b, 1, 1), coordinator, a.unitId()), 400);
        assertThat(kindOf(theirs)).isEqualTo("NONE");
        assertThat(accounts(theirs)).isEmpty();
        save(a, mine, fixed(a, 180000, 15));
        save(a, mine, fixed(a, 190000, 15));
        assertThat(audits(a, "teacher.remuneration_changed")).isEqualTo(2);
        assertThat(audits(a, "payable.created")).isEqualTo(1);
        assertThat(audits(a, "payable.updated")).isEqualTo(1);
        assertThat(audits(b, "teacher.remuneration_changed")).isZero();
    }
}
