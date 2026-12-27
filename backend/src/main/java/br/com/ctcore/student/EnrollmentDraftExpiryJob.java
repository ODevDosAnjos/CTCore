package br.com.ctcore.student;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * RN-LGP-14: apaga o rascunho de matrícula sem gravação há mais de 30 dias. A auditoria leva só a quantidade; o log não leva CPF nem conteúdo. A
 * organização que falhar é tentada de novo na rodada seguinte.
 */
@Component
public class EnrollmentDraftExpiryJob {
    private static final Logger LOG = LoggerFactory.getLogger(EnrollmentDraftExpiryJob.class);
    static final Duration IDLE_FOR = Duration.ofDays(30);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    private final OrganizationTransactions transactions;
    private final AuditService audit;
    private final JdbcClient jdbc;
    private final Clock clock;

    public EnrollmentDraftExpiryJob(@Lazy OrganizationTransactions transactions, AuditService audit, @Lazy JdbcClient jdbc, Clock clock) {
        this.transactions = transactions;
        this.audit = audit;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT24H")
    @SchedulerLock(name = "enrollment-draft-expiry", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos rascunhos foram apagados. */
    public int runOnce() {
        OffsetDateTime cutoff = OffsetDateTime.now(clock).minus(IDLE_FOR);
        int total = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                total += purge(org, cutoff);
            } catch (RuntimeException e) {
                LOG.error("enrollment draft expiry failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        LOG.info("enrollment draft expiry deleted={}", total);
        return total;
    }

    /** Apagar e auditar na mesma transação: sem auditoria, o rascunho fica para a próxima rodada. */
    private int purge(UUID org, OffsetDateTime cutoff) {
        return transactions.execute(() -> {
            int count = jdbc.sql("delete from enrollment_draft where organization_id = :org and updated_at < :cutoff")
                    .param("org", org).param("cutoff", cutoff).update();
            if (count > 0) {
                audit.record(new AuditEntry(SYSTEM, "student.enrollment_draft_purged", "enrollment_draft", org.toString(), null, null,
                        Map.of("count", count), null, null));
            }
            return count;
        });
    }
}
