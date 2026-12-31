package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.student.PayerEmail;
import br.com.ctcore.subscription.OrganizationsInService;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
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
 * RN-INA-13 (#1277): na data de volta, a partir de 0h no fuso da unidade, a modalidade pausada volta sozinha. Roda de hora em hora e recupera o dia que
 * perdeu. Na véspera, na hora dos lembretes, avisa quem paga, uma vez por data de volta. Não pergunta se a função Pausa está ligada (D1): quem já está
 * pausado volta na data.
 */
@Component
public class PauseReturnJob {
    private static final Logger LOG = LoggerFactory.getLogger(PauseReturnJob.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    /** As linhas de {@code enrollment_modality em} cuja data de volta chegou no fuso da unidade. */
    private static final String DUE = " from enrollment_pause ep join enrollment_modality em on em.organization_id = ep.organization_id and em.id = ep.enrollment_modality_id "
            + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
            + "where ep.organization_id = :org and ep.ended_on is null and em.status = 'PAUSED' and ep.returns_on <= " + Charges.today("u");

    /**
     * As pausas que terminam amanhã, na hora dos lembretes da unidade: uma vez por data (mudou a data, avisa de novo) e não no dia em que a pausa começou,
     * que já teve o e-mail dela.
     */
    private static final String EVE = " from enrollment_pause ep join enrollment_modality em on em.organization_id = ep.organization_id and em.id = ep.enrollment_modality_id "
            + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
            + "join unit_settings us on us.organization_id = em.organization_id and us.unit_id = em.unit_id "
            + "where ep.organization_id = :org and ep.ended_on is null and em.status = 'PAUSED' and ep.returns_on = " + Charges.today("u") + " + 1 "
            + "and ep.starts_on < " + Charges.today("u") + " and ep.eve_sent_for is distinct from ep.returns_on "
            + "and extract(hour from cast(:now as timestamptz) at time zone u.timezone) >= us.reminders_hour";

    private record Eve(UUID id, UUID student, UUID row, LocalDate returnsOn) {}

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final Reactivation reactivation;
    private final SituationNotice notice;
    private final PayerEmail payers;
    private final Clock clock;

    public PauseReturnJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, Reactivation reactivation,
            SituationNotice notice, PayerEmail payers, Clock clock) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.reactivation = reactivation;
        this.notice = notice;
        this.payers = payers;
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
                warnEve(org, now);
            } catch (RuntimeException e) {
                LOG.error("pause return job failed org={}", org, e);
            }
        }
        return total;
    }

    /** Uma transação por pessoa que paga: o que marca o aviso como feito grava junto o do portal e o e-mail na fila. */
    private void warnEve(UUID org, OffsetDateTime now) {
        List<Eve> due = transactions.execute(() -> jdbc.sql("select ep.id, ep.student_id, em.id, ep.returns_on" + EVE + " order by ep.student_id, em.id")
                .param("org", org).param("now", now)
                .query((rs, n) -> new Eve(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getObject(4, LocalDate.class))).list());
        Map<String, List<Eve>> groups = new LinkedHashMap<>();
        Map<String, String> addresses = new LinkedHashMap<>();
        for (Eve eve : due) {
            String address = payers.forStudent(org, eve.student()).map(String::strip).orElse(null);
            String key = address == null ? eve.id().toString() : address.toLowerCase(Locale.ROOT);
            groups.computeIfAbsent(key, k -> new ArrayList<>()).add(eve);
            if (address != null) addresses.put(key, address);
        }
        groups.forEach((key, own) -> {
            try {
                transactions.execute(() -> {
                    List<UUID> claimed = jdbc.sql("update enrollment_pause set eve_sent_for = returns_on where organization_id = :org and id in (:ids) "
                            + "and ended_on is null and eve_sent_for is distinct from returns_on returning id").param("org", org)
                            .param("ids", own.stream().map(Eve::id).toList()).query(UUID.class).list();
                    List<Eve> mine = own.stream().filter(e -> claimed.contains(e.id())).toList();
                    mine.forEach(e -> notice.recordPause(org, e.student(), e.row(), SituationNotice.Change.PAUSE_EVE, e.returnsOn()));
                    if (!mine.isEmpty() && addresses.containsKey(key)) {
                        notice.queuePause(org, addresses.get(key), mine.stream().map(e -> new SituationNotice.Pause(e.student(), e.row(), e.returnsOn(), null)).toList(),
                                SituationNotice.Change.PAUSE_EVE);
                    }
                    return null;
                });
            } catch (RuntimeException e) { // fica para a próxima hora, ainda na véspera
                LOG.error("pause eve notice failed org={} pauses={}", org, own.stream().map(Eve::id).toList(), e);
            }
        });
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
