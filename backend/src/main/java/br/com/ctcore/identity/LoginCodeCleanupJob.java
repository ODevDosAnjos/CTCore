package br.com.ctcore.identity;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** RN-ACE-30: deletes the expired login codes, only by the database function (the row-level security shows one account at a time). */
@Component
public class LoginCodeCleanupJob {
    private static final Logger LOG = LoggerFactory.getLogger(LoginCodeCleanupJob.class);

    private final JdbcClient jdbc;
    private final Clock clock;

    public LoginCodeCleanupJob(@Lazy JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Scheduled(cron = "0 25 3 * * *", zone = "UTC")
    @SchedulerLock(name = "login-code-cleanup", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** How many were deleted. */
    public int runOnce() {
        int deleted = jdbc.sql("select purge_expired_login_codes(:now)")
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).query(Integer.class).single();
        LOG.info("login code cleanup deleted={}", deleted);
        return deleted;
    }
}
