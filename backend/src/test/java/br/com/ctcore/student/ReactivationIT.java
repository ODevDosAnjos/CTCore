package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.MonthlyCharges;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** RN-INA-05, 10 (#111, #1276): a confirmação de um pagamento reativa a modalidade sem mensalidade nem parcela vencida. */
@Import(PortalClock.class)
class ReactivationIT extends BlockBase {
    @Autowired MonthlyGeneration generation;
    @Autowired Permissions permissions;
    @Autowired ScopedAudit scopedAudit;

    record Blocked(Tenant t, UUID student, UUID row, UUID charge) {}

    private Blocked blocked(String email) {
        Tenant t = connected();
        UUID s = adult(t, email);
        UUID row = setup(t, s, 0).row();
        UUID charge = charge(t, s, row, DUE_TO_BLOCK);
        status(row, "BLOCKED_OVERDUE");
        return new Blocked(t, s, row, charge);
    }

    private void pay(AccountPrincipal who, UUID charge) throws Exception {
        assertThat(send(who, "POST", "/charges/" + charge + "/payments", "{\"method\":\"CASH\"}")).isEqualTo(201);
    }

    private int notices(AccountPrincipal who) {
        return adminJdbc().queryForObject("select count(*) from notification where link_id = ? and type = 'MODALITY_REACTIVATED'", Integer.class, who.activeLinkId());
    }

    @Test
    @DisplayName("CA5, CA6, CA8: o balcão reativa, audita, avisa no portal o que foi cobrado, sem e-mail, e avisa só o Administrador da unidade; a outra modalidade e o outro aluno não mudam")
    void counter() throws Exception {
        Blocked b = blocked("balcao@aluno.example"), other = blocked("outra@aluno.example");
        UUID management = setup(b.t(), b.student(), 1).row();
        status(management, "BLOCKED_MANAGEMENT");
        AccountPrincipal admin = manager(b.t(), Role.ADMINISTRATOR, b.t().unitId()), elsewhere = manager(b.t(), Role.ADMINISTRATOR),
                foreign = manager(other.t(), Role.ADMINISTRATOR, other.t().unitId());
        UUID account = br.com.ctcore.notification.PortalNoticeFixtures.studentAccount(adminJdbc(), b.student());

        pay(coordinator(b.t()), b.charge());

        assertThat(situation(b.row())).isEqualTo("ACTIVE");
        assertThat(situation(management)).isEqualTo("BLOCKED_MANAGEMENT");
        assertThat(situation(other.row())).isEqualTo("BLOCKED_OVERDUE");
        assertThat(auditsOf("student.modality_reactivated", b.student().toString())).isEqualTo(1);
        assertThat(mails("MODALITY_REACTIVATED", "balcao@aluno.example")).isZero(); // issue 1289: só no portal
        assertThat(br.com.ctcore.notification.PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_REACTIVATED")).hasSize(1)
                .allSatisfy(n -> assertThat((String) n.get("body")).contains("foi reativada. ", "com vencimento em"))
                .extracting(n -> n.get("account_id")).containsOnly(account);
        assertThat(notices(admin)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select ref_type || ' ' || ref_id || ' ' || (params ->> 'studentName') from notification where link_id = ? and type = 'MODALITY_REACTIVATED'",
                String.class, admin.activeLinkId())).isEqualTo("student " + b.student() + " Aluno balcao@aluno.example");
        assertThat(notices(elsewhere)).isZero();
        assertThat(notices(foreign)).isZero();
    }

    @Test
    @DisplayName("RN-INA-05: outra mensalidade ou parcela vencida da mesma modalidade segura o bloqueio, inclusive em conferência")
    void stillOwing() throws Exception {
        for (String kind : new String[] {"MONTHLY", "IN_REVIEW", "INSTALLMENT"}) {
            Blocked b = blocked(kind.toLowerCase() + "@aluno.example");
            UUID owed = charge(b.t(), b.student(), b.row(), TODAY.minusDays(3));
            if (kind.equals("IN_REVIEW")) adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", owed);
            if (kind.equals("INSTALLMENT")) adminJdbc().update("update charge set type = 'INSTALLMENT' where id = ?", owed);
            pay(coordinator(b.t()), b.charge());
            assertThat(situation(b.row())).as(kind).isEqualTo("BLOCKED_OVERDUE");
        }
    }

    @Test
    @DisplayName("RN-INA-05 (#1276): dívida de outra modalidade, taxa de matrícula e avulsa não seguram; pagar a segunda vencida reativa uma vez só")
    void otherDebtsDoNotHold() throws Exception {
        for (String kind : new String[] {"OTHER_MODALITY", "ENROLLMENT_FEE", "ONE_OFF"}) {
            Blocked b = blocked(kind.toLowerCase() + "@livre.example");
            UUID second = setup(b.t(), b.student(), 1).row();
            status(second, "BLOCKED_OVERDUE");
            UUID owed = charge(b.t(), b.student(), second, TODAY.minusDays(3));
            if (!kind.equals("OTHER_MODALITY")) loose(owed, kind);
            pay(coordinator(b.t()), b.charge());
            assertThat(situation(b.row())).as(kind).isEqualTo("ACTIVE");
            assertThat(situation(second)).as(kind).isEqualTo("BLOCKED_OVERDUE");
        }
        Blocked b = blocked("duas@aluno.example");
        UUID second = charge(b.t(), b.student(), b.row(), TODAY.minusDays(3));
        pay(coordinator(b.t()), b.charge());
        assertThat(situation(b.row())).isEqualTo("BLOCKED_OVERDUE");
        pay(coordinator(b.t()), second);
        assertThat(situation(b.row())).isEqualTo("ACTIVE");
        assertThat(auditsOf("student.modality_reactivated", b.student().toString())).isEqualTo(1);
    }

    private void loose(UUID charge, String type) {
        adminJdbc().update("update charge set type = ?, enrollment_modality_id = null, reference_month = null, description = 'Sem modalidade' where id = ?", type, charge);
    }

    /** Cobrança vencida sem modalidade: a avulsa ou a taxa de matrícula, como nascem de verdade. */
    private UUID loose(Tenant t, UUID student, UUID row, String type, int daysLate) {
        UUID id = charge(t, student, row, TODAY.minusDays(daysLate));
        loose(id, type);
        return id;
    }

    /** Renegocia pela rota, numa parcela só, e a deixa vencida há 2 dias. */
    private UUID renegotiated(Tenant t, UUID... charges) throws Exception {
        String ids = java.util.Arrays.stream(charges).map(c -> "\"" + c + "\"").collect(java.util.stream.Collectors.joining(","));
        assertThat(send(coordinator(t), "POST", "/charges/renegotiate", "{\"chargeIds\":[" + ids + "],\"installments\":1,\"firstDueOn\":\"" + TODAY
                + "\",\"reason\":\"INSTALLMENT_AGREEMENT\"}")).isEqualTo(201);
        UUID created = adminJdbc().queryForObject("select id from charge where type = 'INSTALLMENT' and status = 'OPEN' and renegotiation_id = (select renegotiation_id from charge where id = ?)",
                UUID.class, charges[0]);
        adminJdbc().update("update charge set due_on = ? where id = ?", TODAY.minusDays(2), created);
        return created;
    }

    @Test
    @DisplayName("RN-INA-05: parcela de avulsa ou de taxa não segura a volta nem traz a bloqueada pela gestão")
    void installmentOfOneOff() throws Exception {
        for (String type : new String[] {"ONE_OFF", "ENROLLMENT_FEE"}) {
            Blocked b = blocked(type.toLowerCase() + "@parcela-aluno.example");
            renegotiated(b.t(), loose(b.t(), b.student(), b.row(), type, 9));
            pay(coordinator(b.t()), b.charge());
            assertThat(situation(b.row())).as(type).isEqualTo("ACTIVE");

            Tenant t = connected();
            UUID s = adult(t, type.toLowerCase() + "@parcela-gestao.example");
            UUID row = setup(t, s, 0).row();
            status(row, "BLOCKED_MANAGEMENT");
            pay(coordinator(t), renegotiated(t, loose(t, s, row, type, 9)));
            assertThat(situation(row)).as(type).isEqualTo("BLOCKED_MANAGEMENT");
        }
    }

    @Test
    @DisplayName("RN-INA-05: renegociar não traz de volta; pagar a parcela da mensalidade traz, também a bloqueada pela gestão")
    void installmentOfMonthly() throws Exception {
        for (String status : new String[] {"BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT"}) {
            Blocked b = blocked(status.toLowerCase() + "@renegocia.example");
            status(b.row(), status);
            UUID installment = renegotiated(b.t(), b.charge());
            adminJdbc().update("update charge set due_on = ? where id = ?", TODAY, installment);
            assertThat(situation(b.row())).isEqualTo(status);
            pay(coordinator(b.t()), installment);
            assertThat(situation(b.row())).as(status).isEqualTo("ACTIVE");
        }
    }

    @Test
    @DisplayName("CA5: confirmar o comprovante reativa")
    void proof() throws Exception {
        Blocked b = blocked("comprovante@aluno.example");
        adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", b.charge());
        UUID proof = UUID.randomUUID();
        adminJdbc().update("insert into payment_proof (id, organization_id, charge_id, student_id, unit_id, file_key, content_type, sent_by_account_id, sent_at) "
                + "values (?, ?, ?, ?, ?, 'k', 'image/png', ?, ?::timestamptz)", proof, b.t().orgId(), b.charge(), b.student(), b.t().unitId(), account("envio@portal.example"), NOW);
        assertThat(send(coordinator(b.t()), "POST", "/payment-proofs/" + proof + "/confirm", "{}")).isEqualTo(200);
        assertThat(situation(b.row())).isEqualTo("ACTIVE");
        assertThat(mails("MODALITY_REACTIVATED", "comprovante@aluno.example")).isZero();
    }

    @Test
    @DisplayName("CA5: o pagamento online pelo portal reativa")
    void online() throws Exception {
        Blocked b = blocked("online@aluno.example");
        UUID acc = account("online@portal.example");
        adminJdbc().update("update student set account_id = ? where id = ?", acc, b.student());
        accepted(b.t(), b.student(), acc);
        assertThat(send(portal(b.t(), acc, Role.STUDENT), "POST", "/portal/payments", "{\"id\":\"" + UUID.randomUUID() + "\",\"chargeIds\":[\"" + b.charge()
                + "\"]}")).isEqualTo(201);
        approveOnPage(b.charge());
        assertThat(situation(b.row())).isEqualTo("ACTIVE");
        assertThat(mails("MODALITY_REACTIVATED", "online@aluno.example")).isZero();
    }

    @Test
    @DisplayName("RN-INA-05 (#1276): a volta cobra os dias até o próximo vencimento, hoje, e a geração segue dali")
    void chargesTheDaysOnReturn() throws Exception {
        for (int dueDay : new int[] {10, 20}) {
            Blocked b = blocked("dia" + dueDay + "@aluno.example");
            adminJdbc().update("update enrollment set due_day = ? where student_id = ?", dueDay, b.student());
            BillingFixtures.nextDue(adminJdbc(), b.row(), "2026-11-" + dueDay); // a data que passou enquanto a modalidade estava bloqueada
            pay(coordinator(b.t()), b.charge());
            LocalDate next = dueDay == 10 ? LocalDate.of(2027, 1, 10) : LocalDate.of(2026, 12, 20);
            int days = dueDay == 10 ? 25 : 4;
            var born = adminJdbc().queryForMap("select due_on::text as due, period_end::text as until, prorated_days, full_months, amount_cents, tolerance_days, status "
                    + "from charge where student_id = ? and origin = 'REACTIVATION'", b.student());
            assertThat(born).containsEntry("due", TODAY.toString()).containsEntry("until", next.toString()).containsEntry("prorated_days", days)
                    .containsEntry("full_months", 0).containsEntry("amount_cents", 15000L * days / 30).containsEntry("tolerance_days", 5).containsEntry("status", "OPEN");
            assertThat(auditsOf("charge.created", adminJdbc().queryForObject("select id::text from charge where student_id = ? and origin = 'REACTIVATION'", String.class,
                    b.student()))).isEqualTo(1);
            assertThat(generate(b.t(), NOW)).as("dezembro, dia %d", dueDay).isEqualTo(dueDay == 10 ? 0 : 1);
            if (dueDay == 10) assertThat(generate(b.t(), "2027-01-02T15:00:00Z")).isEqualTo(1);
            assertThat(adminJdbc().queryForObject("select max(due_on) from charge where student_id = ?", LocalDate.class, b.student())).isEqualTo(next);
        }
    }

    @Test
    @DisplayName("CA5: a bloqueada pela gestão não volta pagando cobrança a vencer ou avulsa, nem com outra vencida")
    void managementStays() throws Exception {
        for (String kind : new String[] {"NOT_DUE", "ONE_OFF", "OWING"}) {
            Tenant t = connected();
            UUID s = adult(t, kind.toLowerCase() + "@gestao-aluno.example");
            UUID row = setup(t, s, 0).row();
            status(row, "BLOCKED_MANAGEMENT");
            UUID paid = charge(t, s, row, kind.equals("NOT_DUE") ? TODAY.plusDays(5) : DUE_TO_BLOCK);
            if (kind.equals("ONE_OFF")) adminJdbc().update("update charge set type = 'ONE_OFF', reference_month = null, description = 'Kimono' where id = ?", paid);
            if (kind.equals("OWING")) charge(t, s, row, TODAY.minusDays(3));
            pay(coordinator(t), paid);
            assertThat(situation(row)).as(kind).isEqualTo("BLOCKED_MANAGEMENT");
        }
    }

    @Test
    @DisplayName("CA6: cancelar as vencidas cancela todas e não reativa")
    void cancelDoesNotReactivate() throws Exception {
        Blocked b = blocked("cancela@aluno.example");
        UUID second = charge(b.t(), b.student(), b.row(), TODAY.minusMonths(2));
        assertThat(send(coordinator(b.t()), "POST", "/charges/cancel", "{\"chargeIds\":[\"" + b.charge() + "\",\"" + second + "\"],\"reason\":\"AGREEMENT\"}")).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from charge where student_id = ? and status = 'CANCELED'", Integer.class, b.student())).isEqualTo(2);
        assertThat(situation(b.row())).isEqualTo("BLOCKED_OVERDUE");
    }

    private int generate(Tenant t, String instant) {
        var at = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            return transactions.execute(() -> at.runUnit(t.orgId(), t.unitId())).created();
        }
    }
}
