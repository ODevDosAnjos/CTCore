package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-PAG-08 (issue 104, CA9): estorno isolado entre perfis, unidades e organizações; a RLS esconde o estorno de outra organização. */
class ChargeRefundIsolationIT extends ChargeActionsBase {
    private static final LocalDate DUE = LocalDate.of(2026, 12, 13);

    private UUID secondUnit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, 'Outra', ?, true)", id, t.orgId(), "u" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), id);
        return id;
    }

    private UUID paid(Tenant t, UUID unit, AccountPrincipal coordinator) throws Exception {
        UUID id = charge(t, unit, student(t), DUE, 1000, "OPEN");
        ok(send(HttpMethod.POST, "/charges/" + id + "/payments", "{\"method\":\"CASH\"}", coordinator), 201);
        return id;
    }

    private int refund(UUID charge, AccountPrincipal who) throws Exception {
        return send(HttpMethod.POST, "/charges/" + charge + "/refund", ChargeRefundIT.body(UUID.randomUUID(), "PARTIAL", 100, "STUDENT_REQUEST"), who).getStatus();
    }

    @Test
    @DisplayName("CA9: Professor, Aluno e Responsável 403; anônimo 401; Administrador de outra unidade 404; Coordenador estorna nas duas unidades")
    void profiles() throws Exception {
        Tenant t = tenant();
        UUID b = secondUnit(t);
        var coordinator = account(t, Role.COORDINATOR);
        UUID inA = paid(t, t.unitId(), coordinator), inB = paid(t, b, coordinator);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) assertThat(refund(inA, account(t, role))).as(role.name()).isEqualTo(403);
        assertThat(refund(inA, null)).isEqualTo(401);
        var adminA = account(t, Role.ADMINISTRATOR);
        assertThat(refund(inB, adminA)).isEqualTo(404);
        assertThat(count("select count(*) from payment_refund")).isZero();
        assertThat(audits(t, "payment.refunded")).isZero();
        assertThat(refund(inA, adminA)).isEqualTo(200);
        assertThat(refund(inB, coordinator)).isEqualTo(200);
        assertThat(count("select count(*) from payment_refund")).isEqualTo(2);
    }

    @Test
    @DisplayName("CA9: cobrança de outra organização dá 404 e nada muda; a mesma chave usada lá não é vista daqui")
    void organizations() throws Exception {
        Tenant a = tenant(), b = tenant();
        var coordinatorB = account(b, Role.COORDINATOR);
        UUID inB = paid(b, b.unitId(), coordinatorB);
        var coordinatorA = account(a, Role.COORDINATOR);
        assertThat(refund(inB, coordinatorA)).isEqualTo(404);
        assertThat(send(HttpMethod.GET, "/charges/" + inB, null, coordinatorA).getStatus()).isEqualTo(404);
        assertThat(count("select count(*) from payment_refund")).isZero();
        assertThat(status(inB)).isEqualTo("PAID");
        UUID key = UUID.randomUUID();
        String body = ChargeRefundIT.body(key, "PARTIAL", 100, "STUDENT_REQUEST");
        assertThat(send(HttpMethod.POST, "/charges/" + inB + "/refund", body, coordinatorB).getStatus()).isEqualTo(200);
        UUID inA = paid(a, a.unitId(), coordinatorA);
        assertThat(send(HttpMethod.POST, "/charges/" + inA + "/refund", body, coordinatorA).getStatus()).isEqualTo(409);
        assertThat(count("select count(*) from payment_refund where organization_id = ?", a.orgId())).isZero();
    }
}
