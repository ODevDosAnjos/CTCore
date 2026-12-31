package br.com.ctcore.payment;

import static br.com.ctcore.integration.PaymentMethod.CREDIT_CARD;
import static br.com.ctcore.integration.PaymentMethod.PIX;
import static br.com.ctcore.integration.PaymentStatus.APPROVED;
import static br.com.ctcore.integration.PaymentStatus.REFUSED;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1005: o pagamento na página do provedor pelo portal, da ida à baixa (CA1, CA2, CA5, CA6, CA9, CA10, CA20). */
@org.springframework.context.annotation.Import(PaymentOnlineBase.FixedClock.class)
class CheckoutFlowIT extends PortalPaymentBase {
    @Autowired PaymentReconciliation reconciliation;
    @Autowired br.com.ctcore.integration.Outbox outbox;

    private UUID started(Fx f, UUID... charges) throws Exception {
        UUID id = UUID.randomUUID();
        var r = pay(f.who(), id, charges);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return UUID.fromString(json(r).get("id").asText());
    }

    private int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    private String attemptState(UUID id) {
        return adminJdbc().queryForObject("select status from payment_attempt where id = ?", String.class, id);
    }

    private void expire(UUID attempt) {
        adminJdbc().update("update payment_attempt set expires_at = ? where id = ?", PaymentOnlineBase.NOW.minusSeconds(1).atOffset(ZoneOffset.UTC), attempt);
    }

    private int refusalMails() {
        return count("select count(*) from email_message where template = 'PAYMENT_REFUSED'");
    }

