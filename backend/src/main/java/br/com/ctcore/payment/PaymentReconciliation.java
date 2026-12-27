package br.com.ctcore.payment;

import br.com.ctcore.billing.Charges;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.OffsetDateTime;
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
 * RN-PAG-12 (D12): consulta o provedor pelas nossas tentativas e aplica a mesma confirmação do aviso, que baixa o que faltou e abre o alerta de
 * divergência. De hora em hora, as pendentes dos últimos 7 dias; de madrugada, as criadas ou resolvidas ontem (data da unidade) e as que têm alerta
 * aberto, de qualquer idade (issue 1191). O erro de uma tentativa vai ao log sem dado pessoal e não impede as outras.
 */
@Component
public class PaymentReconciliation {
    private static final Logger LOG = LoggerFactory.getLogger(PaymentReconciliation.class);
    private static final String YESTERDAY = Charges.today("u") + " - 1";

    /**
     * RN-PNL-05 (issue 1191): alerta aberto. Fica fora a tentativa com caso já fechado de um pagamento que não chegou a ser gravado: a consulta daria baixa em dinheiro
     * que a gestão já devolveu ou usou como crédito; o alerta dela sai quando o último caso fecha.
     */
    private static final String OPEN_ALERT = "exists (select 1 from payment_alert pa where pa.attempt_id = a.id and pa.kind in ('WEBHOOK_FAILURE', 'DIVERGENCE') and pa.resolved_at is null) "
            + "and not exists (select 1 from payment_duplicate d where d.attempt_id = a.id and d.status <> 'OPEN' "
            + "and not exists (select 1 from provider_payment pp where pp.provider_payment_id = d.provider_id))";

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final PaymentConfirmations confirmations;
    private final PaymentGateway gateway;
    private final Clock clock;
    private final List<PaymentOwner> owners;

    public PaymentReconciliation(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, PaymentConfirmations confirmations,
            PaymentGateway gateway, Clock clock, List<PaymentOwner> owners) {
        this.owners = owners;
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.confirmations = confirmations;
        this.gateway = gateway;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "PT1H", initialDelayString = "PT2M")
    @SchedulerLock(name = "payment-reconciliation-hourly", lockAtMostFor = "PT30M")
    public void hourly() {
        runHourly();
    }

    @Scheduled(cron = "0 0 3 * * *", zone = "America/Sao_Paulo")
    @SchedulerLock(name = "payment-reconciliation-nightly", lockAtMostFor = "PT1H")
    public void nightly() {
        runNightly();
    }

    public void runHourly() {
        // Boleto aberto é consultado em qualquer idade: ele confirma dias depois.
        run("(a.status = 'CREATED' and a.created_at >= cast(:now as timestamptz) - interval '7 days') or (a.status in ('CREATED', 'CANCELED') "
                + "and exists (select 1 from provider_payment pp where pp.reference = a.id and pp.status = 'PENDING' and pp.boleto_due_on is not null))");
        // Fatura da assinatura e primeira fatura do cadastro (issue 1005).
        if (!gateway.isEnabled()) return;
        for (PaymentOwner owner : owners) {
            try {
                owner.reconcile();
            } catch (RuntimeException e) {
                LOG.error("payment reconciliation failed kind={} cause={}", owner.kind(), e.getClass().getSimpleName());
            }
        }
    }

    public void runNightly() {
        run("((a.created_at at time zone u.timezone)::date = " + YESTERDAY + " or (a.resolved_at at time zone u.timezone)::date = " + YESTERDAY + " or (" + OPEN_ALERT + "))");
    }

    private void run(String which) {
        if (!gateway.isEnabled()) return;
        OffsetDateTime now = OffsetDateTime.now(clock);
        for (UUID org : jdbc.sql("select active_organization_ids()").query(UUID.class).list()) {
            List<UUID> attempts = transactions.provision(org, () -> jdbc.sql("select a.id from payment_attempt a "
                    + "join unit u on u.organization_id = a.organization_id and u.id = a.unit_id "
                    // Issue 1006 (D13): a conta é a da tentativa, não a que a unidade usa hoje; a de conta caída espera reconectar.
                    + "join payment_account p on p.organization_id = a.organization_id and p.id = a.payment_account_id "
                    + "where a.organization_id = :org and p.reference is not null and (" + which + ") order by a.created_at, a.id")
                    .param("org", org).param("now", now).query(UUID.class).list());
            for (UUID attempt : attempts) {
                try {
                    confirmations.apply(org, attempt);
                } catch (RuntimeException e) {
                    LOG.error("payment reconciliation failed org={} attempt={} cause={}", org, attempt, e.getClass().getSimpleName());
                }
            }
        }
    }
}
