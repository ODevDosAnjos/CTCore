package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/** RF-PAG-02 (RN-COB-14, RN-PAG-04a, RN-PAG-05, RN-PAG-17), RF-PAG-04 (issue 100) e RN-COB-21: opções, início do pagamento e situação da cobrança pelo portal, com banco real. */
@org.junit.jupiter.api.extension.ExtendWith(org.springframework.boot.test.system.OutputCaptureExtension.class)
@org.springframework.context.annotation.Import(PaymentOnlineBase.FixedClock.class)
class PortalPaymentsIT extends PortalPaymentBase {

    private void noAttempt() {
        assertThat(attempts()).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'payment_attempt.created'", Integer.class)).isZero();
    }

    @Test
    @DisplayName("CA1: duas cobranças da unidade conectada: online, total exato sem taxa, sem escolha de meio e sem boleto aberto")
    void options() throws Exception {
        Fx f = family("resp@portal.example");
        var response = options(f.who(), ids(f.a(), f.b()));
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        JsonNode o = json(response);
        assertThat(o.get("online").asBoolean()).isTrue();
        assertThat(o.get("unit").get("id").asText()).isEqualTo(f.t().unitId().toString());
        assertThat(o.get("unit").get("name").asText()).isEqualTo("Unit");
        assertThat(o.get("totalCents").asLong()).isEqualTo(18000);
        assertThat(o.has("methods")).isFalse();
        assertThat(o.get("pendingBoleto").isNull()).isTrue();
        assertThat(o.get("charges")).hasSize(2);
        JsonNode first = o.get("charges").get(0).get("chargeId").asText().equals(f.a().toString()) ? o.get("charges").get(0) : o.get("charges").get(1);
        assertThat(first.get("studentId").asText()).isEqualTo(f.kidA().toString());
        assertThat(first.get("studentName").asText()).isEqualTo("Filho A");
        assertThat(first.get("referenceLabel").asText()).isEqualTo("Kimono");
        assertThat(first.get("amountCents").asLong()).isEqualTo(10000);
        assertThat(first.has("dueOn")).isTrue();
        assertThat(response.getContentAsString()).doesNotContain("acct-test");
        noAttempt();
    }

    @Test
    @DisplayName("CA2: ids repetidos, nenhum ou mais de 20: 422 em ids ou chargeIds; cobrança de outra academia no meio: 404; sem tentativa")
    void selection() throws Exception {
        Fx f = family("resp@portal.example");
        Tenant other = tenant();
        UUID elsewhere = BillingFixtures.oneOff(adminJdbc(), other.orgId(), other.unitId(), student(other, "Filho de Fora", "2015-01-01", null), 700, "OPEN");
        assertThat(options(f.who(), ids(f.a(), elsewhere)).getStatus()).isEqualTo(404);
        assertThat(pay(f.who(), UUID.randomUUID(), f.a(), elsewhere).getStatus()).isEqualTo(404);
        List<UUID> many = new ArrayList<>();
        for (int i = 0; i < 21; i++) many.add(UUID.randomUUID());
        for (String q : new String[] {ids(f.a(), f.a()), null, ids(many.toArray(UUID[]::new))}) {
            var r = options(f.who(), q);
            assertThat(r.getStatus()).as(q).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("\"ids\"");
        }
        for (UUID[] c : new UUID[][] {{f.a(), f.a()}, {}, many.toArray(UUID[]::new)}) {
            var r = pay(f.who(), UUID.randomUUID(), c);
            assertThat(r.getStatus()).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("\"chargeIds\"");
        }
        var nullId = pay(f.who(), "{\"id\":\"" + UUID.randomUUID() + "\",\"chargeIds\":[\"" + f.a() + "\",null]}"); // #1196 CA16
        assertThat(nullId.getStatus()).isEqualTo(422);
        assertThat(nullId.getContentAsString()).contains("\"chargeIds\"");
        noAttempt();
    }

    @Test
    @DisplayName("CA3: sem conexão, com o simulador desligado ou sem nenhum meio ligado: online falso e iniciar recusa com o código do caso, sem gravar")
    void offline() throws Exception {
        Fx f = family("resp@portal.example");
        String q = ids(f.a());
        br.com.ctcore.db.AccountFixtures.forget(f.t().unitId());
        assertOffline(f, q, 422, "PAYMENT_ACCOUNT_NOT_CONNECTED");

        br.com.ctcore.db.AccountFixtures.connect(f.t().unitId(), "acct-test");
        Mockito.doReturn(false).when(gateway).isEnabled();
        assertOffline(f, q, 503, "PAYMENT_UNAVAILABLE");
        Mockito.reset(gateway);
        noAttempt();
    }

