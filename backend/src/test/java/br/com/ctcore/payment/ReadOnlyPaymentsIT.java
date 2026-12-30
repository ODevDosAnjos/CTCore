package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.student.PortalRequestBaseAccess;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ASS-28: com a assinatura em Somente leitura, a gestão registra pagamento e confere comprovante; o resto segue recusado. */
class ReadOnlyPaymentsIT extends PortalRequestBaseAccess {
    @Autowired ObjectMapper mapper;

    /** Aluno com conta, uma cobrança a pagar no balcão e duas com comprovante em conferência. */
    private record Fx(Tenant t, UUID open, UUID confirmCharge, UUID confirmProof, UUID refuseCharge, UUID refuseProof, AccountPrincipal student) {}

    private Fx fixture(String email) throws Exception {
        Tenant t = tenant();
        adminJdbc().update("update unit_settings set pix_key = '+5511987654321' where unit_id = ?", t.unitId());
        adminJdbc().update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at) "
                + "values (?, 'ACTIVE', date '2026-12-01', date '2027-01-01', 1, now())", t.orgId());
        UUID account = account(email);
        UUID s = enrolledAdult(t, "Aluno Sintético", account);
        accepted(t, s, account);
        var student = portal(t, account, Role.STUDENT);
        UUID open = charge(t, s), confirm = charge(t, s), refuse = charge(t, s);
        // O portal segue recebendo comprovante em Somente leitura.
        status(t, "READ_ONLY");
        return new Fx(t, open, confirm, upload(student, confirm), refuse, upload(student, refuse), student);
    }

    /** Pessoa da gestão com conta, vínculo e as duas etapas ligadas (o Coordenador não passa sem elas). */
    private AccountPrincipal staff(Tenant t, Role role, UUID... units) {
        var who = manager(t, role, units);
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", who.accountId());
        return who;
    }

    private UUID charge(Tenant t, UUID student) {
        return BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 15000, "OPEN");
    }

    private void status(Tenant t, String status) {
        adminJdbc().update("update subscription set status = ? where organization_id = ?", status, t.orgId());
    }

    private UUID upload(AccountPrincipal who, UUID charge) throws Exception {
        byte[] png = new byte[500];
        png[0] = (byte) 0x89;
        png[1] = 'P';
        png[2] = 'N';
        png[3] = 'G';
        var r = call(MockMvcRequestBuilders.multipart("/api/v1/portal/charges/" + charge + "/proof").file(new MockMultipartFile("file", "a.png", "image/png", png)), who).getResponse();
        assertThat(r.getStatus()).isEqualTo(201);
        return UUID.fromString(json(r).get("id").asText());
    }

    private MockHttpServletResponse post(String path, AccountPrincipal who, String body) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1" + path).contentType("application/json").content(body), who).getResponse();
    }

    private MockHttpServletResponse register(AccountPrincipal who, UUID charge) throws Exception {
        return post("/charges/" + charge + "/payments", who, "{\"method\":\"CASH\"}");
    }

    private MockHttpServletResponse confirm(AccountPrincipal who, UUID proof) throws Exception {
        return post("/payment-proofs/" + proof + "/confirm", who, "{\"sendReceipt\":false}");
    }

    private MockHttpServletResponse refuse(AccountPrincipal who, UUID proof) throws Exception {
        return post("/payment-proofs/" + proof + "/refuse", who, "{\"reason\":\"WRONG_VALUE\"}");
    }

    private JsonNode json(MockHttpServletResponse r) throws Exception {
        return mapper.readTree(r.getContentAsString());
    }

    private String chargeStatus(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }

    private String proofStatus(UUID proof) {
        return adminJdbc().queryForObject("select status from payment_proof where id = ?", String.class, proof);
    }

    private int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    private int audits(Tenant t, String action, Object entity, AccountPrincipal who) {
        return count("select count(*) from audit_log where organization_id = ? and action = ? and entity_id = ? and actor_id = ?",
                t.orgId(), action, entity.toString(), who.accountId());
    }

    private void untouched(Fx f) {
        assertThat(chargeStatus(f.open())).isEqualTo("OPEN");
        assertThat(chargeStatus(f.confirmCharge())).isEqualTo("IN_REVIEW");
        assertThat(chargeStatus(f.refuseCharge())).isEqualTo("IN_REVIEW");
        assertThat(proofStatus(f.confirmProof())).isEqualTo("PENDING");
        assertThat(proofStatus(f.refuseProof())).isEqualTo("PENDING");
        assertThat(count("select count(*) from payment where organization_id = ?", f.t().orgId())).isZero();
        assertThat(count("select count(*) from audit_log where organization_id = ? and action in ('payment.registered', 'payment_proof.confirmed', 'payment_proof.refused')",
                f.t().orgId())).isZero();
    }

    @Test
    @DisplayName("RN-ASS-28: Coordenador e Administrador registram pagamento, confirmam e recusam comprovante em Somente leitura, com auditoria")
    void managementPaysAndReviews() throws Exception {
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) {
            Fx f = fixture(role.name().toLowerCase(java.util.Locale.ROOT) + "@portal.example");
            var who = staff(f.t(), role, f.t().unitId());

            var paid = register(who, f.open());
            assertThat(paid.getStatus()).as(role.name()).isEqualTo(201);
            assertThat(json(paid).get("receipt").get("number").asInt()).isEqualTo(1);
            assertThat(chargeStatus(f.open())).isEqualTo("PAID");
            assertThat(audits(f.t(), "payment.registered", json(paid).get("id").asText(), who)).isEqualTo(1);

            var confirmed = confirm(who, f.confirmProof());
            assertThat(confirmed.getStatus()).as(role.name()).isEqualTo(200);
            assertThat(json(confirmed).get("proof").get("status").asText()).isEqualTo("CONFIRMED");
            assertThat(chargeStatus(f.confirmCharge())).isEqualTo("PAID");
            assertThat(audits(f.t(), "payment_proof.confirmed", f.confirmProof(), who)).isEqualTo(1);

            var refused = refuse(who, f.refuseProof());
            assertThat(refused.getStatus()).as(role.name()).isEqualTo(200);
            assertThat(json(refused).get("status").asText()).isEqualTo("REFUSED");
            assertThat(chargeStatus(f.refuseCharge())).isEqualTo("OPEN");
            assertThat(audits(f.t(), "payment_proof.refused", f.refuseProof(), who)).isEqualTo(1);
        }
    }

    private MockHttpServletResponse registerBatch(AccountPrincipal who, UUID charge) throws Exception {
        return post("/charges/payments", who, "{\"requestId\":\"" + UUID.randomUUID() + "\",\"method\":\"CASH\",\"items\":[{\"chargeId\":\"" + charge
                + "\",\"amountCents\":15000}]}");
    }

    @Test
    @DisplayName("RN-ASS-28, RNF-63 (issue 1279): o pagamento em grupo passa em Somente leitura; a cobrança em grupo, não; Suspensa recusa os dois")
    void batchPaymentInReadOnly() throws Exception {
        Fx f = fixture("lote@portal.example");
        var who = staff(f.t(), Role.COORDINATOR, f.t().unitId());
        var created = post("/charges/one-off", who, "{\"requestId\":\"" + UUID.randomUUID() + "\",\"unitId\":\"" + f.t().unitId() + "\",\"studentIds\":[\""
                + adminJdbc().queryForObject("select student_id from charge where id = ?", UUID.class, f.open())
                + "\"],\"description\":\"Kimono\",\"amountCents\":100,\"dueOn\":\"2100-01-10\"}");
        assertThat(created.getStatus()).isEqualTo(403);
        assertThat(json(created).get("code").asText()).isEqualTo("SUBSCRIPTION_READ_ONLY");

        status(f.t(), "SUSPENDED");
        var suspended = registerBatch(who, f.open());
        assertThat(suspended.getStatus()).isEqualTo(403);
        assertThat(json(suspended).get("code").asText()).isEqualTo("SUBSCRIPTION_SUSPENDED");
        untouched(f);

        status(f.t(), "READ_ONLY");
        assertThat(registerBatch(who, f.open()).getStatus()).isEqualTo(201);
        assertThat(chargeStatus(f.open())).isEqualTo("PAID");
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'payment.registered' and actor_id = ?", f.t().orgId(), who.accountId()))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ASS-28: cancelar e estornar continuam recusados com SUBSCRIPTION_READ_ONLY e nada muda no banco")
    void cancelAndRefundStayBlocked() throws Exception {
        Fx f = fixture("cancelar@portal.example");
        var who = staff(f.t(), Role.COORDINATOR, f.t().unitId());
        assertThat(register(who, f.open()).getStatus()).isEqualTo(201);
        UUID other = charge(f.t(), adminJdbc().queryForObject("select student_id from charge where id = ?", UUID.class, f.open()));
        for (String path : new String[] {"/charges/" + other + "/cancel", "/charges/cancel", "/charges/" + f.open() + "/refund"}) {
            var r = post(path, who, "{}");
            assertThat(r.getStatus()).as(path).isEqualTo(403);
            assertThat(json(r).get("code").asText()).as(path).isEqualTo("SUBSCRIPTION_READ_ONLY");
        }
        assertThat(chargeStatus(other)).isEqualTo("OPEN");
        assertThat(chargeStatus(f.open())).isEqualTo("PAID");
        assertThat(count("select count(*) from audit_log where organization_id = ? and action like 'charge.%'", f.t().orgId())).isZero();
    }

    @Test
    @DisplayName("RN-ASS-28: em Somente leitura, outra organização e unidade fora do alcance recebem 404; Professor, Aluno e Responsável recebem 403")
    void isolationAndProfiles() throws Exception {
        Fx f = fixture("isolado@portal.example"), foreign = fixture("vizinho@portal.example");
        var outsiders = new AccountPrincipal[] {
                staff(foreign.t(), Role.COORDINATOR, foreign.t().unitId()),
                staff(f.t(), Role.ADMINISTRATOR, secondUnit(f.t()))};
        for (var who : outsiders) {
            assertThat(register(who, f.open()).getStatus()).isEqualTo(404);
            assertThat(confirm(who, f.confirmProof()).getStatus()).isEqualTo(404);
            assertThat(refuse(who, f.refuseProof()).getStatus()).isEqualTo(404);
        }
        for (var who : new AccountPrincipal[] {who(f.t(), Role.TEACHER), f.student(), who(f.t(), Role.GUARDIAN)}) {
            for (var r : new MockHttpServletResponse[] {register(who, f.open()), confirm(who, f.confirmProof()), refuse(who, f.refuseProof())}) {
                assertThat(r.getStatus()).as(who.role().name()).isEqualTo(403);
                assertThat(r.getContentAsString()).as(who.role().name()).doesNotContain("SUBSCRIPTION_");
            }
        }
        untouched(f);
    }

    @Test
    @DisplayName("RN-ASS-28: Suspensa, Cancelada e Encerrada recusam as três com SUBSCRIPTION_SUSPENDED e nada muda")
    void withoutAccessNothingPasses() throws Exception {
        Fx f = fixture("suspensa@portal.example");
        var who = staff(f.t(), Role.COORDINATOR, f.t().unitId());
        for (String s : new String[] {"SUSPENDED", "CANCELED", "CLOSED"}) {
            status(f.t(), s);
            for (var r : new MockHttpServletResponse[] {register(who, f.open()), confirm(who, f.confirmProof()), refuse(who, f.refuseProof())}) {
                assertThat(r.getStatus()).as(s).isEqualTo(403);
                assertThat(json(r).get("code").asText()).as(s).isEqualTo("SUBSCRIPTION_SUSPENDED");
            }
        }
        untouched(f);
    }
}
