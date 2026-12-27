package br.com.ctcore.signup;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * RN-CAD-07 (issue 149, D5): welcome e-mails to the active Coordinators on day 0, 2 and 5 after the activation, each at most once and only if its step
 * is not done. One transaction per organization, the column reserved before sending; a failure in one does not stop the others.
 */
@Component
public class OnboardingMailJob {
    private static final Logger LOG = LoggerFactory.getLogger(OnboardingMailJob.class);
    private static final Duration SECOND = Duration.ofHours(48);
    private static final Duration FIFTH = Duration.ofHours(120);

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final EmailService email;
    private final Clock clock;
    private final String link;

    public OnboardingMailJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, EmailService email, Clock clock,
            @Value("${ctcore.app.base-url}") String baseUrl) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.email = email;
        this.clock = clock;
        this.link = baseUrl.replaceAll("/+$", "") + "/assistente";
    }

    @Scheduled(fixedDelayString = "PT15M", initialDelayString = "PT1M")
    @SchedulerLock(name = "onboarding-mail", lockAtMostFor = "PT10M")
    public void run() {
        runOnce();
    }

    /** Quantidade de e-mails enviados. */
    public int runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        int sent = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try {
                sent += transactions.provision(org, () -> remind(org, now));
            } catch (RuntimeException e) {
                LOG.error("onboarding e-mail failed org={} error={}", org, e.getClass().getSimpleName());
            }
        }
        return sent;
    }

    private int remind(UUID org, OffsetDateTime now) {
        OffsetDateTime born = jdbc.sql("select created_at from onboarding where organization_id = :o "
                + "and (welcome_sent_at is null or day2_sent_at is null or day5_sent_at is null)").param("o", org)
                .query(OffsetDateTime.class).optional().orElse(null);
        if (born == null) return 0;
        Duration age = Duration.between(born, now);
        int sent = 0;
        if (reserve(org, "welcome_sent_at", now)) sent += send(org, EmailTemplate.ONBOARDING_WELCOME);
        boolean late = age.compareTo(FIFTH) >= 0;
        // a day 2 that is due together with day 5 is only marked, never sent late
        if (age.compareTo(SECOND) >= 0 && reserve(org, "day2_sent_at", now) && !late && !exists(org, "select 1 from plan where organization_id = :o "
                + "and exists (select 1 from training_class where organization_id = :o)")) {
            sent += send(org, EmailTemplate.ONBOARDING_CLASSES);
        }
        if (late && reserve(org, "day5_sent_at", now) && !exists(org, "select 1 from payment_account where organization_id = :o and reference is not null")) {
            sent += send(org, EmailTemplate.ONBOARDING_PAYMENT);
        }
        return sent;
    }

    private boolean reserve(UUID org, String column, OffsetDateTime now) {
        return jdbc.sql("update onboarding set " + column + " = :now where organization_id = :o and " + column + " is null")
                .param("now", now).param("o", org).update() == 1;
    }

    private boolean exists(UUID org, String query) {
        return jdbc.sql("select exists (" + query + ")").param("o", org).query(Boolean.class).single();
    }

    private int send(UUID org, EmailTemplate template) {
        var to = jdbc.sql("select a.email from account_link l join account a on a.id = l.account_id "
                + "where l.organization_id = :o and l.role = 'COORDINATOR' and l.status = 'ACTIVE'").param("o", org).query(String.class).list();
        to.forEach(address -> email.sendUnfiltered(org, address, template, link));
        return to.size();
    }
}
