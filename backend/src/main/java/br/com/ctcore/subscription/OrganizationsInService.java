package br.com.ctcore.subscription;

import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-ASS-27: as organizações em que as tarefas que atingem alunos e responsáveis rodam: com unidade ativa e assinatura que não está Suspensa, Cancelada nem
 * Encerrada; sem assinatura, em serviço (D3 da 127). A situação é calculada com a data de hoje: a gravada só muda na tarefa das 03:00, depois da geração.
 */
@Component
public class OrganizationsInService {
    private static final Logger LOG = LoggerFactory.getLogger(OrganizationsInService.class);

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Subscriptions subscriptions;
    private final Clock clock;

    public OrganizationsInService(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Subscriptions subscriptions, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.subscriptions = subscriptions;
        this.clock = clock;
    }

    public List<UUID> ids() {
        LocalDate today = Subscriptions.today(clock);
        return jdbc.sql("select active_organization_ids()").query(UUID.class).list().stream().filter(org -> inService(org, today)).toList();
    }

    /** A mesma pergunta para uma organização só, dentro da transação dela ou fora. */
    public boolean inService(UUID org) {
        return inService(org, Subscriptions.today(clock));
    }

    /** A falha de uma organização a deixa fora desta rodada e não impede as outras. */
    private boolean inService(UUID org, LocalDate today) {
        try {
            return transactions.provision(org, () -> subscriptions.load(org, false)).map(row -> !SubscriptionSituation.of(today, row.facts()).blocksAll()).orElse(true);
        } catch (RuntimeException e) {
            LOG.error("subscription check failed org={} cause={}", org, e.getClass().getSimpleName());
            return false;
        }
    }
}