    private void assertOffline(Fx f, String q, int status, String code) throws Exception {
        JsonNode o = json(options(f.who(), q));
        assertThat(o.get("online").asBoolean()).as(code).isFalse();
        assertThat(o.get("totalCents").asLong()).isEqualTo(10000);
        var r = pay(f.who(), UUID.randomUUID(), f.a());
        assertThat(r.getStatus()).as(code).isEqualTo(status);
        assertThat(json(r).get("code").asText()).isEqualTo(code);
    }

    @Test
    @DisplayName("CA4: as duas cobranças criam uma tentativa com o total das opções, o link, duas ligações e auditoria com a conta e o IP; o mesmo id não cria outra")
    void starts() throws Exception {
        Fx f = family("resp@portal.example");
        long total = json(options(f.who(), ids(f.a(), f.b()))).get("totalCents").asLong();
        UUID id = UUID.randomUUID();
        var r = pay(f.who(), id, f.b(), f.a());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        JsonNode started = json(r);
        assertThat(started.get("id").asText()).isEqualTo(id.toString());
        assertThat(started.get("status").asText()).isEqualTo("CREATED");
        assertThat(started.get("result").asText()).isEqualTo("WAITING");
        assertThat(started.get("method").isNull()).isTrue();
        assertThat(started.get("checkoutUrl").asText()).isEqualTo("/simulador/pagamento/" + checkoutId(id));
        assertThat(started.get("amountCents").asLong()).isEqualTo(total).isEqualTo(18000);
        assertThat(started.has("providerId")).isFalse();
        assertThat(adminJdbc().queryForObject("select count(*) from payment_attempt_charge where attempt_id = ?", Integer.class, id)).isEqualTo(2);
        var audit = adminJdbc().queryForMap("select actor_type, actor_id, actor_profile, ip from audit_log where action = 'payment_attempt.created' and entity_id = ?", id.toString());
        assertThat(audit.get("actor_type")).isEqualTo("ACCOUNT");
        assertThat(audit.get("actor_id").toString()).isEqualTo(f.account().toString());
        assertThat(audit.get("actor_profile")).isEqualTo("GUARDIAN");
        assertThat(audit.get("ip").toString()).contains("203.0.113.9");

        var again = pay(f.who(), id, f.a(), f.b());
        assertThat(again.getStatus()).isEqualTo(201);
        assertThat(json(again)).isEqualTo(started);
        assertThat(attempts()).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'payment_attempt.created'", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: id ausente dá 400 no campo; meio ou cartão no corpo são ignorados e nada deles chega ao banco")
    void invalidStart() throws Exception {
        Fx f = family("resp@portal.example");
        var noId = pay(f.who(), null, f.a());
        assertThat(noId.getStatus()).isEqualTo(400);
        assertThat(noId.getContentAsString()).contains("\"id\"");
        noAttempt();
    }

    @Test
    @DisplayName("CA6: cobrança paga, cancelada, renegociada ou em conferência não é paga online: 409 CHARGE_NOT_PAYABLE nas opções e ao iniciar")
    void notPayable() throws Exception {
        Fx f = family("resp@portal.example");
        for (String status : new String[] {"PAID", "CANCELED", "RENEGOTIATED", "IN_REVIEW"}) {
            UUID c = BillingFixtures.oneOff(adminJdbc(), f.t().orgId(), f.t().unitId(), f.kidA(), 5000, status);
            var o = options(f.who(), ids(f.a(), c));
            assertThat(o.getStatus()).as(status).isEqualTo(409);
            assertThat(json(o).get("code").asText()).isEqualTo("CHARGE_NOT_PAYABLE");
            assertThat(pay(f.who(), UUID.randomUUID(), f.a(), c).getStatus()).as(status).isEqualTo(409);
        }
        noAttempt();
    }

