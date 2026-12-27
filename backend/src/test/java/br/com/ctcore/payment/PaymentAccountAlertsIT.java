package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1006 (RN-PAG-17): a queda de uma conta atinge todas as unidades que a usam, com alerta por unidade. */
class PaymentAccountAlertsIT extends PaymentAccountBase {
    @Autowired PaymentAccounts accounts;

    private int notes(Member m) {
        return count("select count(*) from notification where link_id = ? and type = 'MP_DISCONNECTED'", m.link);
    }

    @Test
    @DisplayName("CA12, CA13: a conta de duas unidades cai e as duas entram em contingência; o Coordenador recebe um aviso por unidade e cada Administrador o da sua")
    void expires() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID shared = connectedAccount(coordinator, "Matriz");
        UUID second = unit(t, "Segunda");
        UUID third = unit(t, "Terceira");
        UUID own = connectedAccount(coordinator, "Filial");
        send(assign(third, "ACCOUNT", own), coordinator.principal());
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        var otherAdmin = new Member(t, Role.ADMINISTRATOR, "Outro Admin", third);
        var teacher = new Member(t, Role.TEACHER, "Professor", t.unitId());

        assertThat(accounts.expire(t.orgId(), shared)).isTrue();

        assertThat(stateOf(t.unitId())).isEqualTo("TOKEN_EXPIRED");
        assertThat(stateOf(second)).isEqualTo("TOKEN_EXPIRED");
        assertThat(stateOf(third)).isEqualTo("CONNECTED");
        assertThat(notes(coordinator)).isEqualTo(2);
        assertThat(notes(admin)).isEqualTo(1);
        assertThat(notes(otherAdmin) + notes(teacher)).isZero();
        var mail = adminJdbc().queryForMap("select subject, body from email_message where template = 'NOTIFICATION_URGENT' and to_email = ?", admin.email);
        assertThat(mail.toString()).contains("Unit").doesNotContain("{0}");
        var audit = adminJdbc().queryForMap("select actor_type, after_data::text as a from audit_log where organization_id = ? and action = 'payment_account.expired'", t.orgId());
        assertThat(audit).containsEntry("actor_type", "SYSTEM");
        assertThat(audit.toString()).contains("Matriz", "TOKEN_EXPIRED");
        assertThat(accounts.expire(t.orgId(), shared)).isFalse();
        assertThat(audits(t, "payment_account.expired")).isEqualTo(1);
        assertThat(accounts.expire(tenant().orgId(), own)).as("conta de outra organização").isFalse();
        assertThat(reference(own)).isNotNull();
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
        UUID account = connectedAccount(coordinator, "Matriz");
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
