package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.identity.Role;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** CA19 (banco): isolamento por organização, ausência de DELETE, checks, função do aviso e o novo tipo de notificação. */
class PaymentSchemaIT extends PaymentOnlineBase {
    private static final String[] TABLES = {"payment_attempt", "payment_attempt_charge", "payment_notice", "payment_duplicate", "payment_alert", "provider_payment"};

    private UUID attempt(Tenant t, UUID charge, String providerId) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, expires_at) values (?, ?, ?, 'PIX', 100, ?, now())", id, t.orgId(), t.unitId(), providerId);
        adminJdbc().update("insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents) values (?, ?, ?, 100)", t.orgId(), id, charge);
        adminJdbc().update("insert into payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id) values (?, ?, ?, ?, ?, 100, 'PIX', ?)",
                UUID.randomUUID(), t.orgId(), charge, id, t.unitId(), providerId);
        adminJdbc().update("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail) values (?, ?, ?, ?, 'DIVERGENCE', 'x')", UUID.randomUUID(), t.orgId(), t.unitId(), id);
        adminJdbc().update("insert into payment_notice (id, organization_id, provider_id, content, result) values (?, ?, ?, '{}'::jsonb, 'APPLIED')", UUID.randomUUID(), t.orgId(), providerId);
        adminJdbc().update("insert into provider_payment (provider_payment_id, reference, organization_id, unit_id, method, status, amount_cents) values (?, ?, ?, ?, 'PIX', 'PENDING', 100)",
                providerId, id, t.orgId(), t.unitId());
        return id;
    }

    private static int count(Statement sql, String query) throws Exception {
        var rs = sql.executeQuery(query);
        rs.next();
        return rs.getInt(1);
    }

    @Test
    @DisplayName("CA19: sem contexto o papel de execução não lê nenhuma linha; com o contexto de outra organização também não; ninguém apaga; aviso sem organização não é aceito")
    void isolationAndNoDelete() throws Exception {
        var a = connected();
        var b = connected();
        attempt(a, charge(a, "Maria Souza", 100, "OPEN"), "prov-a-" + UUID.randomUUID());
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            for (String table : TABLES) assertThat(count(sql, "select count(*) from " + table)).as(table + " sem contexto").isZero();
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + b.orgId() + "', true)");
            for (String table : TABLES) assertThat(count(sql, "select count(*) from " + table)).as(table + " outra organização").isZero();
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            assertThat(count(sql, "select count(*) from payment_attempt")).isEqualTo(1);
            for (String table : TABLES) {
                var savepoint = app.setSavepoint();
                assertThatThrownBy(() -> sql.executeUpdate("delete from " + table)).as(table).hasMessageContaining("permission denied");
                app.rollback(savepoint);
            }
            // Issue 1005, CA20: a primeira fatura do cadastro não tem organização e nenhuma organização a enxerga.
            adminJdbc().update("insert into provider_payment (provider_payment_id, reference, method, status, amount_cents) values (?, ?, 'PIX', 'PENDING', 100)",
                    "prov-signup-" + UUID.randomUUID(), UUID.randomUUID());
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            assertThat(count(sql, "select count(*) from provider_payment where organization_id is null")).isZero();
            app.rollback();
            app.setAutoCommit(true);
            assertThatThrownBy(() -> sql.executeUpdate("insert into payment_notice (id, provider_id, content) values (gen_random_uuid(), 'x', '{}'::jsonb)"))
                    .hasMessageContaining("row-level security");
        }
    }

    @Test
    @DisplayName("função do aviso devolve só a organização dona; checks do banco; alerta em aberto não repete; PAYMENT_REFUSED é aceito")
    void checksAndOwner() {
        var t = connected();
        UUID charge = charge(t, "Maria Souza", 100, "OPEN");
        String provider = "prov-" + UUID.randomUUID();
        UUID attempt = attempt(t, charge, provider);
        String owner = "select kind || ':' || organization_id from payment_reference_owner(?)";
        assertThat(adminJdbc().queryForObject(owner, String.class, attempt)).isEqualTo("CHARGE:" + t.orgId());
        assertThat(adminJdbc().queryForList(owner, String.class, UUID.randomUUID())).isEmpty();
        String insert = "insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id) values (?, ?, ?, ?, ?, ?)";
        assertThatThrownBy(() -> adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), "CASH", 100, "p1")).hasMessageContaining("payment_attempt_method_check");
        assertThatThrownBy(() -> adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), "CREDIT_CARD", 0, "p2")).hasMessageContaining("payment_attempt_amount_cents_check");
        assertThatThrownBy(() -> adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), "CREDIT_CARD", 100, provider)).hasMessageContaining("provider_id");
        // Issue 1173 (V136): o devolvido de um caso começa em zero e nunca passa do valor dele.
        assertThat(adminJdbc().queryForObject("select refunded_cents from payment_duplicate where attempt_id = ?", Long.class, attempt)).isZero();
        for (long cents : new long[] {-1, 101}) {
            assertThatThrownBy(() -> adminJdbc().update("update payment_duplicate set refunded_cents = ? where attempt_id = ?", cents, attempt))
                    .hasMessageContaining("payment_duplicate_refunded_check");
        }
        String alert = "insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail) values (?, ?, ?, ?, 'DIVERGENCE', 'y')";
        assertThatThrownBy(() -> adminJdbc().update(alert, UUID.randomUUID(), t.orgId(), t.unitId(), attempt)).hasMessageContaining("payment_alert_open_once");
        adminJdbc().update("update payment_alert set resolved_at = now() where attempt_id = ?", attempt);
        assertThat(adminJdbc().update(alert, UUID.randomUUID(), t.orgId(), t.unitId(), attempt)).isEqualTo(1);
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "payon-", t.unitId());
        assertThat(adminJdbc().update("insert into notification (id, organization_id, link_id, unit_id, type) values (?, ?, ?, ?, 'PAYMENT_REFUSED')",
                UUID.randomUUID(), t.orgId(), admin.activeLinkId(), t.unitId())).isEqualTo(1);
        // Issue 104 (V85): contestação perdida, alerta de contestação e notificação nova.
        adminJdbc().update("update payment_attempt set status = 'CHARGED_BACK' where id = ?", attempt);
        assertThat(adminJdbc().update("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail) values (?, ?, ?, ?, 'DISPUTE', 'z')",
                UUID.randomUUID(), t.orgId(), t.unitId(), attempt)).isEqualTo(1);
        assertThat(adminJdbc().update("insert into notification (id, organization_id, link_id, unit_id, type) values (?, ?, ?, ?, 'PAYMENT_DISPUTED')",
                UUID.randomUUID(), t.orgId(), admin.activeLinkId(), t.unitId())).isEqualTo(1);
    }

    /** Pagamento confirmado com o recibo nº 1 (sem sufixo), direto no banco. Devolve {pagamento, recibo}. */
    private UUID[] paid(Tenant t, UUID charge) {
        UUID payment = UUID.randomUUID();
        UUID receipt = UUID.randomUUID();
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                + "select ?, organization_id, id, student_id, unit_id, amount_cents, 'CASH', 'MANAGEMENT', now() from charge where id = ?", payment, charge);
        adminJdbc().update("insert into receipt (id, organization_id, payment_id, unit_id, number, code) values (?, ?, ?, ?, 1, 'AAAAAAAAAAAAAAAA')", receipt, t.orgId(), payment, t.unitId());
        return new UUID[] {payment, receipt};
    }

    private void refund(Tenant t, UUID charge, UUID[] paid, UUID canceled, UUID created) {
        adminJdbc().update("insert into payment_refund (id, organization_id, payment_id, charge_id, unit_id, amount_cents, kind, origin, reason_code, refunded_at, "
                + "canceled_receipt_id, new_receipt_id) values (?, ?, ?, ?, ?, 10, ?, 'MANAGEMENT', 'STUDENT_REQUEST', now(), ?, ?)",
                UUID.randomUUID(), t.orgId(), paid[0], charge, t.unitId(), created == null ? "TOTAL" : "PARTIAL", canceled, created);
    }

    @Test
    @DisplayName("issue 104 (V85): estorno isolado por organização, sem UPDATE nem DELETE; pagamento só muda a situação; recibo cancelado uma vez; sufixo único por número; visão do recibo vigente")
    void refundSchema() throws Exception {
        var a = connected();
        var b = connected();
        UUID charge = charge(a, "Maria Souza", 15000, "PAID");
        UUID[] paid = paid(a, charge);
        UUID suffixed = UUID.randomUUID();
        adminJdbc().update("insert into receipt (id, organization_id, payment_id, unit_id, number, code, suffix, amount_cents, note) values (?, ?, ?, ?, 1, 'BBBBBBBBBBBBBBBB', 'A', 10000, 'n')",
                suffixed, a.orgId(), paid[0], a.unitId());
        refund(a, charge, paid, paid[1], suffixed);
        String sameSuffix = "insert into receipt (id, organization_id, payment_id, unit_id, number, code, suffix) values (?, ?, ?, ?, 1, ?, ?)";
        assertThatThrownBy(() -> adminJdbc().update(sameSuffix, UUID.randomUUID(), a.orgId(), paid[0], a.unitId(), "CCCCCCCCCCCCCCCC", "A")).hasMessageContaining("receipt_unit_number_suffix");
        assertThatThrownBy(() -> adminJdbc().update(sameSuffix, UUID.randomUUID(), a.orgId(), paid[0], a.unitId(), "DDDDDDDDDDDDDDDD", "AB")).hasMessageContaining("receipt_suffix_check");
        assertThatThrownBy(() -> refund(a, charge, paid, paid[1], null)).hasMessageContaining("payment_refund_canceled_receipt_id_key");
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            assertThat(count(sql, "select count(*) from payment_refund")).as("sem contexto").isZero();
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + b.orgId() + "', true)");
            assertThat(count(sql, "select count(*) from payment_refund")).as("outra organização").isZero();
            assertThat(count(sql, "select count(*) from payment_latest_receipt")).as("visão em outra organização").isZero();
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            assertThat(count(sql, "select count(*) from payment_refund")).isEqualTo(1);
            var rs = sql.executeQuery("select suffix, canceled from payment_latest_receipt where payment_id = '" + paid[0] + "'");
            assertThat(rs.next()).isTrue();
            assertThat(rs.getString(1)).isEqualTo("A");
            assertThat(rs.getBoolean(2)).isFalse();
            for (String forbidden : new String[] {"delete from payment_refund", "update payment_refund set amount_cents = 1", "update payment set amount_cents = 1",
                    "update receipt set note = 'x'", "delete from receipt"}) {
                var savepoint = app.setSavepoint();
                assertThatThrownBy(() -> sql.executeUpdate(forbidden)).as(forbidden).hasMessageContaining("permission denied");
                app.rollback(savepoint);
            }
            assertThat(sql.executeUpdate("update payment set status = 'REFUNDED' where id = '" + paid[0] + "'")).isEqualTo(1);
            app.rollback();
        }
    }
}