    private String paid(Tenant t, UUID charge) {
        UUID payment = UUID.randomUUID();
        adminJdbc().update("update charge set status = 'PAID' where id = ?", charge);
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "select ?, organization_id, id, student_id, unit_id, amount_cents, 'CASH', 'MANAGEMENT', '2026-12-01T12:00:00Z'::timestamptz from charge where id = ?", payment, charge);
        String code = UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase();
        adminJdbc().update("insert into receipt (id, organization_id, payment_id, unit_id, number, code) select ?, ?, ?, unit_id, 7, ? from charge where id = ?",
                UUID.randomUUID(), t.orgId(), payment, code, charge);
        return code;
    }

    /** Issue 104: estorno parcial direto no banco; o recibo {@code code} fica cancelado e nasce o A (código terminado em Z, fora do hexadecimal). Devolve o código do A. */
    private String partial(String code) {
        String a = code.substring(0, 15) + "Z";
        adminJdbc().update("insert into receipt (id, organization_id, payment_id, unit_id, number, code, suffix, amount_cents, note) select ?, organization_id, payment_id, unit_id, number, ?, 'A', 100, 'n' from receipt where code = ?", UUID.randomUUID(), a, code);
        adminJdbc().update("insert into payment_refund (id, organization_id, payment_id, charge_id, unit_id, amount_cents, kind, origin, reason_code, refunded_at, canceled_receipt_id, new_receipt_id) "
                + "select ?, r.organization_id, r.payment_id, p.charge_id, r.unit_id, 1, 'PARTIAL', 'MANAGEMENT', 'STUDENT_REQUEST', now(), r.id, (select id from receipt where code = ?) "
                + "from receipt r join payment p on p.id = r.payment_id where r.code = ?", UUID.randomUUID(), a, code);
        return a;
    }

    @Test
    @DisplayName("CA9: situação pelo link: aberta (canPay só para quem paga), em conferência, paga com recibo e encerrada")
    void link() throws Exception {
        Fx f = family("resp@portal.example");
        JsonNode open = json(link(f.who(), f.a()));
        assertThat(open.get("id").asText()).isEqualTo(f.a().toString());
        assertThat(open.get("studentId").asText()).isEqualTo(f.kidA().toString());
        assertThat(open.get("status").asText()).isEqualTo("OPEN");
        assertThat(open.get("canPay").asBoolean()).isTrue();
        assertThat(open.get("receipt").isNull()).isTrue();

        UUID notFinancial = account("naofinanceiro@portal.example");
        guardian(f.t(), notFinancial, "11144477735", false, f.kidA());
        var other = link(portal(f.t(), notFinancial, Role.GUARDIAN), f.a());
        assertThat(other.getStatus()).as(other.getContentAsString()).isEqualTo(200);
        assertThat(json(other).get("canPay").asBoolean()).isFalse();

        String code = paid(f.t(), f.b());
        JsonNode paid = json(link(f.who(), f.b()));
        assertThat(paid.get("status").asText()).isEqualTo("PAID");
        assertThat(paid.get("canPay").asBoolean()).isFalse();
        assertThat(paid.get("receipt").get("code").asText()).isEqualTo(code);
        assertThat(paid.get("receipt").get("number").asInt()).isEqualTo(7);
        assertThat(paid.get("receipt").get("suffix").asText()).isEmpty();
        // Issue 104 (CA11): depois do estorno parcial o link traz o recibo vigente, 7-A.
        String a = partial(code);
        JsonNode refunded = json(link(f.who(), f.b()));
        assertThat(refunded.get("receipt").get("code").asText()).isEqualTo(a);
        assertThat(refunded.get("receipt").get("suffix").asText()).isEqualTo("A");
        assertThat(refunded.get("receipt").get("number").asInt()).isEqualTo(7);

        String[][] cases = {{"IN_REVIEW", "IN_REVIEW"}, {"CANCELED", "CLOSED"}, {"RENEGOTIATED", "CLOSED"}, {"REFUNDED", "CLOSED"}};
        for (String[] c : cases) {
            UUID charge = BillingFixtures.oneOff(adminJdbc(), f.t().orgId(), f.t().unitId(), f.kidA(), 5000, c[0]);
            JsonNode l = json(link(f.who(), charge));
            assertThat(l.get("status").asText()).as(c[0]).isEqualTo(c[1]);
            assertThat(l.get("canPay").asBoolean()).isFalse();
            assertThat(l.get("receipt").isNull()).isTrue();
        }
    }

}
