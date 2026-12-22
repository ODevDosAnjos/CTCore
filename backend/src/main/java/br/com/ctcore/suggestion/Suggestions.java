package br.com.ctcore.suggestion;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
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
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-AJU-06 (issue 797): sugestões do Coordenador e do Administrador para a plataforma. A conta e a organização vêm sempre da sessão. O limite é de 10 por conta por dia de
 * Brasília (D2), contado e gravado sob trava da conta; o e-mail à plataforma sai depois de gravar e a falha dele nunca desfaz a sugestão (D3). O texto não vai para auditoria nem para log.
 */
@Service
public class Suggestions {
    private static final Logger LOG = LoggerFactory.getLogger(Suggestions.class);
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    static final int DAILY_LIMIT = 10;
    private static final Map<String, String> AREAS = Map.of("home", "Início", "operation", "Operação", "people", "Pessoas", "finance", "Financeiro", "reports", "Relatórios",
            "settings", "Configurações");

    /** As cinco situações (V107), na ordem do fluxo; o painel (RF-PNL-13) valida contra esta lista. */
    public static final List<String> STATUSES = List.of("RECEIVED", "IN_REVIEW", "PLANNED", "DONE", "WONT_DO");

    public static boolean isArea(String area) {
        return AREAS.containsKey(area);
    }

    public record Body(String area, String text) {}

    public record Item(UUID id, String area, String text, String status, OffsetDateTime createdAt) {}

    private record Context(String organization, String account) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final AuditService audit;
    private final EmailService mail;
    private final Clock clock;
    private final String platformEmail;

    public Suggestions(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, AuditService audit, EmailService mail, Clock clock,
            @Value("${ctcore.platform.suggestions-email}") String platformEmail) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.audit = audit;
        this.mail = mail;
        this.clock = clock;
        this.platformEmail = platformEmail;
    }

    /** Coordenador e Administrador; o Professor é da gestão, mas não entra aqui. */
    private static void require(AccountPrincipal who) {
        if (who == null || who.organizationId() == null || (who.role() != Role.COORDINATOR && who.role() != Role.ADMINISTRATOR)) throw new AccessDeniedException("Permission denied");
    }

    public Item create(AccountPrincipal who, Body body, String ip) {
        require(who);
        String area = body == null || body.area() == null ? "" : body.area();
        if (!AREAS.containsKey(area)) throw new ApiValidationException("area", "escolha uma das áreas do menu");
        String text = body.text() == null ? "" : body.text().strip();
        if (text.length() < 10 || text.length() > 1000) throw new ApiValidationException("text", "de 10 a 1000 caracteres");
        OffsetDateTime now = OffsetDateTime.now(clock);
        var dayStart = now.atZoneSameInstant(ZONE).toLocalDate().atStartOfDay(ZONE).toOffsetDateTime();
        record Saved(Item item, Context context) {}
        Saved saved = transactions.execute(() -> {
            jdbc.sql("select pg_advisory_xact_lock(hashtext(:k))::text").param("k", "suggestion:" + who.accountId()).query(String.class).single();
            int today = jdbc.sql("select count(*) from suggestion where account_id = :a and created_at >= :from and created_at < :to").param("a", who.accountId())
                    .param("from", dayStart).param("to", dayStart.plusDays(1)).query(Integer.class).single();
            if (today >= DAILY_LIMIT) throw new ApiStatusException(ErrorCode.SUGGESTION_LIMIT_REACHED);
            UUID id = jdbc.sql("insert into suggestion (organization_id, account_id, area, body, created_at, updated_at) values (:org, :a, :area, :body, :now, :now) returning id")
                    .param("org", who.organizationId()).param("a", who.accountId()).param("area", area).param("body", text).param("now", now).query(UUID.class).single();
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "suggestion.created", "suggestion", id.toString(), null, null,
                    Map.of("area", area, "status", "RECEIVED"), null, ip));
            var ctx = jdbc.sql("select (select name from organization where id = :org), (select name from account where id = :a)").param("org", who.organizationId())
                    .param("a", who.accountId()).query((rs, n) -> new Context(rs.getString(1), rs.getString(2))).single();
            return new Saved(new Item(id, area, text, "RECEIVED", now), ctx);
        });
        try {
            mail.send(platformEmail, EmailTemplate.SUGGESTION, saved.context().organization(), saved.context().account(), AREAS.get(area), text);
        } catch (RuntimeException e) {
            LOG.warn("suggestion e-mail not stored id={}", saved.item().id());
        }
        return saved.item();
    }

    /** Só as da própria conta na organização ativa, da mais nova para a mais antiga. */
    public PageResponse<Item> list(AccountPrincipal who, PageRequest page) {
        require(who);
        return transactions.execute(() -> {
            long total = jdbc.sql("select count(*) from suggestion where account_id = :a and organization_id = :org").param("a", who.accountId()).param("org", who.organizationId())
                    .query(Long.class).single();
            List<Item> items = jdbc.sql("select id, area, body, status, created_at from suggestion where account_id = :a and organization_id = :org "
                    + "order by created_at desc, id desc limit :size offset :offset").param("a", who.accountId()).param("org", who.organizationId()).param("size", page.size())
                    .param("offset", page.offset()).query((rs, n) -> new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                            rs.getObject(5, OffsetDateTime.class))).list();
            return PageResponse.of(items, page, total);
        });
    }
}
