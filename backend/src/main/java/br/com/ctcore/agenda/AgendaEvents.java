package br.com.ctcore.agenda;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.trainingclass.TrainingClasses.Ref;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-AGE-04, RN-AGE-14 (issue 909): Evento do tipo Seminário, Reunião e Outro. O Evento Aula fica em {@code lesson} e o Recesso em
 * {@code no_class_day}. Só Coordenador e Administrador (da unidade, com AGENDA_EDIT) gravam. A Reunião nunca chega a Aluno e Responsável: o
 * portal lê só SEMINAR e OTHER. Sem inscrição nem cobrança (RN-AGE-11). Uma transação por chamada, evento e auditoria juntos.
 */
@Service
public class AgendaEvents {
    static final Set<String> KINDS = Set.of("SEMINAR", "MEETING", "OTHER");
    private static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");

    public record Input(UUID unitId, String kind, String title, String date, String startsAt, String endsAt, String notes) {}

    public record Event(UUID id, String kind, Ref unit, String title, String date, String startsAt, String endsAt, String notes, boolean canEdit, Ref createdBy) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Clock clock;

    public AgendaEvents(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.clock = clock;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static boolean management(AccountPrincipal who) {
        return who != null && (who.role() == Role.COORDINATOR || who.role() == Role.ADMINISTRATOR);
    }

    private void requireView(AccountPrincipal who) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.AGENDA_VIEW) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    private static boolean inReach(AccountPrincipal who, UUID unit) {
        return who.role() == Role.COORDINATOR || (who.units() != null && who.units().contains(unit));
    }

