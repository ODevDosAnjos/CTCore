package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-CPG-03, RN-CPG-01 (CA1, CA2, CA3): perfis sem permissão, unidades fora do alcance e outras organizações na rota do resumo. */
class PayableSummaryIsolationIT extends PayableBase {
    private void since2026(Tenant... tenants) {
        for (Tenant t : tenants) adminJdbc().update("update unit set created_at = timestamptz '2026-01-01 12:00:00+00' where id = ?", t.unitId());
    }

    @Test
    @DisplayName("CA1: Professor, Aluno e Responsável recebem 403 e nenhum valor")
    void profiles() throws Exception {
        var t = tenant();
        since2026(t);
        payable(t, "FIXED", 1000L, "2026-12-05", "PAYABLE");
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var response = send(HttpMethod.GET, "/summary", null, staff(t, role));
            assertThat(response.getStatus()).as(role.toString()).isEqualTo(403);
            assertThat(response.getContentAsString()).doesNotContain("Cents");
        }
    }

    @Test
    @DisplayName("CA2: a organização X não soma a Y e recebe 404 para a unidade da Y")
    void organizations() throws Exception {
        var x = tenant();
        var y = tenant();
        since2026(x, y);
        payable(y, "FIXED", 1000L, "2026-12-05", "PAYABLE");
        UUID paidInY = payable(y, "ONE_TIME", 7000L, "2026-12-05", "PAID");
        assertThat(paidInY).isNotNull();
        UUID student = BillingFixtures.student(adminJdbc(), y.orgId(), y.unitId(), "Aluno Sintético", "2000-01-01");
        UUID charge = BillingFixtures.oneOff(adminJdbc(), y.orgId(), y.unitId(), student, 5000, "PAID");
        UUID payment = UUID.randomUUID();
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "values (?, ?, ?, ?, ?, 5000, 'CASH', 'MANAGEMENT', timestamptz '2026-12-02 15:00:00+00')", payment, y.orgId(), charge, student, y.unitId());
        BillingFixtures.refund(adminJdbc(), payment, 2000, "PARTIAL", "2026-12-03T15:00:00Z");
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) {
            var who = staff(x, role);
            var body = ok(send(HttpMethod.GET, "/summary", null, who), 200);
            assertThat(body.get("current").get("toPayCents").asLong()).as(role.toString()).isZero();
            assertThat(body.get("current").get("paidCents").asLong()).isZero();
            assertThat(body.get("current").get("receivedCents").asLong()).isZero();
            assertThat(body.get("current").get("refundedCents").asLong()).isZero();
            assertThat(send(HttpMethod.GET, "/summary?unitId=" + y.unitId(), null, who).getStatus()).as(role.toString()).isEqualTo(404);
        }
        assertThat(send(HttpMethod.GET, "/summary?unitId=" + UUID.randomUUID(), null, staff(x, Role.COORDINATOR)).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA3: o Administrador sem unidade ao alcance recebe 403")
    void adminWithoutUnits() throws Exception {
        var t = tenant();
        since2026(t);
        var admin = new br.com.ctcore.identity.AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        assertThat(send(HttpMethod.GET, "/summary", null, admin).getStatus()).isEqualTo(403);
    }
}
