package br.com.ctcore.payment;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.db.SeedDataIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.student.PortalRequestBaseAccess;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Arrays;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Base dos testes do pagamento pelo portal (issue 98): responsável financeiro de dois filhos, uma cobrança aberta de cada, na unidade conectada. */
abstract class PortalPaymentBase extends PortalRequestBaseAccess {
    @MockitoSpyBean PaymentGateway gateway;
    @Autowired ObjectMapper mapper;

    record Fx(Tenant t, UUID account, AccountPrincipal who, UUID kidA, UUID kidB, UUID a, UUID b) {}

    @BeforeEach
    @AfterEach
    void cleanPortalPayments() {
        SeedDataIT.cleanAll(adminJdbc());
    }

    Fx family(String email) {
        Tenant t = tenant();
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "acct-test");
        adminJdbc().update("update unit_settings set pix_key = '+5511987654321' where unit_id = ?", t.unitId());
        UUID acc = account(email);
        UUID kidA = student(t, "Filho A", "2015-01-01", null), kidB = student(t, "Filho B", "2016-01-01", null);
        guardian(t, acc, "52998224725", true, kidA, kidB);
        accepted(t, kidA, acc);
        accepted(t, kidB, acc);
        UUID a = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), kidA, 10000, "OPEN");
        UUID b = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), kidB, 8000, "OPEN");
        return new Fx(t, acc, portal(t, acc, Role.GUARDIAN), kidA, kidB, a, b);
    }

    static String ids(UUID... ids) {
        return Arrays.stream(ids).map(UUID::toString).collect(Collectors.joining(","));
    }

    MockHttpServletResponse options(AccountPrincipal who, String ids) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/portal/payments/options" + (ids == null ? "" : "?ids=" + ids)), who).getResponse();
    }

    MockHttpServletResponse pay(AccountPrincipal who, String body) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/portal/payments").contentType("application/json").content(body).with(r -> {
            r.setRemoteAddr("203.0.113.9");
            return r;
        }), who).getResponse();
    }

    MockHttpServletResponse pay(AccountPrincipal who, UUID id, UUID... charges) throws Exception {
        String list = Arrays.stream(charges).map(c -> "\"" + c + "\"").collect(Collectors.joining(","));
        return pay(who, "{\"id\":" + (id == null ? "null" : "\"" + id + "\"") + ",\"chargeIds\":[" + list + "]}");
    }

    MockHttpServletResponse link(AccountPrincipal who, UUID charge) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/portal/charges/" + charge), who).getResponse();
    }

    /** Issue 99: situação da tentativa pelo portal. */
    MockHttpServletResponse status(AccountPrincipal who, UUID attempt) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/portal/payments/" + attempt), who).getResponse();
    }

    /** O id do link no provedor. */
    String checkoutId(UUID attempt) {
        return adminJdbc().queryForObject("select provider_id from payment_attempt where id = ?", String.class, attempt);
    }

    /** O pagamento que o pagador abriu na página; sem um ainda, abre um Pix pendente, que o provedor depois aprova ou recusa. */
    String providerId(UUID attempt) {
        var made = sim().paymentsOf(attempt.toString());
        return made.isEmpty() ? onPage(attempt, br.com.ctcore.integration.PaymentMethod.PIX, br.com.ctcore.integration.PaymentStatus.PENDING) : made.get(made.size() - 1).id();
    }

    /** Quem está na página do provedor paga o link com o meio e o resultado dados; devolve o id do pagamento. */
    String onPage(UUID attempt, br.com.ctcore.integration.PaymentMethod method, br.com.ctcore.integration.PaymentStatus outcome) {
        return sim().pay(checkoutId(attempt), method, outcome).id();
    }

    br.com.ctcore.integration.simulated.SimulatedPaymentGateway sim() {
        return (br.com.ctcore.integration.simulated.SimulatedPaymentGateway) org.springframework.test.util.AopTestUtils.getUltimateTargetObject(gateway);
    }

    /** Aviso do provedor, sem sessão, como chega de verdade. */
    int notice(String providerId) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.post("/api/v1/webhooks/payments").secure(true).contentType("application/json").content("{\"id\":\"" + providerId + "\"" + sim().accountOf(providerId).map(a -> ",\"account\":\"" + a + "\"").orElse("") + "}"))
                .andReturn().getResponse().getStatus();
    }

    JsonNode json(MockHttpServletResponse response) throws Exception {
        return mapper.readTree(response.getContentAsString());
    }

    int attempts() {
        return adminJdbc().queryForObject("select count(*) from payment_attempt", Integer.class);
    }
}
