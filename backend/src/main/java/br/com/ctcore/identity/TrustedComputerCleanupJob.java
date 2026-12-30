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

/** RN-ACE-31: deletes the expired trusted computers, only by the database function (the row-level security shows one account at a time). */
@Component
public class TrustedComputerCleanupJob {
    private static final Logger LOG = LoggerFactory.getLogger(TrustedComputerCleanupJob.class);

    private final JdbcClient jdbc;
    private final Clock clock;

    public TrustedComputerCleanupJob(@Lazy JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Scheduled(cron = "0 20 3 * * *", zone = "UTC")
    @SchedulerLock(name = "trusted-computer-cleanup", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** How many were deleted. */
    public int runOnce() {
        int deleted = jdbc.sql("select purge_expired_trusted_computers(:now)")
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).query(Integer.class).single();
        LOG.info("trusted computer cleanup deleted={}", deleted);
        return deleted;
    }
}
