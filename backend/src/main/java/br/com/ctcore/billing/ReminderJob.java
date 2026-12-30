package br.com.ctcore.billing;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.subscription.OrganizationsInService;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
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
 * RN-COB-17 (D1 a D4): lembretes automáticos por e-mail no dia exato {@code vencimento + dia} de cada lembrete ligado em
 * {@code unit_settings} (antes, no dia e os dois de depois), depois da hora da unidade, uma vez por cobrança e dia; e o aviso fixo 5 dias antes do bloqueio
 * (só mensalidade e parcela, de academia que bloqueia por atraso), uma vez por data anunciada (#1275). Uma transação por cobrança, com a linha travada:
 * pagamento confirmado antes impede o envio (RN-COB-19). Sem auditoria própria (D9); o erro de uma cobrança vai ao log só com a classe da exceção e não
 * impede as outras.
 * ponytail: dia perdido (sistema parado o dia inteiro) não é recuperado (D2), salvo o aviso de quem a data mínima da academia segura (#1275);
 * periodicidade fixa em 15 minutos.
 */
@Component
public class ReminderJob {
    private static final Logger LOG = LoggerFactory.getLogger(ReminderJob.class);
    static final int BLOCK_WARNING_DAYS = 5;

    private record Candidate(UUID id, String kind, Integer offset) {}

    private record Warning(LocalDate blockOn, boolean late, LocalDate today) {}

    private static final String BASE = "from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
            + "join unit_settings us on us.organization_id = c.organization_id and us.unit_id = c.unit_id "
            + "join organization_settings os on os.organization_id = c.organization_id where c.organization_id = :org and c.status = 'OPEN' and not "
            + Charges.heldByPayment("c") + " " // RN-PAG-19: pagou e a baixa está por resolver: nem lembrete nem aviso de bloqueio.
            + "and extract(hour from cast(:now as timestamptz) at time zone u.timezone) >= us.reminders_hour ";

    /** Deslocamentos dos lembretes ligados; o desligado vira nulo e não casa com dia nenhum. */
    private static final String ENABLED_OFFSETS = "array[case when us.reminder_before_enabled then -least(us.reminder_before_days, " + MonthlyGeneration.LEAD_DAYS + ") end, "
            + "case when us.reminder_due_enabled then 0 end, case when us.reminder_after_first_enabled then us.reminder_after_first_days end, "
            + "case when us.reminder_after_second_enabled then us.reminder_after_second_days end]";

    private static final String WARNING_DAY = "(" + Charges.BLOCK_DATE + " - " + BLOCK_WARNING_DAYS + ")";

    /**
     * #1275: o dia do aviso passou e a cobrança, segurada pela data mínima da academia (ligar o bloqueio, mudar o prazo ou voltar de uma parada), nunca foi
     * avisada dela. Sai atrasado, e a data anda junto.
     */
    private static final String LATE_WARNING = "(" + WARNING_DAY + " < " + Charges.today("u") + " and " + Charges.HELD_BY_FLOOR + " and not "
            + Charges.WARNED_SINCE_FLOOR + ")";

    /** As cobranças que pedem o aviso de bloqueio agora. */
    private static final String WARNING = "select c.id, " + Charges.BLOCK_DATE + ", " + LATE_WARNING + ", " + Charges.today("u") + " " + BASE
            + "and " + Charges.BLOCKING_TYPE + " and " + Charges.MODALITY_ACTIVE + " and " + Charges.canBlock("us") + " "
            + "and (" + WARNING_DAY + " = " + Charges.today("u") + " or " + LATE_WARNING + ")";

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final ReminderSender sender;
    private final Clock clock;

    public ReminderJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, ReminderSender sender, Clock clock) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.sender = sender;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "PT15M", initialDelayString = "PT1M")
    @SchedulerLock(name = "billing-reminders", lockAtMostFor = "PT10M")
    public void run() {
        runOnce();
    }

    /** Quantidade de e-mails enviados. */
    public int runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        int done = 0;
        for (UUID org : organizations.ids()) {
            List<Candidate> due;
            try {
                due = transactions.provision(org, () -> candidates(org, now));
            } catch (RuntimeException e) { // #1196: dado ruim de uma organização não para os lembretes das outras
                LOG.error("charge reminders failed org={} error={}", org, e.getClass().getSimpleName());
                continue;
            }
            for (Candidate c : due) {
                try {
                    done += transactions.provision(org, () -> remind(org, c, now));
                } catch (RuntimeException e) {
                    LOG.error("charge reminder failed org={} charge={} error={}", org, c.id(), e.getClass().getSimpleName());
                }
            }
        }
        return done;
    }

    private List<Candidate> candidates(UUID org, OffsetDateTime now) {
        String day = Charges.today("u") + " - c.due_on";
        List<Candidate> list = new ArrayList<>(jdbc.sql("select c.id, " + day + " " + BASE + "and us.reminders_enabled and (" + day
                + ") = any(" + ENABLED_OFFSETS + ") order by c.id").param("org", org).param("now", now)
                .query((rs, n) -> new Candidate(rs.getObject(1, UUID.class), "SCHEDULED", rs.getInt(2))).list());
        // R3: o aviso de bloqueio é fixo; não depende das chaves dos lembretes nem de reminders_enabled.
        list.addAll(jdbc.sql(WARNING + " order by c.id").param("org", org).param("now", now)
                .query((rs, n) -> new Candidate(rs.getObject(1, UUID.class), "BLOCK_WARNING", null)).list());
        return list;
    }

    private int remind(UUID org, Candidate c, OffsetDateTime now) {
        // Trava a linha antes de enviar: pagamento confirmado (ou cancelamento) antes deste ponto impede o envio.
        LocalDate due = jdbc.sql("select due_on from charge where id = :id and organization_id = :org and status = 'OPEN' for update")
                .param("id", c.id()).param("org", org).query(LocalDate.class).optional().orElse(null);
        if (due == null) return 0;
        var result = c.offset() == null ? warn(org, c.id(), now)
                : sender.send(org, c.id(), c.kind(), c.offset(), ReminderSender.template(due.plusDays(c.offset()), due), null, null);
        return result == ReminderSender.Result.SENT ? 1 : 0;
    }

    /** Relê a condição já com a linha travada (o bloqueio pode ter sido desligado) e devolve nulo quando não há o que avisar. */
    private ReminderSender.Result warn(UUID org, UUID chargeId, OffsetDateTime now) {
        Warning w = jdbc.sql(WARNING + " and c.id = :id").param("org", org).param("now", now).param("id", chargeId)
                .query((rs, n) -> new Warning(rs.getObject(2, LocalDate.class), rs.getBoolean(3), rs.getObject(4, LocalDate.class))).optional().orElse(null);
        if (w == null) return null;
        LocalDate blockOn = w.blockOn();
        if (w.late()) {
            // Ninguém é bloqueado menos de 5 dias depois do aviso: a data desta cobrança passa a ser hoje + 5.
            blockOn = w.today().plusDays(BLOCK_WARNING_DAYS);
            jdbc.sql("update charge set block_not_before = cast(:on as date) - block_pause_days where id = :id and organization_id = :org")
                    .param("on", blockOn).param("id", chargeId).param("org", org).update();
        }
        return sender.send(org, chargeId, "BLOCK_WARNING", null, EmailTemplate.BLOCK_WARNING, null, blockOn);
    }
}
