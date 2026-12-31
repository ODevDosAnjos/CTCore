package br.com.ctcore.payment;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.payment.PaymentConfirmations.Result;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.EmptyResultDataAccessException;

/** RN-PAG-10, RN-PAG-11, RN-PAG-13, RN-COB-15: baixa sem pessoa, idempotência, duplicidade, recusa e demais estados (CA1 a CA12, CA18). */
@org.junit.jupiter.api.extension.ExtendWith(org.springframework.boot.test.system.OutputCaptureExtension.class)
class PaymentConfirmationsIT extends PaymentOnlineBase {


    private Result apply(Tenant t, Paying a) {
        return confirmations.apply(t.orgId(), a.id());
    }

    @Test
    @DisplayName("CA5, CA7, CA10: aprovado, cada cobrança fica paga com pagamento do portal, recibo 5 da unidade, auditoria do sistema e aviso à gestão")
    void approves() {
        var t = connected();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        adminJdbc().update("insert into receipt_counter (unit_id, organization_id, last_number) values (?, ?, 4)", t.unitId(), t.orgId());
        UUID a = charge(t, "Maria Souza", 10000, "OPEN");
        UUID b = charge(t, "João Lima", 8000, "OPEN");
        var attempt = start(t, "PIX", SYSTEM, a, b);
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(attemptStatus(attempt.id())).isEqualTo("APPROVED");
        for (UUID c : List.of(a, b)) {
            assertThat(chargeStatus(c)).isEqualTo("PAID");
            var p = adminJdbc().queryForMap("select method, origin, registered_by_account_id, external_id, status from payment where charge_id = ?", c);
            assertThat(p).containsEntry("method", "PIX_MP").containsEntry("origin", "PORTAL").containsEntry("registered_by_account_id", null)
                    .containsEntry("external_id", attempt.providerId() + ":" + c).containsEntry("status", "CONFIRMED");
        }
        assertThat(adminJdbc().queryForList("select number from receipt where unit_id = ? order by number", Integer.class, t.unitId())).containsExactly(5, 6);
        var audits = adminJdbc().queryForList("select actor_type, after_data::text as after from audit_log where action = 'payment.registered' and organization_id = ?", t.orgId());
        assertThat(audits).hasSize(2).allSatisfy(r -> assertThat(r).containsEntry("actor_type", "SYSTEM"));
        assertThat(audits.get(0).get("after").toString()).doesNotContain("card");
        var notes = adminJdbc().queryForList("select params::text as params from notification where link_id = ? and type = 'PAYMENT_RECEIVED'", admin.activeLinkId());
        assertThat(notes).hasSize(2);
        assertThat(notes.stream().map(n -> n.get("params").toString()).reduce("", String::concat)).contains("Maria Souza").contains("10000").contains("João Lima");
    }

    @Test
    @DisplayName("CA10: falha na notificação não desfaz o pagamento")
    void notificationFailureKeepsPayment() {
        var t = connected();
        linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = start(t, "PIX", c);
        sim().approve(attempt.providerId());
        adminJdbc().execute("alter table notification add constraint notification_broken check (false) not valid");
        try {
            assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        } finally {
            adminJdbc().execute("alter table notification drop constraint notification_broken");
        }
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(count("select count(*) from notification")).isZero();
    }

