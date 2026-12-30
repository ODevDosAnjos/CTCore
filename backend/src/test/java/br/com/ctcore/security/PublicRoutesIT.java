package br.com.ctcore.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** #1196 (CTR-03): rota pública responde com qualquer sessão, e só rota pública usa o prefixo que os filtros da sessão liberam. */
class PublicRoutesIT extends OrganizationBase {
    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings;

    private int status(String path, AccountPrincipal who) throws Exception {
        return raw(MockMvcRequestBuilders.get(path), who).getResponse().getStatus();
    }

    private String receipt(Tenant t) {
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Maria Souza"), payment = UUID.randomUUID();
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 5000, "PAID");
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "select ?, organization_id, id, student_id, unit_id, amount_cents, 'PIX_KEY', 'MANAGEMENT', timestamptz '2026-11-05 10:30:00-03' from charge where id = ?", payment, charge);
        String code = "ABCDEFGHJKLMNPQR";
        adminJdbc().update("insert into receipt (id, organization_id, payment_id, unit_id, number, code) values (?, ?, ?, ?, 1, ?)", UUID.randomUUID(), t.orgId(), payment, t.unitId(), code);
        return code;
    }

    @Test
    @DisplayName("#1196 CA17: recibo público, opções do cadastro e preço do site respondem a quem é da plataforma, a quem ainda deve ativar as duas etapas e ao Coordenador de organização suspensa")
    void anySession() throws Exception {
        String code = receipt(tenant());
        Tenant owing = tenant(), suspended = tenant();
        AccountPrincipal platform = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), null, null, null, Set.of());
        AccountPrincipal withoutTwoFactor = linked(owing.orgId(), Role.COORDINATOR, "publica-", owing.unitId());
        adminJdbc().update("delete from account_two_factor where account_id = ?", withoutTwoFactor.accountId());
        AccountPrincipal blocked = linked(suspended.orgId(), Role.COORDINATOR, "publica-", suspended.unitId());
        adminJdbc().update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at) "
                + "values (?, 'SUSPENDED', date '2026-12-01', date '2027-01-01', 1, now())", suspended.orgId());

        Map<String, AccountPrincipal> sessions = new LinkedHashMap<>();
        sessions.put("plataforma", platform);
        sessions.put("sem duas etapas", withoutTwoFactor);
        sessions.put("suspensa", blocked);
        for (var session : sessions.entrySet()) {
            assertThat(status("/api/v1/public/receipts/" + code, session.getValue())).as(session.getKey()).isEqualTo(200);
            assertThat(status("/api/v1/public/signup/options", session.getValue())).as(session.getKey()).isEqualTo(200);
            assertThat(status("/api/v1/public/prices", session.getValue())).as(session.getKey()).isEqualTo(200);
            // A mesma sessão continua barrada fora das rotas públicas.
            assertThat(status("/api/v1/organization", session.getValue())).as(session.getKey()).isEqualTo(403);
        }
    }

    @Test
    @DisplayName("#1196: toda rota do prefixo público dispensa a sessão, então liberar o prefixo não abre rota protegida")
    void prefixHoldsOnlyPublicRoutes() throws Exception {
        int checked = 0;
        for (var info : mappings.getHandlerMethods().keySet()) {
            for (String pattern : info.getPatternValues()) {
                if (!pattern.startsWith("/api/v1/public/")) continue;
                String path = pattern.replaceAll("\\{[^}]+}", UUID.randomUUID().toString());
                for (RequestMethod method : info.getMethodsCondition().getMethods()) {
                    var r = mvc.perform(MockMvcRequestBuilders.request(HttpMethod.valueOf(method.name()), path).secure(true).with(csrf())
                            .contentType("application/json").content("{}")).andReturn().getResponse();
                    assertThat(r.getStatus()).as(method + " " + pattern).isNotIn(401, 403);
                    checked++;
                }
            }
        }
        assertThat(checked).isGreaterThanOrEqualTo(12);
    }
}
