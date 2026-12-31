package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.ChargeGenerationJob;
import br.com.ctcore.billing.ChargeNoticeJob;
import br.com.ctcore.billing.ReminderJob;
import br.com.ctcore.communication.AnnouncementSendJob;
import br.com.ctcore.db.AccountFixtures;
import br.com.ctcore.deactivation.OverdueBlockJob;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import br.com.ctcore.payment.PaymentAttempts;
import br.com.ctcore.payment.PaymentReconciliation;
import br.com.ctcore.student.MajorityNoticeJob;
import br.com.ctcore.student.PortalRequestJob;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.util.AopTestUtils;

/** RN-ASS-27 (issue 1190): as oito tarefas que atingem alunos e responsáveis, como o agendador as chama, em cada situação da assinatura. Hoje: 2026-06-15. */
@Import(StudentJobsOutOfServiceIT.JobClock.class)
class StudentJobsOutOfServiceIT extends SubscriptionBase {
    private static final MutableClock JOBS = new MutableClock();
    private static final String TODAY = "2026-06-15";

    @TestConfiguration
    static class JobClock {
        @Bean
        @Primary
        Clock jobClock() {
            return JOBS;
        }
    }

    @Autowired ChargeGenerationJob generation;
    @Autowired ChargeNoticeJob notices;
    @Autowired ReminderJob reminders;
    @Autowired OverdueBlockJob blocks;
    @Autowired AnnouncementSendJob announcements;
    @Autowired MajorityNoticeJob majority;
    @Autowired PortalRequestJob requests;
    @Autowired br.com.ctcore.student.TermNoticeJob terms;
    @Autowired PaymentAttempts attempts;
    @Autowired PaymentReconciliation reconciliation;
    @Autowired SubscriptionDailyJob daily;

    /** O que cada tarefa encontra na academia. */
    private record Scene(Tenant t, UUID unannounced, UUID toBlock, UUID announcement, UUID major, UUID expiring, UUID closing, UUID termless) {}

    @BeforeEach
    void today() {
        JOBS.day(TODAY);
    }

    private void runAll() {
        generation.runOnce();
        notices.runOnce();
        reminders.runOnce();
        blocks.runOnce();
        announcements.runOnce();
        majority.runOnce();
        requests.runOnce();
        terms.runOnce();
    }

    private Tenant academy(String situation) {
        if (situation.equals("NONE")) return tenant();
        Tenant t = opened();
        switch (situation) {
            case "SUSPENDED" -> set(t, "suspended_at = '2026-06-10T12:00:00Z'");
            case "CANCELED" -> set(t, "canceled_at = '2026-06-15T12:00:00Z'");
            case "CLOSED" -> set(t, "canceled_at = '2026-05-01T12:00:00Z'");
            case "CANCEL_SCHEDULED" -> set(t, "cancel_requested_at = '2026-06-15T12:00:00Z'");
            case "OVERDUE" -> adminJdbc().update("update subscription_invoice set due_date = '2026-06-12' where organization_id = ?", t.orgId());
            case "READ_ONLY" -> adminJdbc().update("update subscription_invoice set due_date = '2026-06-05' where organization_id = ?", t.orgId());
            default -> throw new IllegalArgumentException(situation);
        }
        return t;
    }

    private void set(Tenant t, String change) {
        adminJdbc().update("update subscription set " + change + " where organization_id = ?", t.orgId());
    }

    private UUID account() {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pessoa Sintética', 'ACTIVE')", id, "jobs-" + id + "@example.com");
        return id;
    }

    private UUID adult(Tenant t) {
        UUID id = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01");
        adminJdbc().update("update student set email = ?, phone = '11912345678' where id = ?", "aluno-" + id + "@example.com", id);
        return id;
    }