    @Test
    @DisplayName("CA6, CA8: pendente no provedor não baixa; repetir a confirmação não cria segundo pagamento nem recibo")
    void pendingAndRepeat() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = start(t, "CREDIT_CARD", c);
        assertThat(apply(t, attempt)).isEqualTo(Result.IGNORED);
        assertThat(chargeStatus(c)).isEqualTo("OPEN");
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(apply(t, attempt)).isEqualTo(Result.DUPLICATE);
        assertThat(count("select count(*) from payment where charge_id = ?", c)).isEqualTo(1);
        assertThat(count("select count(*) from receipt where unit_id = ?", t.unitId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select method from payment where charge_id = ?", String.class, c)).isEqualTo("CREDIT_CARD");
    }

    @Test
    @DisplayName("CA9: cobrança já paga no balcão não recebe segundo pagamento; vira duplicidade aberta, e a outra cobrança da tentativa recebe a baixa")
    void duplicate() {
        var t = connected();
        UUID paid = charge(t, "Maria Souza", 10000, "OPEN");
        UUID other = charge(t, "João Lima", 8000, "OPEN");
        var attempt = start(t, "PIX", paid, other);
        adminJdbc().update("update charge set status = 'PAID' where id = ?", paid);
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "select gen_random_uuid(), organization_id, id, student_id, unit_id, amount_cents, 'CASH', 'MANAGEMENT', now() from charge where id = ?", paid);
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(attemptStatus(attempt.id())).isEqualTo("APPROVED");
        assertThat(count("select count(*) from payment where charge_id = ?", paid)).isEqualTo(1);
        assertThat(count("select count(*) from receipt where unit_id = ?", t.unitId())).isEqualTo(1);
        var d = adminJdbc().queryForMap("select amount_cents, method, status, provider_id from payment_duplicate where charge_id = ?", paid);
        assertThat(d).containsEntry("amount_cents", 10000L).containsEntry("method", "PIX").containsEntry("status", "OPEN").containsEntry("provider_id", attempt.providerId());
        assertThat(chargeStatus(other)).isEqualTo("PAID");
        assertThat(apply(t, attempt)).isEqualTo(Result.DUPLICATE);
        assertThat(count("select count(*) from payment_duplicate")).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where action = 'payment_duplicate.detected' and entity_id = ? and actor_type = 'SYSTEM'", paid.toString())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA11: recusa deixa a cobrança em aberto, audita, avisa a gestão uma vez; segundo aviso não repete")
    void refuses() {
        var t = connected();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = start(t, "DEBIT_CARD", c);
        sim().refuse(attempt.providerId());
        expireLink(attempt.id());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(apply(t, attempt)).isEqualTo(Result.DUPLICATE);
        assertThat(attemptStatus(attempt.id())).isEqualTo("REFUSED");
        assertThat(chargeStatus(c)).isEqualTo("OPEN");
        assertThat(count("select count(*) from audit_log where action = 'payment_attempt.refused' and organization_id = ?", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from notification where link_id = ? and type = 'PAYMENT_REFUSED'", admin.activeLinkId())).isEqualTo(1);
        assertThat(count("select count(*) from payment")).isZero();
    }

    @Test
    @DisplayName("CA12: expirada, estornada e contestada só mudam a tentativa; estorno estorna a cobrança, contestação abre alerta; transição inexistente não altera nada e abre alerta")
    void otherStates() {
        var t = connected();
        UUID c1 = charge(t, "Maria Souza", 10000, "OPEN");
        var expired = start(t, "BOLETO", c1);
        sim().expire(expired.providerId());
        expireLink(expired.id());
        assertThat(apply(t, expired)).isEqualTo(Result.APPLIED);
        assertThat(attemptStatus(expired.id())).isEqualTo("EXPIRED");
        assertThat(chargeStatus(c1)).isEqualTo("OPEN");

        UUID c2 = charge(t, "João Lima", 5000, "OPEN");
        var refunded = start(t, "PIX", c2);
        sim().approve(refunded.providerId());
        apply(t, refunded);
        sim().refund(refunded.providerId());
        assertThat(apply(t, refunded)).isEqualTo(Result.APPLIED);
        assertThat(attemptStatus(refunded.id())).isEqualTo("REFUNDED");
        assertThat(chargeStatus(c2)).isEqualTo("REFUNDED");
        assertThat(count("select count(*) from payment_alert where attempt_id = ?", refunded.id())).isZero();

        UUID c3 = charge(t, "Ana Reis", 5000, "OPEN");
        var disputed = start(t, "CREDIT_CARD", c3);
        sim().approve(disputed.providerId());
        apply(t, disputed);
        sim().dispute(disputed.providerId());
        assertThat(apply(t, disputed)).isEqualTo(Result.APPLIED);
        assertThat(attemptStatus(disputed.id())).isEqualTo("DISPUTED");
        assertThat(count("select count(*) from payment_alert where attempt_id = ?", disputed.id())).isEqualTo(1);
        adminJdbc().update("delete from payment_alert");

        says(disputed, 5000, PaymentStatus.EXPIRED);
        assertThat(apply(t, disputed)).isEqualTo(Result.IGNORED);
        assertThat(attemptStatus(disputed.id())).isEqualTo("DISPUTED");
        assertThat(apply(t, disputed)).isEqualTo(Result.IGNORED);
        assertThat(count("select count(*) from payment_alert where attempt_id = ?", disputed.id())).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select action from audit_log where entity_type = 'payment_attempt' and actor_type = 'SYSTEM' and entity_id in (?, ?, ?)",
                String.class, expired.id().toString(), refunded.id().toString(), disputed.id().toString()))
                .filteredOn(x -> !x.endsWith(".created") && !x.endsWith(".approved"))
                .containsExactlyInAnyOrder("payment_attempt.expired", "payment_attempt.refunded", "payment_attempt.disputed");
        var otherOrg = connected().orgId();
        assertThatThrownBy(() -> confirmations.apply(otherOrg, disputed.id())).isInstanceOf(EmptyResultDataAccessException.class);
    }

