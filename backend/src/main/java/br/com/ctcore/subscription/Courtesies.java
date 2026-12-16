package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-ASS-13 (D7): a cortesia soma os dias a partir do maior entre hoje, o fim do ciclo e a cortesia vigente; o ciclo desloca, então a próxima fatura só nasce depois
 * dela, e a fatura em aberto ganha os mesmos dias de vencimento. Serviço do painel da plataforma (Sprint 15).
 */
@Service
public class Courtesies {
    static final int MAX_DAYS = 365;

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Subscriptions subscriptions;
    private final AuditService audit;
    private final Clock clock;

    public Courtesies(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Subscriptions subscriptions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.subscriptions = subscriptions;
        this.audit = audit;
        this.clock = clock;
    }

    /** Devolve o dia em que a cortesia termina (a fatura seguinte nasce nele). */
    public LocalDate grant(UUID org, int days, AuditActor actor) {
        if (days < 1 || days > MAX_DAYS) throw new ApiValidationException("days", "de 1 a " + MAX_DAYS);
        return Scope.run(transactions, org, () -> {
            Subscriptions.Row row = subscriptions.load(org, true).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            LocalDate from = Subscriptions.today(clock);
            if (row.cycleEnd().isAfter(from)) from = row.cycleEnd();
            if (row.courtesyUntil() != null && row.courtesyUntil().isAfter(from)) from = row.courtesyUntil();
            LocalDate until = from.plusDays(days);
            jdbc.sql("update subscription set courtesy_until = :u, cycle_end = :u, cycle_anchor_day = :a where organization_id = :o").param("u", until)
                    .param("a", until.getDayOfMonth()).param("o", org).update();
            jdbc.sql("update subscription_invoice set due_date = due_date + :d where organization_id = :o and status = 'OPEN'").param("d", days).param("o", org).update();
            audit.record(new AuditEntry(actor, "subscription.courtesy_granted", "subscription", org.toString(), null, null, Map.of("days", days, "until", until.toString()), null, null));
            subscriptions.refresh(org, actor, null);
            return until;
        });
    }
}
