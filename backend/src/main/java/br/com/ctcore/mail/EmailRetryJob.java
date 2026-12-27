package br.com.ctcore.mail;

import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Retries due PENDING messages (R2), drops old finished rows (12 months for organization e-mails,
 * 30 days for account ones) and refreshes the queue gauge. */
@Component
public class EmailRetryJob {
    private static final Logger LOG = LoggerFactory.getLogger(EmailRetryJob.class);
    static final int BATCH = 50;
    static final Duration KEEP = Duration.ofDays(30);
    /** RF-COM-04 (issue 925): organization e-mails are the history the management reads. */
    static final int KEEP_ORGANIZATION_MONTHS = 12;
    static final int MAX_BATCHES = 10;
    static final Duration MAX_TIME = Duration.ofMinutes(3);

    private final EmailService service;
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Clock clock;

    public EmailRetryJob(EmailService service, @Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Clock clock) {
        this.service = service;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.clock = clock;
    }

    @Scheduled(initialDelay = 30_000, fixedDelay = 30_000)
    @SchedulerLock(name = "email-retry", lockAtMostFor = "PT5M")
    public void run() {
        runOnce();
    }

    /**
     * Each message goes in the scope of its organization (RN-ORG-02) and in its own transaction. The row stays locked (skip locked) until it
     * commits, so two runs never send the same message, and one that fails does not undo the others. Issue 1183: one run empties the queue, so a
     * recess of a whole academy does not hold a lesson canceled for today, up to {@link #MAX_BATCHES} or {@link #MAX_TIME} (inside the 5 minutes of
     * the lock). A message that throws stays due, so a batch that moves nothing ends the run instead of being read again.
     */
    void runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        long end = System.nanoTime() + MAX_TIME.toNanos();
        for (int i = 0; i < MAX_BATCHES && batch(now, end); i++) {
            // the next batch
        }
        jdbc.sql("select purge_email_messages(:account, :organization)")
                .param("account", now.minus(KEEP)).param("organization", now.minusMonths(KEEP_ORGANIZATION_MONTHS)).query(Integer.class).single();
        service.refreshQueue();
    }

    /** Whether there may be more to send: a full batch in which something moved. */
    private boolean batch(OffsetDateTime now, long end) {
        List<Due> batch = jdbc.sql("select id, organization_id from email_messages_due(:now, " + BATCH + ")").param("now", now)
                .query((rs, n) -> new Due(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).list();
        int moved = 0;
        for (Due due : batch) {
            if (System.nanoTime() > end) return false;
            try {
                moved += transactions.provision(due.organizationId(), () -> {
                    if (jdbc.sql("select id from email_message where id = :id and status = 'PENDING' and next_attempt_at <= :now for update skip locked")
                            .param("id", due.id()).param("now", now).query(UUID.class).optional().isPresent()) {
                        service.attempt(due.id(), due.organizationId());
                        return 1;
                    }
                    return 0;
                });
            } catch (RuntimeException e) {
                LOG.error("email retry failed id={} error={}", due.id(), e.getClass().getSimpleName());
            }
        }
        return batch.size() == BATCH && moved > 0;
    }

    private record Due(UUID id, UUID organizationId) {}
}
