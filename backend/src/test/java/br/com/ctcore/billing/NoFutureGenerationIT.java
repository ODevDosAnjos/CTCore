package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** #651 (RN-COB-06 retirada, RN-COB-01): não há caminho para gerar mensalidade de mês futuro nem para dar a uma mensalidade outro dia que o da unidade. */
class NoFutureGenerationIT extends OrganizationBase {
    @AfterEach
    void clean() {
        BillingFixtures.cleanAll(adminJdbc());
    }

    @Test
    @DisplayName("CA8, CA9: gerar adiantado, a prévia do adiantado e trocar o vencimento da próxima respondem 404 (ou 405) e nada é gravado")
    void removedRoutes() throws Exception {
        var t = tenant();
        AccountPrincipal admin = who(t, Role.ADMINISTRATOR);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa Sintética', 'ACTIVE')", admin.accountId(), "gen-" + admin.accountId() + "@example.com");
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01");
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 10, 20000);
        String base = "/api/v1/students/" + student + "/modalities/" + row;

        var requests = new org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder[] {
                MockMvcRequestBuilders.post(base + "/charges/advance").contentType("application/json").content("{\"count\":3}"),
                MockMvcRequestBuilders.get(base + "/charges/advance/preview?count=3"),
                MockMvcRequestBuilders.patch(base + "/next-charge").contentType("application/json").content("{\"dueOn\":\"2027-04-20\"}")};
        for (var request : requests) {
            assertThat(call(request, admin).getResponse().getStatus()).isIn(404, 405);
        }
        assertThat(adminJdbc().queryForObject("select count(*) from charge where organization_id = ?", Long.class, t.orgId())).isZero();
        assertThat(adminJdbc().queryForObject("select next_charge_ref from enrollment_modality where id = ?", Object.class, row)).isNull();
    }
}
