package br.com.ctcore.storage;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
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
 * RN-LGP-08: apaga do armazenamento e do registro o arquivo de importação com 30 dias ou mais. O que falhar fica no registro e é tentado de novo
 * na rodada seguinte; uma organização com falha não impede as demais. O log leva só quantidade e tipo do erro, nunca o nome do arquivo.
 */
@Component
public class ImportFileRetentionJob {
    private static final Logger LOG = LoggerFactory.getLogger(ImportFileRetentionJob.class);
    public static final int RETENTION_DAYS = 30;
    static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    private record Expired(UUID id, String name) {}

    private final OrganizationTransactions transactions;
    private final FileStorage storage;
    private final AuditService audit;
    private final JdbcClient jdbc;
    private final Clock clock;

    public ImportFileRetentionJob(@Lazy OrganizationTransactions transactions, @Lazy FileStorage storage, AuditService audit, @Lazy JdbcClient jdbc, Clock clock) {
        this.transactions = transactions;
        this.storage = storage;
        this.audit = audit;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Scheduled(cron = "0 45 3 * * *", zone = "UTC")
    @SchedulerLock(name = "import-file-retention", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos arquivos foram apagados. */
    public int runOnce() {
        OffsetDateTime cutoff = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC).minusDays(RETENTION_DAYS);
        int total = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                total += purge(org, cutoff);
            } catch (RuntimeException e) {
                LOG.error("import file retention failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        LOG.info("import file retention deleted={}", total);
        return total;
    }

    private int purge(UUID org, OffsetDateTime cutoff) {
        List<Expired> due = transactions.execute(() -> jdbc.sql("select id, storage_name from import_file where organization_id = :org and created_at <= :cutoff order by created_at, id")
                .param("org", org).param("cutoff", cutoff).query((rs, n) -> new Expired(rs.getObject(1, UUID.class), rs.getString(2))).list());
        int done = 0;
        for (Expired file : due) {
            try {
                try {
                    storage.delete(file.name());
                } catch (FileStorage.NotFound gone) {
                    // já não está no armazenamento: só falta tirar do registro
                }
                transactions.execute(() -> jdbc.sql("delete from import_file where organization_id = :org and id = :id").param("org", org).param("id", file.id()).update());
                done++;
            } catch (RuntimeException e) {
                LOG.error("import file retention failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        if (done > 0) {
            int count = done;
            transactions.execute(() -> {
                audit.record(new AuditEntry(SYSTEM, "import_file.retention_purged", "import_file", org.toString(), null, null,
                        Map.of("count", count, "cutoff", cutoff.toString()), null, null));
                return null;
            });
        }
        return done;
    }
}
