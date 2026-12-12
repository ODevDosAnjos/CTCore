package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RF-PAG-01 (CA6, CA12, CA16): expiração pelo servidor, alerta urgente por unidade e isolamento das colunas novas. */
class PaymentConnectionsIT extends PaymentConnectionBase {
    @Autowired PaymentConnections connections;

    private int notes(Member m) {
        return count("select count(*) from notification where link_id = ? and type = 'MP_DISCONNECTED'", m.link);
    }

    private int mails() {
        return adminJdbc().queryForObject("select count(*) from email_message where template = 'NOTIFICATION_URGENT'", Integer.class);
    }

    @Test
    @DisplayName("CA6: expirar apaga a referência, grava a data e a auditoria do sistema uma só vez; unidade não conectada não muda")
    void expires() {
        var t = connected();
        assertThat(connections.expire(t.orgId(), t.unitId())).isTrue();
        assertThat(stored(t.unitId())).containsEntry("ref", null).containsEntry("reason", "TOKEN_EXPIRED");
        assertThat(stored(t.unitId()).get("at")).isNotNull();
        var audit = adminJdbc().queryForMap("select actor_type, before_data::text as b, after_data::text as a from audit_log where organization_id = ? and action = 'unit.payment_expired'", t.orgId());
        assertThat(audit).containsEntry("actor_type", "SYSTEM");
        assertThat(audit.toString()).doesNotContain("acct-test");
        assertThat(connections.expire(t.orgId(), t.unitId())).isFalse();
        assertThat(audits(t, "unit.payment_expired")).isEqualTo(1);
        var never = tenant();
        assertThat(connections.expire(never.orgId(), never.unitId())).isFalse();
        assertThat(stored(never.unitId())).containsEntry("reason", null);
        assertThat(audits(never, "unit.payment_expired")).isZero();
    }

    @Test
    @DisplayName("CA12: desconectar e expirar avisam o Administrador da unidade e os Coordenadores com e-mail urgente; outro Administrador e Professor não; cada evento gera aviso novo")
    void alerts() throws Exception {
        var t = connected();
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID second = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Segunda', ?)", second, t.orgId(), "segunda-" + second);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), second);
        var otherAdmin = new Member(t, Role.ADMINISTRATOR, "Outro Admin", second);
        var teacher = new Member(t, Role.TEACHER, "Professor", t.unitId());
        assertThat(send(disconnect(t.unitId(), admin.reauth), admin.principal()).getStatus()).isEqualTo(204);
        assertThat(notes(admin)).isEqualTo(1);
        assertThat(notes(coordinator)).isEqualTo(1);
        assertThat(notes(otherAdmin) + notes(teacher)).isZero();
        assertThat(mails()).isEqualTo(2);
        var mail = adminJdbc().queryForMap("select subject, body from email_message where template = 'NOTIFICATION_URGENT' and to_email = ?", admin.email);
        assertThat(mail.toString()).contains("Unit").doesNotContain("{0}");
        var params = adminJdbc().queryForObject("select params::text from notification where link_id = ?", String.class, admin.link);
        assertThat(params).contains(t.unitId().toString()).contains("\"unitName\"");
        assertThat(adminJdbc().queryForObject("select unit_id from notification where link_id = ?", UUID.class, admin.link)).isEqualTo(t.unitId());
        // conectar de novo e expirar: novos alertas, não engolidos como repetidos
        assertThat(send(connect(t.unitId()), admin.principal()).getStatus()).isEqualTo(200);
        assertThat(notes(admin)).as("conectar não avisa").isEqualTo(1);
        assertThat(connections.expire(t.orgId(), t.unitId())).isTrue();
        assertThat(notes(admin)).isEqualTo(2);
        assertThat(notes(coordinator)).isEqualTo(2);
        assertThat(mails()).isEqualTo(4);
        // unidade nunca conectada não gera alerta
        assertThat(connections.expire(t.orgId(), second)).isFalse();
        assertThat(notes(otherAdmin)).isZero();
    }

    @Test
    @DisplayName("CA12: falha ao gravar o aviso não desfaz a desconexão")
    void alertFailureKeepsDisconnection() throws Exception {
        var t = connected();
        var admin = new Member(t, Role.ADMINISTRATOR, "Ana Admin", t.unitId());
        adminJdbc().execute("alter table notification add constraint notification_broken check (false) not valid");
        try {
            assertThat(send(disconnect(t.unitId(), admin.reauth), admin.principal()).getStatus()).isEqualTo(204);
        } finally {
            adminJdbc().execute("alter table notification drop constraint notification_broken");
        }
        assertThat(stored(t.unitId())).containsEntry("reason", "DISCONNECTED");
        assertThat(count("select count(*) from notification")).isZero();
    }

    @Test
    @DisplayName("CA16: sem contexto de organização, ou com o de outra, o papel de execução não lê a situação da unidade nem as chaves novas")
    void isolation() throws Exception {
        var a = connected();
        var b = tenant();
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            String query = "select count(*) from unit_settings where online_pix_enabled and pix_key_fallback_enabled";
            var rs = sql.executeQuery(query);
            rs.next();
            assertThat(rs.getInt(1)).isZero();
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + b.orgId() + "', true)");
            rs = sql.executeQuery("select count(*) from unit_settings where unit_id = '" + a.unitId() + "'");
            rs.next();
            assertThat(rs.getInt(1)).isZero();
            app.rollback();
        }
    }
}
