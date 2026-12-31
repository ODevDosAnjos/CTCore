package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.mail.EmailRetryJob;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RF-COB-04, RNF-12, RNF-13, RNF-63 (issue 1279): várias cobranças pagas de uma vez, tudo ou nada, sem pagar duas vezes e com os e-mails na fila. */
class PaymentBatchIT extends PaymentBatchBase {
    @Autowired Outbox outbox;
    @Autowired EmailRetryJob emails;

    private List<Integer> receiptNumbers(UUID unit) {
        return adminJdbc().queryForList("select number from receipt where unit_id = ? order by number", Integer.class, unit);
    }

    private long sentTo(String address) {
        return outbox.list().stream().filter(m -> m.recipient().equals(address)).count();
    }

    private void email(UUID student, String address) {
        adminJdbc().update("update student set email = ? where id = ?", address, student);
    }

    private void nothingStored() {
        assertThat(count("select count(*) from payment")).isZero();
        assertThat(count("select count(*) from receipt")).isZero();
        assertThat(count("select count(*) from receipt_counter")).isZero();
        assertThat(count("select count(*) from audit_log where action = 'payment.registered'")).isZero();
        assertThat(count("select count(*) from batch_request")).isZero();
        assertThat(count("select count(*) from email_message where template = 'PAYMENT_CONFIRMED'")).isZero();
    }

    @Test
    @DisplayName("RF-COB-04 (T7): pagadores diferentes, um pagamento, um recibo, uma auditoria e um aviso por cobrança, com números seguidos")
    void paysEachCharge() throws Exception {
        var t = tenant();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "lote-", t.unitId());
        UUID minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2018-01-01");
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        Item a = open(t, "Maria Souza", 15000), b = open(t, "Caio Costa", 9000), c = new Item(charge(t, t.unitId(), minor, 100, "OPEN"), 100);
        OffsetDateTime past = OffsetDateTime.parse("2026-01-15T12:00:00Z");

        var r = ok(post(body(UUID.randomUUID(), ",\"observation\":\" na recepção \",\"paidAt\":\"" + past + "\"", a, b, c), admin), 201);