    @Test
    @DisplayName("CA5, CA6: sem pagamento no provedor a volta fica em confirmação e nada é baixado; aprovado, o aviso em dobro gera um pagamento, com recibo e e-mail")
    void confirmsOnlyByTheProvider() throws Exception {
        Fx f = family("recibo@portal.example");
        UUID id = started(f, f.a(), f.b());
        JsonNode waiting = json(status(f.who(), id));
        assertThat(waiting.get("result").asText()).isEqualTo("WAITING");
        assertThat(count("select count(*) from payment")).isZero();

        String payment = onPage(id, CREDIT_CARD, APPROVED);
        assertThat(json(status(f.who(), id)).get("result").asText()).isEqualTo("WAITING");
        assertThat(notice(payment)).isEqualTo(200);
        assertThat(notice(payment)).isEqualTo(200);
        assertThat(count("select count(*) from payment where method = 'CREDIT_CARD' and origin = 'PORTAL'")).isEqualTo(2);
        JsonNode paid = json(status(f.who(), id));
        assertThat(paid.get("result").asText()).isEqualTo("PAID");
        assertThat(paid.get("status").asText()).isEqualTo("APPROVED");
        assertThat(paid.get("method").asText()).isEqualTo("CREDIT_CARD");
        assertThat(paid.get("timezone").asText()).isEqualTo("America/Sao_Paulo");
        assertThat(paid.get("receipts")).hasSize(2);
        // Issue 1289: os recibos do mesmo pagamento vão num e-mail só à pessoa.
        assertThat(count("select count(*) from email_message where template = 'PAYMENT_CONFIRMED' and to_email = 'recibo@portal.example'")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA2: o provedor criou o link e a resposta não foi gravada: a conciliação acha o pagamento pela referência e baixa uma vez")
    void unsavedAnswer() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        onPage(id, PIX, APPROVED);
        adminJdbc().update("update payment_attempt set provider_id = null, checkout_url = null where id = ?", id);
        reconciliation.runHourly();
        reconciliation.runHourly();
        assertThat(count("select count(*) from payment where charge_id = ?", f.a())).isEqualTo(1);
        assertThat(attemptState(id)).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("CA9: recusa seguida de aprovação no mesmo link baixa sem e-mail de recusa")
    void refusedThenApproved() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        assertThat(notice(onPage(id, CREDIT_CARD, REFUSED))).isEqualTo(200);
        assertThat(attemptState(id)).isEqualTo("CREATED");
        assertThat(json(status(f.who(), id)).get("result").asText()).isEqualTo("NOT_COMPLETED");
        assertThat(notice(onPage(id, PIX, APPROVED))).isEqualTo(200);
        assertThat(attemptState(id)).isEqualTo("APPROVED");
        expire(id);
        reconciliation.runHourly();
        assertThat(attemptState(id)).isEqualTo("APPROVED");
        assertThat(refusalMails()).isZero();
    }

    @Test
    @DisplayName("Issue 1189 (RN-LGP-05): a recusa de quem teve o login apagado depois de tentar pagar não manda e-mail ao endereço sem identificação")
    void refusedAfterTheLoginIsErased() throws Exception {
        Fx f = family("apagado@portal.example");
        UUID refused = started(f, f.a());
        assertThat(notice(onPage(refused, CREDIT_CARD, REFUSED))).isEqualTo(200);
        // O estado que a anonimização deixa: responsável sem aluno e conta sem identificação.
        adminJdbc().update("delete from student_guardian where organization_id = ?", f.t().orgId());
        adminJdbc().update("update account set email = 'anonimizado-' || id || '@anonimizado.invalid', status = 'DEACTIVATED' where id = ?", f.account());
        expire(refused);
        reconciliation.runHourly();
        assertThat(attemptState(refused)).isEqualTo("REFUSED");
        assertThat(refusalMails()).isZero();
    }

    @Test
    @DisplayName("CA9: recusa e link vencido: um e-mail e um aviso de recusa, uma vez; vencido sem tentar pagar, EXPIRED e sem e-mail")
    void refusedAndExpired() throws Exception {
        Fx f = family("recusa@portal.example");
        var admin = br.com.ctcore.db.PostgresIT.linked(f.t().orgId(), Role.ADMINISTRATOR, "payadm-", f.t().unitId());
        UUID refused = started(f, f.a());
        assertThat(notice(onPage(refused, CREDIT_CARD, REFUSED))).isEqualTo(200);
        UUID ignored = started(f, f.b());
        assertThat(refusalMails()).isZero();
        expire(refused);
        expire(ignored);
        reconciliation.runHourly();
        reconciliation.runHourly();

        assertThat(attemptState(refused)).isEqualTo("REFUSED");
        assertThat(attemptState(ignored)).isEqualTo("EXPIRED");
        assertThat(adminJdbc().queryForList("select to_email || ':' || status from email_message where template = 'PAYMENT_REFUSED'", String.class))
                .containsExactly("recusa@portal.example:SENT");
        assertThat(outbox.list().stream().filter(m -> m.recipient().equals("recusa@portal.example")).map(br.com.ctcore.integration.Outbox.Message::content).toList())
                .singleElement().satisfies(body -> assertThat(body).contains("R$ 100,00", "Cartão de Crédito", "Kimono", "/portal/financeiro"));
        assertThat(count("select count(*) from notification where link_id = ? and type = 'PAYMENT_REFUSED'", admin.activeLinkId())).isEqualTo(1);
        assertThat(json(status(f.who(), refused)).get("result").asText()).isEqualTo("NOT_COMPLETED");
    }

    @Test
    @DisplayName("CA10: cobrança já paga recebendo o segundo pagamento aprovado, do mesmo link ou de outro, abre um caso de duplicidade")
    void duplicates() throws Exception {
        Fx f = family("resp@portal.example");
        UUID id = started(f, f.a());
        assertThat(notice(onPage(id, PIX, APPROVED))).isEqualTo(200);
        assertThat(notice(onPage(id, CREDIT_CARD, APPROVED))).isEqualTo(200);
        assertThat(count("select count(*) from payment where charge_id = ?", f.a())).isEqualTo(1);
        assertThat(count("select count(*) from payment_duplicate where charge_id = ? and kind = 'DUPLICATE'", f.a())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA3: o link válido das mesmas cobranças é o devolvido, mesmo com outro id")
    void reusesTheLink() throws Exception {
        Fx f = family("resp@portal.example");
        UUID first = started(f, f.a(), f.b());
        assertThat(started(f, f.b(), f.a())).isEqualTo(first);
        assertThat(attempts()).isEqualTo(1);
    }

    @Test
    @DisplayName("CA20: o pagamento do provedor de uma organização é invisível para outra e sem contexto")
    void isolation() throws Exception {
        Fx f = family("resp@portal.example");
        assertThat(notice(onPage(started(f, f.a()), PIX, APPROVED))).isEqualTo(200);
        try (var app = java.sql.DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); var sql = app.createStatement()) {
            app.setAutoCommit(false);
            for (String org : new String[] {"", UUID.randomUUID().toString(), f.t().orgId().toString()}) {
                sql.execute("select set_config('app.organization_id', '" + org + "', true)");
                var rs = sql.executeQuery("select count(*) from provider_payment");
                rs.next();
                assertThat(rs.getInt(1)).isEqualTo(org.equals(f.t().orgId().toString()) ? 1 : 0);
            }
            app.rollback();
        }
    }
}
