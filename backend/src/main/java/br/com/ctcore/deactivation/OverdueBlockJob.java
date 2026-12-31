package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.BlockedCharges;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.subscription.OrganizationsInService;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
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
 * RF-INA-03, RN-INA-01, 02: bloqueia a modalidade cuja cobrança chegou à data de bloqueio. Roda de hora em hora e, em cada unidade, só a partir das 6h
 * do fuso dela (issue 111, D2). Na mesma passada, atualiza o alerta de quem não bloqueia ({@link UnpaidAlerts}, #1275).
 */
@Component
public class OverdueBlockJob {
    private static final Logger LOG = LoggerFactory.getLogger(OverdueBlockJob.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    /**
     * A modalidade de alias {@code m} tem cobrança que já chegou à data de bloqueio e a unidade dela já passou das 6h. A que a data mínima da academia segura
     * ainda exige o aviso enviado: com o sistema parado ou a conta fora, ninguém é bloqueado por ligar o bloqueio antes de saber (#1275).
     */
    private static final String DUE = "exists (select 1 from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
            + "join unit_settings us on us.organization_id = c.organization_id and us.unit_id = c.unit_id "
            + "join organization_settings os on os.organization_id = c.organization_id "
            + "where c.organization_id = m.organization_id and c.enrollment_modality_id = m.id and " + Charges.blocking()
            + " and " + Charges.today("u") + " >= " + Charges.BLOCK_DATE + " and (not " + Charges.HELD_BY_FLOOR + " or " + Charges.WARNED_SINCE_FLOOR + ")"
            + " and extract(hour from cast(:now as timestamptz) at time zone u.timezone) >= 6)";

    /** {@code today}: o dia da unidade no instante do bloqueio. */
    private record Blocked(UUID row, UUID unit, LocalDate today) {}

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final AuditService audit;
    private final SituationNotice notice;
    private final UnpaidAlerts alerts;
    private final BlockedCharges charges;
    private final Clock clock;

    public OverdueBlockJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, AuditService audit, SituationNotice notice,
            UnpaidAlerts alerts, BlockedCharges charges, Clock clock) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.audit = audit;
        this.notice = notice;
        this.alerts = alerts;
        this.charges = charges;
        this.clock = clock;
    }

    @Scheduled(cron = "0 5 * * * *", zone = "UTC")
    @SchedulerLock(name = "overdue-block", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantas modalidades foram bloqueadas; uma organização com falha não impede as demais. */
    public int runOnce() {
        int total = 0;
        for (UUID org : organizations.ids()) {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
                OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
                List<UUID> students = transactions.execute(() -> jdbc.sql("select distinct m.student_id from enrollment_modality m where m.organization_id = :org "
                        + "and m.status = 'ACTIVE' and " + DUE).param("org", org).param("now", now).query(UUID.class).list());
                List<SituationNotice.Line> told = new ArrayList<>();
                try {
                    for (UUID student : students) {
                        List<Blocked> blocked = transactions.execute(() -> block(org, student, now));
                        total += blocked.size();
                        blocked.forEach(b -> told.add(new SituationNotice.Line(student, b.row())));
                    }
                } finally {
                    // Issue 1289: um e-mail por pessoa na rodada; o que já foi bloqueado avisa mesmo se um aluno seguinte falhar.
                    notice.send(org, told, SituationNotice.Change.BLOCKED);
                }
                alerts.refresh(org, now);
            } catch (RuntimeException e) {
                LOG.error("overdue block job failed org={}", org, e);
            }
        }
        return total;
    }

    /** Uma transação por aluno; a trava é a mesma da reativação, para pagamento e bloqueio simultâneos não deixarem pago e bloqueado. */
    private List<Blocked> block(UUID org, UUID student, OffsetDateTime now) {
        jdbc.sql("select 1 from student where organization_id = :org and id = :s for no key update").param("org", org).param("s", student)
                .query(Integer.class).single();
        List<Blocked> blocked = jdbc.sql("update enrollment_modality m set status = 'BLOCKED_OVERDUE', blocked_at = :now where m.organization_id = :org and m.student_id = :s "
                + "and m.status = 'ACTIVE' and " + DUE + " returning m.id, m.unit_id, (select " + Charges.today("u") + " from unit u where u.id = m.unit_id)")
                .param("org", org).param("s", student).param("now", now)
                .query((rs, n) -> new Blocked(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, LocalDate.class))).list();
        for (Blocked b : blocked) {
            audit.record(new AuditEntry(SYSTEM, "student.modality_blocked", "student", student.toString(), b.unit(), Map.of("status", "ACTIVE"),
                    Map.of("status", "BLOCKED_OVERDUE", "modalityRowId", b.row().toString()), null, null));
            notice.record(org, student, b.row(), SituationNotice.Change.BLOCKED);
            charges.cancelNotStarted(org, b.row(), b.today(), SYSTEM, null);
        }
        return blocked;
    }
}
