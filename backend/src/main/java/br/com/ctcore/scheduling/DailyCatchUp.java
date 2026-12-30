package br.com.ctcore.scheduling;

import br.com.ctcore.agenda.LessonGenerationJob;
import br.com.ctcore.audit.AuditRetentionJob;
import br.com.ctcore.billing.ChargeGenerationJob;
import br.com.ctcore.deactivation.RetentionAccessJob;
import br.com.ctcore.identity.LoginCodeCleanupJob;
import br.com.ctcore.identity.TrustedComputerCleanupJob;
import br.com.ctcore.payable.PayableGenerationJob;
import br.com.ctcore.notification.InvitePendingJob;
import br.com.ctcore.notification.NotificationRetentionJob;
import br.com.ctcore.payment.PaymentReconciliation;
import br.com.ctcore.signup.SignupDailyJob;
import br.com.ctcore.student.MajorityNoticeJob;
import br.com.ctcore.student.PortalRequestJob;
import br.com.ctcore.student.TermNoticeJob;
import br.com.ctcore.subscription.SubscriptionDailyJob;
import br.com.ctcore.storage.ImportFileRetentionJob;
import br.com.ctcore.trial.TrialRetentionJob;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import net.javacrumbs.shedlock.core.DefaultLockingTaskExecutor;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Ao subir, roda as tarefas diárias que ainda não rodaram no dia (o servidor do plano gratuito dorme e perde o horário).
 * Mesma trava do agendador; falha numa tarefa vai para o log e não registra a rodada. Desligue com
 * {@code ctcore.scheduler.catch-up-on-start=false}.
 */
@Component
@ConditionalOnProperty(name = "ctcore.scheduler.enabled", havingValue = "true", matchIfMissing = true)
@ConditionalOnProperty(name = "ctcore.scheduler.catch-up-on-start", havingValue = "true", matchIfMissing = true)
public class DailyCatchUp {

    private static final Logger LOG = LoggerFactory.getLogger(DailyCatchUp.class);
    private static final ZoneId UTC = ZoneId.of("UTC");
    private static final ZoneId SAO_PAULO = ZoneId.of("America/Sao_Paulo");

    /** Nome da trava (o mesmo do {@code @SchedulerLock}), fuso do cron e a tarefa. */
    record Task(String name, ZoneId zone, Runnable action) {}

    private final List<Task> tasks;
    private final LockProvider lockProvider;
    private final JdbcClient jdbc;
    private final Clock clock;

    @org.springframework.beans.factory.annotation.Autowired
    public DailyCatchUp(LessonGenerationJob lessons, ChargeGenerationJob charges, NotificationRetentionJob retention,
            InvitePendingJob invites, MajorityNoticeJob majority, PortalRequestJob portal, PaymentReconciliation reconciliation,
            AuditRetentionJob auditRetention, ImportFileRetentionJob importFileRetention, SubscriptionDailyJob subscriptions, PayableGenerationJob payables,
            RetentionAccessJob retentionAccess, SignupDailyJob signups,
            TermNoticeJob terms, TrialRetentionJob trials, TrustedComputerCleanupJob trustedComputers, LoginCodeCleanupJob loginCodes,
            LockProvider lockProvider, JdbcClient jdbc, Clock clock) {
        this(List.of(
                new Task("lesson-generation", UTC, lessons::runOnce),
                new Task("billing-monthly-generation", SAO_PAULO, charges::runOnce),
                new Task("notification-retention", UTC, retention::runOnce),
                new Task("invite-pending-notice", UTC, invites::runOnce),
                new Task("student-majority-notice", UTC, majority::runOnce),
                new Task("student-portal-request", UTC, portal::runOnce),
                new Task("payment-reconciliation-nightly", SAO_PAULO, reconciliation::runNightly),
                new Task("audit-retention", UTC, auditRetention::runOnce),
                new Task("import-file-retention", UTC, importFileRetention::runOnce),
                new Task("subscription-daily", SAO_PAULO, subscriptions::runOnce),
                new Task("payable-monthly-generation", SAO_PAULO, payables::runOnce),
                new Task("student-retention-access", UTC, retentionAccess::runOnce),
                new Task("signup-daily", SAO_PAULO, signups::runOnce),
                new Task("student-term-notice", UTC, terms::runOnce),
                new Task("trial-retention", UTC, trials::runOnce),
                new Task("trusted-computer-cleanup", UTC, trustedComputers::runOnce),
                new Task("login-code-cleanup", UTC, loginCodes::runOnce)),
                lockProvider, jdbc, clock);
    }

    DailyCatchUp(List<Task> tasks, LockProvider lockProvider, JdbcClient jdbc, Clock clock) {
        this.tasks = tasks;
        this.lockProvider = lockProvider;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void run() {
        var executor = new DefaultLockingTaskExecutor(lockProvider);
        for (Task task : tasks) {
            try {
                LocalDate today = LocalDate.now(clock.withZone(task.zone()));
                if (!pending(task, today)) {
                    continue;
                }
                executor.executeWithLock((Runnable) () -> {
                    if (pending(task, today)) { // outra instância pode ter acabado de terminar
                        task.action().run();
                        jdbc.sql("""
                                insert into daily_task_run (task_name, run_date, ran_at) values (:n, :d, :t)
                                on conflict (task_name) do update set run_date = excluded.run_date, ran_at = excluded.ran_at
                                """).param("n", task.name()).param("d", today).param("t", java.sql.Timestamp.from(clock.instant())).update();
                    }
                }, new LockConfiguration(clock.instant(), task.name(), Duration.ofMinutes(30), Duration.ZERO));
            } catch (RuntimeException e) {
                LOG.error("daily catch-up failed task={}", task.name(), e);
            }
        }
    }

    private boolean pending(Task task, LocalDate today) {
        return jdbc.sql("select run_date from daily_task_run where task_name = :n").param("n", task.name())
                .query(LocalDate.class).optional().map(last -> last.isBefore(today)).orElse(true);
    }
}
