package br.com.ctcore.billing;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.subscription.OrganizationsInService;
import java.time.Clock;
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
 * RN-COM-11 (D3, D4): avisa o pagador, uma vez, de cada cobrança em aberto que vence em até 10 dias: sempre no portal e, só para a que nasce faltando menos de
 * 3 dias, também por e-mail, um só por pessoa (issue 1289). Uma transação por pessoa: o {@code notified_at}, a linha de e-mail e o registro em
 * {@code charge_reminder} ({@code CHARGE_CREATED}, issue 913) saem juntos; o grupo que falha é tentado cobrança por cobrança, e o erro vai ao log sem dado
 * pessoal. Sem auditoria: é efeito de sistema (D9). ponytail: janela e periodicidade fixas aqui; viram configuração se a especificação os definir.
 */
@Component
public class ChargeNoticeJob {
    private static final Logger LOG = LoggerFactory.getLogger(ChargeNoticeJob.class);
    private static final int WINDOW_DAYS = 10;

    /** RN-INA-13 (#1277): a cobrança da volta sozinha nasce à 0h; o aviso dela espera a hora dos lembretes da unidade. */
    private static final String AT_NIGHT_RETURN = "exists (select 1 from enrollment_pause p join unit_settings us on us.organization_id = p.organization_id "
            + "and us.unit_id = c.unit_id where p.organization_id = c.organization_id and p.enrollment_modality_id = c.enrollment_modality_id "
            + "and p.ended_how = 'DATE' and p.ended_by_account_id is null and p.ended_on = " + Charges.today("u")
            + " and extract(hour from cast(:now as timestamptz) at time zone u.timezone) < us.reminders_hour)";

    private record Due(UUID id, String address) {
        String group() {
            return address != null && address.contains("@") ? address.strip().toLowerCase(Locale.ROOT) : id.toString();
        }
    }

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final ReminderSender sender;
    private final Clock clock;

    public ChargeNoticeJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, ReminderSender sender, Clock clock) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.sender = sender;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "PT15M", initialDelayString = "PT1M")
    @SchedulerLock(name = "billing-charge-notices", lockAtMostFor = "PT10M")
    public void run() {
        runOnce();
    }

    /** Number of charges marked as notified. */
    public int runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        int done = 0;
        for (UUID org : organizations.ids()) {
            Map<String, List<UUID>> groups = new LinkedHashMap<>();
            transactions.provision(org, () -> jdbc.sql("select c.id, " + ReminderJob.PAYER + " from charge c join unit u on u.id = c.unit_id "
                    + "where c.organization_id = :org and c.notified_at is null and c.status = 'OPEN' and not " + AT_NIGHT_RETURN + " "
                    + "and c.due_on <= (cast(:now as timestamptz) at time zone u.timezone)::date + " + WINDOW_DAYS + " order by c.due_on, c.id")
                    .param("org", org).param("now", now).query((rs, n) -> new Due(rs.getObject(1, UUID.class), rs.getString(2))).list())
                    .forEach(d -> groups.computeIfAbsent(d.group(), k -> new ArrayList<>()).add(d.id()));
            for (List<UUID> ids : groups.values()) {
                try {
                    done += transactions.provision(org, () -> notice(org, ids, now));
                } catch (RuntimeException e) {
                    LOG.error("charge notice group failed org={} charges={} cause={}", org, ids, e.getClass().getSimpleName());
                    for (UUID id : ids) {
                        try {
                            done += transactions.provision(org, () -> notice(org, List.of(id), now));
                        } catch (RuntimeException single) {
                            LOG.error("charge notice failed org={} charge={} cause={}", org, id, single.getClass().getSimpleName());
                        }
                    }
                }
            }
        }
        return done;
    }

    private int notice(UUID org, List<UUID> ids, OffsetDateTime now) {
        ChargeLocks.lock(jdbc, org, ids);
        // Reivindica as linhas antes de enviar: outro nó ou a mesma execução não repete.
        List<UUID> claimed = jdbc.sql("update charge set notified_at = :now where id in (:ids) and organization_id = :org and notified_at is null "
                + "and status = 'OPEN' returning id").param("now", now).param("ids", ids).param("org", org).query(UUID.class).list();
        if (!claimed.isEmpty()) sender.announce(org, claimed);
        return claimed.size();
    }
}
