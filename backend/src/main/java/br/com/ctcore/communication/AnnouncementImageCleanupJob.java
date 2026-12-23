package br.com.ctcore.communication;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.storage.FileStorage;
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
 * RN-COM-05 (issue 911): o comunicado não tem imagem; apaga do armazenamento as que sobraram, inclusive as enviadas que nunca viraram comunicado. Roda
 * também logo após subir (o staging dorme de noite) e pode sair depois de ter rodado em todos os ambientes. O log nunca leva o nome do arquivo.
 */
@Component
public class AnnouncementImageCleanupJob {
    private static final Logger LOG = LoggerFactory.getLogger(AnnouncementImageCleanupJob.class);
    private static final String PREFIX = "announcement-";
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    private final OrganizationTransactions transactions;
    private final FileStorage storage;
    private final AuditService audit;
    private final JdbcClient jdbc;

    public AnnouncementImageCleanupJob(@Lazy OrganizationTransactions transactions, @Lazy FileStorage storage, AuditService audit, @Lazy JdbcClient jdbc) {
        this.transactions = transactions;
        this.storage = storage;
        this.audit = audit;
        this.jdbc = jdbc;
    }

    @Scheduled(initialDelayString = "PT1M", fixedDelayString = "P1D")
    @SchedulerLock(name = "communication-announcement-image-cleanup", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos arquivos foram apagados. */
    public int runOnce() {
        int total = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                total += purge(org);
            } catch (RuntimeException e) {
                LOG.error("announcement image cleanup failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        LOG.info("announcement image cleanup deleted={}", total);
        return total;
    }

    private int purge(UUID org) {
        int done = 0;
        for (String name : storage.list(PREFIX)) {
            try {
                // A auditoria e a exclusão valem juntas: se o arquivo não sai, a entrada é desfeita.
                transactions.execute(() -> {
                    audit.record(new AuditEntry(SYSTEM, "announcement.image.removed", "announcement", name, null, Map.of("image", name), Map.of(), null, null));
                    storage.delete(name);
                    return null;
                });
                done++;
            } catch (RuntimeException e) {
                LOG.error("announcement image cleanup failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        return done;
    }
}
