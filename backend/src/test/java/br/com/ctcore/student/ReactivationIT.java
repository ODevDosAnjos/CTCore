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

/** RN-INA-05, 10 (issue 111): a confirmação de um pagamento reativa quem quitou tudo. */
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
    @DisplayName("CA5, CA6, CA8: o balcão reativa, audita, manda um e-mail e avisa só o Administrador da unidade; a de gestão volta junto (a paga estava vencida) e o outro aluno não muda")
    void counter() throws Exception {
        Blocked b = blocked("balcao@aluno.example"), other = blocked("outra@aluno.example");
        UUID management = setup(b.t(), b.student(), 1).row();
        status(management, "BLOCKED_MANAGEMENT");
        AccountPrincipal admin = manager(b.t(), Role.ADMINISTRATOR, b.t().unitId()), elsewhere = manager(b.t(), Role.ADMINISTRATOR),
                foreign = manager(other.t(), Role.ADMINISTRATOR, other.t().unitId());
        UUID account = br.com.ctcore.notification.PortalNoticeFixtures.studentAccount(adminJdbc(), b.student());

        pay(coordinator(b.t()), b.charge());

        assertThat(situation(b.row())).isEqualTo("ACTIVE");
        assertThat(situation(management)).isEqualTo("ACTIVE");
        assertThat(situation(other.row())).isEqualTo("BLOCKED_OVERDUE");
        assertThat(auditsOf("student.modality_reactivated", b.student().toString())).isEqualTo(2);
        assertThat(mails("MODALITY_REACTIVATED", "balcao@aluno.example")).isZero(); // issue 1289: só no portal
        assertThat(br.com.ctcore.notification.PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_REACTIVATED")).hasSize(2)
                .extracting(n -> n.get("account_id")).containsOnly(account);
        assertThat(notices(admin)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select ref_type || ' ' || ref_id || ' ' || (params ->> 'studentName') from notification where link_id = ? and type = 'MODALITY_REACTIVATED'",
                String.class, admin.activeLinkId())).isEqualTo("student " + b.student() + " Aluno balcao@aluno.example");
        assertThat(notices(elsewhere)).isZero();
        assertThat(notices(foreign)).isZero();
    }

    @Test
    @DisplayName("CA5: outra mensalidade, taxa de matrícula ou cobrança vencida em conferência seguram o bloqueio; avulsa não")
    void stillOwing() throws Exception {
        for (String kind : new String[] {"MONTHLY", "ENROLLMENT_FEE", "IN_REVIEW"}) {
            Blocked b = blocked(kind.toLowerCase() + "@aluno.example");
            UUID second = setup(b.t(), b.student(), 1).row();
            UUID owed = charge(b.t(), b.student(), second, TODAY.minusDays(3));
            if (kind.equals("ENROLLMENT_FEE")) {
                adminJdbc().update("update charge set type = 'ENROLLMENT_FEE', reference_month = null, description = 'Matrícula' where id = ?", owed);
            }
            if (kind.equals("IN_REVIEW")) adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", owed);
            pay(coordinator(b.t()), b.charge());
            assertThat(situation(b.row())).as(kind).isEqualTo("BLOCKED_OVERDUE");
        }
        Blocked b = blocked("avulsa@aluno.example");
        UUID extra = charge(b.t(), b.student(), b.row(), TODAY.minusMonths(3));
        adminJdbc().update("update charge set type = 'ONE_OFF', reference_month = null, description = 'Kimono' where id = ?", extra);
        pay(coordinator(b.t()), b.charge());
        assertThat(situation(b.row())).isEqualTo("ACTIVE");
    }

    /** Cobrança vencida sem modalidade: a avulsa ou a taxa de matrícula, como nascem de verdade. */
    private UUID loose(Tenant t, UUID student, UUID row, String type, int daysLate) {
        UUID id = charge(t, student, row, TODAY.minusDays(daysLate));
        adminJdbc().update("update charge set type = ?, enrollment_modality_id = null, reference_month = null, description = 'Sem modalidade' where id = ?", type, id);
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
    @DisplayName("RN-INA-05 #1198 CA17, CA18: a parcela só de avulsas não segura a volta, mesmo renegociada de novo; a que tem taxa de matrícula entre as originais segura")
    void installmentOfOneOff() throws Exception {
        for (String kind : new String[] {"avulsa", "avulsa-de-novo", "taxa", "avulsa-e-taxa", "avulsa-e-taxa-de-novo"}) {
            Blocked b = blocked(kind + "@parcela-aluno.example");
            UUID first = loose(b.t(), b.student(), b.row(), kind.equals("taxa") ? "ENROLLMENT_FEE" : "ONE_OFF", 9);
            UUID owed = kind.contains("-e-taxa") ? renegotiated(b.t(), first, loose(b.t(), b.student(), b.row(), "ENROLLMENT_FEE", 3)) : renegotiated(b.t(), first);
            if (kind.endsWith("-de-novo")) renegotiated(b.t(), owed);
            pay(coordinator(b.t()), b.charge());
            assertThat(situation(b.row())).as(kind).isEqualTo(kind.contains("taxa") ? "BLOCKED_OVERDUE" : "ACTIVE");
        }
    }

    @Test
    @DisplayName("RN-INA-05 #1198 CA19: pagar só a parcela vencida de avulsa não traz de volta a bloqueada pela gestão; a de taxa de matrícula traz")
    void managementAndInstallment() throws Exception {
        for (String type : new String[] {"ONE_OFF", "ENROLLMENT_FEE"}) {
            Tenant t = connected();
            UUID s = adult(t, type.toLowerCase() + "@parcela-gestao.example");
            UUID row = setup(t, s, 0).row();
            status(row, "BLOCKED_MANAGEMENT");
            pay(coordinator(t), renegotiated(t, loose(t, s, row, type, 9)));
            assertThat(situation(row)).as(type).isEqualTo(type.equals("ONE_OFF") ? "BLOCKED_MANAGEMENT" : "ACTIVE");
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
    @DisplayName("CA7: depois do vencimento do mês, a geração só volta no mês seguinte; antes dele, cria a do mês")
    void nextCycle() throws Exception {
        for (int dueDay : new int[] {10, 20}) {
            Blocked b = blocked("dia" + dueDay + "@aluno.example");
            adminJdbc().update("update enrollment set due_day = ? where student_id = ?", dueDay, b.student());
            BillingFixtures.nextDue(adminJdbc(), b.row(), "2026-11-" + dueDay); // a data que passou enquanto a modalidade estava bloqueada
            pay(coordinator(b.t()), b.charge());
            boolean passed = dueDay == 10;
            assertThat(generate(b.t(), NOW)).as("dezembro, dia %d", dueDay).isEqualTo(passed ? 0 : 1);
            if (passed) assertThat(generate(b.t(), "2027-01-02T15:00:00Z")).isEqualTo(1);
            assertThat(adminJdbc().queryForObject("select max(due_on) from charge where student_id = ?", LocalDate.class, b.student()))
                    .isEqualTo(passed ? LocalDate.of(2027, 1, 10) : LocalDate.of(2026, 12, 20));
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
