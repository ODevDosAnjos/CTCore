package br.com.ctcore.audit;

import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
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
 * RN-AUD-04: apaga a auditoria com 5 anos ou mais, por organização, só pela função de banco {@code purge_expired_audit} (a tabela segue só de
 * inclusão para o resto). Cada rodada que apaga grava um registro da rotina, sem o conteúdo apagado; uma organização com falha não impede as demais.
 */
@Component
public class AuditRetentionJob {
    private static final Logger LOG = LoggerFactory.getLogger(AuditRetentionJob.class);
    public static final int RETENTION_YEARS = 5;
    static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    private final OrganizationTransactions transactions;
    private final AuditService audit;
    private final JdbcClient jdbc;
    private final Clock clock;

    public AuditRetentionJob(@Lazy OrganizationTransactions transactions, AuditService audit, @Lazy JdbcClient jdbc, Clock clock) {
        this.transactions = transactions;
        this.audit = audit;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Scheduled(cron = "0 30 3 * * *", zone = "UTC")
    @SchedulerLock(name = "audit-retention", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos registros foram apagados. */
    public int runOnce() {
        OffsetDateTime cutoff = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC).minusYears(RETENTION_YEARS);
        int total = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                total += transactions.execute(() -> purge(org, cutoff));
            } catch (RuntimeException e) {
                LOG.error("audit retention failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        LOG.info("audit retention deleted={}", total);
        return total;
    }

    private int purge(UUID org, OffsetDateTime cutoff) {
        int deleted = jdbc.sql("select purge_expired_audit(:org, :cutoff)").param("org", org).param("cutoff", cutoff).query(Integer.class).single();
        if (deleted > 0) {
            audit.record(new AuditEntry(SYSTEM, "audit.retention_purged", "audit_log", org.toString(), null, null,
                    Map.of("count", deleted, "cutoff", cutoff.toString()), null, null));
        }
        return deleted;
    }
}
