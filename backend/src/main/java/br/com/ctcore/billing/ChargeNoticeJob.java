package br.com.ctcore.billing;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.subscription.OrganizationsInService;
import java.sql.Types;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * RN-COM-11 (D3, D4): avisa o pagador, uma vez, de cada cobrança em aberto que vence em até 10 dias. Uma transação por cobrança: o
 * {@code notified_at}, a linha de e-mail e o registro em {@code charge_reminder} ({@code CHARGE_CREATED}, issue 913) saem juntos, e o erro de uma cobrança vai ao log sem dado pessoal e não impede as outras.
 * Sem auditoria: é efeito de sistema (D9). ponytail: janela e periodicidade fixas aqui; viram configuração se a especificação os definir.
 */
@Component
public class ChargeNoticeJob {
    private static final Logger LOG = LoggerFactory.getLogger(ChargeNoticeJob.class);
    private static final int WINDOW_DAYS = 10;
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final EmailService email;
    private final PortalNotices notices;
    private final Clock clock;
    private final String baseUrl;

    public ChargeNoticeJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, EmailService email, PortalNotices notices, Clock clock,
            @Value("${ctcore.app.base-url}") String baseUrl) {
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.email = email;
        this.notices = notices;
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
            List<UUID> due = transactions.provision(org, () -> jdbc.sql("select c.id from charge c join unit u on u.id = c.unit_id "
                    + "where c.organization_id = :org and c.notified_at is null and c.status = 'OPEN' "
                    + "and c.due_on <= (cast(:now as timestamptz) at time zone u.timezone)::date + " + WINDOW_DAYS + " order by c.due_on, c.id")
                    .param("org", org).param("now", now).query(UUID.class).list());
            for (UUID id : due) {
                try {
                    done += transactions.provision(org, () -> notice(org, id, now));
                } catch (RuntimeException e) {
                    LOG.error("charge notice failed org={} charge={} cause={}", org, id, e.getClass().getSimpleName());
                }
            }
        }
        return done;
    }

    private int notice(UUID org, UUID id, OffsetDateTime now) {
        // Reivindica a linha antes de enviar: outro nó ou a mesma execução não repete.
        int claimed = jdbc.sql("update charge set notified_at = :now where id = :id and organization_id = :org and notified_at is null and status = 'OPEN'")
                .param("now", now).param("id", id).param("org", org).update();
        if (claimed == 0) return 0;
        var row = jdbc.sql("select " + Charges.payerEmail("c", "s", "ga") + " as email, c.type, c.amount_cents, c.due_on, c.reference_month, c.description "
                + "from charge c join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                + "left join guardian g on g.organization_id = c.organization_id and g.id = " + Charges.payerGuardian("c", "s") + " left join account ga on ga.id = g.account_id "
                + "where c.id = :id and c.organization_id = :org").param("now", now).param("id", id).param("org", org).query().singleRow();
        // RF-POR-06 (#1288): o aviso do portal sai também para quem não tem e-mail.
        notices.toPayer(org, PortalNoticeType.CHARGE_CREATED, notices.text(PortalNoticeType.CHARGE_CREATED, ReminderSender.describe(row.get("description"), row.get("reference_month")),
                ReminderSender.money(row.get("amount_cents")), ReminderSender.date(row.get("due_on"))), id);
        String to = (String) row.get("email");
        if (to == null || !to.contains("@")) {
            record(org, id, "NO_ADDRESS", null, now);
            return 1;
        }
        boolean diff = "READJUSTMENT_DIFF".equals(row.get("type"));
        String description = row.get("description") != null ? (String) row.get("description")
                : row.get("reference_month") != null ? "Mensalidade " + ((java.sql.Date) row.get("reference_month")).toLocalDate().format(DateTimeFormatter.ofPattern("MM/yyyy"))
                : "Cobrança";
        UUID message = email.send(org, to.strip(), diff ? EmailTemplate.READJUSTMENT_DIFF : EmailTemplate.CHARGE_CREATED, payLink(baseUrl, id), description,
                NumberFormat.getCurrencyInstance(PT_BR).format(((Number) row.get("amount_cents")).longValue() / 100.0),
                ((java.sql.Date) row.get("due_on")).toLocalDate().format(DATE));
        boolean skipped = "SKIPPED".equals(jdbc.sql("select status from email_message where id = :id").param("id", message).query(String.class).single());
        record(org, id, skipped ? "EMAIL_PROBLEM" : null, message, now);
        return 1;
    }

    /** RF-COB-02: o que a gaveta lista em "Avisos enviados"; {@code reason} nulo quando saiu. Sem endereço nem texto. */
    private void record(UUID org, UUID chargeId, String reason, UUID message, OffsetDateTime now) {
        jdbc.sql("insert into charge_reminder (id, organization_id, charge_id, kind, channel, status, reason, email_message_id, created_at) "
                + "values (:id, :org, :c, 'CHARGE_CREATED', 'EMAIL', :st, :reason, :m, :now)").param("id", UUID.randomUUID()).param("org", org).param("c", chargeId)
                .param("st", reason == null ? "SENT" : "SKIPPED").param("reason", reason, Types.VARCHAR).param("m", message, Types.OTHER).param("now", now).update();
    }

    /** RN-COB-21 (D6): link "Pagar agora" dos e-mails de cobrança; não expira e não leva segredo, só o id da cobrança (abrir exige a sessão da pessoa). */
    static String payLink(String baseUrl, UUID chargeId) {
        return baseUrl + "/portal/financeiro?cobranca=" + chargeId;
    }
}
