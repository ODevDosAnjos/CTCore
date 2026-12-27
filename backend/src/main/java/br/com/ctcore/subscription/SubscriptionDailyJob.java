package br.com.ctcore.subscription;

import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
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
 * Tarefa diária da assinatura (03:00 de Brasília e na subida do servidor, D5): confirma os pagamentos na página do provedor, gera a fatura do ciclo novo com o pico do ciclo que fechou
 * (RN-ASS-22, D2), recalcula a situação e manda os avisos (RN-ASS-07, 13, D5). Uma transação por organização; a com falha vai para o log e não
 * impede as demais. Os avisos saem depois do commit.
 */
@Component
public class SubscriptionDailyJob {
    private static final Logger LOG = LoggerFactory.getLogger(SubscriptionDailyJob.class);
    private static final List<Integer> NOTICE_DAYS = List.of(7, 1);

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final Subscriptions subscriptions;
    private final InvoicePayments payments;
    private final SubscriptionNotices notices;
    private final Clock clock;

    public SubscriptionDailyJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, Subscriptions subscriptions,
            InvoicePayments payments, SubscriptionNotices notices, Clock clock) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.subscriptions = subscriptions;
        this.payments = payments;
        this.notices = notices;
        this.clock = clock;
    }

    @Scheduled(cron = "0 0 3 * * *", zone = "America/Sao_Paulo")
    @SchedulerLock(name = "subscription-daily", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantas organizações com assinatura foram processadas. */
    public int runOnce() {
        int done = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            try {
                List<Runnable> after = new ArrayList<>();
                payments.reconcile(org);
                if (Scope.run(transactions, org, () -> process(org, after))) {
                    done++;
                    after.forEach(Runnable::run);
                }
            } catch (RuntimeException e) {
                LOG.error("subscription daily failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        return done;
    }

    private boolean process(UUID org, List<Runnable> after) {
        Subscriptions.Row start = subscriptions.load(org, true).orElse(null);
        if (start == null) return false;
        LocalDate today = Subscriptions.today(clock);
        generate(org, subscriptions.load(org, false).orElseThrow(), today);
        Subscriptions.Transition moved = subscriptions.refresh(org, Subscriptions.SYSTEM, null);
        Subscriptions.Row row = subscriptions.load(org, false).orElseThrow();
        if (moved.changed() && moved.to() == SubscriptionSituation.OVERDUE) {
            UUID late = jdbc.sql("select id from subscription_invoice where organization_id = :o and status = 'OPEN' order by due_date limit 1").param("o", org).query(UUID.class).single();
            after.add(() -> notices.overdue(org, late));
        }
        SubscriptionSituation tomorrow = SubscriptionSituation.of(today.plusDays(1), row.facts());
        if (tomorrow != row.status()) after.add(() -> notices.statusChange(org, tomorrow, today.plusDays(1)));
        for (var invoice : jdbc.sql("select id, total_cents, due_date from subscription_invoice where organization_id = :o and status = 'OPEN' order by cycle_start").param("o", org)
                .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getLong(2), rs.getObject(3, LocalDate.class)}).list()) {
            int days = (int) ChronoUnit.DAYS.between(today, (LocalDate) invoice[2]);
            if (NOTICE_DAYS.contains(days)) after.add(() -> notices.invoiceDue(org, (UUID) invoice[0], days, (long) invoice[1], (LocalDate) invoice[2]));
        }
        if (row.courtesyUntil() != null) {
            int days = (int) ChronoUnit.DAYS.between(today, row.courtesyUntil());
            if (NOTICE_DAYS.contains(days)) after.add(() -> notices.courtesyEnding(org, row.courtesyUntil(), days));
        }
        return true;
    }

    /**
     * D2: no dia em que o ciclo novo começa nasce a fatura dele, com o pico do ciclo que fechou; com fatura em aberto, cancelamento ou suspensão pelo painel
     * (RN-ASS-26), não nasce outra.
     */
    private void generate(UUID org, Subscriptions.Row row, LocalDate today) {
        boolean canceling = row.cancelRequested() || row.canceledOn() != null;
        if (row.oldestOpenDue() != null || canceling || row.suspended() || today.isBefore(row.cycleEnd())) return;
        subscriptions.openCycle(org, row, row.cycleEnd(), row.anchorDay(), today);
    }
}
