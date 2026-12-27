package br.com.ctcore.trial;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.subscription.OrganizationsInService;
import java.time.Clock;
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

/**
 * RN-LGP-07: the trial class request that did not become an enrollment loses its personal data when the organization's term ends, on the unit's date.
 * It cannot be undone, so in doubt the request stays: only the listed situations, only a positive term, and never with an enrollment of the same phone.
 * The audit and the log carry identifiers only. An organization that fails is tried again in the next run.
 */
@Component
public class TrialRetentionJob {
    private static final Logger LOG = LoggerFactory.getLogger(TrialRetentionJob.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    /**
     * DONE and NO_SHOW count from the class date, which does not exist yet (#157): they enter with it. The enrollment with the same phone within 60 days
     * is a conversion (RN-AEX-06) not linked yet (#158); it protects while the student is identified.
     */
    private static final String DUE = "unit u, organization_settings os where t.organization_id = :org and t.anonymized_at is null "
            + "and u.organization_id = t.organization_id and u.id = t.unit_id and os.organization_id = t.organization_id "
            + "and t.status in ('RECEIVED', 'NO_RESPONSE', 'CANCELED') and os.trial_retention_months > 0 "
            + "and (t.created_at at time zone u.timezone)::date + make_interval(months => os.trial_retention_months) "
            + "<= (cast(:now as timestamptz) at time zone u.timezone)::date "
            + "and not exists (select 1 from enrollment_modality m join student s on s.organization_id = m.organization_id and s.id = m.student_id "
            + "where m.organization_id = t.organization_id and s.anonymized_at is null "
            + "and m.started_at between t.created_at and t.created_at + interval '60 days' "
            + "and (s.phone = t.phone or s.pending_guardian_phone = t.phone or exists (select 1 from student_guardian sg join guardian g "
            + "on g.organization_id = sg.organization_id and g.id = sg.guardian_id "
            + "where sg.organization_id = s.organization_id and sg.student_id = s.id and g.phone = t.phone)))";

    private record Done(UUID id, UUID unitId) {}

    private final OrganizationsInService organizations;
    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final AuditService audit;
    private final Clock clock;

    public TrialRetentionJob(OrganizationsInService organizations, @Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, AuditService audit,
            Clock clock) {
        this.organizations = organizations;
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.audit = audit;
        this.clock = clock;
    }

    @Scheduled(cron = "0 30 4 * * *", zone = "UTC")
    @SchedulerLock(name = "trial-retention", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Returns how many requests were anonymized. */
    public int runOnce() {
        int total = 0;
        for (UUID org : organizations.ids()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                total += transactions.execute(() -> anonymize(org));
            } catch (RuntimeException e) {
                LOG.error("trial retention failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        LOG.info("trial retention anonymized={}", total);
        return total;
    }

    /**
     * The first query waits for whoever is changing a request; the update is another statement, so it checks every condition again, already seeing what
     * they saved (the situation and the enrollment). Update and audit in the same transaction.
     */
    private int anonymize(UUID org) {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        List<UUID> candidates = jdbc.sql("select t.id from trial_request t, " + DUE + " order by t.id for update of t")
                .param("org", org).param("now", now).query(UUID.class).list();
        if (candidates.isEmpty()) return 0;
        List<Done> done = jdbc.sql("update trial_request t set contact_name = null, phone = null, child_name = null, child_age = null, message = null, "
                + "anonymized_at = :now from " + DUE + " and t.id in (:ids) returning t.id, t.unit_id")
                .param("org", org).param("now", now).param("ids", candidates)
                .query((rs, n) -> new Done(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).list();
        for (Done d : done) {
            audit.record(new AuditEntry(SYSTEM, "trial_request.anonymized", "trial_request", d.id().toString(), d.unitId(), null, null, null, null));
        }
        return done.size();
    }
}
