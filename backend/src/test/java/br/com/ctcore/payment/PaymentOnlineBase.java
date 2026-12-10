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
        adminJdbc().update("update unit_settings set payment_account_reference = 'acct-test' where unit_id = ?", t.unitId());
        return t;
    }

    UUID charge(Tenant t, String name, long cents, String status) {
        return BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), name), cents, status);
    }

    PaymentAttempts.Attempt start(Tenant t, String method, UUID... charges) {
        return attempts.start(t.orgId(), t.unitId(), List.of(charges), method, UUID.randomUUID(), SYSTEM, null);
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
        if (body != null) request.contentType("application/json").content(body);
        return mvc.perform(request).andReturn().getResponse();
    }

    br.com.ctcore.integration.simulated.SimulatedPaymentGateway sim() {
        return (br.com.ctcore.integration.simulated.SimulatedPaymentGateway) org.springframework.test.util.AopTestUtils.getUltimateTargetObject(gateway);
    }
}
