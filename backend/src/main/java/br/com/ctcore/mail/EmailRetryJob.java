package br.com.ctcore.mail;

import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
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
     * commits, so two runs never send the same message, and one that fails does not undo the others.
     */
    void runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        for (Due due : jdbc.sql("select id, organization_id from email_messages_due(:now, " + BATCH + ")").param("now", now)
                .query((rs, n) -> new Due(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).list()) {
            try {
                transactions.provision(due.organizationId(), () -> {
                    if (jdbc.sql("select id from email_message where id = :id and status = 'PENDING' and next_attempt_at <= :now for update skip locked")
                            .param("id", due.id()).param("now", now).query(UUID.class).optional().isPresent()) {
                        service.attempt(due.id(), due.organizationId());
                    }
                    return null;
                });
            } catch (RuntimeException e) {
                LOG.error("email retry failed id={} error={}", due.id(), e.getClass().getSimpleName());
            }
        }
        jdbc.sql("select purge_email_messages(:account, :organization)")
                .param("account", now.minus(KEEP)).param("organization", now.minusMonths(KEEP_ORGANIZATION_MONTHS)).query(Integer.class).single();
        service.refreshQueue();
    }

    private record Due(UUID id, UUID organizationId) {}
}
