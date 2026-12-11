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
    @DisplayName("CA1: duas cobranças da unidade conectada: online, total exato sem taxa e só Pix, crédito e débito ligados, nessa ordem; boleto nunca")
    void options() throws Exception {
        Fx f = family("resp@portal.example");
        var response = options(f.who(), ids(f.a(), f.b()));
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        JsonNode o = json(response);
        assertThat(o.get("online").asBoolean()).isTrue();
        assertThat(o.get("unit").get("id").asText()).isEqualTo(f.t().unitId().toString());
        assertThat(o.get("unit").get("name").asText()).isEqualTo("Unit");
        assertThat(o.get("totalCents").asLong()).isEqualTo(18000);
        assertThat(o.get("methods").toString()).isEqualTo("[\"PIX\",\"CREDIT_CARD\",\"DEBIT_CARD\"]");
        assertThat(o.get("charges")).hasSize(2);
        JsonNode first = o.get("charges").get(0).get("chargeId").asText().equals(f.a().toString()) ? o.get("charges").get(0) : o.get("charges").get(1);
        assertThat(first.get("studentId").asText()).isEqualTo(f.kidA().toString());
        assertThat(first.get("studentName").asText()).isEqualTo("Filho A");
        assertThat(first.get("referenceLabel").asText()).isEqualTo("Kimono");
        assertThat(first.get("amountCents").asLong()).isEqualTo(10000);
        assertThat(first.has("dueOn")).isTrue();
        assertThat(response.getContentAsString()).doesNotContain("acct-test").doesNotContain("BOLETO");

        adminJdbc().update("update unit_settings set online_debit_card_enabled = false where unit_id = ?", f.t().unitId());
        assertThat(json(options(f.who(), ids(f.a()))).get("methods").toString()).isEqualTo("[\"PIX\",\"CREDIT_CARD\"]");
        noAttempt();
    }

    @Test
    @DisplayName("CA2: unidades diferentes, ids repetidos, nenhum ou mais de 20: 422 em ids ou chargeIds, sem tentativa")
    void selection() throws Exception {
        Fx f = family("resp@portal.example");
        UUID second = secondUnit(f.t());
        UUID elsewhere = BillingFixtures.oneOff(adminJdbc(), f.t().orgId(), second, f.kidA(), 700, "OPEN");
        List<UUID> many = new ArrayList<>();
        for (int i = 0; i < 21; i++) many.add(UUID.randomUUID());
        for (String q : new String[] {ids(f.a(), elsewhere), ids(f.a(), f.a()), null, ids(many.toArray(UUID[]::new))}) {
            var r = options(f.who(), q);
            assertThat(r.getStatus()).as(q).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("\"ids\"");
        }
        for (UUID[] c : new UUID[][] {{f.a(), elsewhere}, {f.a(), f.a()}, {}, many.toArray(UUID[]::new)}) {
            var r = pay(f.who(), UUID.randomUUID(), "PIX", c);
            assertThat(r.getStatus()).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("\"chargeIds\"");
        }
        noAttempt();
    }

    @Test
    @DisplayName("CA3: sem conexão, com o simulador desligado ou sem nenhum meio da 1.0 ligado: online falso e iniciar recusa com o código do caso, sem gravar")
    void offline() throws Exception {
        Fx f = family("resp@portal.example");
        String q = ids(f.a());
        adminJdbc().update("update unit_settings set payment_account_reference = null where unit_id = ?", f.t().unitId());
        assertOffline(f, q, 422, "PAYMENT_ACCOUNT_NOT_CONNECTED");

        adminJdbc().update("update unit_settings set payment_account_reference = 'acct-test' where unit_id = ?", f.t().unitId());
        Mockito.doReturn(false).when(gateway).isEnabled();
        assertOffline(f, q, 503, "PAYMENT_UNAVAILABLE");
        Mockito.reset(gateway);

        adminJdbc().update("update unit_settings set online_pix_enabled = false, online_credit_card_enabled = false, online_debit_card_enabled = false, "
                + "online_bank_slip_enabled = true where unit_id = ?", f.t().unitId());
        assertOffline(f, q, 422, "PAYMENT_METHOD_DISABLED");
        noAttempt();
    }

    private void assertOffline(Fx f, String q, int status, String code) throws Exception {
        JsonNode o = json(options(f.who(), q));
        assertThat(o.get("online").asBoolean()).as(code).isFalse();
        assertThat(o.get("methods")).as(code).isEmpty();
        assertThat(o.get("totalCents").asLong()).isEqualTo(10000);
        var r = pay(f.who(), UUID.randomUUID(), "PIX", f.a());
        assertThat(r.getStatus()).as(code).isEqualTo(status);
        assertThat(json(r).get("code").asText()).isEqualTo(code);
    }

    @Test
    @DisplayName("CA4: Pix das duas cobranças cria uma tentativa com o total das opções, duas ligações e auditoria com a conta e o IP; o mesmo id não cria outra")
    void starts() throws Exception {
        Fx f = family("resp@portal.example");
        long total = json(options(f.who(), ids(f.a(), f.b()))).get("totalCents").asLong();
        UUID id = UUID.randomUUID();
        var r = pay(f.who(), id, "PIX", f.b(), f.a());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        JsonNode started = json(r);
        assertThat(started.get("id").asText()).isEqualTo(id.toString());
        assertThat(started.get("status").asText()).isEqualTo("CREATED");
        assertThat(started.get("method").asText()).isEqualTo("PIX");
        assertThat(started.get("amountCents").asLong()).isEqualTo(total).isEqualTo(18000);
        assertThat(started.has("providerId")).isFalse();
        assertThat(adminJdbc().queryForObject("select count(*) from payment_attempt_charge where attempt_id = ?", Integer.class, id)).isEqualTo(2);
        var audit = adminJdbc().queryForMap("select actor_type, actor_id, actor_profile, ip from audit_log where action = 'payment_attempt.created' and entity_id = ?", id.toString());
        assertThat(audit.get("actor_type")).isEqualTo("ACCOUNT");
        assertThat(audit.get("actor_id").toString()).isEqualTo(f.account().toString());
        assertThat(audit.get("actor_profile")).isEqualTo("GUARDIAN");
        assertThat(audit.get("ip").toString()).contains("203.0.113.9");

        var again = pay(f.who(), id, "PIX", f.a(), f.b());
        assertThat(again.getStatus()).isEqualTo(201);
        assertThat(json(again)).isEqualTo(started);
        assertThat(attempts()).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'payment_attempt.created'", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: boleto, meio fora da lista ou ausente e id ausente dão 400 no campo; crédito desligado dá PAYMENT_METHOD_DISABLED; nada é gravado")
    void invalidStart() throws Exception {
        Fx f = family("resp@portal.example");
        for (String method : new String[] {"BOLETO", "CASH", null}) {
            var r = pay(f.who(), UUID.randomUUID(), method, f.a());
            assertThat(r.getStatus()).as(method).isEqualTo(400);
            assertThat(r.getContentAsString()).contains("\"method\"");
        }
        var noId = pay(f.who(), null, "PIX", f.a());
        assertThat(noId.getStatus()).isEqualTo(400);
        assertThat(noId.getContentAsString()).contains("\"id\"");
        adminJdbc().update("update unit_settings set online_credit_card_enabled = false where unit_id = ?", f.t().unitId());
        var off = pay(f.who(), UUID.randomUUID(), "CREDIT_CARD", f.a());
        assertThat(off.getStatus()).isEqualTo(422);
        assertThat(json(off).get("code").asText()).isEqualTo("PAYMENT_METHOD_DISABLED");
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
            assertThat(pay(f.who(), UUID.randomUUID(), "PIX", f.a(), c).getStatus()).as(status).isEqualTo(409);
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

    private static java.time.Instant instant(JsonNode node) {
        return java.time.OffsetDateTime.parse(node.asText()).toInstant();
    }

    private int created() {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = 'payment_attempt.created'", Integer.class);
    }

    @Test
    @DisplayName("issue 99 CA1, CA2: Pix devolve o código e a validade de 30 min, guardados na tentativa; o mesmo id repete; outro id gera outro código e a primeira não muda")
    void pix() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = UUID.randomUUID();
        JsonNode first = json(pay(f.who(), id, "PIX", f.a(), f.b()));
        String code = first.get("pixCode").asText();
        assertThat(code).isNotBlank();
        assertThat(instant(first.get("expiresAt"))).isEqualTo(PaymentOnlineBase.NOW.plus(java.time.Duration.ofMinutes(30)));
        var row = adminJdbc().queryForMap("select pix_code, expires_at, status from payment_attempt where id = ?", id);
        assertThat(row.get("pix_code")).isEqualTo(code);
        assertThat(((java.sql.Timestamp) row.get("expires_at")).toInstant()).isEqualTo(instant(first.get("expiresAt")));
        assertThat(json(pay(f.who(), id, "PIX", f.a(), f.b()))).isEqualTo(first);
        assertThat(attempts()).isEqualTo(1);
        assertThat(created()).isEqualTo(1);

        UUID again = UUID.randomUUID();
        var r = pay(f.who(), again, "PIX", f.a(), f.b());
        assertThat(r.getStatus()).isEqualTo(201);
        JsonNode second = json(r);
        assertThat(second.get("pixCode").asText()).isNotBlank().isNotEqualTo(code);
        assertThat(instant(second.get("expiresAt"))).isEqualTo(PaymentOnlineBase.NOW.plus(java.time.Duration.ofMinutes(30)));
        assertThat(adminJdbc().queryForMap("select pix_code, status from payment_attempt where id = ?", id)).containsEntry("pix_code", code).containsEntry("status", "CREATED");
        assertThat(attempts()).isEqualTo(2);
        assertThat(created()).isEqualTo(2);
    }

    @Test
    @DisplayName("issue 99 CA3: crédito e débito devolvem pixCode e expiresAt nulos")
    void cardHasNoPixCode() throws Exception {
        Fx f = family("resp@portal.example");
        for (String method : new String[] {"CREDIT_CARD", "DEBIT_CARD"}) {
            UUID id = UUID.randomUUID();
            var r = pay(f.who(), id, method, "CREDIT_CARD".equals(method) ? f.a() : f.b());
            assertThat(r.getStatus()).as(method).isEqualTo(201);
            assertThat(json(r).get("pixCode").isNull()).as(method).isTrue();
            assertThat(json(r).get("expiresAt").isNull()).as(method).isTrue();
            assertThat(adminJdbc().queryForObject("select pix_code is null and expires_at is null from payment_attempt where id = ?", Boolean.class, id)).isTrue();
        }
    }

    @Test
    @DisplayName("issue 99 CA4: a situação vem do registro: Criada, Aprovada depois do aviso (cobranças pagas) e Expirada depois do aviso; a consulta não grava nem chama o provedor")
    void attemptStatus() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = UUID.randomUUID();
        JsonNode started = json(pay(f.who(), id, "PIX", f.a(), f.b()));
        Mockito.clearInvocations(gateway);
        int audits = adminJdbc().queryForObject("select count(*) from audit_log", Integer.class);
        var r = status(f.who(), id);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        JsonNode s = json(r);
        assertThat(s).isEqualTo(started);
        assertThat(s.get("status").asText()).isEqualTo("CREATED");
        assertThat(s.get("method").asText()).isEqualTo("PIX");
        assertThat(s.get("amountCents").asLong()).isEqualTo(18000);
        assertThat(r.getContentAsString()).doesNotContain(providerId(id)).doesNotContain("acct-test");
        Mockito.verifyNoInteractions(gateway);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log", Integer.class)).isEqualTo(audits);

        sim().approve(providerId(id));
        assertThat(status(f.who(), id).getContentAsString()).contains("\"CREATED\"");
        assertThat(notice(providerId(id))).isEqualTo(200);
        assertThat(json(status(f.who(), id)).get("status").asText()).isEqualTo("APPROVED");
        assertThat(adminJdbc().queryForObject("select count(*) from charge where id in (?, ?) and status = 'PAID'", Integer.class, f.a(), f.b())).isEqualTo(2);

        UUID c = BillingFixtures.oneOff(adminJdbc(), f.t().orgId(), f.t().unitId(), f.kidA(), 5000, "OPEN");
        UUID late = UUID.randomUUID();
        pay(f.who(), late, "PIX", c);
        sim().expire(providerId(late));
        assertThat(notice(providerId(late))).isEqualTo(200);
        assertThat(json(status(f.who(), late)).get("status").asText()).isEqualTo("EXPIRED");
    }

    private int audits(String action, UUID id) {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = ? and entity_id = ?", Integer.class, action, id.toString());
    }

    /** RN-PAG-08: o código do cartão não fica em nenhuma coluna da tentativa nem na auditoria. */
    private void noCardToken(String token) {
        String prefix = token.substring(0, 14);
        assertThat(adminJdbc().queryForList("select p::text as row from payment_attempt p", String.class)).isNotEmpty().allSatisfy(r -> assertThat(r).doesNotContain(prefix));
        assertThat(adminJdbc().queryForList("select a::text as row from audit_log a", String.class)).allSatisfy(r -> assertThat(r).doesNotContain(prefix));
    }

    @Test
    @DisplayName("issue 100 CA1, CA5: crédito e débito aprovados respondem APPROVED na hora e baixam as cobranças pelo portal; o mesmo id repete sem outra tentativa, pagamento nem auditoria; o código do cartão não é guardado")
    void cardApproved() throws Exception {
        for (String method : new String[] {"CREDIT_CARD", "DEBIT_CARD"}) {
            Fx f = family(method.toLowerCase() + "@portal.example");
            UUID id = UUID.randomUUID();
            var r = pay(f.who(), id, method, APPROVED_CARD, f.a(), f.b());
            assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
            JsonNode s = json(r);
            assertThat(s.get("status").asText()).as(method).isEqualTo("APPROVED");
            assertThat(s.get("amountCents").asLong()).isEqualTo(18000);
            assertThat(s.get("pixCode").isNull()).isTrue();
            assertThat(s.get("expiresAt").isNull()).isTrue();
            for (UUID c : new UUID[] {f.a(), f.b()}) {
                assertThat(adminJdbc().queryForObject("select status from charge where id = ?", String.class, c)).isEqualTo("PAID");
                assertThat(adminJdbc().queryForObject("select count(*) from payment where charge_id = ? and origin = 'PORTAL' and method = ?", Integer.class, c, method)).isEqualTo(1);
            }
            var created = adminJdbc().queryForMap("select actor_type, actor_id, ip from audit_log where action = 'payment_attempt.created' and entity_id = ?", id.toString());
            assertThat(created.get("actor_id").toString()).isEqualTo(f.account().toString());
            assertThat(created.get("ip").toString()).contains("203.0.113.9");
            assertThat(audits("payment_attempt.approved", id)).isEqualTo(1);
            int allAudits = adminJdbc().queryForObject("select count(*) from audit_log", Integer.class);

            var again = pay(f.who(), id, method, APPROVED_CARD, f.a(), f.b());
            assertThat(again.getStatus()).isEqualTo(201);
            assertThat(json(again).get("status").asText()).isEqualTo("APPROVED");
            assertThat(attempts()).isEqualTo(1);
            assertThat(adminJdbc().queryForObject("select count(*) from payment", Integer.class)).isEqualTo(2);
            assertThat(adminJdbc().queryForObject("select count(*) from audit_log", Integer.class)).isEqualTo(allAudits);
            noCardToken(APPROVED_CARD);
            cleanPortalPayments();
        }
    }

    @Test
    @DisplayName("issue 100 CA2, CA5: cartão recusado responde REFUSED, não mexe nas cobranças, audita e avisa só o Administrador da unidade, sem e-mail urgente; o mesmo id não avisa de novo")
    void cardRefused() throws Exception {
        Fx f = family("resp@portal.example");
        var admin = br.com.ctcore.db.PostgresIT.linked(f.t().orgId(), Role.ADMINISTRATOR, "payadm-", f.t().unitId());
        var teacher = br.com.ctcore.db.PostgresIT.linked(f.t().orgId(), Role.TEACHER, "payteach-", f.t().unitId());
        UUID id = UUID.randomUUID();
        var r = pay(f.who(), id, "CREDIT_CARD", REFUSED_CARD, f.a());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(json(r).get("status").asText()).isEqualTo("REFUSED");
        assertThat(adminJdbc().queryForObject("select status from charge where id = ?", String.class, f.a())).isEqualTo("OPEN");
        assertThat(adminJdbc().queryForObject("select count(*) from payment", Integer.class)).isZero();
        assertThat(audits("payment_attempt.refused", id)).isEqualTo(1);
        String sql = "select count(*) from notification where link_id = ? and type = 'PAYMENT_REFUSED'";
        assertThat(adminJdbc().queryForObject(sql, Integer.class, admin.activeLinkId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select params::text from notification where link_id = ?", String.class, admin.activeLinkId())).contains("Filho A").contains("10000");
        assertThat(adminJdbc().queryForObject("select count(*) from notification where link_id = ?", Integer.class, teacher.activeLinkId())).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where template = 'NOTIFICATION_URGENT'", Integer.class)).isZero();

        assertThat(json(pay(f.who(), id, "CREDIT_CARD", REFUSED_CARD, f.a())).get("status").asText()).isEqualTo("REFUSED");
        assertThat(adminJdbc().queryForObject("select count(*) from notification where type = 'PAYMENT_REFUSED'", Integer.class)).isEqualTo(1);
        assertThat(attempts()).isEqualTo(1);
        noCardToken(REFUSED_CARD);
    }

    @Test
    @DisplayName("issue 885 CA3, CA5: cartão recusado na hora manda um e-mail a quem pagou, sem dado do cartão; o mesmo id não manda outro")
    void cardRefusedMail() throws Exception {
        Fx f = family("recusa@portal.example");
        UUID id = UUID.randomUUID();
        assertThat(json(pay(f.who(), id, "CREDIT_CARD", REFUSED_CARD, f.a())).get("status").asText()).isEqualTo("REFUSED");
        assertThat(json(pay(f.who(), id, "CREDIT_CARD", REFUSED_CARD, f.a())).get("status").asText()).isEqualTo("REFUSED");
        assertThat(adminJdbc().queryForList("select to_email || ':' || status from email_message where template = 'PAYMENT_REFUSED'", String.class))
                .containsExactly("recusa@portal.example:SENT");
        String subject = adminJdbc().queryForObject("select subject from email_message where template = 'PAYMENT_REFUSED'", String.class);
        var bodies = outbox.list().stream().filter(m -> m.recipient().equals("recusa@portal.example")).map(br.com.ctcore.integration.Outbox.Message::content).toList();
        assertThat(bodies).hasSize(1);
        for (String text : new String[] {subject, bodies.get(0)}) {
            assertThat(text).doesNotContain(REFUSED_CARD, REFUSED_CARD.substring(0, 14), "4111", "0002", "WhatsApp")
                    .doesNotContainIgnoringCase("validade").doesNotContainIgnoringCase("cvv").doesNotContainIgnoringCase("final")
                    .doesNotContainIgnoringCase("boleto").doesNotContainIgnoringCase("débito automático");
        }
        assertThat(bodies.get(0)).contains("R$ 100,00", "Cartão de Crédito", "Kimono", "/portal/financeiro");
    }

    @Test
    @DisplayName("issue 100 CA3: cartão sem código, em branco ou com mais de 200 caracteres, e Pix com código: 400 em cardToken, sem gravar nem chamar o provedor")
    void cardTokenRequired() throws Exception {
        Fx f = family("resp@portal.example");
        Mockito.clearInvocations(gateway);
        String[][] cases = {{"CREDIT_CARD", null}, {"DEBIT_CARD", null}, {"CREDIT_CARD", " "}, {"DEBIT_CARD", "x".repeat(201)}, {"PIX", APPROVED_CARD}};
        for (String[] c : cases) {
            var r = c[1] == null
                    ? pay(f.who(), "{\"id\":\"" + UUID.randomUUID() + "\",\"chargeIds\":[\"" + f.a() + "\"],\"method\":\"" + c[0] + "\"}")
                    : pay(f.who(), UUID.randomUUID(), c[0], c[1], f.a());
            assertThat(r.getStatus()).as(c[0] + " " + c[1]).isEqualTo(400);
            assertThat(r.getContentAsString()).contains("\"cardToken\"");
        }
        noAttempt();
        Mockito.verify(gateway, Mockito.never()).createCharge(Mockito.any(), Mockito.anyLong(), Mockito.any(), Mockito.any());
    }

    @Test
    @DisplayName("issue 100 CA4, CA5: o provedor cria a cobrança e a consulta falha: 201 CREATED, tentativa gravada, log sem o código do cartão; o aviso seguinte resolve")
    void cardConsultFails(org.springframework.boot.test.system.CapturedOutput output) throws Exception {
        Fx f = family("resp@portal.example");
        Mockito.doThrow(new IllegalStateException("provider down")).when(gateway).consult(Mockito.anyString());
        UUID id = UUID.randomUUID();
        var r = pay(f.who(), id, "CREDIT_CARD", APPROVED_CARD, f.a());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(json(r).get("status").asText()).isEqualTo("CREATED");
        assertThat(attemptState(id)).isEqualTo("CREATED");
        assertThat(output.getAll()).contains("card payment consult failed").doesNotContain(APPROVED_CARD.substring(0, 14));
        noCardToken(APPROVED_CARD);

        Mockito.reset(gateway);
        assertThat(notice(providerId(id))).isEqualTo(200);
        assertThat(attemptState(id)).isEqualTo("APPROVED");
        assertThat(adminJdbc().queryForObject("select status from charge where id = ?", String.class, f.a())).isEqualTo("PAID");
    }

    private String attemptState(UUID id) {
        return adminJdbc().queryForObject("select status from payment_attempt where id = ?", String.class, id);
    }

    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.integration.Outbox outbox;

    @Test
    @DisplayName("issue 102 CA2, CA6: cartão aprovado devolve data e hora, fuso da unidade e o recibo de cada cobrança; um e-mail por recibo vai à conta de quem pagou")
    void cardApprovedReceipts() throws Exception {
        Fx f = family("recibo@portal.example");
        adminJdbc().update("update student set email = 'outro-endereco@example.com' where id in (?, ?)", f.kidA(), f.kidB());
        UUID id = UUID.randomUUID();
        JsonNode s = json(pay(f.who(), id, "CREDIT_CARD", APPROVED_CARD, f.a(), f.b()));
        assertThat(s.get("status").asText()).isEqualTo("APPROVED");
        assertThat(java.time.Instant.parse(s.get("paidAt").asText())).isEqualTo(PaymentOnlineBase.NOW);
        assertThat(s.get("timezone").asText()).isEqualTo("America/Sao_Paulo");
        var receipts = adminJdbc().queryForList("select p.charge_id::text as charge, r.number, r.code from receipt r join payment p on p.id = r.payment_id order by r.number");
        assertThat(s.get("receipts")).hasSize(2);
        for (int i = 0; i < 2; i++) {
            JsonNode r = s.get("receipts").get(i);
            assertThat(r.get("chargeId").asText()).isEqualTo(receipts.get(i).get("charge"));
            assertThat(r.get("reference").asText()).isEqualTo("Kimono");
            assertThat(r.get("number").asInt()).isEqualTo(receipts.get(i).get("number"));
            assertThat(r.get("code").asText()).isEqualTo(receipts.get(i).get("code"));
        }
        assertThat(json(status(f.who(), id))).isEqualTo(s);
        assertThat(adminJdbc().queryForList("select to_email from email_message where template = 'PAYMENT_CONFIRMED'", String.class))
                .containsExactly("recibo@portal.example", "recibo@portal.example");
        var bodies = outbox.list().stream().filter(m -> m.recipient().equals("recibo@portal.example")).map(br.com.ctcore.integration.Outbox.Message::content).toList();
        assertThat(bodies).hasSize(2).allSatisfy(b -> assertThat(b).contains("Cartão de Crédito", "08/12/2026 às 09:00", "Kimono").doesNotContain("Taxa", "WhatsApp"));
        assertThat(String.join(" ", bodies)).contains("R$ 100,00", "R$ 80,00");
        var audits = adminJdbc().queryForList("select after_data::text from audit_log where action = 'payment.registered'", String.class);
        assertThat(audits).hasSize(2).allSatisfy(a -> assertThat(a).contains("\"receiptRequested\": true"));
    }

    @Test
    @DisplayName("issue 102 CA6: Criada e Recusada sem data nem recibos; na duplicidade só a cobrança baixada pela tentativa aparece; toda duplicada fica sem data nem recibos")
    void receiptsOnlyWhenSettledByTheAttempt() throws Exception {
        Fx f = family("resp@portal.example");
        UUID pix = UUID.randomUUID();
        JsonNode created = json(pay(f.who(), pix, "PIX", f.a(), f.b()));
        assertThat(created.get("paidAt").isNull()).isTrue();
        assertThat(created.get("timezone").isNull()).isTrue();
        assertThat(created.get("receipts")).isEmpty();
        JsonNode refused = json(pay(f.who(), UUID.randomUUID(), "CREDIT_CARD", REFUSED_CARD, f.a()));
        assertThat(refused.get("status").asText()).isEqualTo("REFUSED");
        assertThat(refused.get("paidAt").isNull()).isTrue();
        assertThat(refused.get("receipts")).isEmpty();

        // A cobrança A é paga no balcão antes do aviso: duplicidade; só B recebe a baixa desta tentativa.
        adminJdbc().update("update charge set status = 'PAID' where id = ?", f.a());
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "select gen_random_uuid(), organization_id, id, student_id, unit_id, amount_cents, 'CASH', 'MANAGEMENT', now() from charge where id = ?", f.a());
        sim().approve(providerId(pix));
        assertThat(notice(providerId(pix))).isEqualTo(200);
        JsonNode approved = json(status(f.who(), pix));
        assertThat(approved.get("status").asText()).isEqualTo("APPROVED");
        assertThat(approved.get("paidAt").isNull()).isFalse();
        assertThat(approved.get("receipts")).singleElement().satisfies(r -> assertThat(r.get("chargeId").asText()).isEqualTo(f.b().toString()));

        UUID c = BillingFixtures.oneOff(adminJdbc(), f.t().orgId(), f.t().unitId(), f.kidA(), 5000, "OPEN");
        UUID dup = UUID.randomUUID();
        pay(f.who(), dup, "PIX", c);
        adminJdbc().update("update charge set status = 'PAID' where id = ?", c);
        sim().approve(providerId(dup));
        assertThat(notice(providerId(dup))).isEqualTo(200);
        JsonNode allDuplicate = json(status(f.who(), dup));
        assertThat(allDuplicate.get("status").asText()).isEqualTo("APPROVED");
        assertThat(allDuplicate.get("paidAt").isNull()).isTrue();
        assertThat(allDuplicate.get("timezone").isNull()).isTrue();
        assertThat(allDuplicate.get("receipts")).isEmpty();
    }
}