        assertThat(r.get("paid").asInt()).isEqualTo(3);
        assertThat(r.get("totalCents").asLong()).isEqualTo(24100);
        assertThat(r.get("receipts").get("queued").asInt()).isZero();
        assertThat(r.get("receipts").get("withoutAddress").asInt()).isZero();
        for (Item i : new Item[] {a, b, c}) assertThat(status(i.charge())).isEqualTo("PAID");
        assertThat(receiptNumbers(t.unitId())).containsExactly(1, 2, 3);
        var payments = adminJdbc().queryForList("select charge_id, amount_cents, method, origin, observation, registered_by_account_id, paid_at from payment order by amount_cents");
        assertThat(payments).hasSize(3).allSatisfy(p -> assertThat(p).containsEntry("method", "CASH").containsEntry("origin", "MANAGEMENT")
                .containsEntry("observation", "na recepção").containsEntry("registered_by_account_id", admin.accountId()));
        assertThat(payments.get(0)).containsEntry("charge_id", c.charge()).containsEntry("amount_cents", 100L);
        assertThat(((java.sql.Timestamp) payments.get(0).get("paid_at")).toInstant()).isEqualTo(past.toInstant());
        assertThat(adminJdbc().queryForObject("select payer_guardian_id from charge where id = ?", UUID.class, c.charge())).isEqualTo(guardian);
        var audits = adminJdbc().queryForList("select actor_id, actor_profile, unit_id, after_data::text as after from audit_log "
                + "where organization_id = ? and action = 'payment.registered'", t.orgId());
        assertThat(audits).hasSize(3).allSatisfy(x -> {
            assertThat(x).containsEntry("actor_id", admin.accountId()).containsEntry("actor_profile", "ADMINISTRATOR").containsEntry("unit_id", t.unitId());
            assertThat((String) x.get("after")).contains("\"receiptRequested\": false").doesNotContain("recepção");
        });
        assertThat(count("select count(*) from notification where link_id = ? and type = 'PAYMENT_RECEIVED'", admin.activeLinkId())).isEqualTo(3);
        assertThat(adminJdbc().queryForObject("select result::text || body_hash from batch_request", String.class)).doesNotContain("recepção", "Souza");
    }

    @Test
    @DisplayName("RN-COB-16 (T7): cada academia segue a própria sequência de recibos, também entre um lote e outro")
    void numbersPerUnit() throws Exception {
        var t = tenant();
        var other = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Item a = open(t, "Ana", 100), b = open(other, "Bia", 200), c = open(t, "Caio", 300), d = open(other, "Davi", 400), e = open(t, "Elisa", 500);

        ok(post(body(UUID.randomUUID(), "", a, c), admin), 201);
        ok(post(body(UUID.randomUUID(), "", b, d), account(other, Role.ADMINISTRATOR)), 201);
        ok(post(body(UUID.randomUUID(), "", e), admin), 201);

        assertThat(receiptNumbers(t.unitId())).containsExactly(1, 2, 3);
        assertThat(receiptNumbers(other.unitId())).containsExactly(1, 2);
    }

    @Test
    @DisplayName("RNF-13 (T8): paga, cancelada, em conferência ou com valor mudado no meio: nada é gravado, nenhum número é gasto e vêm todas as falhas")
    void allOrNothing() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Item fine = open(t, "Ana Alves", 100);
        Item paid = new Item(charge(t, t.unitId(), student(t, t.unitId(), "Bia Braga"), 200, "PAID"), 200);
        Item canceled = new Item(charge(t, t.unitId(), student(t, t.unitId(), "Caio Costa"), 300, "CANCELED"), 300);
        Item review = new Item(charge(t, t.unitId(), student(t, t.unitId(), "Davi Dias"), 400, "IN_REVIEW"), 400);
        Item changed = new Item(open(t, "Elisa Esteves", 500).charge(), 450);

        var r = ok(post(body(UUID.randomUUID(), "", fine, paid, changed, canceled, review), admin), 409);
        assertThat(r.get("code").asText()).isEqualTo("CHARGE_NOT_PAYABLE");
        List<String> fields = new ArrayList<>();
        r.get("fields").forEach(f -> fields.add(f.get("field").asText() + " " + f.get("message").asText()));
        assertThat(fields).containsExactly("items[1] Bia Braga: a cobrança não está mais em aberto", "items[2] Elisa Esteves: o valor mudou",
                "items[3] Caio Costa: a cobrança não está mais em aberto", "items[4] Davi Dias: a cobrança não está mais em aberto");
        nothingStored();
        assertThat(status(fine.charge())).isEqualTo("OPEN");

        var onlyValue = ok(post(body(UUID.randomUUID(), "", fine, changed), admin), 409);
        assertThat(onlyValue.get("code").asText()).isEqualTo("CONFLICT");
        assertThat(onlyValue.get("fields")).hasSize(1);
        nothingStored();

        ok(post(body(UUID.randomUUID(), "", fine), admin), 201);
        assertThat(receiptNumbers(t.unitId())).containsExactly(1);
    }

    @Test
    @DisplayName("RF-COB-04 (T8): requestId, meio, data, observação e itens inválidos são 400 com o campo, sem gravar")
    void validation() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Item a = open(t, "Ana", 100);
        String one = "{\"chargeId\":\"" + a.charge() + "\",\"amountCents\":100}";
        String head = "{\"requestId\":\"" + UUID.randomUUID() + "\",\"method\":\"CASH\",\"items\":";
        List<String> many = new ArrayList<>();
        for (int i = 0; i < 101; i++) many.add("{\"chargeId\":\"" + UUID.randomUUID() + "\",\"amountCents\":100}");
        String[][] bad = {
                {"requestId", body(null, "", a)},
                {"method", body(UUID.randomUUID(), "", a).replace("CASH", "BOLETO")},
                {"method", "{\"requestId\":\"" + UUID.randomUUID() + "\",\"items\":[" + one + "]}"},
                {"paidAt", body(UUID.randomUUID(), ",\"paidAt\":\"2099-01-01T12:00:00Z\"", a)},
                {"observation", body(UUID.randomUUID(), ",\"observation\":\"" + "x".repeat(201) + "\"", a)},
                {"items", head + "null}"},
                {"items", head + "[]}"},
                {"items", head + "[null]}"},
                {"items", head + "[" + one + "," + one + "]}"},
                {"items", head + "[" + String.join(",", many) + "]}"},
                {"items", head + "[{\"amountCents\":100}]}"},
                {"items", head + "[{\"chargeId\":\"" + a.charge() + "\"}]}"}};
        for (String[] b : bad) {
            var r = ok(post(b[1], admin), 400);
            assertThat(r.get("fields").get(0).get("field").asText()).as(b[1]).isEqualTo(b[0]);
        }
        nothingStored();
    }

    @Test
    @DisplayName("RNF-12 (T9): o mesmo pedido, até com a lista em outra ordem, não paga, avisa nem audita de novo; corpo diferente é 409")
    void idempotent() throws Exception {
        var t = tenant();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "lote-", t.unitId());
        Item a = open(t, "Ana", 100), b = open(t, "Bia", 200);
        UUID request = UUID.randomUUID();

        var first = ok(post(body(request, "", a, b), admin), 201);
        assertThat(ok(post(body(request, "", a, b), admin), 200)).isEqualTo(first);
        assertThat(ok(post(body(request, "", b, a), admin), 200)).isEqualTo(first);
        var changed = ok(post(body(request, "", a), admin), 409);
        assertThat(changed.get("code").asText()).isEqualTo("CONFLICT");
        assertThat(changed.get("fields")).isEmpty();
        ok(post(body(request, ",\"observation\":\"outra\"", a, b), admin), 409);
        ok(post(body(request, "", a, b), account(t, Role.ADMINISTRATOR)), 409);
        assertThat(count("select count(*) from payment")).isEqualTo(2);
        assertThat(count("select count(*) from audit_log where action = 'payment.registered'")).isEqualTo(2);
        assertThat(count("select count(*) from notification where link_id = ? and type = 'PAYMENT_RECEIVED'", admin.activeLinkId())).isEqualTo(2);

        String parallel = body(UUID.randomUUID(), "", open(t, "Caio", 300), open(t, "Davi", 400));
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> call = () -> post(parallel, admin).getStatus();
            var x = pool.submit(call);
            var y = pool.submit(call);
            assertThat(List.of(x.get(), y.get())).containsExactlyInAnyOrder(200, 201);
        } finally {
            pool.shutdownNow();
        }
        assertThat(count("select count(*) from payment")).isEqualTo(4);
    }

    @Test
    @DisplayName("RNF-12 (T9): dois lotes diferentes com a mesma cobrança ao mesmo tempo: um passa, o outro é 409 e nada dele é pago")
    void twoBatchesOneCharge() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Item shared = open(t, "Ana", 100), onlyFirst = open(t, "Bia", 200), onlySecond = open(t, "Caio", 300);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> first = () -> post(body(UUID.randomUUID(), "", shared, onlyFirst), admin).getStatus();
            Callable<Integer> second = () -> post(body(UUID.randomUUID(), "", shared, onlySecond), admin).getStatus();
            var x = pool.submit(first);
            var y = pool.submit(second);
            assertThat(List.of(x.get(), y.get())).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdownNow();
        }
        assertThat(count("select count(*) from payment")).isEqualTo(2);
        assertThat(count("select count(*) from payment where charge_id = ?", shared.charge())).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-INA-05 (T10): duas vencidas do mesmo aluno bloqueado reativam uma vez só, com um e-mail na fila e um aviso")
    void reactivatesOnce() throws Exception {
        var t = tenant();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "lote-", t.unitId());
        UUID student = student(t, t.unitId(), "Ana Alves");
        String address = "aluno-" + student + "@aluno.example";
        email(student, address);
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 15, 20000);
        List<Item> overdue = new ArrayList<>();
        for (String month : new String[] {"1999-11-01", "1999-12-01"}) {
            overdue.add(new Item(BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student, row, LocalDate.parse(month), null, 20000, "OPEN"), 20000));
        }
        BillingFixtures.due(adminJdbc(), overdue.get(0).charge(), "2000-01-10");
        BillingFixtures.due(adminJdbc(), overdue.get(1).charge(), "2000-02-10");
        adminJdbc().update("update enrollment_modality set status = 'BLOCKED_OVERDUE', blocked_at = now() where id = ?", row);

        ok(post(body(UUID.randomUUID(), "", overdue.get(0), overdue.get(1)), admin), 201);

        assertThat(adminJdbc().queryForObject("select status from enrollment_modality where id = ?", String.class, row)).isEqualTo("ACTIVE");
        assertThat(count("select count(*) from audit_log where action = 'student.modality_reactivated'")).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select status from email_message where template = 'MODALITY_REACTIVATED' and to_email = ?", String.class, address))
                .containsExactly("PENDING");
        assertThat(sentTo(address)).isZero();
        assertThat(count("select count(*) from notification where link_id = ? and type = 'MODALITY_REACTIVATED'", admin.activeLinkId())).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-COB-04 (T11): um recibo na fila por pagador com e-mail, nada vai ao provedor no pedido, sem endereço à parte, e a tarefa de envio entrega")
    void queuesReceipts() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Item with = open(t, "Ana Alves", 15000), without = open(t, "Bia Braga", 9000), problem = open(t, "Caio Costa", 100);
        String address = "recibo-" + with.charge() + "@aluno.example", bounced = "volta-" + with.charge() + "@aluno.example";
        email(adminJdbc().queryForObject("select student_id from charge where id = ?", UUID.class, with.charge()), address);
        UUID marked = adminJdbc().queryForObject("select student_id from charge where id = ?", UUID.class, problem.charge());
        email(marked, bounced);
        adminJdbc().update("update student set email_problem_at = now() where id = ?", marked);
        // O lote recusado não deixa e-mail na fila.
        Item paid = new Item(charge(t, t.unitId(), student(t, t.unitId(), "Davi Dias"), 100, "PAID"), 100);
        ok(post(body(UUID.randomUUID(), ",\"sendReceipt\":true", with, paid), admin), 409);
        nothingStored();

        var r = ok(post(body(UUID.randomUUID(), ",\"sendReceipt\":true", with, without, problem), admin), 201);

        assertThat(r.get("receipts").get("queued").asInt()).isEqualTo(1);
        assertThat(r.get("receipts").get("withoutAddress").asInt()).isEqualTo(2);
        var rows = adminJdbc().queryForList("select to_email, status, organization_id from email_message where template = 'PAYMENT_CONFIRMED' order by status");
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0)).containsEntry("to_email", address).containsEntry("status", "PENDING").containsEntry("organization_id", t.orgId());
        assertThat(rows.get(1)).containsEntry("to_email", bounced).containsEntry("status", "SKIPPED");
        assertThat(sentTo(address)).isZero();

        emails.run();
        assertThat(sentTo(address)).isEqualTo(1);
        assertThat(sentTo(bounced)).isZero();
        assertThat(adminJdbc().queryForObject("select status from email_message where to_email = ?", String.class, address)).isEqualTo("SENT");
    }

    @Test
    @DisplayName("Issue 1289: no lote, as cobranças da mesma pessoa viram um e-mail só na fila, e a contagem continua sendo de recibos")
    void queuesOneEmailPerPerson() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Item first = open(t, "Duda Duas", 15000);
        UUID student = adminJdbc().queryForObject("select student_id from charge where id = ?", UUID.class, first.charge());
        Item second = new Item(charge(t, t.unitId(), student, 5000, "OPEN"), 5000);
        String address = "junto-" + first.charge() + "@aluno.example";
        email(student, address);

        var r = ok(post(body(UUID.randomUUID(), ",\"sendReceipt\":true", first, second), admin), 201);

        assertThat(r.get("receipts").get("queued").asInt()).isEqualTo(2);
        assertThat(count("select count(*) from email_message where template = 'PAYMENT_CONFIRMED'")).isEqualTo(1);
        emails.run();
        assertThat(sentTo(address)).isEqualTo(1);
    }
}
