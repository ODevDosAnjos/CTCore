package br.com.ctcore.payment;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.db.SeedDataIT;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.organization.OrganizationBase;
import java.util.List;
import java.util.UUID;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** Base dos testes do pagamento online (#96): unidade com conta de pagamento conectada, cobranças em aberto e o simulador como provedor. */
@Import(PaymentOnlineBase.FixedClock.class)
abstract class PaymentOnlineBase extends OrganizationBase {
    /** 09:00 de 08/12 em Brasília. */
    static final Instant NOW = Instant.parse("2026-12-08T12:00:00Z");
    static final br.com.ctcore.audit.AuditActor SYSTEM = new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.SYSTEM, null, null);

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock paymentClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @MockitoSpyBean PaymentGateway gateway;
    @Autowired PaymentAttempts attempts;
    @Autowired PaymentConfirmations confirmations;

    @BeforeEach
    @AfterEach
    void cleanOnline() {
        SeedDataIT.cleanAll(adminJdbc());
    }

    Tenant connected() {
        var t = tenant();
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "acct-test");
        return t;
    }

    UUID charge(Tenant t, String name, long cents, String status) {
        return BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), name), cents, status);
    }

    /** A tentativa ({@code id}) e o pagamento que o pagador abriu na página ({@code providerId}), ainda pendente: o que o provedor aprova, recusa ou estorna. */
    record Paying(UUID id, String providerId, PaymentAttempts.Attempt link) {}

    Paying start(Tenant t, String method, UUID... charges) {
        return start(t, method, SYSTEM, charges);
    }

    Paying start(Tenant t, String method, br.com.ctcore.audit.AuditActor actor, UUID... charges) {
        var a = attempts.start(t.orgId(), t.unitId(), List.of(charges), UUID.randomUUID(), actor, null);
        var payment = sim().pay(a.providerId(), br.com.ctcore.integration.PaymentMethod.valueOf(method), br.com.ctcore.integration.PaymentStatus.PENDING);
        return new Paying(a.id(), payment.id(), a);
    }

    /** O provedor passa a responder isto pelo pagamento de {@code a}. */
    void says(Paying a, long amountCents, br.com.ctcore.integration.PaymentStatus status) {
        says(a, amountCents, status, 0);
    }

    /** O mesmo, com {@code refundedCents} já devolvidos, somadas todas as devoluções. */
    void says(Paying a, long amountCents, br.com.ctcore.integration.PaymentStatus status, long refundedCents) {
        says(a, amountCents, status, refundedCents, sim().consult(account(a.providerId()), a.providerId()).paidAt());
    }

    /** O mesmo, com a data em que o provedor diz que o pagamento foi feito (nula: ele não informa). */
    void says(Paying a, long amountCents, br.com.ctcore.integration.PaymentStatus status, long refundedCents, Instant paidAt) {
        var real = sim().consult(account(a.providerId()), a.providerId());
        var fake = new br.com.ctcore.integration.PaymentCharge(real.id(), amountCents, status, real.reference(), real.method(), refundedCents, real.boletoDueOn(), real.boletoUrl(), paidAt);
        org.mockito.Mockito.doReturn(fake).when(gateway).consult(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.eq(a.providerId()));
        org.mockito.Mockito.doReturn(List.of(fake)).when(gateway).paymentsOf(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.eq(a.id().toString()));
    }

    /** A cobrança é paga em dinheiro na gestão, direto no banco e sem recibo. */
    void payAtCounter(UUID charge) {
        adminJdbc().update("update charge set status = 'PAID' where id = ?", charge);
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "select gen_random_uuid(), organization_id, id, student_id, unit_id, amount_cents, 'CASH', 'MANAGEMENT', now() from charge where id = ?", charge);
    }

    /** Passa o tempo do link: a tentativa sem aprovação pode ser fechada. */
    void expireLink(UUID attempt) {
        adminJdbc().update("update payment_attempt set expires_at = ? where id = ?", NOW.minusSeconds(1).atOffset(ZoneOffset.UTC), attempt);
    }

    int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    String attemptStatus(UUID attempt) {
        return adminJdbc().queryForObject("select status from payment_attempt where id = ?", String.class, attempt);
    }

    String chargeStatus(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }

    org.springframework.mock.web.MockHttpServletResponse post(String body) throws Exception {
        var request = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/webhooks/payments").secure(true);
        if (body != null) request.contentType("application/json").content(addressed(body));
        return mvc.perform(request).andReturn().getResponse();
    }

    private PaymentGateway.Account account(String providerId) {
        return new PaymentGateway.Account(sim().accountOf(providerId).orElseThrow(), null);
    }

    /** O provedor manda o aviso ao endereço da conta: acrescenta a do pagamento ao corpo, quando o simulador o conhece. */
    private String addressed(String body) {
        var id = java.util.regex.Pattern.compile("^\\{\"id\":\"([^\"]+)\"").matcher(body);
        var account = id.find() ? sim().accountOf(id.group(1)) : java.util.Optional.<UUID>empty();
        return account.map(a -> "{\"account\":\"" + a + "\"," + body.substring(1)).orElse(body);
    }

    br.com.ctcore.integration.simulated.SimulatedPaymentGateway sim() {
        return (br.com.ctcore.integration.simulated.SimulatedPaymentGateway) org.springframework.test.util.AopTestUtils.getUltimateTargetObject(gateway);
    }
}
