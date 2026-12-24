package br.com.ctcore.payment;

import static br.com.ctcore.TestText.withoutRandom;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RF-PAG-02, RN-COB-21 (CA7, CA9): perfis, isolamento entre organizações e entre famílias e o portão do termo nas três rotas do pagamento pelo portal. */
class PortalPaymentRouteIT extends PortalPaymentBase {

    private void status(AccountPrincipal who, UUID charge, int expected) throws Exception {
        assertThat(options(who, ids(charge)).getStatus()).as("options").isEqualTo(expected);
        assertThat(pay(who, UUID.randomUUID(), "PIX", charge).getStatus()).as("start").isEqualTo(expected);
    }

    @Test
    @DisplayName("CA7: não financeiro e perfis da gestão 403; outra família, outra organização e inexistente 404; sem sessão 401; nada é gravado")
    void profilesAndIsolation() throws Exception {
        Fx f = family("resp@portal.example");
        UUID notFinancial = account("naofinanceiro@portal.example");
        guardian(f.t(), notFinancial, "11144477735", false, f.kidA());
        accepted(f.t(), f.kidA(), notFinancial);
        status(portal(f.t(), notFinancial, Role.GUARDIAN), f.a(), 403);
        for (Role role : new Role[] {Role.TEACHER, Role.ADMINISTRATOR, Role.COORDINATOR}) {
            AccountPrincipal staff = manager(f.t(), role, f.t().unitId());
            status(staff, f.a(), 403);
            assertThat(link(staff, f.a()).getStatus()).as(role.name()).isEqualTo(403);
        }

        UUID stranger = account("outrafamilia@portal.example");
        UUID own = enrolledAdult(f.t(), "Outro Aluno", stranger);
        accepted(f.t(), own, stranger);
        AccountPrincipal otherFamily = portal(f.t(), stranger, Role.STUDENT);
        status(otherFamily, f.a(), 404);
        assertThat(link(otherFamily, f.a()).getStatus()).isEqualTo(404);

        Fx other = family("resp2@portal.example");
        status(f.who(), other.a(), 404);
        assertThat(link(f.who(), other.a()).getStatus()).isEqualTo(404);
        status(f.who(), UUID.randomUUID(), 404);
        assertThat(link(f.who(), UUID.randomUUID()).getStatus()).isEqualTo(404);

        status(null, f.a(), 401);
        assertThat(link(null, f.a()).getStatus()).isEqualTo(401);
        assertThat(attempts()).isZero();
    }

    @Test
    @DisplayName("issue 99 CA5, issue 102 CA7: situação da tentativa aprovada: não financeiro e gestão 403; outra família, outra organização e inexistente 404 iguais; sem sessão 401; nada exposto, nem recibos")
    void attemptStatusProfilesAndIsolation() throws Exception {
        Fx f = family("resp@portal.example");
        UUID attempt = UUID.randomUUID();
        assertThat(pay(f.who(), attempt, "PIX", f.a(), f.b()).getStatus()).isEqualTo(201);
        // Issue 102 (CA7): aprovada, a resposta de quem paga traz os recibos; nenhuma recusa os expõe.
        sim().approve(providerId(attempt));
        assertThat(notice(providerId(attempt))).isEqualTo(200);
        var payer = status(f.who(), attempt);
        assertThat(payer.getStatus()).isEqualTo(200);
        assertThat(json(payer).get("receipts")).hasSize(2);

        UUID notFinancial = account("naofinanceiro@portal.example");
        guardian(f.t(), notFinancial, "11144477735", false, f.kidA(), f.kidB());
        accepted(f.t(), f.kidA(), notFinancial);
        accepted(f.t(), f.kidB(), notFinancial);
        var denied = status(portal(f.t(), notFinancial, Role.GUARDIAN), attempt);
        assertThat(denied.getStatus()).isEqualTo(403);
        assertThat(withoutRandom(denied.getContentAsString())).doesNotContain("SIMULADOR").doesNotContain("18000").doesNotContain("receipts");
        for (Role role : new Role[] {Role.TEACHER, Role.ADMINISTRATOR, Role.COORDINATOR}) {
            assertThat(status(manager(f.t(), role, f.t().unitId()), attempt).getStatus()).as(role.name()).isEqualTo(403);
        }

        UUID stranger = account("outrafamilia@portal.example");
        UUID own = enrolledAdult(f.t(), "Outro Aluno", stranger);
        accepted(f.t(), own, stranger);
        var otherFamily = status(portal(f.t(), stranger, Role.STUDENT), attempt);
        Fx other = family("resp2@portal.example");
        var otherOrg = status(other.who(), attempt);
        var missing = status(f.who(), UUID.randomUUID());
        for (var r : new org.springframework.mock.web.MockHttpServletResponse[] {otherFamily, otherOrg, missing}) {
            assertThat(r.getStatus()).isEqualTo(404);
            assertThat(json(r).get("code")).isEqualTo(json(missing).get("code"));
            assertThat(withoutRandom(r.getContentAsString())).doesNotContain("SIMULADOR").doesNotContain("18000").doesNotContain("receipts");
        }
        assertThat(status(null, attempt).getStatus()).isEqualTo(401);
        assertThat(attempts()).isEqualTo(1);
    }

    @Test
    @DisplayName("CA7: com o termo pendente, as quatro rotas recusam com TERM_PENDING e nenhuma tentativa nova é gravada")
    void termPending() throws Exception {
        Tenant t = tenant();
        adminJdbc().update("update unit_settings set payment_account_reference = 'acct-test' where unit_id = ?", t.unitId());
        UUID acc = account("adulto@portal.example");
        UUID student = enrolledAdult(t, "Aluno Adulto", acc);
        accepted(t, student, acc);
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 9000, "OPEN");
        AccountPrincipal who = portal(t, acc, Role.STUDENT);
        assertThat(options(who, ids(charge)).getStatus()).isEqualTo(200);
        UUID attempt = UUID.randomUUID();
        assertThat(pay(who, attempt, "PIX", charge).getStatus()).isEqualTo(201);
        publish(t, "ENROLLMENT", 2, true);
        for (var r : new org.springframework.mock.web.MockHttpServletResponse[] {options(who, ids(charge)), pay(who, UUID.randomUUID(), "PIX", charge), link(who, charge), status(who, attempt)}) {
            assertThat(r.getStatus()).isEqualTo(403);
            assertThat(json(r).get("code").asText()).isEqualTo("TERM_PENDING");
        }
        assertThat(attempts()).isEqualTo(1);
    }
}
