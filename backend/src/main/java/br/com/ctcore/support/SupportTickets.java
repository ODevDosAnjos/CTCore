package br.com.ctcore.support;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-AJU-05 (issue 134): "Falar com o suporte". Organization, account and profile always come from the session. 10 per account and organization per
 * day of Brasília, counted and saved under a lock; the e-mail leaves after saving and its failure never undoes the ticket. The text goes neither to
 * the audit nor to the log.
 */
@Service
public class SupportTickets {
    private static final Logger LOG = LoggerFactory.getLogger(SupportTickets.class);
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    private static final int DAILY_LIMIT = 10;
    private static final int MESSAGE_MAX = 2000;
    /** Path only: a query could carry a person's name. */
    private static final Pattern SCREEN = Pattern.compile("/[A-Za-z0-9/_-]{0,199}");
    private static final Pattern ERROR_CODE = Pattern.compile("[A-Za-z0-9-]{1,64}");
    private static final Map<Role, String> ROLES = Map.of(Role.COORDINATOR, "Coordenador", Role.ADMINISTRATOR, "Administrador", Role.TEACHER, "Professor");

    public record Body(String screen, String errorCode, String message) {}

    public record Created(UUID id, OffsetDateTime createdAt) {}

    private record Sender(String organization, String name, String email) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final AuditService audit;
    private final EmailService mail;
    private final Clock clock;
    private final String supportEmail;

    public SupportTickets(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, AuditService audit, EmailService mail, Clock clock,
            @Value("${ctcore.platform.support-email}") String supportEmail) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.audit = audit;
        this.mail = mail;
        this.clock = clock;
        this.supportEmail = supportEmail;
    }

    public Created create(AccountPrincipal who, Body body, String ip) {
        if (who == null || who.organizationId() == null || who.support() || !ROLES.containsKey(who.role())) throw new AccessDeniedException("Permission denied");
        String screen = body == null ? null : body.screen();
        if (screen == null || !SCREEN.matcher(screen).matches()) throw new ApiValidationException("screen", "caminho de tela inválido");
        String code = body.errorCode();
        if (code != null && !ERROR_CODE.matcher(code).matches()) throw new ApiValidationException("errorCode", "código inválido");
        String message = body.message() == null || body.message().isBlank() ? null : body.message().strip();
        if (message != null && message.length() > MESSAGE_MAX) throw new ApiValidationException("message", "até 2000 caracteres");
        OffsetDateTime now = OffsetDateTime.now(clock);
        var dayStart = now.atZoneSameInstant(ZONE).toLocalDate().atStartOfDay(ZONE).toOffsetDateTime();
        record Saved(Created created, Sender sender) {}
        Saved saved = transactions.execute(() -> {
            jdbc.sql("select pg_advisory_xact_lock(hashtext(:k))::text").param("k", "support-ticket:" + who.accountId() + who.organizationId()).query(String.class).single();
            int today = jdbc.sql("select count(*) from support_ticket where organization_id = :o and account_id = :a and created_at >= :from and created_at < :to")
                    .param("o", who.organizationId()).param("a", who.accountId()).param("from", dayStart).param("to", dayStart.plusDays(1)).query(Integer.class).single();
            if (today >= DAILY_LIMIT) throw new ApiStatusException(ErrorCode.SUPPORT_TICKET_LIMIT_REACHED);
            UUID id = jdbc.sql("insert into support_ticket (organization_id, account_id, role, screen, error_code, message, created_at) "
                    + "values (:o, :a, :role, :screen, :code, :message, :now) returning id").param("o", who.organizationId()).param("a", who.accountId())
                    .param("role", who.role().name()).param("screen", screen).param("code", code, java.sql.Types.VARCHAR).param("message", message, java.sql.Types.VARCHAR)
                    .param("now", now).query(UUID.class).single();
            var after = new LinkedHashMap<String, Object>();
            after.put("screen", screen);
            if (code != null) after.put("errorCode", code);
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "support_ticket.created", "support_ticket", id.toString(),
                    null, null, after, null, ip));
            var sender = jdbc.sql("select (select name from organization where id = :o), name, email from account where id = :a").param("o", who.organizationId())
                    .param("a", who.accountId()).query((rs, n) -> new Sender(rs.getString(1), rs.getString(2), rs.getString(3))).single();
            return new Saved(new Created(id, now), sender);
        });
        try {
            mail.send(supportEmail, EmailTemplate.SUPPORT_TICKET, saved.sender().organization(), saved.sender().name(), saved.sender().email(), ROLES.get(who.role()), screen,
                    code == null ? "nenhum" : code, message == null ? "(sem texto)" : message);
        } catch (RuntimeException e) {
            LOG.warn("support ticket e-mail not stored id={}", saved.created().id());
        }
        return saved.created();
    }
}