    /** Dentro da transação: fuso da unidade da organização e do alcance (404 senão). */
    private ZoneId zone(AccountPrincipal who, UUID unit) {
        if (unit == null) throw new ApiValidationException("unitId", "obrigatório");
        if (!inReach(who, unit)) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        return ZoneId.of(jdbc.sql("select timezone from unit where id = :id and organization_id = :org and active").param("id", unit).param("org", who.organizationId())
                .query(String.class).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND)));
    }

    private void requireManagement(AccountPrincipal who) {
        if (!management(who)) throw new AccessDeniedException("Permission denied");
    }

    private void requireEdit(AccountPrincipal who, UUID unit) {
        requireManagement(who);
        if (permissions.grant(who, Permission.AGENDA_EDIT, unit) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    private record Clean(String kind, String title, LocalDate date, LocalTime start, LocalTime end, String notes) {}

    private Clean clean(Input in, ZoneId zone) {
        if (in.kind() == null || !KINDS.contains(in.kind())) throw new ApiValidationException("kind", "use SEMINAR, MEETING ou OTHER");
        String title = in.title() == null ? "" : in.title().strip();
        if (title.isEmpty() || title.length() > 80) throw new ApiValidationException("title", "de 1 a 80 caracteres");
        LocalDate date;
        try {
            if (in.date() == null || in.date().isBlank()) throw new ApiValidationException("date", "obrigatório");
            date = Dates.parse(in.date());
        } catch (DateTimeParseException e) {
            throw new ApiValidationException("date", "data inválida, use yyyy-MM-dd");
        }
        LocalTime start = time("startsAt", in.startsAt()), end = time("endsAt", in.endsAt());
        if (!end.isAfter(start)) throw new ApiValidationException("endsAt", "o término precisa ser depois do início");
        if (date.atTime(start).isBefore(LocalDateTime.ofInstant(clock.instant(), zone))) throw new ApiValidationException("date", "o início não pode ficar no passado");
        String notes = in.notes() == null || in.notes().isBlank() ? null : in.notes().strip();
        if (notes != null && notes.length() > 500) throw new ApiValidationException("notes", "até 500 caracteres");
        return new Clean(in.kind(), title, date, start, end, notes);
    }

    private static LocalTime time(String field, String raw) {
        if (raw == null || !TIME.matcher(raw).matches()) throw new ApiValidationException(field, "horário HH:mm");
        return LocalTime.parse(raw);
    }

    private static Map<String, Object> snapshot(Event e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", e.kind());
        m.put("title", e.title());
        m.put("date", e.date());
        m.put("startsAt", e.startsAt());
        m.put("endsAt", e.endsAt());
        m.put("hasNotes", e.notes() != null);
        return m;
    }

    private static final String SELECT = "select e.id, e.kind, u.id, u.name, e.title, e.event_date, e.starts_at, e.ends_at, e.notes, cb.id, cb.name "
            + "from agenda_event e join unit u on u.id = e.unit_id and u.organization_id = e.organization_id left join account cb on cb.id = e.created_by ";

    private Event map(java.sql.ResultSet rs, boolean canEdit) throws java.sql.SQLException {
        UUID by = rs.getObject(10, UUID.class);
        return new Event(rs.getObject(1, UUID.class), rs.getString(2), new Ref(rs.getObject(3, UUID.class), rs.getString(4)), rs.getString(5),
                rs.getObject(6, LocalDate.class).toString(), rs.getObject(7, LocalTime.class).toString(), rs.getObject(8, LocalTime.class).toString(), rs.getString(9), canEdit,
                by == null ? null : new Ref(by, rs.getString(11)));
    }

    /** Dentro da transação: eventos da unidade no período, para a grade da Agenda. A Reunião vale para quem vê a Agenda da unidade (RN-AGE-14). */
    List<Event> inPeriod(AccountPrincipal who, UUID unit, LocalDate from, LocalDate to) {
        boolean edit = management(who) && permissions.grant(who, Permission.AGENDA_EDIT, unit) != Access.NONE;
        return jdbc.sql(SELECT + "where e.organization_id = :org and e.unit_id = :unit and e.event_date between :from and :to order by e.event_date, e.starts_at, e.id")
                .param("org", who.organizationId()).param("unit", unit).param("from", from).param("to", to).query((rs, n) -> map(rs, edit)).list();
    }

    public Event get(AccountPrincipal who, UUID id) {
        requireView(who);
        return transactions.execute(() -> {
            Event e = load(who, id);
            return e;
        });
    }

    private Event load(AccountPrincipal who, UUID id) {
        Event e = jdbc.sql(SELECT + "where e.organization_id = :org and e.id = :id").param("org", who.organizationId()).param("id", id).query((rs, n) -> map(rs, false)).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (!inReach(who, e.unit().id())) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        boolean edit = management(who) && permissions.grant(who, Permission.AGENDA_EDIT, e.unit().id()) != Access.NONE;
        return new Event(e.id(), e.kind(), e.unit(), e.title(), e.date(), e.startsAt(), e.endsAt(), e.notes(), edit, e.createdBy());
    }

    public Event create(AccountPrincipal who, Input in, String ip) {
        if (in == null) throw new ApiValidationException("unitId", "obrigatório");
        return transactions.execute(() -> {
            requireView(who);
            requireManagement(who);
            ZoneId zone = zone(who, in.unitId());
            requireEdit(who, in.unitId());
            Clean c = clean(in, zone);
            UUID id = UUID.randomUUID();
            jdbc.sql("insert into agenda_event (id, organization_id, unit_id, kind, title, event_date, starts_at, ends_at, notes, created_by) "
                    + "values (:id, :org, :unit, :kind, :title, :date, :start, :end, :notes, :by)").param("id", id).param("org", who.organizationId()).param("unit", in.unitId())
                    .param("kind", c.kind()).param("title", c.title()).param("date", c.date()).param("start", c.start()).param("end", c.end()).param("notes", c.notes())
                    .param("by", who.accountId()).update();
            Event out = load(who, id);
            audit.record(new AuditEntry(actor(who), "agenda_event.created", "agenda_event", id.toString(), in.unitId(), null, snapshot(out), null, ip));
            return out;
        });
    }

    public Event update(AccountPrincipal who, UUID id, Input in, String ip) {
        if (in == null) throw new ApiValidationException("title", "obrigatório");
        return transactions.execute(() -> {
            requireView(who);
            Event before = load(who, id);
            requireEdit(who, before.unit().id());
            Clean c = clean(new Input(before.unit().id(), in.kind(), in.title(), in.date(), in.startsAt(), in.endsAt(), in.notes()), zone(who, before.unit().id()));
            jdbc.sql("update agenda_event set kind = :kind, title = :title, event_date = :date, starts_at = :start, ends_at = :end, notes = :notes "
                    + "where organization_id = :org and id = :id").param("kind", c.kind()).param("title", c.title()).param("date", c.date()).param("start", c.start())
                    .param("end", c.end()).param("notes", c.notes()).param("org", who.organizationId()).param("id", id).update();
            Event after = load(who, id);
            audit.record(new AuditEntry(actor(who), "agenda_event.updated", "agenda_event", id.toString(), before.unit().id(), snapshot(before), snapshot(after), null, ip));
            return after;
        });
    }

    public void delete(AccountPrincipal who, UUID id, String ip) {
        transactions.execute(() -> {
            requireView(who);
            Event before = load(who, id);
            requireEdit(who, before.unit().id());
            jdbc.sql("delete from agenda_event where organization_id = :org and id = :id").param("org", who.organizationId()).param("id", id).update();
            audit.record(new AuditEntry(actor(who), "agenda_event.deleted", "agenda_event", id.toString(), before.unit().id(), snapshot(before), null, null, ip));
            return null;
        });
    }
}
