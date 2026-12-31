package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.billing.Charges;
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
 * RN-INA-13 (#1277): na data de volta, a partir de 0h no fuso da unidade, a modalidade pausada volta sozinha. Roda de hora em hora e recupera o dia que
 * perdeu. Não pergunta se a função Pausa está ligada (D1): quem já está pausado volta na data.
 */
@Component
public class PauseReturnJob {
    private static final Logger LOG = LoggerFactory.getLogger(PauseReturnJob.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    /** As linhas de {@code enrollment_modality em} cuja data de volta chegou no fuso da unidade. */
    private static final String DUE = " from enrollment_pause ep join enrollment_modality em on em.organization_id = ep.organization_id and em.id = ep.enrollment_modality_id "
            + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
            + "where ep.organization_id = :org and ep.ended_on is null and em.status = 'PAUSED' and ep.returns_on <= " + Charges.today("u");

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final Reactivation reactivation;
    private final Clock clock;

    public PauseReturnJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, Reactivation reactivation,
            Clock clock) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.reactivation = reactivation;
        this.clock = clock;
    }

    @Scheduled(cron = "0 1 * * * *", zone = "UTC")
    @SchedulerLock(name = "pause-return", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantas modalidades voltaram; a falha de um aluno não impede os demais. */
    public int runOnce() {
        int total = 0;
        for (UUID org : organizations.ids()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
                List<UUID> students = transactions.execute(() -> jdbc.sql("select distinct ep.student_id" + DUE).param("org", org).param("now", now)
                        .query(UUID.class).list());
                for (UUID student : students) total += bringBack(org, student, now);
            } catch (RuntimeException e) {
                LOG.error("pause return job failed org={}", org, e);
            }
        }
        return total;
    }

    /** Uma transação por aluno, com a trava do bloqueio e do pagamento. */
    private int bringBack(UUID org, UUID student, OffsetDateTime now) {
        try {
            List<Reactivation.Line> back = transactions.execute(() -> {
                jdbc.sql("select 1 from student where organization_id = :org and id = :s for no key update").param("org", org).param("s", student)
                        .query(Integer.class).single();
                List<UUID> rows = jdbc.sql("select em.id" + DUE + " and ep.student_id = :s").param("org", org).param("s", student).param("now", now)
                        .query(UUID.class).list();
                return reactivation.bringBack(org, rows, null, SYSTEM, null, null);
            });
            reactivation.notifyPauseEnded(org, back);
            return back.size();
        } catch (RuntimeException e) {
            LOG.error("pause return failed org={} student={}", org, student, e);
            return 0;
        }
    }
}
