package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.ReturnCharges;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** RN-PLA-10 e RN-COB-03 (#1276): de onde sai o valor da volta, e o que não nasce. */
@Import(PortalClock.class)
class ReturnChargesIT extends ReturnBase {
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    @Autowired ReturnCharges returns;

    private <T> T as(Tenant t, Supplier<T> work) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            return transactions.execute(work::get);
        }
    }

    private ReturnCharges.Quote quote(Debtor d) {
        return as(d.t(), () -> returns.quote(d.t().orgId(), List.of(d.row()), null)).get(0);
    }

    private void create(Debtor d, ReturnCharges.Quote quote) {
        as(d.t(), () -> returns.create(d.t().orgId(), List.of(quote), null, SYSTEM, null));
    }

    @Test
    @DisplayName("Benefício válido no dia abate; vencido não; de 100% não cria cobrança e as datas andam")
    void benefits() {
        Debtor valid = debtor(connected(), "beneficio@conta.example"), expired = debtor(connected(), "vencido@conta.example"),
                full = debtor(connected(), "bolsa@conta.example");
        BillingFixtures.benefit(adminJdbc(), valid.t().orgId(), valid.t().unitId(), valid.student(), valid.row(), "PERCENT", 10, null, "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), expired.t().orgId(), expired.t().unitId(), expired.student(), expired.row(), "PERCENT", 10, "2026-12-15", "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), full.t().orgId(), full.t().unitId(), full.student(), full.row(), "PERCENT", 100, null, "ACTIVE");

        assertThat(quote(valid).line().amountCents()).isEqualTo(14400L * 27 / 30);
        assertThat(quote(expired).line().amountCents()).isEqualTo(DAYS_CENTS);
        ReturnCharges.Quote free = quote(full);
        assertThat(free.line().outcome()).isEqualTo(ReturnCharges.Outcome.FREE);
        create(full, free);
        assertThat(born(full.student())).isEmpty();
        assertThat(nextDue(full.row())).isEqualTo(NEXT.toString());
    }

    @Test
    @DisplayName("A troca de plano agendada entra na conta e passa a valer")
    void scheduledPlan() {
        Debtor d = debtor(connected(), "troca@conta.example");
        UUID plan = BillingFixtures.otherPlan(adminJdbc(), d.t().orgId(), d.t().unitId(), d.row(), 30000);
        adminJdbc().update("update enrollment_modality set next_plan_id = ? where id = ?", plan, d.row());

        ReturnCharges.Quote quote = quote(d);
        assertThat(quote.line().amountCents()).isEqualTo(27000);
        create(d, quote);

        assertThat(adminJdbc().queryForMap("select plan_id, next_plan_id from enrollment_modality where id = ?", d.row()))
                .containsEntry("plan_id", plan).containsEntry("next_plan_id", null);
    }

    @Test
    @DisplayName("Mensalidade paga numa matrícula antiga da mesma modalidade cobre os dias")
    void olderEnrollmentCovers() {
        Debtor d = debtor(connected(), "antiga@conta.example");
        UUID old = EnrollmentFixtures.enroll(adminJdbc(), d.t().orgId(), d.student(), d.t().unitId(), "ENDED", 0, null).row();
        UUID paid = monthly(d, old, "2026-12-01", "2027-01-01");
        adminJdbc().update("update charge set status = 'PAID' where id = ?", paid);

        assertThat(quote(d).line().outcome()).isEqualTo(ReturnCharges.Outcome.COVERED);
    }

    @Test
    @DisplayName("Menor sem responsável financeiro: a cobrança nasce sem pagador, sem erro")
    void minorWithoutGuardian() {
        Debtor d = debtor(connected(), "menor@conta.example");
        adminJdbc().update("update student set birth_date = date '2015-05-05' where id = ?", d.student());

        create(d, quote(d));

        assertThat(adminJdbc().queryForObject("select count(*) from charge where student_id = ? and origin = 'REACTIVATION' and payer_guardian_id is null",
                Integer.class, d.student())).isEqualTo(1);
    }

    @Test
    @DisplayName("Com encerramento pedido nada nasce, e os dias entram na próxima")
    void closingRequested() {
        Debtor d = debtor(connected(), "encerrando@conta.example");
        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, reason, status, requested_by_account_id, ip) "
                + "values (?, ?, ?, ?, 'CLOSURE', ?, 'SCHEDULE', 'OPEN', ?, '127.0.0.1')", UUID.randomUUID(), d.t().orgId(), d.student(), d.t().unitId(), d.row(),
                account("encerrando@portal.example"));

        ReturnCharges.Quote quote = quote(d);
        assertThat(quote.line().outcome()).isEqualTo(ReturnCharges.Outcome.NOT_CHARGED);
        create(d, quote);

        assertThat(born(d.student())).isEmpty();
        assertThat(adminJdbc().queryForObject("select next_period_start::text from enrollment_modality where id = ?", String.class, d.row())).isEqualTo(TODAY.toString());
    }

    @Test
    @DisplayName("Período que já foi cobrado entre a conta e a gravação não derruba a volta")
    void occupiedPeriod() {
        Debtor d = debtor(connected(), "ocupado@conta.example");
        ReturnCharges.Quote quote = quote(d);
        monthly(d, d.row(), "2026-12-20", "2027-01-12");

        create(d, quote);

        assertThat(born(d.student())).isEmpty();
        assertThat(nextDue(d.row())).isEqualTo(NEXT.toString());
    }
}
