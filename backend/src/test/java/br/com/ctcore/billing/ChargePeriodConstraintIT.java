package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.organization.OrganizationBase;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-COB-05 (#1269): o banco recusa dois períodos vivos da mesma modalidade que se cruzam e exige o período em toda mensalidade. */
class ChargePeriodConstraintIT extends OrganizationBase {
    private UUID modalityRow(Tenant t) {
        return BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"), 10, 20000);
    }

    /** Mensalidade gravada direto, sem passar pela geração: {@code start} e {@code end} são o período e o vencimento é o começo dele. */
    private UUID monthly(Tenant t, UUID row, String start, String end, String status) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, reference_month, due_on, amount_cents, status, "
                + "period_start, period_end, full_months) select ?, organization_id, unit_id, student_id, 'MONTHLY', id, date_trunc('month', ?::date)::date, ?::date, 100, ?, "
                + "?::date, ?::date, 1 from enrollment_modality where id = ?", id, start, start, status, start, end, row);
        return id;
    }

    private void status(UUID charge, String status) {
        adminJdbc().update("update charge set status = ? where id = ?", status, charge);
    }

    @Test
    @DisplayName("RN-COB-05: períodos que se cruzam são recusados; vizinhos e os de outra modalidade passam")
    void crossing() {
        var t = tenant();
        UUID row = modalityRow(t), other = modalityRow(t);
        monthly(t, row, "2027-03-10", "2027-04-10", "OPEN");
        for (String[] bad : new String[][] {{"2027-03-10", "2027-04-10"}, {"2027-04-09", "2027-05-09"}, {"2027-02-11", "2027-03-11"}, {"2027-03-20", "2027-03-27"}}) {
            assertThatThrownBy(() -> monthly(t, row, bad[0], bad[1], "OPEN")).as(bad[0]).hasMessageContaining("charge_period_once");
        }
        monthly(t, row, "2027-04-10", "2027-05-10", "OPEN");
        monthly(t, row, "2027-02-10", "2027-03-10", "PAID");
        monthly(t, other, "2027-03-10", "2027-04-10", "OPEN");
    }

    @Test
    @DisplayName("RN-COB-05: cancelada e devolvida liberam o período; renegociada não; a contestada volta a aberta")
    void statuses() {
        var t = tenant();
        UUID row = modalityRow(t);
        monthly(t, row, "2027-03-10", "2027-04-10", "CANCELED");
        monthly(t, row, "2027-03-10", "2027-04-10", "REFUNDED");
        UUID live = monthly(t, row, "2027-03-10", "2027-04-10", "PAID");
        status(live, "REFUNDED");
        status(live, "OPEN"); // contestação (payment/Refunds): a mesma cobrança volta
        status(live, "RENEGOTIATED");
        assertThatThrownBy(() -> monthly(t, row, "2027-03-10", "2027-04-10", "OPEN")).hasMessageContaining("charge_period_once");
    }

    @Test
    @DisplayName("RN-COB-02: mensalidade sem período, com o vencimento fora dele ou que não cobre nada é recusada; a avulsa não tem período")
    void periodRequired() {
        var t = tenant();
        UUID row = modalityRow(t);
        UUID charge = monthly(t, row, "2027-03-10", "2027-04-10", "OPEN");
        for (String change : new String[] {"period_start = null", "period_end = null", "full_months = null", "due_on = date '2027-04-10'", "due_on = date '2027-03-09'",
                "full_months = 0"}) {
            assertThatThrownBy(() -> adminJdbc().update("update charge set " + change + " where id = ?", charge)).as(change).hasMessageContaining("charge_monthly_period");
        }
        adminJdbc().update("update charge set full_months = 0, prorated_days = 31 where id = ?", charge);
        assertThat(BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Outro", "1990-01-01"), 100, "OPEN"))
                .isNotNull();
    }
}
