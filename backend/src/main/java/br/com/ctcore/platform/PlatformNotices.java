package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PNL-08 (RN-PNL-09): avisos da plataforma. Só o Dono escreve; a situação (SCHEDULED, LIVE, ENDED) é calculada do dia de hoje em Brasília e de {@code ended_at}.
 * A gestão lê os avisos no ar do próprio perfil. A auditoria não tem organização (ator da plataforma).
 */
@Service
public class PlatformNotices {
    static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    static final List<String> AUDIENCES = List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER");
    private static final int ACTIVE_LIMIT = 3;

    public record Notice(UUID id, String title, String text, List<String> audience, boolean important, LocalDate startsOn, LocalDate endsOn, String status,
            boolean emailSent, OffsetDateTime createdAt) {}

    public record Active(UUID id, String title, String text, boolean important) {}

    public record Body(String title, String text, List<String> audience, Boolean important, LocalDate startsOn, LocalDate endsOn) {}

    private record Clean(String title, String text, List<String> audience, boolean important, LocalDate startsOn, LocalDate endsOn) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final AuditService audit;
    private final PlatformNoticeMail mail;
    private final Clock clock;

    public PlatformNotices(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, AuditService audit, PlatformNoticeMail mail, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.audit = audit;
        this.mail = mail;
        this.clock = clock;
    }

    static LocalDate today(Clock clock) {
        return LocalDate.ofInstant(clock.instant(), ZONE);
    }

    static String text(String field, String value, int min, int max) {
        String t = value == null ? "" : value.strip();
        if (t.length() < min || t.length() > max) throw new ApiValidationException(field, "de " + min + " a " + max + " caracteres");
        return t;
    }

    private static final String COLUMNS = "id, title, body, array_to_string(audience, ',') as audience, important, starts_on, ends_on, ended_at, email_sent_at, created_at";

    private Notice map(java.sql.ResultSet rs, LocalDate today) throws java.sql.SQLException {
        LocalDate starts = rs.getObject("starts_on", LocalDate.class), ends = rs.getObject("ends_on", LocalDate.class);
        String status = rs.getObject("ended_at") != null || ends.isBefore(today) ? "ENDED" : starts.isAfter(today) ? "SCHEDULED" : "LIVE";
        return new Notice(rs.getObject("id", UUID.class), rs.getString("title"), rs.getString("body"), List.of(rs.getString("audience").split(",")), rs.getBoolean("important"),
                starts, ends, status, rs.getObject("email_sent_at") != null, rs.getObject("created_at", OffsetDateTime.class));
    }

    public List<Notice> list(AccountPrincipal who) {
        staff.requireOwner(who);
        LocalDate today = today(clock);
        return jdbc.sql("select " + COLUMNS + " from platform_notice order by created_at desc, id").query((rs, n) -> map(rs, today)).list();
    }

    private Clean clean(Body b, boolean creating) {
        String title = text("title", b.title(), 3, 120), text = text("text", b.text(), 5, 500);
        if (b.audience() == null || b.audience().isEmpty() || !AUDIENCES.containsAll(b.audience())) throw new ApiValidationException("audience", "escolha entre Coordenador, Administrador e Professor");
        if (b.important() == null) throw new ApiValidationException("important", "obrigatório");
        if (b.startsOn() == null) throw new ApiValidationException("startsOn", "obrigatório");
        if (b.endsOn() == null) throw new ApiValidationException("endsOn", "obrigatório");
        if (b.endsOn().isBefore(b.startsOn())) throw new ApiValidationException("endsOn", "não pode ser antes do início");
        if (creating && b.startsOn().isBefore(today(clock))) throw new ApiValidationException("startsOn", "não pode ser antes de hoje");
        List<String> audience = AUDIENCES.stream().filter(b.audience()::contains).toList();
        return new Clean(title, text, audience, b.important(), b.startsOn(), b.endsOn());
    }

