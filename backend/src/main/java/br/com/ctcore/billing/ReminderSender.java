package br.com.ctcore.billing;

import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import java.sql.Types;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-COB-17, RN-COB-18, RF-COB-06: o envio de UM lembrete por e-mail, igual para o automático, o aviso de bloqueio e o manual. Chamar dentro da transação
 * da organização, com a linha da cobrança já travada ({@code for update}) e conferida como aberta. Grava o histórico ({@code charge_reminder}); nada de
 * endereço, telefone ou texto vai a log.
 */
@Component
class ReminderSender {
    enum Result { SENT, NO_ADDRESS, EMAIL_PROBLEM }

    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MM/yyyy");

    private final JdbcClient jdbc;
    private final EmailService email;
    private final PortalNotices notices;
    private final Clock clock;
    private final PayLinks payLinks;

    ReminderSender(@Lazy JdbcClient jdbc, EmailService email, PortalNotices notices, Clock clock, PayLinks payLinks) {
        this.payLinks = payLinks;
        this.jdbc = jdbc;
        this.email = email;
        this.notices = notices;
        this.clock = clock;
    }

    /** O modelo pela data: antes, no dia ou depois do vencimento. */
    static EmailTemplate template(LocalDate today, LocalDate dueOn) {
        return today.isBefore(dueOn) ? EmailTemplate.REMINDER_BEFORE : today.isEqual(dueOn) ? EmailTemplate.REMINDER_DUE : EmailTemplate.REMINDER_OVERDUE;
    }

    static String money(Object cents) {
        return NumberFormat.getCurrencyInstance(PT_BR).format(((Number) cents).longValue() / 100.0);
    }

    static String date(Object sqlDate) {
        return ((java.sql.Date) sqlDate).toLocalDate().format(DATE);
    }

    /** A coluna {@code only_days} das consultas de aviso (alias {@code c}): os dias da mensalidade que só cobra dias (RN-PLA-10). */
    static final String ONLY_DAYS = "case when c.type = 'MONTHLY' and c.full_months = 0 then c.prorated_days end as only_days";

    static String describe(Object description, Object referenceMonth, Object onlyDays) {
        if (description != null) return (String) description;
        if (referenceMonth == null) return "Cobrança";
        String days = onlyDays == null ? "" : " · " + onlyDays + (((Number) onlyDays).intValue() == 1 ? " dia" : " dias");
        return "Mensalidade " + ((java.sql.Date) referenceMonth).toLocalDate().format(MONTH) + days;
    }

    /**
     * Nulo quando o lembrete automático (tipo, dia e, no aviso de bloqueio, a data anunciada) já foi registrado; senão o resultado, já gravado no histórico.
     * {@code blockOn}: a data a partir da qual o bloqueio pode acontecer, só no aviso de bloqueio (#1275).
     */
    Result send(UUID org, UUID chargeId, String kind, Integer offset, EmailTemplate template, UUID by, LocalDate blockOn) {
        if (!"MANUAL".equals(kind) && jdbc.sql("select 1 from charge_reminder where charge_id = :c and kind = :k and channel = 'EMAIL' "
                + "and coalesce(offset_days, 0) = coalesce(cast(:o as int), 0) and block_on is not distinct from cast(:b as date)")
                .param("c", chargeId).param("k", kind).param("o", offset, Types.INTEGER).param("b", blockOn, Types.DATE)
                .query(Integer.class).optional().isPresent()) {
            return null;
        }
        var row = jdbc.sql("select " + Charges.payerEmail("c", "s", "ga") + " as email, c.amount_cents, c.due_on, c.reference_month, c.description, "
                + ONLY_DAYS + ", md.name as modality "
                + "from charge c join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
                + "left join enrollment_modality em on em.organization_id = c.organization_id and em.id = c.enrollment_modality_id "
                + "left join modality md on md.id = em.modality_id "
                + "left join guardian g on g.organization_id = c.organization_id and g.id = " + Charges.payerGuardian("c", "s") + " left join account ga on ga.id = g.account_id "
                + "where c.id = :id and c.organization_id = :org").param("now", OffsetDateTime.now(clock)).param("id", chargeId).param("org", org).query().singleRow();
        String to = (String) row.get("email");
        Result result = Result.NO_ADDRESS;
        UUID message = null;
        if (to != null && to.contains("@")) {
            Object[] args = {payLinks.issue(org, chargeId, OffsetDateTime.now(clock)), describe(row.get("description"), row.get("reference_month"), row.get("only_days")),
                    money(row.get("amount_cents")), date(row.get("due_on")), blockOn == null ? null : blockOn.format(DATE), row.get("modality")};
            message = email.send(org, to.strip(), template, blockOn == null ? Arrays.copyOf(args, 4) : args);
            result = "SKIPPED".equals(jdbc.sql("select status from email_message where id = :id").param("id", message).query(String.class).single())
                    ? Result.EMAIL_PROBLEM : Result.SENT;
        }
        // RF-POR-06 (#1288): o aviso do portal é do fato, não do envio.
        var type = PortalNoticeType.valueOf(template.name());
        String due = date(row.get("due_on"));
        String blockFrom = blockOn == null ? null : blockOn.format(DATE);
        notices.toPayer(org, type, notices.text(type, describe(row.get("description"), row.get("reference_month"), row.get("only_days")), money(row.get("amount_cents")), due, blockFrom), chargeId);
        jdbc.sql("insert into charge_reminder (id, organization_id, charge_id, kind, offset_days, block_on, channel, status, reason, email_message_id, "
                + "sent_by_account_id, created_at) values (:id, :org, :c, :k, :o, :b, 'EMAIL', :st, :reason, :m, :by, :now)")
                .param("id", UUID.randomUUID()).param("org", org).param("c", chargeId).param("b", blockOn, Types.DATE)
                .param("k", kind).param("o", offset, Types.INTEGER).param("st", result == Result.SENT ? "SENT" : "SKIPPED")
                .param("reason", result == Result.SENT ? null : result.name(), Types.VARCHAR).param("m", message, Types.OTHER).param("by", by, Types.OTHER)
                .param("now", OffsetDateTime.now(clock)).update();
        return result;
    }
}
