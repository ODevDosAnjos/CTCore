package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.organization.OrganizationBase;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Arrays;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** CA1, CA8 (tabelas): permissões do papel de execução e checks da cobrança, do pagamento e do recibo. */
class BillingSchemaIT extends OrganizationBase {
    @Test
    @DisplayName("CA1: o papel de execução não apaga cobrança, pagamento nem recibo, não altera pagamento e recibo, mas altera a situação da cobrança")
    void permissions() throws Exception {
        var t = tenant();
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Maria Souza");
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 15000, "OPEN");
        UUID payment = UUID.randomUUID();
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) values (?, ?, ?, ?, ?, 15000, 'CASH', 'MANAGEMENT', now())",
                payment, t.orgId(), charge, student, t.unitId());
        adminJdbc().update("insert into receipt (id, organization_id, payment_id, unit_id, number, code) values (?, ?, ?, ?, 1, 'ABCDEFGHJKLMNPQR')", UUID.randomUUID(), t.orgId(), payment, t.unitId());
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + t.orgId() + "', true)");
            for (String denied : new String[] {"delete from charge", "delete from payment", "delete from receipt", "delete from receipt_counter",
                    "update payment set amount_cents = 1", "update receipt set number = 9"}) {
                var savepoint = app.setSavepoint();
                assertThatThrownBy(() -> sql.executeUpdate(denied)).as(denied).hasMessageContaining("permission denied");
                app.rollback(savepoint);
            }
            assertThat(sql.executeUpdate("update charge set status = 'CANCELED' where id = '" + charge + "'")).isEqualTo(1);
            app.rollback();
        }
    }

    @Test
    @DisplayName("CA1: tipo e situação fora da lista, meio inválido, valor negativo e segundo pagamento da mesma cobrança são recusados pelo banco")
    void checks() {
        var t = tenant();
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Maria Souza");
        // A mensalidade exige o período que cobre (#1269); os outros tipos não o têm.
        String insert = "insert into charge (id, organization_id, unit_id, student_id, type, due_on, amount_cents, status, period_start, period_end, full_months) "
                + "select ?, ?, ?, ?, v.type, v.due, ?, ?, case when v.type = 'MONTHLY' then v.due end, case when v.type = 'MONTHLY' then v.due + 1 end, "
                + "case when v.type = 'MONTHLY' then 1 end from (values (cast(? as text), date '" + BillingFixtures.FAR_DUE + "')) v(type, due)";
        assertThatThrownBy(() -> adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), student, 1, "OPEN", "OTHER")).hasMessageContaining("charge_type_check");
        assertThatThrownBy(() -> adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), student, 1, "OVERDUE", "ONE_OFF")).hasMessageContaining("charge_status_check");
        assertThatThrownBy(() -> adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), student, -1, "OPEN", "ONE_OFF")).hasMessageContaining("charge_amount_cents_check");
        for (String type : new String[] {"MONTHLY", "ENROLLMENT_FEE", "ONE_OFF", "INSTALLMENT", "READJUSTMENT_DIFF"}) {
            for (String status : new String[] {"OPEN", "IN_REVIEW", "PAID", "CANCELED", "RENEGOTIATED", "REFUNDED"}) {
                assertThat(adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), student, 1, status, type)).isEqualTo(1);
            }
        }
        UUID charge = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 100, "OPEN");
        String pay = "insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) values (?, ?, ?, ?, ?, 100, ?, 'MANAGEMENT', now())";
        assertThatThrownBy(() -> adminJdbc().update(pay, UUID.randomUUID(), t.orgId(), charge, student, t.unitId(), "BITCOIN")).hasMessageContaining("payment_method_check");
        adminJdbc().update(pay, UUID.randomUUID(), t.orgId(), charge, student, t.unitId(), "CASH");
        assertThatThrownBy(() -> adminJdbc().update(pay, UUID.randomUUID(), t.orgId(), charge, student, t.unitId(), "PIX_KEY")).hasMessageContaining("payment_one_confirmed");
    }

    @Test
    @DisplayName("#1174 CA4: o banco recusa benefício sem tipo e valor, tipo ou valor sem benefício e valor fora da faixa do tipo")
    void benefitTerms() {
        var t = tenant();
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Maria Souza");
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 10, 20000);
        UUID benefit = BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student, row, "PERCENT", 10, null, "ACTIVE");
        String insert = "insert into charge (id, organization_id, unit_id, student_id, type, due_on, amount_cents, benefit_id, benefit_type, benefit_value, "
                + "period_start, period_end, full_months) values (?, ?, ?, ?, 'MONTHLY', date '" + BillingFixtures.FAR_DUE + "', 1, ?, ?, ?, "
                + "date '" + BillingFixtures.FAR_DUE + "', date '" + BillingFixtures.FAR_DUE + "' + 1, 1)";
        Object[][] refused = {{benefit, null, null}, {benefit, "PERCENT", null}, {benefit, null, 10}, {null, "PERCENT", 10}, {null, "PERCENT", null}, {null, null, 10},
                {benefit, "PERCENT", 0}, {benefit, "PERCENT", 101}, {benefit, "AMOUNT", -1}, {benefit, "OTHER", 10}};
        for (Object[] r : refused) {
            assertThatThrownBy(() -> adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), student, r[0], r[1], r[2])).as(Arrays.toString(r))
                    .hasMessageContaining("charge_benefit_terms_check");
        }
        for (Object[] r : new Object[][] {{null, null, null}, {benefit, "PERCENT", 100}, {benefit, "AMOUNT", 5000}}) {
            assertThat(adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), t.unitId(), student, r[0], r[1], r[2])).as(Arrays.toString(r)).isEqualTo(1);
        }
    }
}
