package br.com.ctcore.mail;

import br.com.ctcore.integration.EmailSender;
import br.com.ctcore.integration.SendResult;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.monitoring.OperationalMetrics;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

/**
 * RNF-14: every message is stored first, sent at once (a queued one, by the job) and, on failure, retried by {@link EmailRetryJob}.
 * Neither the address nor the text goes to logs, metrics or {@code last_error}.
 */
@Service
public class EmailService {
    private static final Logger LOG = LoggerFactory.getLogger(EmailService.class);
    private static final Locale PT_BR = Locale.of("pt", "BR");

    private final JdbcClient jdbc;
    private final EmailSender sender;
    private final MessageSource messages;
    private final Clock clock;
    private final OperationalMetrics metrics;
    private final int maxAttempts;
    private final List<Duration> backoff;
    private final OrganizationTransactions transactions;

    /** Without organization scope: only account e-mails ({@link #send(String, EmailTemplate, Object...)}). */
    public EmailService(JdbcClient jdbc, EmailSender sender, MessageSource messages, Clock clock, OperationalMetrics metrics,
            int maxAttempts, List<Duration> backoff) {
        this(jdbc, sender, messages, clock, metrics, maxAttempts, backoff, null);
    }

    @Autowired
    public EmailService(@Lazy JdbcClient jdbc, EmailSender sender, MessageSource messages, Clock clock, OperationalMetrics metrics,
            @Value("${ctcore.email.max-attempts}") int maxAttempts, @Value("${ctcore.email.backoff}") List<Duration> backoff,
            @Lazy OrganizationTransactions transactions) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.sender = sender;
        this.messages = messages;
        this.clock = clock;
        this.metrics = metrics;
        this.maxAttempts = maxAttempts;
        this.backoff = backoff;
    }

    /** RN-ORG-02 (#1196): the row of an organization is only read and written in its context; an account e-mail has none. */
    private <T> T inScope(UUID organizationId, Supplier<T> work) {
        return organizationId == null ? work.get() : transactions.provision(organizationId, work);
    }

    private UUID organizationOf(UUID id) {
        return jdbc.sql("select email_message_organization(:id)").param("id", id).query((rs, n) -> rs.getObject(1, UUID.class)).list().get(0);
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** Stores and sends; never throws because of the sender, so the caller's operation is not undone. */
    public UUID send(String to, EmailTemplate template, Object... args) {
        return store(null, null, true, to, template, args);
    }

    /**
     * RN-COM-13 / RN-ALU-10: an organization e-mail. The message is SKIPPED (reason in {@code last_error}, never sent) when the address opted
     * out of announcements (OPT_OUT) or is marked "Com problema" (EMAIL_PROBLEM).
     */
    public UUID send(UUID organizationId, String to, EmailTemplate template, Object... args) {
        String skip = transactions.provision(organizationId, () -> skipReason(organizationId, to, template));
        return store(organizationId, skip, true, to, template, args);
    }

    /**
     * Issue 1279: like {@link #send(UUID, String, EmailTemplate, Object...)}, but only stores, in the caller's transaction, and {@link EmailRetryJob} sends it:
     * a batch of receipts does not wait for the provider. False when the rules skip the address.
     */
    public boolean queue(UUID organizationId, String to, EmailTemplate template, Object... args) {
        String skip = transactions.provision(organizationId, () -> skipReason(organizationId, to, template));
        store(organizationId, skip, false, to, template, args);
        refreshQueue();
        return skip == null;
    }

    /**
     * RF-COM-04 (issue 925): an organization e-mail that keeps the organization in the registry without the skip rules of
     * {@link #send(UUID, String, EmailTemplate, Object...)}, so who receives it does not change (invite and team or account notices).
     */
    public UUID sendUnfiltered(UUID organizationId, String to, EmailTemplate template, Object... args) {
        return store(organizationId, null, true, to, template, args);
    }

    /**
     * RN-COM-12: an organization e-mail whose subject and text come ready (the organization's own text of a model). Same opt-out and problem rules as
     * {@link #send(UUID, String, EmailTemplate, Object...)}; the text is escaped here, so a field value never becomes markup.
     */
    public UUID sendText(UUID organizationId, String to, EmailTemplate template, String subject, String plainBody) {
        String skip = transactions.provision(organizationId, () -> skipReason(organizationId, to, template));
        return insert(organizationId, skip, true, to, template, oneLine(subject), plainHtml(plainBody));
    }

    private static String oneLine(String subject) {
        return subject.replaceAll("[\r\n]+", " ");
    }

    private static String plainHtml(String text) {
        return EmailLayout.html(HtmlUtils.htmlEscape(text, "UTF-8").replace("\n", "<br>"), null, null);
    }

    /**
     * Issue 1183: stores one row per address, in the caller's transaction, and sends nothing: {@link EmailRetryJob} does it. What undoes the fact
     * undoes the notice, and a run cut in the middle repeats at most the message it was sending, never the batch. Ready text and the same rules of
     * {@link #sendText}; {@code always} ignores the opt-out (RN-COM-13: a recess is an announcement that always arrives).
     */
    public void enqueue(UUID organizationId, Collection<String> to, EmailTemplate template, String subject, String plainBody, UUID announcementId, boolean always) {
        if (to.isEmpty()) return;
        inScope(organizationId, () -> jdbc.sql("insert into email_message (to_email, template, subject, body, status, next_attempt_at, created_at, organization_id, last_error, announcement_id) "
                + "select x.address, :t, :s, case when x.skip is null and :on then :b end, case when x.skip is not null then 'SKIPPED' when :on then 'PENDING' else 'DISABLED' end, "
                + ":now, :now, :org, x.skip, :ann from (select a.address, case "
                + "when :optional and lower(a.address) in (select lower(c.email) from account_link l join account c on c.id = l.account_id "
                + "where l.organization_id = :org and not l.announcement_email) then 'OPT_OUT' "
                + "when lower(a.address) in (select lower(email) from student where organization_id = :org and email_problem_at is not null) "
                + "or lower(a.address) in (select lower(c.email) from guardian g join account c on c.id = g.account_id "
                + "where g.organization_id = :org and g.email_problem_at is not null) then 'EMAIL_PROBLEM' end as skip from unnest(:to) as a(address)) x")
                .param("t", template.name()).param("s", oneLine(subject)).param("b", plainHtml(plainBody)).param("on", sender.isEnabled()).param("now", now())
                .param("org", organizationId).param("ann", announcementId, java.sql.Types.OTHER)
                .param("optional", !always && template.kind == EmailTemplate.Kind.ANNOUNCEMENT).param("to", to.toArray(String[]::new)).update());
        refreshQueue();
    }

    private String skipReason(UUID org, String to, EmailTemplate template) {
        if (template.kind == EmailTemplate.Kind.ANNOUNCEMENT && jdbc.sql("select 1 from account_link l join account a on a.id = l.account_id "
                + "where l.organization_id = :o and lower(a.email) = lower(:e) and not l.announcement_email limit 1")
                .param("o", org).param("e", to.strip()).query(Integer.class).optional().isPresent()) {
            return "OPT_OUT";
        }
        boolean problem = jdbc.sql("select exists (select 1 from student where organization_id = :o and lower(email) = lower(:e) and email_problem_at is not null) "
                + "or exists (select 1 from guardian g join account a on a.id = g.account_id where g.organization_id = :o "
                + "and g.email_problem_at is not null and lower(a.email) = lower(:e))")
                .param("o", org).param("e", to.strip()).query(Boolean.class).single();
        return problem ? "EMAIL_PROBLEM" : null;
    }

    private UUID store(UUID organizationId, String skip, boolean sendNow, String to, EmailTemplate template, Object... args) {
        return insert(organizationId, skip, sendNow, to, template, subject(template), body(template, args));
    }

    private String subject(EmailTemplate template) {
        return messages.getMessage(template.key + ".subject", null, PT_BR);
    }

    private String body(EmailTemplate template, Object... args) {
        Object[] safe = Arrays.stream(args).map(a -> HtmlUtils.htmlEscape(String.valueOf(a), "UTF-8")).toArray();
        return EmailLayout.html(messages.getMessage(template.key + ".body", safe, PT_BR),
                template.link ? (String) safe[0] : null, messages.getMessage(template.key + ".button", null, messages.getMessage("mail.button", null, PT_BR), PT_BR));
    }

    /**
     * RN-ACE-30 (issue 1286): an account e-mail whose text must not rest in any table, as it carries a code. It is sent from memory, once,
     * and its row is born with the result and without the text, so nothing retries it. Never throws because of the sender.
     */
    public UUID sendUnstored(String to, EmailTemplate template, Object... args) {
        boolean on = sender.isEnabled();
        String error = null;
        if (on) {
            try {
                error = sender.send(to, subject(template), body(template, args)) == SendResult.SENT ? null : "NOT_SENT";
            } catch (RuntimeException e) {
                error = e.getClass().getSimpleName();
            }
        }
        OffsetDateTime now = now();
        UUID id = jdbc.sql("insert into email_message (to_email, template, subject, body, status, attempts, last_error, created_at, sent_at) "
                + "values (:to, :t, :s, null, :st, :n, :e, :now, :sent) returning id")
                .param("to", to).param("t", template.name()).param("s", subject(template))
                .param("st", !on ? "DISABLED" : error == null ? "SENT" : "FAILED").param("n", on ? 1 : 0)
                .param("e", error, java.sql.Types.VARCHAR).param("now", now)
                .param("sent", on && error == null ? now : null, java.sql.Types.TIMESTAMP_WITH_TIMEZONE)
                .query(UUID.class).single();
        if (error != null) {
            metrics.emailFailure();
            LOG.warn("email failed id={} template={} attempt=1", id, template);
        }
        return id;
    }

    private UUID insert(UUID organizationId, String skip, boolean sendNow, String to, EmailTemplate template, String subject, String body) {
        boolean on = sender.isEnabled() && skip == null;
        OffsetDateTime now = now();
        UUID id = inScope(organizationId, () -> jdbc.sql("insert into email_message (to_email, template, subject, body, status, next_attempt_at, created_at, organization_id, last_error) "
                + "values (:to, :t, :s, :b, :st, :now, :now, :org, :err) returning id")
                .param("to", to).param("t", template.name()).param("s", subject).param("b", on ? body : null)
                .param("st", skip != null ? "SKIPPED" : on ? "PENDING" : "DISABLED").param("now", now)
                .param("org", organizationId, java.sql.Types.OTHER).param("err", skip).query(UUID.class).single());
        if (on && sendNow) {
            attempt(id, organizationId);
        }
        return id;
    }

    /** One delivery try of a PENDING message; updates the row and counts the failure. Does nothing for any other status. */
    public void attempt(UUID id) {
        attempt(id, organizationOf(id));
    }

    /** The sending stays out of the scope, so no connection is held while the provider answers (unless the caller already has a transaction). */
    void attempt(UUID id, UUID organizationId) {
        var rows = inScope(organizationId, () -> jdbc.sql("select to_email, template, subject, body, attempts from email_message where id = :id and status = 'PENDING'")
                .param("id", id).query().listOfRows());
        if (rows.isEmpty()) {
            return;
        }
        var r = rows.get(0);
        String template = (String) r.get("template"); // texto: a mensagem antiga pode ser de um modelo já retirado, e ainda tem de sair
        boolean secret = Arrays.stream(EmailTemplate.values()).anyMatch(t -> t.secret && t.name().equals(template));
        int attempts = (Integer) r.get("attempts") + 1;
        String error;
        try {
            error = sender.send((String) r.get("to_email"), (String) r.get("subject"), (String) r.get("body")) == SendResult.SENT ? null : "NOT_SENT";
        } catch (RuntimeException e) {
            error = e.getClass().getSimpleName();
        }
        OffsetDateTime now = now();
        if (error == null) {
            inScope(organizationId, () -> jdbc.sql("update email_message set status = 'SENT', attempts = :n, body = null, last_error = null, next_attempt_at = null, sent_at = :now where id = :id")
                    .param("n", attempts).param("now", now).param("id", id).update());
        } else {
            boolean last = attempts >= maxAttempts;
            metrics.emailFailure();
            LOG.warn("email failed id={} template={} attempt={}", id, template, attempts);
            String reason = error;
            inScope(organizationId, () -> jdbc.sql("update email_message set status = :st, attempts = :n, last_error = :e, next_attempt_at = :next, "
                    + "body = case when :clear then null else body end where id = :id")
                    .param("st", last ? "FAILED" : "PENDING").param("n", attempts).param("e", reason)
                    .param("next", last ? null : now.plus(backoff.get(Math.min(attempts, backoff.size()) - 1)))
                    .param("clear", last && secret).param("id", id).update());
        }
        refreshQueue();
    }

    /** Manual resend (R4) of a final failure that still holds its text; templates with a code were cleared (D3). */
    public void requeue(UUID id) {
        UUID organizationId = organizationOf(id);
        int rows = inScope(organizationId, () -> jdbc.sql("update email_message set status = 'PENDING', attempts = 0, next_attempt_at = :now "
                + "where id = :id and status = 'FAILED' and body is not null")
                .param("now", now()).param("id", id).update());
        if (rows == 0) {
            throw new IllegalStateException("Message is not a final failure that still holds its text");
        }
        attempt(id, organizationId);
    }

    /** The current status of an organization's message, in its own scope: whoever sent it after the commit has none. */
    public String status(UUID organizationId, UUID id) {
        return inScope(organizationId, () -> jdbc.sql("select status from email_message where id = :id").param("id", id).query(String.class).single());
    }

    /** Counts every organization's queue, whatever the scope of the caller. */
    void refreshQueue() {
        metrics.emailQueue(jdbc.sql("select email_queue_pending()").query(Long.class).single());
    }
}