    @Test
    @DisplayName("CA18: provedor aprovou cobrança cancelada: alerta, sem baixa nem duplicidade; valor diferente: alerta único e nenhuma baixa")
    void divergences() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = start(t, "PIX", c);
        adminJdbc().update("update charge set status = 'CANCELED' where id = ?", c);
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(count("select count(*) from payment")).isZero();
        assertThat(count("select count(*) from payment_duplicate where kind = 'DUPLICATE'")).isZero();
        var alert = adminJdbc().queryForMap("select kind, detail, unit_id from payment_alert where attempt_id = ?", attempt.id());
        assertThat(alert).containsEntry("kind", "DIVERGENCE").containsEntry("unit_id", t.unitId());
        assertThat(alert.get("detail").toString()).contains("CANCELED");

        for (String status : new String[] {"IN_REVIEW", "RENEGOTIATED"}) {
            UUID blocked = charge(t, "Cobrança " + status, 3000, "OPEN");
            var pending = start(t, "PIX", blocked);
            adminJdbc().update("update charge set status = ? where id = ?", status, blocked);
            sim().approve(pending.providerId());
            assertThat(apply(t, pending)).isEqualTo(Result.APPLIED);
            assertThat(chargeStatus(blocked)).isEqualTo(status);
            assertThat(count("select count(*) from payment_alert where attempt_id = ?", pending.id())).isEqualTo(1);
        }
        assertThat(count("select count(*) from payment")).isZero();
        assertThat(count("select count(*) from payment_duplicate where kind = 'DUPLICATE'")).isZero();

