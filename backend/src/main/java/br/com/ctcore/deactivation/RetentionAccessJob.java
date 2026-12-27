package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.LinkService;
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
 * RN-INA-09: o ex-aluno sem débito mantém o acesso pelo prazo da organização, contado do último encerramento; depois o vínculo de Aluno ou Responsável é
 * desligado, sem apagar dados. O responsável só é desligado quando todos os alunos dele se enquadram. Nova matrícula religa o que este prazo desligou.
 */
@Component
public class RetentionAccessJob {
    private static final Logger LOG = LoggerFactory.getLogger(RetentionAccessJob.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    /** Cada vínculo ativo de portal com os alunos dele. */
    private static final String LINKED = "select l.id as link_id, s.id as student_id from account_link l join student s on s.organization_id = l.organization_id "
            + "and s.account_id = l.account_id where l.organization_id = :org and l.role = 'STUDENT' and l.status = 'ACTIVE' "
            + "union select l.id, sg.student_id from account_link l join guardian g on g.organization_id = l.organization_id and g.account_id = l.account_id "
            + "join student_guardian sg on sg.organization_id = g.organization_id and sg.guardian_id = g.id "
            + "where l.organization_id = :org and l.role = 'GUARDIAN' and l.status = 'ACTIVE'";

    /** Ex-aluno sem cobrança em aberto e encerrado há pelo menos o prazo, na data da unidade de cadastro. Sem modalidade nenhuma: falso. */
    private static final String EXPIRED = "not exists (select 1 from enrollment_modality m where m.organization_id = s.organization_id and m.student_id = s.id "
            + "and m.status <> 'ENDED') and not exists (select 1 from charge c where c.organization_id = s.organization_id and c.student_id = s.id "
            + "and c.status in ('OPEN', 'IN_REVIEW')) and coalesce(((select max(m.ended_at) from enrollment_modality m where m.organization_id = s.organization_id "
            + "and m.student_id = s.id) at time zone u.timezone)::date + make_interval(months => os.former_student_retention_months) "
            + "<= (cast(:now as timestamptz) at time zone u.timezone)::date, false)";

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final LinkService links;
    private final AuditService audit;
    private final Clock clock;

    public RetentionAccessJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, LinkService links, AuditService audit, Clock clock) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.links = links;
        this.audit = audit;
        this.clock = clock;
    }

    @Scheduled(cron = "0 15 4 * * *", zone = "UTC")
    @SchedulerLock(name = "student-retention-access", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos vínculos foram desligados; uma organização com falha não impede as demais. */
    public int runOnce() {
        int total = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                total += transactions.execute(() -> endExpired(org));
            } catch (RuntimeException e) {
                LOG.error("retention access job failed org={}", org, e);
            }
        }
        return total;
    }

    private int endExpired(UUID org) {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        List<UUID> expired = jdbc.sql("select x.link_id from (" + LINKED + ") x join student s on s.organization_id = :org and s.id = x.student_id "
                + "join unit u on u.organization_id = s.organization_id and u.id = s.registered_unit_id "
                + "join organization_settings os on os.organization_id = s.organization_id group by x.link_id having bool_and(" + EXPIRED + ")")
                .param("org", org).param("now", now).query(UUID.class).list();
        for (UUID link : expired) {
            links.endInScope(SYSTEM, org, link);
            jdbc.sql("update account_link set retention_ended_at = :now where organization_id = :org and id = :id").param("now", now).param("org", org)
                    .param("id", link).update();
        }
        return expired.size();
    }

    /** Dentro da transação da organização, na matrícula nova: religa só os vínculos deste aluno (e dos responsáveis dele) que o prazo desligou. */
    public void restore(UUID org, AuditActor actor, UUID studentId) {
        List<UUID> restored = jdbc.sql("update account_link set status = 'ACTIVE', ends_on = null, retention_ended_at = null "
                + "where organization_id = :org and status = 'ENDED' and retention_ended_at is not null and ("
                + "(role = 'STUDENT' and account_id in (select account_id from student where organization_id = :org and id = :s)) or "
                + "(role = 'GUARDIAN' and account_id in (select g.account_id from student_guardian sg join guardian g on g.organization_id = sg.organization_id "
                + "and g.id = sg.guardian_id where sg.organization_id = :org and sg.student_id = :s))) returning id")
                .param("org", org).param("s", studentId).query(UUID.class).list();
        for (UUID link : restored) {
            audit.record(new AuditEntry(actor, "link.restored", "account_link", link.toString(), null, Map.of("status", "ENDED"), Map.of("status", "ACTIVE"), null, null));
        }
    }
}
