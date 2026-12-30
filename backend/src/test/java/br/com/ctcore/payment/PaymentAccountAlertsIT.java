package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issues 1006 e 1268 (RN-PAG-17): a queda da conta em uso avisa a academia. */
class PaymentAccountAlertsIT extends PaymentAccountBase {
    @Autowired PaymentAccounts accounts;

    private int notes(Member m) {
        return count("select count(*) from notification where link_id = ? and type = 'MP_DISCONNECTED'", m.link);
    }

    @Test
    @DisplayName("CA12, CA13: a conta em uso cai e a academia entra em contingência, com aviso ao Coordenador e ao Administrador; a trocada cai sem aviso")
    void expires() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID replaced = connectedAccount(coordinator);
        UUID current = connectedAccount(coordinator);
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        var teacher = new Member(t, Role.TEACHER, "Professor", t.unitId());

        assertThat(accounts.expire(t.orgId(), replaced)).isTrue();
        assertThat(stateOf(t.unitId())).isEqualTo("CONNECTED");
        assertThat(count("select count(*) from notification")).isZero();

        assertThat(accounts.expire(t.orgId(), current)).isTrue();

        assertThat(stateOf(t.unitId())).isEqualTo("TOKEN_EXPIRED");
        assertThat(notes(coordinator)).isEqualTo(1);
        assertThat(notes(admin)).isEqualTo(1);
        assertThat(notes(teacher)).isZero();
        var mail = adminJdbc().queryForMap("select subject, body from email_message where template = 'NOTIFICATION_URGENT' and to_email = ?", admin.email);
        assertThat(mail.toString()).contains("Unit").doesNotContain("{0}");
        assertThat(audits(t, "payment_account.expired")).isEqualTo(2);
        assertThat(adminJdbc().queryForList("select actor_type from audit_log where organization_id = ? and action = 'payment_account.expired'", String.class, t.orgId()))
                .containsOnly("SYSTEM");
        assertThat(auditText(t)).contains("Mercado Pago 2", "TOKEN_EXPIRED");
        assertThat(accounts.expire(t.orgId(), current)).isFalse();
        assertThat(audits(t, "payment_account.expired")).isEqualTo(2);
        var foreign = tenant();
        br.com.ctcore.db.AccountFixtures.connect(foreign.unitId(), "acct-foreign");
        assertThat(accounts.expire(t.orgId(), accountOfUnit(foreign.unitId()))).as("conta de outra organização").isFalse();
        assertThat(stateOf(foreign.unitId())).isEqualTo("CONNECTED");
    }

    @Test
    @DisplayName("CA5: sem contexto de organização, ou com o de outra, o papel de execução não lê as contas")
    void isolation() throws Exception {
        var a = connected();
        var b = tenant();
        try (java.sql.Connection app = java.sql.DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); java.sql.Statement sql = app.createStatement()) {
            var rs = sql.executeQuery("select count(*) from payment_account");
            rs.next();
            assertThat(rs.getInt(1)).isZero();
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + b.orgId() + "', true)");
            rs = sql.executeQuery("select count(*) from unit_payment_account where unit_id = '" + a.unitId() + "'");
            rs.next();
            assertThat(rs.getInt(1)).isZero();
            app.rollback();
        }
    }

    @Test
    @DisplayName("CA13: falha ao gravar o aviso não desfaz a desconexão")
    void alertFailureKeepsDisconnection() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator);
        adminJdbc().execute("alter table notification add constraint notification_broken check (false) not valid");
        try {
            assertThat(send(disconnect(account, coordinator.reauth), coordinator.principal()).getStatus()).isEqualTo(204);
        } finally {
            adminJdbc().execute("alter table notification drop constraint notification_broken");
        }
        assertThat(stateOf(t.unitId())).isEqualTo("DISCONNECTED");
        assertThat(count("select count(*) from notification")).isZero();
    }
}
