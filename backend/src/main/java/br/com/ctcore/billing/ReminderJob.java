package br.com.ctcore.billing;

import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailTemplate;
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
 * RN-COB-17 (D1 a D4), RN-COM-11 (issue 1289): lembretes automáticos por e-mail no dia exato {@code vencimento + dia} de cada lembrete ligado em
 * {@code unit_settings} (antes, no dia, o primeiro de depois e, só para quem não bloqueia, o segundo), depois da hora da unidade, uma vez por cobrança e dia; e o
 * aviso fixo 5 dias antes do bloqueio (só mensalidade e parcela, de academia que bloqueia por atraso), uma vez por data anunciada (#1275). Tudo o que a mesma
 * pessoa receberia no dia vai num e-mail só: uma transação por pessoa, com as cobranças travadas e relidas, e pagamento confirmado antes impede o envio
 * (RN-COB-19). O lembrete não sai no dia em que a cobrança já foi por e-mail (nova ou manual) nem no dia do bloqueio da modalidade; o aviso de bloqueio nunca é
 * cortado. Sem auditoria própria (D9); o erro vai ao log só com a classe da exceção, e o grupo que falha é tentado cobrança por cobrança.
 * ponytail: dia perdido (sistema parado o dia inteiro) não é recuperado (D2), salvo o aviso de quem a data mínima da academia segura (#1275);
 * periodicidade fixa em 15 minutos.
 */
@Component
public class ReminderJob {
    private static final Logger LOG = LoggerFactory.getLogger(ReminderJob.class);
    static final int BLOCK_WARNING_DAYS = 5;

    /** {@code offset} nulo é o aviso de bloqueio; {@code address} é o de quem paga, ou nulo. */
    private record Candidate(UUID id, Integer offset, String address, Warning warning) {
        /** Quem não tem endereço segue sozinho. */
        String group() {
            return address != null && address.contains("@") ? address.strip().toLowerCase(Locale.ROOT) : id.toString();
        }
    }

    private record Warning(LocalDate blockOn, boolean late, LocalDate today) {}

    private static final String BASE = "from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
            + "join unit_settings us on us.organization_id = c.organization_id and us.unit_id = c.unit_id "
            + "join organization_settings os on os.organization_id = c.organization_id where c.organization_id = :org and c.status = 'OPEN' and not "
            + Charges.heldByPayment("c") + " " // RN-PAG-19: pagou e a baixa está por resolver: nem lembrete nem aviso de bloqueio.
            + "and extract(hour from cast(:now as timestamptz) at time zone u.timezone) >= us.reminders_hour ";

    /** O e-mail de quem paga a cobrança {@code c} (RN-COB-18). */
    static final String PAYER = "(select " + Charges.payerEmail("c", "s", "ga") + " from student s left join guardian g on g.organization_id = c.organization_id "
            + "and g.id = " + Charges.payerGuardian("c", "s") + " left join account ga on ga.id = g.account_id where s.organization_id = c.organization_id "
            + "and s.id = c.student_id)";

    /**
     * Deslocamentos dos lembretes ligados; o desligado vira nulo e não casa com dia nenhum. RN-COB-17: o segundo de depois só existe para quem não bloqueia por
     * atraso, porque o outro já recebe o aviso de bloqueio.
     */
    private static final String ENABLED_OFFSETS = "array[case when us.reminder_before_enabled then -least(us.reminder_before_days, " + MonthlyGeneration.LEAD_DAYS + ") end, "
            + "case when us.reminder_due_enabled then 0 end, case when us.reminder_after_first_enabled then us.reminder_after_first_days end, "
            + "case when us.reminder_after_second_enabled and not " + AcademyFunctions.onSql(AcademyFunction.OVERDUE_BLOCK, "us.organization_id")
            + " then us.reminder_after_second_days end]";

    /**
     * O que não repete no dia: a cobrança que já foi por e-mail hoje (nova ou manual) e a da modalidade bloqueada hoje, cujo e-mail de bloqueio já leva ao
     * pagamento.
     */
    private static final String NOT_TOLD_TODAY = "and not exists (select 1 from charge_reminder t where t.organization_id = c.organization_id and t.charge_id = c.id "
            + "and t.channel = 'EMAIL' and t.status = 'SENT' and t.kind in ('CHARGE_CREATED', 'MANUAL') and (t.created_at at time zone u.timezone)::date = "
            + Charges.today("u") + ") and not exists (select 1 from enrollment_modality bm where bm.organization_id = c.organization_id "
            + "and bm.id = c.enrollment_modality_id and bm.status like 'BLOCKED%' and (bm.blocked_at at time zone u.timezone)::date = " + Charges.today("u") + ") ";

    private static final String WARNING_DAY = "(" + Charges.BLOCK_DATE + " - " + BLOCK_WARNING_DAYS + ")";

    /**
     * #1275: o dia do aviso passou e a cobrança, segurada pela data mínima da academia (ligar o bloqueio, mudar o prazo ou voltar de uma parada), nunca foi
     * avisada dela. Sai atrasado, e a data anda junto.
     */
    private static final String LATE_WARNING = "(" + WARNING_DAY + " < " + Charges.today("u") + " and " + Charges.HELD_BY_FLOOR + " and not "
            + Charges.WARNED_SINCE_FLOOR + ")";

    /** As cobranças que pedem o aviso de bloqueio agora. */
    private static final String WARNING = "select c.id, " + Charges.BLOCK_DATE + ", " + LATE_WARNING + ", " + Charges.today("u") + ", " + PAYER + " " + BASE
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

    /** Quantidade de e-mails que entraram na fila. */
    public int runOnce() {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        int done = 0;
        for (UUID org : organizations.ids()) {
            Map<String, List<UUID>> groups = new LinkedHashMap<>();
            try {
                transactions.provision(org, () -> candidates(org, now, null)).forEach(c -> {
                    var ids = groups.computeIfAbsent(c.group(), k -> new ArrayList<>());
                    if (!ids.contains(c.id())) ids.add(c.id());
                });
            } catch (RuntimeException e) { // #1196: dado ruim de uma organização não para os lembretes das outras
                LOG.error("charge reminders failed org={} error={}", org, e.getClass().getSimpleName());
                continue;
            }
            for (var group : groups.entrySet()) {
                try {
                    done += transactions.provision(org, () -> remind(org, group.getKey(), group.getValue(), now));
                } catch (RuntimeException e) { // um dado ruim não cala as outras cobranças da mesma pessoa
                    LOG.error("charge reminder group failed org={} charges={} error={}", org, group.getValue(), e.getClass().getSimpleName());
                    done += oneByOne(org, group.getKey(), group.getValue(), now);
                }
            }
        }
        return done;
    }

    private int oneByOne(UUID org, String group, List<UUID> ids, OffsetDateTime now) {
        int done = 0;
        for (UUID id : ids) {
            try {
                done += transactions.provision(org, () -> remind(org, group, List.of(id), now));
            } catch (RuntimeException e) {
                LOG.error("charge reminder failed org={} charge={} error={}", org, id, e.getClass().getSimpleName());
            }
        }
        return done;
    }

    /** {@code ids} nulo: todas as da organização. */
    private List<Candidate> candidates(UUID org, OffsetDateTime now, List<UUID> ids) {
        String day = Charges.today("u") + " - c.due_on";
        String only = ids == null ? "" : "and c.id in (:ids) ";
        var scheduled = jdbc.sql("select c.id, " + day + ", " + PAYER + " " + BASE + NOT_TOLD_TODAY + only + "and us.reminders_enabled and (" + day
                + ") = any(" + ENABLED_OFFSETS + ") order by c.id").param("org", org).param("now", now);
        // R3: o aviso de bloqueio é fixo; não depende das chaves dos lembretes nem de reminders_enabled.
        var warnings = jdbc.sql(WARNING + " " + only + "order by c.id").param("org", org).param("now", now);
        if (ids != null) {
            scheduled = scheduled.param("ids", ids);
            warnings = warnings.param("ids", ids);
        }
        List<Candidate> list = new ArrayList<>(scheduled.query((rs, n) -> new Candidate(rs.getObject(1, UUID.class), rs.getInt(2), rs.getString(3), null)).list());
        list.addAll(warnings.query((rs, n) -> new Candidate(rs.getObject(1, UUID.class), null, rs.getString(5),
                new Warning(rs.getObject(2, LocalDate.class), rs.getBoolean(3), rs.getObject(4, LocalDate.class)))).list());
        return list;
    }

    /**
     * Trava antes de enviar: pagamento confirmado (ou cancelamento) antes deste ponto tira a cobrança do e-mail. Relê já com a trava, e a cobrança que mudou de
     * pagador sai no grupo novo, na próxima rodada.
     */
    private int remind(UUID org, String group, List<UUID> ids, OffsetDateTime now) {
        ChargeLocks.lock(jdbc, org, ids);
        List<ReminderSender.Item> items = new ArrayList<>();
        for (Candidate c : candidates(org, now, ids)) {
            if (!c.group().equals(group)) continue;
            if (c.offset() != null) {
                var template = c.offset() < 0 ? EmailTemplate.REMINDER_BEFORE : c.offset() == 0 ? EmailTemplate.REMINDER_DUE : EmailTemplate.REMINDER_OVERDUE;
                items.add(new ReminderSender.Item(c.id(), "SCHEDULED", c.offset(), template, null));
            } else {
                items.add(new ReminderSender.Item(c.id(), "BLOCK_WARNING", null, EmailTemplate.BLOCK_WARNING, announced(org, c.id(), c.warning())));
            }
        }
        return items.isEmpty() ? 0 : sender.send(org, items, null).emails();
    }

    /** A data que o aviso anuncia. */
    private LocalDate announced(UUID org, UUID chargeId, Warning w) {
        if (!w.late()) return w.blockOn();
        // Ninguém é bloqueado menos de 5 dias depois do aviso: a data desta cobrança passa a ser hoje + 5.
        LocalDate blockOn = w.today().plusDays(BLOCK_WARNING_DAYS);
        jdbc.sql("update charge set block_not_before = cast(:on as date) - block_pause_days where id = :id and organization_id = :org")
                .param("on", blockOn).param("id", chargeId).param("org", org).update();
        return blockOn;
    }
}
