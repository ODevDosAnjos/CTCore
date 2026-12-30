package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RF-COB-02 (CA3, CA4): painel, cancelar e renegociar isolados entre perfis, alcance e organizações, no filtro e na RLS. */
class ChargeActionsIsolationIT extends ChargeActionsBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired ChargeActions actions;

    private int[] attempt(UUID charge, AccountPrincipal who) throws Exception {
        String first = LocalDate.now().plusDays(5).toString();
        return new int[] {send(HttpMethod.GET, "/charges/" + charge, null, who).getStatus(),
                send(HttpMethod.POST, "/charges/" + charge + "/cancel", "{\"reason\":\"DUPLICATE\"}", who).getStatus(),
                send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(charge), null, first, 2, "DUE_DATE_CHANGE"), who).getStatus()};
    }

    @Test
    @DisplayName("CA3: Professor, Aluno, Responsável e anônimo não leem nem alteram; Administrador sem a academia no vínculo recebe 404; Coordenador atua na academia")
    void profiles() throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID s = student(t);
        UUID inA = open(t, s, 1000), inB = open(t, s, 1000);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(attempt(inA, account(t, role))).as(role.name()).containsExactly(403, 403, 403);
        }
        assertThat(attempt(inA, null)).containsExactly(401, 401, 401);
        var outsideReach = withoutUnit(t);
        assertThat(attempt(inB, outsideReach)).containsExactly(404, 404, 404);
        assertThat(status(inA) + status(inB)).isEqualTo("OPENOPEN");
        assertThat(count("select count(*) from charge")).isEqualTo(2);
        assertThat(audits(t, "charge.canceled") + audits(t, "charge.renegotiated")).isZero();

        var coordinator = account(t, Role.COORDINATOR);
        assertThat(send(HttpMethod.GET, "/charges/" + inB, null, coordinator).getStatus()).isEqualTo(200);
        assertThat(send(HttpMethod.POST, "/charges/" + inB + "/cancel", "{\"reason\":\"DUPLICATE\"}", coordinator).getStatus()).isEqualTo(200);
        assertThat(send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(inA), null, LocalDate.now().plusDays(5).toString(), 1, "DUE_DATE_CHANGE"), coordinator).getStatus())
                .isEqualTo(201);
        // Renegociar misturando uma cobrança fora do alcance do Administrador: 404, sem efeito nas outras.
        var adminA = account(t, Role.ADMINISTRATOR);
        UUID again = open(t, s, 500), outside = open(other, student(other), 500);
        assertThat(send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(again, outside), null, LocalDate.now().plusDays(5).toString(), 1, "DUE_DATE_CHANGE"), adminA).getStatus())
                .isEqualTo(404);
        assertThat(status(again) + status(outside)).isEqualTo("OPENOPEN");
    }

    @Test
    @DisplayName("CA4: cobrança de outra organização dá 404 no painel, no cancelar e no renegociar; a RLS esconde a linha mesmo sem filtro")
    void organizations() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID inB = open(b, student(b), 1000);
        var coordinatorA = account(a, Role.COORDINATOR);
        UUID inA = open(a, student(a), 1000);
        adminJdbc().update("insert into charge_reminder (id, organization_id, charge_id, kind, channel, status, created_at) values (?, ?, ?, 'CHARGE_CREATED', 'EMAIL', 'SENT', now())", UUID.randomUUID(), b.orgId(), inB);
        assertThat(attempt(inB, coordinatorA)).containsExactly(404, 404, 404);
        assertThat(send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(inA, inB), null, LocalDate.now().plusDays(5).toString(), 1, "DUE_DATE_CHANGE"), coordinatorA).getStatus())
                .isEqualTo(404);
        assertThat(status(inB)).isEqualTo("OPEN");
        assertThat(status(inA)).isEqualTo("OPEN");
        assertThat(count("select count(*) from charge")).isEqualTo(2);
        assertThat(audits(b, "charge.canceled") + audits(b, "charge.renegotiated") + audits(a, "charge.renegotiated")).isZero();

        try (var ignored = OrganizationContext.open(coordinatorA)) {
            long rows = transactions.execute(() -> jdbc.sql("select count(*) from charge where id = :id").param("id", inB).query(Long.class).single());
            assertThat(rows).isZero();
            long notices = transactions.execute(() -> jdbc.sql("select count(*) from charge_reminder where charge_id = :id").param("id", inB).query(Long.class).single());
            assertThat(notices).isZero();
            assertThat(transactions.execute(() -> jdbc.sql("update charge set status = 'CANCELED' where id = :id").param("id", inB).update())).isZero();
        }
        var principal = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), a.orgId(), Role.ADMINISTRATOR, Set.of(a.unitId()));
        try (var ignored = OrganizationContext.open(principal)) {
            org.junit.jupiter.api.Assertions.assertThrows(br.com.ctcore.api.error.ApiStatusException.class, () -> actions.detail(principal, inB));
        }
    }
}
