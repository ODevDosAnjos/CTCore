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
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-PNL-08 (R7, R8): notas de versão guardadas na plataforma. O Dono escreve; a gestão lê só as já publicadas. A auditoria não tem organização. */
@Service
public class PlatformReleaseNotes {
    static final List<String> AREAS = List.of("home", "operation", "people", "finance", "reports", "settings");

    public record Note(UUID id, LocalDate publishedOn, String area, String title, String text, OffsetDateTime createdAt) {}

    /** O que a gestão lê: as mesmas colunas, sem quem criou (que nem o painel devolve). */
    public record Body(LocalDate publishedOn, String area, String title, String text) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final AuditService audit;
    private final Clock clock;

    public PlatformReleaseNotes(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.audit = audit;
        this.clock = clock;
    }

    private static final String SELECT = "select id, published_on, area, title, body, created_at from release_note ";
    private static final String ORDER = "order by published_on desc, created_at desc, id";

    private static Note map(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Note(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getString(5), rs.getObject(6, OffsetDateTime.class));
    }

    public List<Note> list(AccountPrincipal who) {
        staff.requireOwner(who);
        return jdbc.sql(SELECT + ORDER).query(PlatformReleaseNotes::map).list();
    }

    /** R8: só as já publicadas, para Coordenador, Administrador e Professor. */
    public List<Note> published(AccountPrincipal who) {
        if (who == null || who.role() == null || !PlatformNotices.AUDIENCES.contains(who.role().name())) throw new AccessDeniedException("Permission denied");
        return jdbc.sql(SELECT + "where published_on <= :d " + ORDER).param("d", PlatformNotices.today(clock)).query(PlatformReleaseNotes::map).list();
    }

    private Body clean(Body b) {
        if (b.publishedOn() == null) throw new ApiValidationException("publishedOn", "obrigatório");
        if (b.publishedOn().isAfter(PlatformNotices.today(clock))) throw new ApiValidationException("publishedOn", "não pode ser no futuro");
        if (b.area() == null || !AREAS.contains(b.area())) throw new ApiValidationException("area", "valor inválido");
        return new Body(b.publishedOn(), b.area(), PlatformNotices.text("title", b.title(), 3, 120), PlatformNotices.text("text", b.text(), 5, 1000));
    }

    private static Map<String, Object> facts(Body c) {
        return Map.of("title", c.title(), "area", c.area(), "publishedOn", c.publishedOn().toString());
    }

    public UUID create(AccountPrincipal who, Body body) {
        staff.requireOwner(who);
        Body c = clean(body);
        return transactions.provision(null, () -> {
            UUID id = jdbc.sql("insert into release_note (published_on, area, title, body, created_by) values (:p, :a, :t, :b, :by) returning id").param("p", c.publishedOn())
                    .param("a", c.area()).param("t", c.title()).param("b", c.text()).param("by", who.accountId()).query(UUID.class).single();
            audit.record(new AuditEntry(staff.actor(who), "release_note.created", "release_note", id.toString(), null, null, facts(c), null, null));
            return id;
        });
    }

    public void update(AccountPrincipal who, UUID id, Body body) {
        staff.requireOwner(who);
        Body c = clean(body);
        transactions.provision(null, () -> {
            Note was = jdbc.sql(SELECT + "where id = :id for update").param("id", id).query(PlatformReleaseNotes::map).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            jdbc.sql("update release_note set published_on = :p, area = :a, title = :t, body = :b, updated_at = now() where id = :id").param("p", c.publishedOn()).param("a", c.area())
                    .param("t", c.title()).param("b", c.text()).param("id", id).update();
            audit.record(new AuditEntry(staff.actor(who), "release_note.updated", "release_note", id.toString(), null,
                    facts(new Body(was.publishedOn(), was.area(), was.title(), was.text())), facts(c), null, null));
            return null;
        });
    }

    public void delete(AccountPrincipal who, UUID id) {
        staff.requireOwner(who);
        transactions.provision(null, () -> {
            Note was = jdbc.sql(SELECT + "where id = :id for update").param("id", id).query(PlatformReleaseNotes::map).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            jdbc.sql("delete from release_note where id = :id").param("id", id).update();
            audit.record(new AuditEntry(staff.actor(who), "release_note.deleted", "release_note", id.toString(), null, null,
                    facts(new Body(was.publishedOn(), was.area(), was.title(), was.text())), null, null));
            return null;
        });
    }
}