    private UUID enrolled(Tenant t, UUID student) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 20, 20000);
        adminJdbc().update("update enrollment_modality set started_at = '2026-01-10T12:00:00Z' where id = ?", row);
        BillingFixtures.nextDue(adminJdbc(), row, "2026-06-20"); // vence em 5 dias: a tarefa de hoje a criaria
        return row;
    }

    private UUID charge(Tenant t, UUID student, UUID row, LocalDate due, boolean notified) {
        UUID id = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student, row, row == null ? null : LocalDate.parse("2026-05-01"), row == null ? "Kimono" : null, 15000, "OPEN");
        BillingFixtures.due(adminJdbc(), id, due);
        adminJdbc().update("update charge set notified_at = case when ? then now() end where id = ?", notified, id);
        return id;
    }

    private UUID request(Tenant t, String kind, int daysAgo) {
        UUID id = UUID.randomUUID(), student = adult(t), row = enrolled(t, student);
        boolean closure = kind.equals("CLOSURE");
        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, target_plan_id, reason, requested_by_account_id, ip, created_at) "
                + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, '127.0.0.1', ?::timestamptz - make_interval(days => ?))", id, t.orgId(), student, t.unitId(), kind, row,
                closure ? null : BillingFixtures.otherPlan(adminJdbc(), t.orgId(), t.unitId(), row, 30000), closure ? "FINANCIAL" : null, account(), TODAY + "T15:00:00Z", daysAgo);
        return id;
    }

    private Scene scene(String situation) {
        Tenant t = academy(situation);
        LocalDate today = LocalDate.parse(TODAY);
        AccountFixtures.connect(t.unitId(), "conta-sintetica");
        br.com.ctcore.db.OverdueBlockFixtures.on(t.orgId());
        UUID unannounced = charge(t, adult(t), null, today.plusDays(5), false);
        charge(t, adult(t), null, today.plusDays(3), true); // lembrete de 3 dias antes
        UUID warned = adult(t), blocked = adult(t);
        charge(t, warned, enrolled(t, warned), today.minusDays(25), true); // aviso de bloqueio
        UUID toBlock = enrolled(t, blocked);
        charge(t, blocked, toBlock, today.minusDays(30), true);
        UUID announcement = UUID.randomUUID();
        adminJdbc().update("insert into announcement (id, organization_id, unit_id, target_kind, type, title, body, channels, scheduled_for, author_account_id) "
                + "values (?, ?, ?, 'UNIT', 'GENERAL', 'Aviso', 'Corpo fictício', '{PORTAL,EMAIL}', '2026-06-15T14:00:00Z', ?)", announcement, t.orgId(), t.unitId(), account());
        UUID major = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Dezoito", "2008-06-15");
        adminJdbc().update("update student set created_at = '2026-01-01T00:00:00Z' where id = ?", major);
        BillingFixtures.guardian(adminJdbc(), t.orgId(), major, true);
        UUID termless = adult(t), account = account();
        enrolled(t, termless);
        adminJdbc().update("insert into account_link (account_id, organization_id, role, status) values (?, ?, 'STUDENT', 'ACTIVE')", account, t.orgId());
        adminJdbc().update("update student set account_id = ? where id = ?", account, termless);
        adminJdbc().update("update enrollment set enrolled_at = '2026-06-01T12:00:00Z' where student_id = ?", termless);
        return new Scene(t, unannounced, toBlock, announcement, major, request(t, "PLAN_CHANGE", 31), request(t, "CLOSURE", 9), termless);
    }

    private int of(Tenant t, String table, String where) {
        return count("select count(*) from " + table + " where organization_id = ? and " + where, t.orgId());
    }

    private boolean filled(String table, String column, UUID id) {
        return adminJdbc().queryForObject("select " + column + " is not null from " + table + " where id = ?", Boolean.class, id);
    }

    private String value(String table, UUID id) {
        return adminJdbc().queryForObject("select status from " + table + " where id = ?", String.class, id);
    }

    @Test
    @DisplayName("CA1, CA2: em Suspensa, Cancelada e Encerrada não nasce mensalidade, não sai e-mail, ninguém é bloqueado e os pedidos do portal ficam abertos")
    void outOfService() {
        var scenes = List.of(scene("SUSPENDED"), scene("CANCELED"), scene("CLOSED"));
        runAll();
        for (Scene s : scenes) {
            assertThat(of(s.t(), "charge", "reference_month = '2026-06-01'")).isZero();
            assertThat(of(s.t(), "email_message", "true")).isZero();
            assertThat(of(s.t(), "sms_log", "true")).isZero();
            assertThat(of(s.t(), "charge_reminder", "true")).isZero();
            assertThat(filled("charge", "notified_at", s.unannounced())).isFalse();
            assertThat(value("enrollment_modality", s.toBlock())).isEqualTo("ACTIVE");
            assertThat(filled("announcement", "sent_at", s.announcement())).isFalse();
            assertThat(filled("student", "majority_notice_at", s.major())).isFalse();
            assertThat(filled("student", "term_notice_at", s.termless())).isFalse();
            assertThat(value("portal_request", s.expiring())).isEqualTo("OPEN");
            assertThat(value("portal_request", s.closing())).isEqualTo("OPEN");
        }
    }

    @Test
    @DisplayName("CA1, CA2 (controle): em Somente leitura, Em atraso, Cancelamento agendado e sem assinatura, as oito tarefas fazem tudo")
    void inService() {
        var scenes = List.of(scene("READ_ONLY"), scene("OVERDUE"), scene("CANCEL_SCHEDULED"), scene("NONE"));
        runAll();
        for (Scene s : scenes) {
            assertThat(of(s.t(), "charge", "reference_month = '2026-06-01' and type = 'MONTHLY'")).isEqualTo(4); // o pedido de encerramento aberto não gera (RN-MAT-18)
            assertThat(adminJdbc().queryForList("select distinct template from email_message where organization_id = ?", String.class, s.t().orgId()))
                    .contains("CHARGE_CREATED", "REMINDER_BEFORE", "BLOCK_WARNING", "MODALITY_BLOCKED", "ANNOUNCEMENT", "STUDENT_MAJORITY", "PORTAL_REQUEST", "TERM_PENDING");
            assertThat(of(s.t(), "sms_log", "true")).isZero();
            assertThat(filled("charge", "notified_at", s.unannounced())).isTrue();
            assertThat(value("enrollment_modality", s.toBlock())).isEqualTo("BLOCKED_OVERDUE");
            assertThat(filled("announcement", "sent_at", s.announcement())).isTrue();
            assertThat(filled("student", "majority_notice_at", s.major())).isTrue();
            assertThat(filled("student", "term_notice_at", s.termless())).isTrue();
            assertThat(value("portal_request", s.expiring())).isEqualTo("EXPIRED");
            assertThat(value("portal_request", s.closing())).isEqualTo("CLOSED");
        }
    }

    @Test
    @DisplayName("CA4: com a academia Suspensa, o pagamento de aluno já aprovado no provedor é baixado pela conciliação e o recibo sai")
    void paymentsAreStillConfirmed() {
        Tenant t = academy("SUSPENDED");
        AccountFixtures.connect(t.unitId(), "conta-sintetica");
        UUID charge = charge(t, adult(t), null, LocalDate.parse("2026-06-20"), true);
        var attempt = attempts.start(t.orgId(), t.unitId(), List.of(charge), UUID.randomUUID(), Subscriptions.SYSTEM, null);
        ((SimulatedPaymentGateway) AopTestUtils.getUltimateTargetObject(gateway)).pay(attempt.providerId(), PaymentMethod.PIX, PaymentStatus.APPROVED);
        reconciliation.runHourly();
        assertThat(value("charge", charge)).isEqualTo("PAID");
        assertThat(of(t, "receipt", "true")).isEqualTo(1);
        assertThat(of(t, "email_message", "template = 'PAYMENT_CONFIRMED'")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA6, #1269: a academia que volta ganha só a mensalidade que vence a partir de hoje; as dos meses suspensos não nascem")
    void backInService() {
        Tenant t = academy("SUSPENDED");
        daily.runOnce(); // grava a situação Suspensa, de onde a volta é reconhecida
        UUID row = enrolled(t, adult(t));
        for (String day : new String[] {"2026-06-15", "2026-07-01", "2026-08-01"}) {
            JOBS.day(day);
            generation.runOnce();
        }
        assertThat(of(t, "charge", "true")).isZero();
        set(t, "suspended_at = null");
        adminJdbc().update("update subscription_invoice set status = 'PAID', paid_at = now() where organization_id = ?", t.orgId());
        JOBS.day("2026-09-10");
        daily.runOnce(); // a volta pula os vencimentos que passaram parados (AccessRestored)
        generation.runOnce();
        assertThat(adminJdbc().queryForList("select due_on::text from charge where enrollment_modality_id = ?", String.class, row)).containsExactly("2026-09-20");
    }
}
