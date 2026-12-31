package br.com.ctcore.billing;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.subscription.OrganizationsInService;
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
 * RN-COB-02: tarefa diária (02:00 de Brasília) que cria a mensalidade que vence nos próximos 10 dias de cada modalidade ativa, inclusive a que faltou quando a
 * tarefa ficou parada. Uma transação por aluno (tudo ou nada, RNF-13); o aluno ou a unidade com falha vai para o log e não impede os demais.
 */
@Component
public class ChargeGenerationJob {
    private static final Logger LOG = LoggerFactory.getLogger(ChargeGenerationJob.class);

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final MonthlyGeneration generation;

    public ChargeGenerationJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, MonthlyGeneration generation) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.generation = generation;
    }

    @Scheduled(cron = "0 0 2 * * *", zone = "America/Sao_Paulo")
    @SchedulerLock(name = "billing-monthly-generation", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    public MonthlyGeneration.Run runOnce() {
        MonthlyGeneration.Run total = new MonthlyGeneration.Run(0, 0, 0, 0);
        for (UUID org : organizations.ids()) {
            List<UUID> units = transactions.provision(org, () -> jdbc.sql("select id from unit where organization_id = :org and active order by id")
                    .param("org", org).query(UUID.class).list());
            for (UUID unit : units) {
                total = total.plus(runUnit(org, unit));
            }
        }
        return total;
    }

    private MonthlyGeneration.Run runUnit(UUID org, UUID unit) {
        MonthlyGeneration.Run done = new MonthlyGeneration.Run(0, 0, 0, 0);
        try {
            for (UUID student : transactions.provision(org, () -> generation.pendingStudents(org, unit))) {
                try {
                    done = done.plus(transactions.provision(org, () -> generation.runStudent(org, unit, student)));
                } catch (RuntimeException e) {
                    LOG.error("charge generation failed org={} unit={} student={}", org, unit, student, e);
                    done = done.plus(new MonthlyGeneration.Run(0, 0, 0, 1));
                }
            }
            MonthlyGeneration.Run run = done;
            transactions.provision(org, () -> {
                generation.record(org, unit, run);
                return null;
            });
        } catch (RuntimeException e) {
            LOG.error("charge generation failed org={} unit={}", org, unit, e);
            done = done.plus(new MonthlyGeneration.Run(0, 0, 0, 1));
        }
        return done;
    }
}
