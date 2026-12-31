package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.payment.PaymentConfirmations.Result;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PAG-10 (issue 1173, CA16 a CA19): a data do pagamento é a que o provedor informa, não a hora (08/12, 09:00 em Brasília) em que o ctcore o processa. */
class PaymentDateIT extends PaymentOnlineBase {
    /** 23:30 de 05/12 em Brasília, já 06/12 em UTC. */
    private static final Instant LATE_ON_THE_5TH = Instant.parse("2026-12-06T02:30:00Z");

    @Autowired ObjectMapper json;

    /** Unidade criada em janeiro: Recebimentos recusa dia anterior à criação dela. */
    private Tenant since2026() {
        Tenant t = connected();
        adminJdbc().update("update unit set created_at = timestamptz '2026-01-01T12:00:00Z' where id = ?", t.unitId());
        return t;
    }

    private void due(UUID charge, String day) {
        BillingFixtures.due(adminJdbc(), charge, day);
        adminJdbc().update("update charge set tolerance_days = 0 where id = ?", charge);
    }

    /** O link nasceu em {@code created}; o provedor aprovou em {@code paidAt} (nulo: não informa), e o ctcore só processa agora. */
    private Paying approved(Tenant t, UUID charge, long cents, String created, Instant paidAt) {
        Paying p = start(t, "PIX", charge);
        adminJdbc().update("update payment_attempt set created_at = ?::timestamptz where id = ?", created, p.id());
        says(p, cents, PaymentStatus.APPROVED, 0, paidAt);
        assertThat(confirmations.apply(t.orgId(), p.id())).isEqualTo(Result.APPLIED);
        return p;
    }

    private Instant paidAt(UUID charge) {
        return adminJdbc().queryForObject("select paid_at from payment where charge_id = ?", OffsetDateTime.class, charge).toInstant();
    }

    private JsonNode get(AccountPrincipal who, String path) throws Exception {
        var r = call(MockMvcRequestBuilders.get("/api/v1" + path), who).getResponse();
        assertThat(r.getStatus()).as(path + " " + r.getContentAsString()).isEqualTo(200);
        return json.readTree(r.getContentAsString());
    }

    private static Instant instant(JsonNode node) {
        return OffsetDateTime.parse(node.asText()).toInstant();
    }

    @Test
    @DisplayName("CA16: paga às 23:30 do vencimento e processada três dias depois é Paga, não Paga com atraso; painel, portal, recibo e Recebimentos trazem o dia do pagamento")
    void onTheDueDate() throws Exception {
        Tenant t = since2026();
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Maria Souza"), account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, "data@portal.example");
        adminJdbc().update("update student set account_id = ? where id = ?", account, student);
        UUID c = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 10000, "OPEN");
        due(c, "2026-12-05");
        Paying p = approved(t, c, 10000, "2026-12-05T12:00:00Z", LATE_ON_THE_5TH);
        AccountPrincipal manager = who(t, Role.COORDINATOR);

        JsonNode panel = get(manager, "/charges/" + c);
        assertThat(panel.get("charge").get("status").asText()).isEqualTo("PAID");
        assertThat(instant(panel.get("payments").get(0).get("paidAt"))).isEqualTo(LATE_ON_THE_5TH);
        JsonNode portal = get(new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.STUDENT, Set.of()), "/portal/payments/" + p.id());
        assertThat(portal.get("status").asText()).isEqualTo("APPROVED");
        assertThat(instant(portal.get("paidAt"))).isEqualTo(LATE_ON_THE_5TH);
        String code = portal.get("receipts").get(0).get("code").asText();
        assertThat(instant(get(null, "/public/receipts/" + code).get("paidAt"))).isEqualTo(LATE_ON_THE_5TH);
        assertThat(get(manager, "/billing/daily-receipts?unitId=" + t.unitId() + "&from=2026-12-05").get("totalCents").asLong()).isEqualTo(10000);
        assertThat(get(manager, "/billing/daily-receipts?unitId=" + t.unitId() + "&from=2026-12-08").get("totalCents").asLong()).isZero();
        // A conciliação da madrugada depende da hora em que a tentativa foi resolvida: essa continua sendo a do processamento.
        assertThat(adminJdbc().queryForObject("select resolved_at from payment_attempt where id = ?", OffsetDateTime.class, p.id()).toInstant()).isEqualTo(NOW);
    }

    @Test
    @DisplayName("CA17: pago às 22:00 de 30/11 e processado em dezembro entra no Recebido de novembro")
    void monthOfThePayment() throws Exception {
        Tenant t = since2026();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        approved(t, c, 10000, "2026-11-30T12:00:00Z", Instant.parse("2026-12-01T01:00:00Z"));
        AccountPrincipal manager = who(t, Role.COORDINATOR);
        assertThat(get(manager, "/payables/summary?month=2026-11").get("current").get("receivedCents").asLong()).isEqualTo(10000);
        assertThat(get(manager, "/payables/summary?month=2026-12").get("current").get("receivedCents").asLong()).isZero();
    }

    @Test
    @DisplayName("CA18: sem data do provedor ou com data no futuro vale a hora da baixa; data anterior ao link vale a criação dele, e a do próprio limite vale como veio")
    void limits() {
        Tenant t = since2026();
        String created = "2026-12-05T12:00:00Z";
        record Case(Instant said, Instant recorded) {}
        for (Case k : new Case[] {new Case(null, NOW), new Case(NOW.plusSeconds(1), NOW), new Case(NOW, NOW), new Case(Instant.parse("2026-12-05T11:59:59Z"), Instant.parse(created)),
                new Case(Instant.parse(created), Instant.parse(created)), new Case(LATE_ON_THE_5TH, LATE_ON_THE_5TH)}) {
            UUID c = charge(t, "Aluno " + k.said(), 10000, "OPEN");
            approved(t, c, 10000, created, k.said());
            assertThat(paidAt(c)).as("provedor disse %s", k.said()).isEqualTo(k.recorded());
        }
    }

    @Test
    @DisplayName("CA19: aprovação de ontem processada hoje: a modalidade volta pela data de hoje e quem pagou no recibo é o pagador de hoje (RN-INA-05, RN-COB-16)")
    void whatFollowsTheProcessing() {
        Tenant t = since2026();
        // Faz 18 anos hoje: ontem o pagador era o responsável financeiro; hoje é o próprio aluno.
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "João Lima", "2008-12-08");
        BillingFixtures.guardian(adminJdbc(), t.orgId(), student, true);
        // Vencimento no dia 7: hoje a mensalidade do mês só volta em janeiro; ontem ainda seria a de dezembro.
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 7, 10000);
        adminJdbc().update("update enrollment_modality set status = 'BLOCKED_OVERDUE' where id = ?", row);
        BillingFixtures.nextDue(adminJdbc(), row, "2026-12-07"); // a data que passou enquanto a modalidade estava bloqueada
        UUID c = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student, row, LocalDate.of(2026, 11, 1), null, 10000, "OPEN");
        due(c, "2026-11-07");
        Instant yesterday = Instant.parse("2026-12-07T15:00:00Z");
        approved(t, c, 10000, "2026-12-07T12:00:00Z", yesterday);

        assertThat(paidAt(c)).isEqualTo(yesterday);
        assertThat(adminJdbc().queryForMap("select status, next_due_on::text as next from enrollment_modality where id = ?", row))
                .containsEntry("status", "ACTIVE").containsEntry("next", "2027-01-07");
        assertThat(count("select count(*) from charge where id = ? and payer_guardian_id is null", c)).isEqualTo(1);
    }
}
