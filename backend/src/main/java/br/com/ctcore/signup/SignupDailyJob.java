package br.com.ctcore.signup;

import br.com.ctcore.identity.AccountMailer;
import br.com.ctcore.integration.PaymentGateway;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * RN-CAD-04 (issue 148): daily task of the pending sign-ups. 1) settles the charges waiting for the provider (an approved one activates, even if the sign-up already
 * expired), 2) sends the reminder of the 1st and of the 5th day, once each, to confirmed e-mails, 3) erases what expired without payment, with its sends, acceptances
 * and charges. One failure goes to the log and does not stop the others.
 */
@Component
public class SignupDailyJob {
    private static final Logger LOG = LoggerFactory.getLogger(SignupDailyJob.class);
    private static final Duration FIRST = Duration.ofHours(24);
    private static final Duration FIFTH = Duration.ofHours(120);

    private record Pending(UUID id, String email, OffsetDateTime createdAt, OffsetDateTime expiresAt, boolean first, boolean fifth) {}

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final SignupFirstInvoice invoices;
    private final AccountMailer mailer;
    private final PaymentGateway gateway;

    SignupDailyJob(@org.springframework.context.annotation.Lazy JdbcClient jdbc, @org.springframework.context.annotation.Lazy PlatformTransactionManager manager, Clock clock, SignupFirstInvoice invoices,
            AccountMailer mailer, PaymentGateway gateway) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(manager);
        this.clock = clock;
        this.invoices = invoices;
        this.mailer = mailer;
        this.gateway = gateway;
    }

    @Scheduled(cron = "0 30 3 * * *", zone = "America/Sao_Paulo")
    @SchedulerLock(name = "signup-daily", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos cadastros vencidos foram apagados. */
    public int runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        for (UUID id : jdbc.sql("select distinct c.signup_id from signup_charge c join signup s on s.id = c.signup_id where c.status in ('PENDING', 'PAID') and s.activated_at is null")
                .query(UUID.class).list()) {
            try {
                invoices.settle(id);
            } catch (RuntimeException e) {
                LOG.error("signup settle failed id={} cause={}", id, e.getClass().getSimpleName());
            }
        }
        for (Pending p : jdbc.sql("select id, email, created_at, expires_at, reminder1_sent_at is not null, reminder5_sent_at is not null from signup "
                + "where activated_at is null and email_confirmed_at is not null and expires_at > :now").param("now", now)
                .query((rs, n) -> new Pending(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, OffsetDateTime.class), rs.getObject(4, OffsetDateTime.class),
                        rs.getBoolean(5), rs.getBoolean(6))).list()) {
            Duration age = Duration.between(p.createdAt(), now);
            boolean fifth = age.compareTo(FIFTH) >= 0 && !p.fifth();
            boolean first = !fifth && age.compareTo(FIRST) >= 0 && age.compareTo(FIFTH) < 0 && !p.first();
            if (!fifth && !first) continue;
            try {
                mailer.signupReminder(p.email(), p.id(), (int) Math.max(1, ChronoUnit.DAYS.between(now, p.expiresAt())));
                jdbc.sql("update signup set " + (fifth ? "reminder5_sent_at" : "reminder1_sent_at") + " = :now where id = :id").param("now", now).param("id", p.id()).update();
            } catch (RuntimeException e) {
                LOG.error("signup reminder failed id={} cause={}", p.id(), e.getClass().getSimpleName());
            }
        }
        int erased = 0;
        for (UUID id : jdbc.sql("select id from signup where activated_at is null and expires_at <= :now").param("now", now).query(UUID.class).list()) {
            try {
                for (String charge : jdbc.sql("select gateway_charge_id from signup_charge where signup_id = :id and status = 'PENDING' and gateway_charge_id is not null")
                        .param("id", id).query(String.class).list()) {
                    try {
                        gateway.expire(charge); // best effort: the charge must not be paid after the sign-up is gone
                    } catch (RuntimeException ignored) {
                        // already decided at the provider
                    }
                }
                tx.executeWithoutResult(s -> {
                    for (String table : List.of("signup_charge", "signup_acceptance", "signup_confirmation")) {
                        jdbc.sql("delete from " + table + " where signup_id = :id").param("id", id).update();
                    }
                    jdbc.sql("delete from signup where id = :id and activated_at is null").param("id", id).update();
                });
                erased++;
            } catch (RuntimeException e) {
                LOG.error("signup erase failed id={} cause={}", id, e.getClass().getSimpleName());
            }
        }
        return erased;
    }
}
