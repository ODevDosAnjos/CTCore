package br.com.ctcore.signup;

import br.com.ctcore.identity.AccountMailer;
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
 * RN-CAD-04 (issue 148): daily task of the pending sign-ups. 1) settles the payments waiting for the provider (an approved one activates, even if the sign-up already
 * expired; a pending bank slip keeps it until the slip is due, D9 of issue 1005), 2) sends the reminder of the 1st and of the 5th day, once each, to confirmed e-mails, except
 * where the payment would be refused (RN-CAD-02, RN-CAD-03), 3) erases what expired without payment, with its sends, acceptances and charges, once no money is left to give back.
 * One failure goes to the log and does not stop the others.
 */
@Component
public class SignupDailyJob {
    private static final Logger LOG = LoggerFactory.getLogger(SignupDailyJob.class);
    private static final Duration FIRST = Duration.ofHours(24);
    private static final Duration FIFTH = Duration.ofHours(120);

    /** Dinheiro aprovado do cadastro {@code s} que ainda não voltou a quem pagou (RN-PAG-19): apagado, o alerta do painel perderia o nome e a devolução não seria vista. */
    private static final String MONEY_TO_RETURN = "exists (select 1 from signup_charge c join provider_payment pp on pp.reference = c.id "
            + "where c.signup_id = s.id and pp.duplicate and pp.status = 'APPROVED')";

    private record Pending(UUID id, String email, OffsetDateTime createdAt, OffsetDateTime expiresAt, boolean first, boolean fifth) {}

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final SignupFirstInvoice invoices;
    private final AccountMailer mailer;

    SignupDailyJob(@org.springframework.context.annotation.Lazy JdbcClient jdbc, @org.springframework.context.annotation.Lazy PlatformTransactionManager manager, Clock clock, SignupFirstInvoice invoices,
            AccountMailer mailer) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(manager);
        this.clock = clock;
        this.invoices = invoices;
        this.mailer = mailer;
    }

    @Scheduled(cron = "0 30 3 * * *", zone = "America/Sao_Paulo")
    @SchedulerLock(name = "signup-daily", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos cadastros vencidos foram apagados. */
    public int runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        invoices.reconcile();
        for (Pending p : jdbc.sql("select id, email, created_at, expires_at, reminder1_sent_at is not null, reminder5_sent_at is not null from signup s "
                + "where activated_at is null and email_confirmed_at is not null and expires_at > :now and (" + SignupActivation.REFUSAL + ") is null").param("now", now)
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
        for (UUID id : jdbc.sql("select id from signup s where activated_at is null and expires_at <= :now and not " + SignupFirstInvoice.PENDING_BOLETO + " and not " + MONEY_TO_RETURN)
                .param("now", now).param("today", invoices.today()).query(UUID.class).list()) {
            try {
                for (String checkout : jdbc.sql("select checkout_id from signup_charge where signup_id = :id and status = 'PENDING' and checkout_id is not null")
                        .param("id", id).query(String.class).list()) {
                    invoices.cancel(checkout); // the link must not be paid after the sign-up is gone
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
