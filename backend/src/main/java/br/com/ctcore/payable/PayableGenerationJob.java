package br.com.ctcore.payable;

import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.isolation.OrganizationTransactions;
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
 * RN-CPG-03: tarefa diária (02:00 de Brasília) que garante a conta do mês corrente (fuso da unidade) das contas fixas e variáveis de cada unidade ativa. Uma transação
 * por unidade; a unidade com falha vai para o log e não impede as demais. A academia com a função desligada é pulada (RN-ORG-18).
 */
@Component
public class PayableGenerationJob {
    private static final Logger LOG = LoggerFactory.getLogger(PayableGenerationJob.class);

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final RecurringPayables recurring;
    private final AcademyFunctions functions;

    public PayableGenerationJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, RecurringPayables recurring, AcademyFunctions functions) {
        this.functions = functions;
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.recurring = recurring;
    }

    @Scheduled(cron = "0 0 2 * * *", zone = "America/Sao_Paulo")
    @SchedulerLock(name = "payable-monthly-generation", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Quantas contas nasceram em todas as unidades. */
    public int runOnce() {
        int total = 0;
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            List<UUID> units = transactions.provision(org, () -> jdbc.sql("select id from unit where organization_id = :org and active order by id").param("org", org)
                    .query(UUID.class).list());
            for (UUID unit : units) {
                try {
                    total += transactions.provision(org, () -> functions.isOn(org, AcademyFunction.PAYABLES) ? recurring.runUnit(org, unit) : 0);
                } catch (RuntimeException e) {
                    LOG.error("payable generation failed org={} unit={}", org, unit, e);
                }
            }
        }
        return total;
    }
}
