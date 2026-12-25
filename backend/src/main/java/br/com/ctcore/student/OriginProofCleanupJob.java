package br.com.ctcore.student;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.storage.FileStorage;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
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
 * RN-LGP-13: apaga o comprovante de graduação de origem enviado há mais de 24 h e sem uso. Em uso é o que uma graduação
 * referencia ou um rascunho de matrícula cita. O que falhar é tentado de novo na rodada seguinte; o log não leva o nome do arquivo.
 */
@Component
public class OriginProofCleanupJob {
    private static final Logger LOG = LoggerFactory.getLogger(OriginProofCleanupJob.class);
    static final Duration UNUSED_FOR = Duration.ofHours(24);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    private final OrganizationTransactions transactions;
    private final FileStorage storage;
    private final AuditService audit;
    private final JdbcClient jdbc;
    private final Clock clock;

    public OriginProofCleanupJob(@Lazy OrganizationTransactions transactions, @Lazy FileStorage storage, AuditService audit, @Lazy JdbcClient jdbc, Clock clock) {
        this.transactions = transactions;
        this.storage = storage;
        this.audit = audit;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT1H")
    @SchedulerLock(name = "origin-proof-cleanup", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos arquivos foram apagados. */
    public int runOnce() {
        Instant cutoff = clock.instant().minus(UNUSED_FOR);
        int total = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                total += purge(org, cutoff);
            } catch (RuntimeException e) {
                LOG.error("origin proof cleanup failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        LOG.info("origin proof cleanup deleted={}", total);
        return total;
    }

    private int purge(UUID org, Instant cutoff) {
        int done = 0;
        for (var file : storage.listDated(OriginProof.PREFIX)) {
            if (!file.modifiedAt().isBefore(cutoff)) continue;
            try {
                // Conferido arquivo a arquivo, logo antes de apagar.
                if (used(org, file.name())) continue;
                try {
                    storage.delete(file.name());
                } catch (FileStorage.NotFound gone) {
                    // já saiu do armazenamento
                }
                done++;
            } catch (RuntimeException e) {
                LOG.error("origin proof cleanup failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        if (done > 0) {
            int count = done;
            transactions.execute(() -> {
                audit.record(new AuditEntry(SYSTEM, "student.origin_proof_purged", "origin_proof", org.toString(), null, null,
                        Map.of("count", count), null, null));
                return null;
            });
        }
        return done;
    }

    private boolean used(UUID org, String name) {
        return transactions.execute(() -> jdbc.sql("select exists(select 1 from student_graduation where organization_id = :org and proof_file = :name) "
                        + "or exists(select 1 from enrollment_draft where organization_id = :org and position(:name in data::text) > 0)")
                .param("org", org).param("name", name).query(Boolean.class).single());
    }
}