        UUID c2 = charge(t, "João Lima", 5000, "OPEN");
        var other = start(t, "PIX", c2);
        says(other, 4999, PaymentStatus.APPROVED);
        assertThat(apply(t, other)).isEqualTo(Result.IGNORED);
        assertThat(apply(t, other)).isEqualTo(Result.IGNORED);
        assertThat(count("select count(*) from payment_alert where attempt_id = ?", other.id())).isEqualTo(1);
        assertThat(chargeStatus(c2)).isEqualTo("OPEN");
        assertThat(attemptStatus(other.id())).isEqualTo("CREATED");
    }

    @Test
    @DisplayName("CA5, CA18: cobrança reajustada depois da tentativa não recebe baixa e abre alerta; a outra da tentativa é paga")
    void repricedChargeIsNotSettled() {
        var t = connected();
        UUID repriced = charge(t, "Maria Souza", 10000, "OPEN");
        UUID other = charge(t, "João Lima", 8000, "OPEN");
        var attempt = start(t, "PIX", repriced, other);
        adminJdbc().update("update charge set amount_cents = 12000 where id = ?", repriced);
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(chargeStatus(repriced)).isEqualTo("OPEN");
        assertThat(count("select count(*) from payment where charge_id = ?", repriced)).isZero();
        assertThat(count("select count(*) from payment where charge_id = ? and amount_cents = 8000", other)).isEqualTo(1);
        assertThat(count("select count(*) from payment_alert where attempt_id = ? and kind = 'DIVERGENCE'", attempt.id())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA1: o código só usa a interface do provedor; tentativa e confirmação funcionam com uma implementação que só responde por ela")
    void worksThroughTheInterfaceOnly() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var attempt = start(t, "PIX", c);
        says(attempt, 10000, PaymentStatus.APPROVED);
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        verify(gateway, never()).approve(any());
        verify(gateway, never()).refund(any());
    }

    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.integration.Outbox outbox;

    @Test
    @DisplayName("Issues 102 CA2, CA3 e 1289: responsável que paga duas cobranças de dois filhos recebe um e-mail só, com o total, o meio, a data e uma linha com link por recibo; repetir não reenvia")
    void receiptMailToWhoPaid() {
        var t = connected();
        UUID first = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2016-01-01");
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), first, true);
        UUID second = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Ana Souza", "2018-01-01");
        UUID account = adminJdbc().queryForObject("select account_id from guardian where id = ?", UUID.class, guardian);
        String email = adminJdbc().queryForObject("select email from account where id = ?", String.class, account);
        // O cadastro da cobrança aponta outro endereço: vale a conta que iniciou o pagamento (D1).
        adminJdbc().update("update student set email = 'outro-endereco@example.com' where id in (?, ?)", first, second);
        UUID a = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), first, 15000, "OPEN");
        UUID b = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), second, 15000, "OPEN");
        var attempt = start(t, "CREDIT_CARD", new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.ACCOUNT, account, "GUARDIAN"), a, b);
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(apply(t, attempt)).isEqualTo(Result.DUPLICATE);
        var receipts = adminJdbc().queryForList("select r.number, r.code from receipt r join payment p on p.id = r.payment_id where p.charge_id in (?, ?)", a, b);
        assertThat(adminJdbc().queryForList("select to_email || ':' || status from email_message where template = 'PAYMENT_CONFIRMED'", String.class))
                .containsExactly(email + ":SENT");
        // O corpo sai da tabela depois de entregue; o texto é conferido na caixa de saída do simulador.
        var bodies = outbox.list().stream().filter(m -> m.recipient().equals(email)).map(br.com.ctcore.integration.Outbox.Message::content).toList();
        assertThat(bodies).singleElement().satisfies(body -> assertThat(body).contains("R$ 300,00", "Cartão de Crédito", "08/12/2026 às 09:00", "Kimono", "R$ 150,00")
                .doesNotContain("Taxa", "WhatsApp"));
        for (var r : receipts) {
            assertThat(bodies).anySatisfy(body -> assertThat(body).contains("/api/v1/public/receipts/" + r.get("code") + "/pdf", "nº " + r.get("number")));
        }
        var audits = adminJdbc().queryForList("select after_data::text from audit_log where organization_id = ? and action = 'payment.registered'", String.class, t.orgId());
        assertThat(audits).hasSize(2).allSatisfy(x -> assertThat(x).contains("\"receiptRequested\": true").doesNotContain("@"));
    }

    @Test
    @DisplayName("Issue 102 CA3, CA4: sem conta na tentativa vai ao pagador da cobrança; endereço com problema fica SKIPPED; cobrança já paga não gera recibo nem e-mail")
    void receiptMailFallbackProblemAndDuplicate() {
        var t = connected();
        UUID ok = charge(t, "Maria Souza", 10000, "OPEN");
        UUID problem = charge(t, "João Lima", 8000, "OPEN");
        UUID paid = charge(t, "Rita Alves", 5000, "OPEN");
        adminJdbc().update("update student set email = 'pagador-ok@example.com' where id = (select student_id from charge where id = ?)", ok);
        adminJdbc().update("update student set email = 'pagador-problema@example.com', email_problem_at = now() where id = (select student_id from charge where id = ?)", problem);
        adminJdbc().update("update student set email = 'pagador-pago@example.com' where id = (select student_id from charge where id = ?)", paid);
        var attempt = start(t, "PIX", ok, problem, paid);
        adminJdbc().update("update charge set status = 'PAID' where id = ?", paid);
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(chargeStatus(ok)).isEqualTo("PAID");
        assertThat(chargeStatus(problem)).isEqualTo("PAID");
        assertThat(adminJdbc().queryForList("select to_email || ':' || status from email_message where template = 'PAYMENT_CONFIRMED'", String.class))
                .containsExactlyInAnyOrder("pagador-ok@example.com:SENT", "pagador-problema@example.com:SKIPPED");
        assertThat(count("select count(*) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", problem)).isEqualTo(1);
        assertThat(count("select count(*) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ?", paid)).isZero();
    }

    @Test
    @DisplayName("Issue 102 CA4: e-mail que falha não desfaz o pagamento nem o recibo")
    void receiptMailFailureKeepsPayment() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        adminJdbc().update("update student set email = 'pagador-ok@example.com' where id = (select student_id from charge where id = ?)", c);
        var attempt = start(t, "PIX", c);
        sim().approve(attempt.providerId());
        adminJdbc().execute("alter table email_message add constraint email_message_broken check (false) not valid");
        try {
            assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        } finally {
            adminJdbc().execute("alter table email_message drop constraint email_message_broken");
        }
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(count("select count(*) from receipt where unit_id = ?", t.unitId())).isEqualTo(1);
        assertThat(count("select count(*) from email_message where template = 'PAYMENT_CONFIRMED'")).isZero();
    }

    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean br.com.ctcore.mail.EmailService email;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean br.com.ctcore.integration.EmailSender sender;

    /** Responsável financeiro de dois filhos que inicia um cartão de débito de R$ 100,00 (Kimono) e R$ 50,00 (Faixa); devolve o e-mail da conta. */
    private record Refusal(Paying attempt, String email, UUID account, UUID guardian) {}

    private Refusal guardianRefusal(Tenant t) {
        UUID first = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2016-01-01");
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), first, true);
        UUID second = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Ana Souza", "2018-01-01");
        UUID account = adminJdbc().queryForObject("select account_id from guardian where id = ?", UUID.class, guardian);
        String to = adminJdbc().queryForObject("select email from account where id = ?", String.class, account);
        UUID a = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), first, null, null, "Kimono", 10000, "OPEN");
        UUID b = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), second, null, null, "Faixa", 5000, "OPEN");
        var attempt = start(t, "DEBIT_CARD", new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.ACCOUNT, account, "GUARDIAN"), a, b);
        sim().refuse(attempt.providerId());
        expireLink(attempt.id());
        return new Refusal(attempt, to, account, guardian);
    }

    private List<String> refusedMails() {
        return adminJdbc().queryForList("select to_email || ':' || status from email_message where template = 'PAYMENT_REFUSED'", String.class);
    }

    @Test
    @DisplayName("Issue 1289: nova recusa das mesmas cobranças no mesmo dia não repete o e-mail; de outra cobrança, avisa")
    void refusedOncePerDay() {
        var t = connected();
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Bia Souza", "1990-01-01");
        adminJdbc().update("update student set email = 'bia-recusa@example.com' where id = ?", student);
        UUID a = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 10000, "OPEN");
        UUID b = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 5000, "OPEN");

        refuse(t, a);
        refuse(t, a);
        assertThat(refusedMails()).containsExactly("bia-recusa@example.com:SENT");

        refuse(t, a, b);
        assertThat(refusedMails()).hasSize(2);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'payment_attempt.payment_refused'", Integer.class, t.orgId())).isEqualTo(3);
    }

    private void refuse(Tenant t, UUID... charges) {
        var attempt = start(t, "DEBIT_CARD", charges);
        sim().refuse(attempt.providerId());
        expireLink(attempt.id());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
    }

    @Test
    @DisplayName("Issue 885 CA1, CA2, CA10: recusa manda um e-mail ao responsável que pagou, da organização, com valor, meio, referências e link; aviso repetido não reenvia")
    void refusedMailToWhoPaid() {
        var t = connected();
        var r = guardianRefusal(t);
        assertThat(apply(t, r.attempt())).isEqualTo(Result.APPLIED);
        assertThat(apply(t, r.attempt())).isEqualTo(Result.DUPLICATE);
        var row = adminJdbc().queryForMap("select to_email, organization_id, subject, status from email_message where template = 'PAYMENT_REFUSED'");
        assertThat(row).containsEntry("to_email", r.email()).containsEntry("organization_id", t.orgId()).containsEntry("subject", "Pagamento não aprovado")
                .containsEntry("status", "SENT");
        var bodies = outbox.list().stream().filter(m -> m.recipient().equals(r.email())).map(br.com.ctcore.integration.Outbox.Message::content).toList();
        assertThat(bodies).hasSize(1).allSatisfy(body -> assertThat(body).contains("R$ 150,00", "Cartão de Débito", "Kimono", "Faixa", "http://localhost:5173/portal/financeiro",
                "Pagar de novo"));
        assertThat(br.com.ctcore.mail.EmailTemplate.PAYMENT_REFUSED.kind()).isEqualTo(br.com.ctcore.mail.EmailTemplate.Kind.ALWAYS);
    }

    @Test
    @DisplayName("Issue 885 CA6: sem conta na tentativa vai ao pagador da cobrança; pagador sem e-mail não grava nada e a tentativa fica recusada")
    void refusedMailFallbackAndNoAddress() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        adminJdbc().update("update student set email = 'pagador-recusa@example.com' where id = (select student_id from charge where id = ?)", c);
        var attempt = start(t, "PIX", c);
        sim().refuse(attempt.providerId());
        expireLink(attempt.id());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(refusedMails()).containsExactly("pagador-recusa@example.com:SENT");
        assertThat(outbox.list().stream().filter(m -> m.recipient().equals("pagador-recusa@example.com")).map(br.com.ctcore.integration.Outbox.Message::content).toList())
                // Issue 1290: quem não entrou numa conta recebe o link que não pede login.
                .singleElement().satisfies(body -> assertThat(body).contains("Pix", "R$ 100,00", "http://localhost:5173/pagar/" + br.com.ctcore.identity.Codes.derived(
                        br.com.ctcore.billing.PayLinks.key("YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE="), "pay-link:v1|" + c + "|student")).doesNotContain("portal/financeiro"));

        UUID none = charge(t, "João Lima", 8000, "OPEN");
        adminJdbc().update("update student set email = null where id = (select student_id from charge where id = ?)", none);
        var silent = start(t, "CREDIT_CARD", none);
        sim().refuse(silent.providerId());
        expireLink(silent.id());
        assertThat(apply(t, silent)).isEqualTo(Result.APPLIED);
        assertThat(attemptStatus(silent.id())).isEqualTo("REFUSED");
        assertThat(refusedMails()).hasSize(1);
    }

    @Test
    @DisplayName("Issue 885 CA7, CA9: endereço com problema fica SKIPPED; comunicados desligados não impedem o envio")
    void refusedMailProblemAndOptOut() {
        var t = connected();
        var problem = guardianRefusal(t);
        adminJdbc().update("update guardian set email_problem_at = now() where id = ?", problem.guardian());
        assertThat(apply(t, problem.attempt())).isEqualTo(Result.APPLIED);
        assertThat(adminJdbc().queryForMap("select status, last_error from email_message where template = 'PAYMENT_REFUSED' and to_email = ?", problem.email()))
                .containsEntry("status", "SKIPPED").containsEntry("last_error", "EMAIL_PROBLEM");

        var optOut = guardianRefusal(t);
        adminJdbc().update("insert into account_link (account_id, organization_id, role, status, announcement_email) values (?, ?, 'GUARDIAN', 'ACTIVE', false)",
                optOut.account(), t.orgId());
        assertThat(apply(t, optOut.attempt())).isEqualTo(Result.APPLIED);
        assertThat(adminJdbc().queryForObject("select status from email_message where template = 'PAYMENT_REFUSED' and to_email = ?", String.class, optOut.email()))
                .isEqualTo("SENT");
    }

    @Test
    @DisplayName("Issue 885 CA7: EmailService que lança não desfaz a recusa nem a notificação da gestão, e o log não traz endereço nem texto")
    void refusedMailServiceFailure(org.springframework.boot.test.system.CapturedOutput output) {
        var t = connected();
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        var r = guardianRefusal(t);
        org.mockito.Mockito.doThrow(new IllegalStateException("fora do ar " + r.email())).when(email)
                .send(any(UUID.class), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.eq(br.com.ctcore.mail.EmailTemplate.PAYMENT_REFUSED),
                        any(), any(), any(), any());
        assertThat(apply(t, r.attempt())).isEqualTo(Result.APPLIED);
        assertThat(attemptStatus(r.attempt().id())).isEqualTo("REFUSED");
        assertThat(count("select count(*) from notification where link_id = ? and type = 'PAYMENT_REFUSED'", admin.activeLinkId())).isEqualTo(1);
        assertThat(refusedMails()).isEmpty();
        assertThat(output.getAll()).contains("payment refused email failed: IllegalStateException").doesNotContain(r.email()).doesNotContain("Kimono");
    }

    @Test
    @DisplayName("Issue 885 CA8: remetente que falha deixa a mensagem PENDING para nova tentativa")
    void refusedMailSenderFailure() {
        var t = connected();
        var r = guardianRefusal(t);
        org.mockito.Mockito.doThrow(new IllegalStateException("smtp")).when(sender).send(org.mockito.ArgumentMatchers.argThat(mail -> mail != null && mail.to().equals(r.email())));
        assertThat(apply(t, r.attempt())).isEqualTo(Result.APPLIED);
        var row = adminJdbc().queryForMap("select status, next_attempt_at from email_message where template = 'PAYMENT_REFUSED'");
        assertThat(row.get("status")).isEqualTo("PENDING");
        assertThat(row.get("next_attempt_at")).isNotNull();
        assertThat(attemptStatus(r.attempt().id())).isEqualTo("REFUSED");
    }

    @Test
    @DisplayName("Issue 1057 CA3: recusa sem conta iniciadora, de menor sem pagador gravado, vai ao responsável financeiro e não ao aluno")
    void refusedMailOfMinorGoesToGuardian() {
        var t = connected();
        UUID minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2016-01-01");
        adminJdbc().update("update student set email = 'menor-recusa@example.com' where id = ?", minor);
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        String to = adminJdbc().queryForObject("select a.email from guardian g join account a on a.id = g.account_id where g.id = ?", String.class, guardian);
        var attempt = start(t, "PIX", BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), minor, 10000, "OPEN"));
        sim().refuse(attempt.providerId());
        expireLink(attempt.id());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(refusedMails()).containsExactly(to + ":SENT");
    }

    @Test
    @DisplayName("#1288: o responsável que iniciou a aprovada recebe no portal \"Pagamento confirmado\", um por cobrança; o e-mail não muda o aviso")
    void confirmedNotices() {
        var t = connected();
        UUID minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2016-01-01");
        BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        UUID other = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, false);
        PortalNoticeFixtures.guardianLinks(adminJdbc(), minor);
        UUID starter = adminJdbc().queryForObject("select account_id from guardian where id = ?", UUID.class, other);
        UUID c = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), minor, 15000, "OPEN");
        var attempt = start(t, "PIX", new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.ACCOUNT, starter, "GUARDIAN"), c);
        sim().approve(attempt.providerId());
        assertThat(apply(t, attempt)).isEqualTo(Result.APPLIED);
        assertThat(apply(t, attempt)).isEqualTo(Result.DUPLICATE);
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "PAYMENT_CONFIRMED")).singleElement().satisfies(n -> {
            assertThat(n.get("account_id")).isEqualTo(starter);
            assertThat(n.get("ref_id")).isEqualTo(c);
            assertThat(n.get("body")).isEqualTo("Recebemos o pagamento de R$ 150,00 por Pix em 08/12/2026 às 09:00, referente a Kimono. Recibo nº 1.");
        });
    }

    @Test
    @DisplayName("#1288: a recusa gera um aviso por tentativa, com os dois filhos, a quem iniciou; sem iniciador, a quem paga; repetir não duplica")
    void refusedNotices() {
        var t = connected();
        var r = guardianRefusal(t);
        PortalNoticeFixtures.link(adminJdbc(), t.orgId(), r.account(), "GUARDIAN");
        // O segundo filho da tentativa também é do responsável que pagou.
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) "
                + "select organization_id, id, ?, true from student where organization_id = ? and name = 'Ana Souza'", r.guardian(), t.orgId());
        assertThat(apply(t, r.attempt())).isEqualTo(Result.APPLIED);
        assertThat(apply(t, r.attempt())).isEqualTo(Result.DUPLICATE);
        var rows = PortalNoticeFixtures.rows(adminJdbc(), "PAYMENT_REFUSED");
        assertThat(rows).hasSize(2).extracting(n -> n.get("account_id")).containsOnly(r.account());
        assertThat(rows).extracting(n -> n.get("notice_id")).containsOnly(rows.get(0).get("notice_id"));
        assertThat(rows.get(0)).containsEntry("ref_type", "payment_attempt").containsEntry("ref_id", r.attempt().id()).containsEntry("title", "Pagamento não aprovado");
        assertThat((String) rows.get(0).get("body")).contains("R$ 150,00", "Cartão de Débito", "Kimono", "Faixa", "continuam em aberto").doesNotContain("Pedro", "Ana Souza");

        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Maria Souza");
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), student);
        var alone = start(t, "PIX", BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 10000, "OPEN"));
        sim().refuse(alone.providerId());
        expireLink(alone.id());
        assertThat(apply(t, alone)).isEqualTo(Result.APPLIED);
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "PAYMENT_REFUSED")).filteredOn(n -> alone.id().equals(n.get("ref_id"))).singleElement()
                .satisfies(n -> assertThat(n.get("account_id")).isEqualTo(account));
    }
}