    private Map<String, Object> facts(Clean c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", c.title());
        m.put("audience", String.join(",", c.audience()));
        m.put("important", c.important());
        m.put("startsOn", c.startsOn().toString());
        m.put("endsOn", c.endsOn().toString());
        return m;
    }

    public UUID create(AccountPrincipal who, Body body) {
        staff.requireOwner(who);
        Clean c = clean(body, true);
        UUID id = transactions.provision(null, () -> {
            UUID created = jdbc.sql("insert into platform_notice (title, body, audience, important, starts_on, ends_on, created_by) "
                    + "values (:t, :b, string_to_array(:a, ','), :i, :s, :e, :by) returning id").param("t", c.title()).param("b", c.text()).param("a", String.join(",", c.audience()))
                    .param("i", c.important()).param("s", c.startsOn()).param("e", c.endsOn()).param("by", who.accountId()).query(UUID.class).single();
            audit.record(new AuditEntry(staff.actor(who), "platform_notice.created", "platform_notice", created.toString(), null, null, facts(c), null, null));
            return created;
        });
        mail.sendDue();
        return id;
    }

    public void update(AccountPrincipal who, UUID id, Body body) {
        staff.requireOwner(who);
        Clean c = clean(body, false);
        transactions.provision(null, () -> {
            Notice before = open(id);
            jdbc.sql("update platform_notice set title = :t, body = :b, audience = string_to_array(:a, ','), important = :i, starts_on = :s, ends_on = :e, updated_at = now() where id = :id")
                    .param("t", c.title()).param("b", c.text()).param("a", String.join(",", c.audience())).param("i", c.important()).param("s", c.startsOn())
                    .param("e", c.endsOn()).param("id", id).update();
            Map<String, Object> was = new LinkedHashMap<>();
            was.put("title", before.title());
            was.put("audience", String.join(",", before.audience()));
            was.put("important", before.important());
            was.put("startsOn", before.startsOn().toString());
            was.put("endsOn", before.endsOn().toString());
            audit.record(new AuditEntry(staff.actor(who), "platform_notice.updated", "platform_notice", id.toString(), null, was, facts(c), null, null));
            return null;
        });
        mail.sendDue();
    }

    public void end(AccountPrincipal who, UUID id) {
        staff.requireOwner(who);
        transactions.provision(null, () -> {
            Notice n = open(id);
            jdbc.sql("update platform_notice set ended_at = :now, updated_at = :now where id = :id").param("now", OffsetDateTime.now(clock)).param("id", id).update();
            audit.record(new AuditEntry(staff.actor(who), "platform_notice.ended", "platform_notice", id.toString(), null, null,
                    Map.of("title", n.title(), "startsOn", n.startsOn().toString(), "endsOn", n.endsOn().toString()), null, null));
            return null;
        });
    }

    /** O aviso que ainda vale: 404 se não existe, 409 se já terminou. */
    private Notice open(UUID id) {
        LocalDate today = today(clock);
        Notice n = jdbc.sql("select " + COLUMNS + " from platform_notice where id = :id for update").param("id", id).query((rs, i) -> map(rs, today)).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (n.status().equals("ENDED")) throw new ApiStatusException(ErrorCode.CONFLICT);
        return n;
    }

    /** R5: os avisos no ar para o perfil de quem chama (gestão), no máximo 3, os importantes primeiro. */
    public List<Active> active(AccountPrincipal who) {
        if (who == null || who.role() == null || !AUDIENCES.contains(who.role().name())) throw new AccessDeniedException("Permission denied");
        return new ArrayList<>(jdbc.sql("select id, title, body, important from platform_notice where ended_at is null and starts_on <= :d and ends_on >= :d and :r = any(audience) "
                + "order by important desc, created_at desc, id limit " + ACTIVE_LIMIT).param("d", today(clock)).param("r", who.role().name())
                .query((rs, n) -> new Active(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getBoolean(4))).list());
    }
}
