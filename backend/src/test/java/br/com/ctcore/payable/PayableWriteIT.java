package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.storage.FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

/** RF-CPG-01: lançar, editar, confirmar o valor, pagar, cancelar e parar a recorrência pelas rotas, com banco e armazenamento reais. */
class PayableWriteIT extends PayableBase {
    @Autowired FileStorage storage;

    private JsonNode create(AccountPrincipal who, Consumer<Map<String, Object>> change, int status) throws Exception {
        return create(who, tenantOf(who), change, status);
    }

    private final java.util.Map<UUID, Tenant> tenants = new java.util.HashMap<>();

    private Tenant tenantOf(AccountPrincipal who) {
        return tenants.get(who.organizationId());
    }

    private JsonNode create(AccountPrincipal who, Tenant t, Consumer<Map<String, Object>> change, int status) throws Exception {
        var body = body(t);
        change.accept(body);
        return ok(send(HttpMethod.POST, "", body, who), status);
    }

    private AccountPrincipal coordinator(Tenant t) {
        tenants.put(t.orgId(), t);
        return staff(t, Role.COORDINATOR);
    }

    private void invalid(AccountPrincipal who, Consumer<Map<String, Object>> change, String field) throws Exception {
        JsonNode error = create(who, change, 422);
        assertThat(error.get("fields").get(0).get("field").asText()).isEqualTo(field);
    }

    @Test
    @DisplayName("CA5, CA6, CA7, CA20: lança cada tipo e categoria (201) e audita com a pessoa logada, mesmo com createdBy no corpo")
    void creates() throws Exception {
        var t = tenant();
        var who = coordinator(t);
        UUID teacher = teacher(t, "ACTIVE");

        JsonNode fixed = create(who, b -> b.put("createdBy", UUID.randomUUID()), 201);
        assertThat(fixed.get("status").asText()).isEqualTo("PAYABLE");
        assertThat(fixed.get("amountCents").asLong()).isEqualTo(150000);
        assertThat(fixed.get("recurrenceActive").asBoolean()).isTrue();
        assertThat(fixed.get("createdBy").asText()).isEqualTo("Gestora Sintética");
        assertThat(fixed.get("unitName").asText()).isEqualTo("Unit");
        assertThat(adminJdbc().queryForObject("select created_by_account_id from payable where id = ?", UUID.class, UUID.fromString(fixed.get("id").asText()))).isEqualTo(who.accountId());

        JsonNode variable = create(who, b -> {
            b.put("kind", "VARIABLE");
            b.remove("amountCents");
        }, 201);
        assertThat(variable.get("amountCents").isNull()).isTrue();
        assertThat(variable.get("status").asText()).isEqualTo("PAYABLE");

        JsonNode once = create(who, b -> {
            b.put("kind", "ONE_TIME");
            b.put("category", "OTHER");
            b.put("categoryText", "Seguro");
        }, 201);
        assertThat(once.get("recurrenceActive").asBoolean()).isFalse();
        assertThat(once.get("categoryText").asText()).isEqualTo("Seguro");

        JsonNode pay = create(who, b -> {
            b.put("category", "TEACHER_PAY");
            b.put("teacherId", teacher);
        }, 201);
        assertThat(pay.get("teacherName").asText()).isEqualTo("Prof Sintético");
        assertThat(audits(t, "payable.created")).isEqualTo(4);
        String audit = adminJdbc().queryForObject("select actor_id::text || ' ' || coalesce(after_data::text, '') from audit_log where organization_id = ? and action = 'payable.created' limit 1",
                String.class, t.orgId());
        assertThat(audit).startsWith(who.accountId().toString()).doesNotContain("createdBy");
    }

    @Test
    @DisplayName("CA5, CA6, CA7: campo inválido dá 422 no campo certo e nada é gravado")
    void rejects() throws Exception {
        var t = tenant();
        var who = coordinator(t);
        var other = tenant();
        UUID inactive = teacher(t, "INACTIVE");
        UUID foreign = teacher(other, "ACTIVE");
        UUID second = teacher(secondUnit(t), "ACTIVE");
        // teacher() liga o professor à unidade principal; o professor de outra unidade é o que só tem vínculo com a segunda.
        adminJdbc().update("delete from teacher_unit where teacher_id = ?", second);
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) select ?, ?, id from unit where organization_id = ? and id <> ?", t.orgId(), second, t.orgId(), t.unitId());
        invalid(who, b -> b.put("description", "ab"), "description");
        invalid(who, b -> b.put("category", "NOPE"), "category");
        invalid(who, b -> {
            b.put("category", "OTHER");
            b.put("categoryText", "ab");
        }, "categoryText");
        invalid(who, b -> b.put("amountCents", 0), "amountCents");
        invalid(who, b -> b.remove("amountCents"), "amountCents");
        invalid(who, b -> b.put("observation", "x".repeat(501)), "observation");
        invalid(who, b -> b.put("teacherId", UUID.randomUUID()), "teacherId");
        invalid(who, b -> b.remove("unitId"), "unitId");
        for (UUID bad : new UUID[] {null, inactive, foreign, second}) {
            invalid(who, b -> {
                b.put("category", "TEACHER_PAY");
                if (bad != null) b.put("teacherId", bad);
            }, "teacherId");
        }
        assertThat(count("select count(*) from payable")).isZero();
    }

    @Test
    @DisplayName("CA8: variável sem valor não paga (409, nada muda); confirma o valor (0 é 422, repetir é 409) e paga; fixa não confirma valor")
    void confirmAmount() throws Exception {
        var t = tenant();
        var who = coordinator(t);
        JsonNode variable = create(who, b -> {
            b.put("kind", "VARIABLE");
            b.remove("amountCents");
        }, 201);
        UUID id = UUID.fromString(variable.get("id").asText());

        var blocked = pay(id, "2026-12-08", "PIX", null, who);
        assertThat(blocked.getStatus()).isEqualTo(409);
        assertThat(blocked.getContentAsString()).contains("PAYABLE_AMOUNT_NOT_CONFIRMED");
        assertThat(status(id)).isEqualTo("PAYABLE");
        assertThat(send(HttpMethod.POST, "/" + id + "/confirm-amount", Map.of("amountCents", 0), who).getStatus()).isEqualTo(422);
        assertThat(send(HttpMethod.POST, "/" + id + "/confirm-amount", "{}", who).getStatus()).isEqualTo(422);
        assertThat(ok(send(HttpMethod.POST, "/" + id + "/confirm-amount", Map.of("amountCents", 80000), who), 200).get("amountCents").asLong()).isEqualTo(80000);
        assertThat(send(HttpMethod.POST, "/" + id + "/confirm-amount", Map.of("amountCents", 90000), who).getStatus()).isEqualTo(409);
        assertThat(ok(pay(id, "2026-12-08", "PIX", null, who), 200).get("status").asText()).isEqualTo("PAID");

        UUID fixed = UUID.fromString(create(who, b -> {}, 201).get("id").asText());
        assertThat(send(HttpMethod.POST, "/" + fixed + "/confirm-amount", Map.of("amountCents", 100), who).getStatus()).isEqualTo(409);
        assertThat(audits(t, "payable.amount_confirmed")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA17, CA18: edita descrição, categoria, valor, vencimento e observação; tipo e valor da variável sem valor são recusados; paga e cancelada dão 409")
    void edits() throws Exception {
        var t = tenant();
        var who = coordinator(t);
        UUID id = UUID.fromString(create(who, b -> {}, 201).get("id").asText());
        var edit = body(t);
        edit.put("description", "Aluguel novo");
        edit.put("category", "OTHER");
        edit.put("categoryText", "Sala nova");
        edit.put("amountCents", 170000);
        edit.put("dueOn", "2026-12-15");
        edit.put("observation", "Reajuste");
        JsonNode done = ok(send(HttpMethod.PUT, "/" + id, edit, who), 200);
        assertThat(done.get("description").asText()).isEqualTo("Aluguel novo");
        assertThat(done.get("amountCents").asLong()).isEqualTo(170000);
        assertThat(done.get("dueOn").asText()).isEqualTo("2026-12-15");
        assertThat(adminJdbc().queryForObject("select due_day from payable where id = ?", Integer.class, id)).isEqualTo(15);
        assertThat(audits(t, "payable.updated")).isEqualTo(1);

        var kind = body(t);
        kind.put("kind", "ONE_TIME");
        assertThat(send(HttpMethod.PUT, "/" + id, kind, who).getStatus()).isEqualTo(422);
        var nulled = body(t);
        nulled.put("category", "TEACHER_PAY");
        assertThat(send(HttpMethod.PUT, "/" + id, nulled, who).getStatus()).isEqualTo(422);
        UUID teacher = teacher(t, "ACTIVE");
        var teachers = body(t);
        teachers.put("category", "TEACHER_PAY");
        teachers.put("teacherId", teacher);
        assertThat(ok(send(HttpMethod.PUT, "/" + id, teachers, who), 200).get("teacherName").asText()).isEqualTo("Prof Sintético");

        UUID variable = UUID.fromString(create(who, b -> {
            b.put("kind", "VARIABLE");
            b.remove("amountCents");
        }, 201).get("id").asText());
        var withValue = body(t);
        withValue.put("kind", "VARIABLE");
        assertThat(send(HttpMethod.PUT, "/" + variable, withValue, who).getStatus()).isEqualTo(422);
        withValue.remove("amountCents");
        assertThat(ok(send(HttpMethod.PUT, "/" + variable, withValue, who), 200).get("amountCents").isNull()).isTrue();

        UUID paid = payable(t, "ONE_TIME", 1000L, "2026-12-01", "PAID");
        UUID canceled = payable(t, "ONE_TIME", 1000L, "2026-12-01", "CANCELED");
        var once = body(t);
        once.put("kind", "ONE_TIME");
        for (UUID closed : new UUID[] {paid, canceled}) {
            assertThat(send(HttpMethod.PUT, "/" + closed, once, who).getStatus()).isEqualTo(409);
            assertThat(send(HttpMethod.POST, "/" + closed + "/confirm-amount", Map.of("amountCents", 100), who).getStatus()).isEqualTo(409);
            assertThat(send(HttpMethod.POST, "/" + closed + "/cancel", Map.of("reason", "DUPLICATE"), who).getStatus()).isEqualTo(409);
            assertThat(pay(closed, "2026-12-08", "PIX", null, who).getStatus()).isEqualTo(409);
        }
    }

    @Test
    @DisplayName("CA14, CA15: paga com comprovante (URL assinada, quem pagou, data e meio); sem comprovante também; dados inválidos dão 422 e a conta segue aberta; pagar de novo é 409 sem trocar o comprovante")
    void pays() throws Exception {
        var t = tenant();
        var who = coordinator(t);
        UUID id = UUID.fromString(create(who, b -> {}, 201).get("id").asText());

        assertThat(pay(id, "2026-12-09", "PIX", pdf(), who).getStatus()).isEqualTo(422);
        assertThat(pay(id, null, "PIX", pdf(), who).getStatus()).isEqualTo(422);
        assertThat(pay(id, "2026-12-08", "CHEQUE", pdf(), who).getStatus()).isEqualTo(422);
        assertThat(pay(id, "2026-12-08", "PIX", "texto".getBytes(), who).getStatus()).isEqualTo(422);
        assertThat(pay(id, "2026-12-08", "PIX", new byte[0], who).getStatus()).isEqualTo(422);
        assertThat(pay(id, "2026-12-08", "PIX", new byte[5 * 1024 * 1024 + 1], who).getStatus()).isEqualTo(422);
        assertThat(pay(id, "oito", "PIX", pdf(), who).getStatus()).isEqualTo(400);
        assertThat(status(id)).isEqualTo("PAYABLE");

        JsonNode paid = ok(pay(id, "2026-12-08", "PIX", pdf(), who), 200);
        assertThat(paid.get("status").asText()).isEqualTo("PAID");
        assertThat(paid.get("paidOn").asText()).isEqualTo("2026-12-08");
        assertThat(paid.get("method").asText()).isEqualTo("PIX");
        assertThat(paid.get("paidBy").asText()).isEqualTo("Gestora Sintética");
        assertThat(paid.get("receiptUrl").asText()).contains("payable-receipt-" + id);
        assertThat(paid.toString()).doesNotContain("receiptFileKey");
        String key = adminJdbc().queryForObject("select receipt_file_key from payable where id = ?", String.class, id);

        assertThat(pay(id, "2026-12-07", "CASH", pdf(), who).getStatus()).isEqualTo(409);
        assertThat(adminJdbc().queryForObject("select receipt_file_key from payable where id = ?", String.class, id)).isEqualTo(key);

        UUID second = UUID.fromString(create(who, b -> {}, 201).get("id").asText());
        assertThat(ok(pay(second, "2026-12-01", "BOLETO", null, who), 200).get("receiptUrl").isNull()).isTrue();
        String audited = adminJdbc().queryForObject("select string_agg(coalesce(before_data::text, '') || coalesce(after_data::text, ''), ' ') from audit_log where organization_id = ? and action = 'payable.paid'",
                String.class, t.orgId());
        assertThat(audited).contains("hasReceipt").doesNotContain("payable-receipt").doesNotContain(key);

        try (var ignored = OrganizationContext.open(who)) {
            storage.delete(key);
        }
        assertThat(ok(send(HttpMethod.GET, "/" + id, null, who), 200).get("receiptUrl").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA16, CA17: cancela com motivo da lista ou Outro com texto (quem cancelou gravado); motivo ausente, fora da lista ou Outro sem texto dão 422")
    void cancels() throws Exception {
        var t = tenant();
        var who = coordinator(t);
        UUID id = UUID.fromString(create(who, b -> {}, 201).get("id").asText());

        assertThat(send(HttpMethod.POST, "/" + id + "/cancel", null, who).getStatus()).isEqualTo(422);
        for (Map<String, Object> bad : java.util.List.of(Map.<String, Object>of(), Map.<String, Object>of("reason", "HOLIDAY"), Map.<String, Object>of("reason", "OTHER", "reasonText", "ab"))) {
            assertThat(send(HttpMethod.POST, "/" + id + "/cancel", bad, who).getStatus()).isEqualTo(422);
        }
        assertThat(send(HttpMethod.POST, "/" + id + "/cancel", "{}", who).getStatus()).isEqualTo(422);
        assertThat(status(id)).isEqualTo("PAYABLE");

        JsonNode done = ok(send(HttpMethod.POST, "/" + id + "/cancel", Map.of("reason", "OTHER", "reasonText", "Contrato encerrado"), who), 200);
        assertThat(done.get("status").asText()).isEqualTo("CANCELED");
        assertThat(done.get("cancelReason").asText()).isEqualTo("OTHER");
        assertThat(done.get("cancelReasonText").asText()).isEqualTo("Contrato encerrado");
        assertThat(done.get("canceledBy").asText()).isEqualTo("Gestora Sintética");
        UUID other = UUID.fromString(create(who, b -> {}, 201).get("id").asText());
        assertThat(ok(send(HttpMethod.POST, "/" + other + "/cancel", Map.of("reason", "SERVICE_CANCELED"), who), 200).get("cancelReason").asText()).isEqualTo("SERVICE_CANCELED");
        assertThat(audits(t, "payable.canceled")).isEqualTo(2);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'payable.canceled' and reason_code = 'SERVICE_CANCELED'", t.orgId())).isEqualTo(1);
        assertThat(send(HttpMethod.POST, "/" + id + "/cancel", Map.of("reason", "DUPLICATE"), who).getStatus()).isEqualTo(409);
    }

    @Test
    @DisplayName("CA12, CA17: para a recorrência (as contas existentes ficam); parar de novo, a única ou outra organização dá 409 ou 404")
    void stops() throws Exception {
        var t = tenant();
        var who = coordinator(t);
        UUID fixed = UUID.fromString(create(who, b -> {}, 201).get("id").asText());
        UUID once = UUID.fromString(create(who, b -> b.put("kind", "ONE_TIME"), 201).get("id").asText());

        JsonNode stopped = ok(send(HttpMethod.POST, "/" + fixed + "/stop-recurrence", null, who), 200);
        assertThat(stopped.get("recurrenceActive").asBoolean()).isFalse();
        assertThat(stopped.get("status").asText()).isEqualTo("PAYABLE");
        assertThat(send(HttpMethod.POST, "/" + fixed + "/stop-recurrence", null, who).getStatus()).isEqualTo(409);
        assertThat(send(HttpMethod.POST, "/" + once + "/stop-recurrence", null, who).getStatus()).isEqualTo(409);
        assertThat(audits(t, "payable.recurrence_stopped")).isEqualTo(1);
        assertThat(count("select count(*) from payable where organization_id = ?", t.orgId())).isEqualTo(2);
    }
}
