package br.com.ctcore.agenda;

import br.com.ctcore.agenda.NoClassDays.Item;
import br.com.ctcore.agenda.NoClassDays.Plan;
import br.com.ctcore.agenda.NoClassDays.PreviewLesson;
import br.com.ctcore.agenda.NoClassDays.UnitCtx;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.communication.AnnouncementWrite;
import br.com.ctcore.communication.AnnouncementWrite.DayNotice;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-AGE-05: criar, editar e desfazer dia sem aula. Uma transação por chamada: dia, aulas canceladas e auditoria juntos (tudo ou nada). Só as
 * aulas com {@code no_class_day_id} do dia são devolvidas, para não reabrir cancelamento manual (D6). Nenhuma operação toca dado financeiro (RN-AGE-11).
 */
@Service
public class NoClassDayWrite {
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final NoClassDays days;
    private final AuditService audit;
    private final AnnouncementWrite announcements;
    private final FutureLessons future;

    public NoClassDayWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, NoClassDays days, AuditService audit, AnnouncementWrite announcements,
            FutureLessons future) {
        this.future = future;
        this.announcements = announcements;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.days = days;
        this.audit = audit;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private void requireFree(UUID org, UUID unit, LocalDate start, LocalDate end, UUID self) {
        // R7 (issue 657): o feriado não impede o recesso; só outro recesso conflita.
        int clash = jdbc.sql("select count(*) from no_class_day where organization_id = :org and unit_id = :unit and starts_on <= :e and ends_on >= :s "
                + "and origin <> 'HOLIDAY' and (cast(:self as uuid) is null or id <> :self)").param("org", org).param("unit", unit).param("s", start).param("e", end)
                .param("self", self).query(Integer.class).single();
        if (clash > 0) throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("startsOn", "já existe recesso neste período")));
    }

    private void saveClasses(UUID org, UUID day, List<UUID> classIds) {
        for (UUID c : classIds) {
            jdbc.sql("insert into no_class_day_class (organization_id, no_class_day_id, class_id) values (:org, :day, :c)")
                    .param("org", org).param("day", day).param("c", c).update();
        }
    }

    private int cancel(UUID org, UUID day, String origin, String reason, List<PreviewLesson> lessons) {
        if (lessons.isEmpty()) return 0;
        return jdbc.sql("update lesson set cancelled = true, cancel_reason_code = :code, cancel_reason = :reason, no_class_day_id = :day "
                + "where organization_id = :org and id in (:ids)").param("code", "HOLIDAY".equals(origin) ? "HOLIDAY" : "OTHER").param("reason", reason)
                .param("day", day).param("org", org).param("ids", lessons.stream().map(PreviewLesson::id).toList()).update();
    }

    private int release(UUID org, UUID day) {
        return jdbc.sql("update lesson set cancelled = false, cancel_reason_code = null, cancel_reason = null, no_class_day_id = null "
                + "where organization_id = :org and no_class_day_id = :day").param("org", org).param("day", day).update();
    }

    /** R3: um dia por unidade, tudo ou nada. */
    public List<Item> create(AccountPrincipal who, NoClassDays.Input in, String ip) {
        return transactions.execute(() -> {
            Plan p = days.plan(who, in, true, null);
            UUID org = who.organizationId();
            for (UnitCtx u : p.units()) {
                future.lockClasses(org, u.id(), null); // a mudança de horário em curso termina antes, para o recesso cancelar as aulas novas
                requireFree(org, u.id(), p.start(), p.end(), null);
            }
            String origin = who.role() == Role.COORDINATOR ? "COORDINATOR" : "UNIT"; // R9: feriado só o sistema cria (HolidayDays)
            List<Item> out = new ArrayList<>();
            UUID batch = UUID.randomUUID();
            Map<UUID, UnitCtx> created = new LinkedHashMap<>();
            for (UnitCtx u : p.units()) {
                UUID id = UUID.randomUUID();
                jdbc.sql("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, reason_code, origin, notice_status, notice_mode, notice_at, created_by, batch_id) "
                        + "values (:id, :org, :unit, :s, :e, :reason, :code, :origin, :status, :mode, :at, :by, :batch)").param("id", id).param("org", org)
                        .param("unit", u.id()).param("s", p.start()).param("e", p.end()).param("reason", p.reason()).param("code", p.why().code()).param("origin", origin)
                        .param("status", "Ainda não avisado").param("mode", "NOW").param("at", null, java.sql.Types.TIMESTAMP_WITH_TIMEZONE).param("by", who.accountId()).param("batch", batch).update();
                saveClasses(org, id, p.classIds());
                int cancelled = cancel(org, id, origin, p.reason(), days.affected(org, u, p.start(), p.end(), p.classIds()));
                // RN-AGE-10: o aviso da hora sai agora; o da véspera, 24 horas antes do início (se ainda couber)
                announcements.noClassDayNotice(org, who.accountId(), new DayNotice(id, u.id(), p.start(), p.end(), p.reason(), p.classIds(), "NOW", null));
                announcements.noClassDayEve(org, who.accountId(), new DayNotice(id, u.id(), p.start(), p.end(), p.reason(), p.classIds(), "SCHEDULED", days.eveAt(u, p.start())));
                Map<String, Object> next = new LinkedHashMap<>();
                next.put("startsOn", p.start().toString());
                next.put("endsOn", p.end().toString());
                next.put("reasonCode", p.why().code());
                next.put("origin", origin);
                next.put("classIds", p.classIds().stream().map(UUID::toString).toList());
                next.put("cancelledLessons", cancelled);
                audit.record(AuditEntry.coded(actor(who), "no_class_day.created", "no_class_day", id.toString(), u.id(), null, next, p.why(), ip));
                created.put(id, u);
            }
            // depois do laço: unitsInBatch conta os dias do lançamento, que só existem todos ao fim
            created.forEach((id, u) -> out.add(days.items(who, u, "and d.id = :id", Map.of("id", id), days.today(u)).get(0)));
            return out;
        });
    }

    private record Stored(UUID unitId, LocalDate startsOn, String status, String mode, Instant noticeAt, String origin) {}

    /** Dentro da transação: 404 fora da organização ou do alcance, 409 se o dia já começou (D5) ou é feriado (issue 657, R7). */
    private Stored editable(AccountPrincipal who, UUID id) {
        days.requireManage(who);
        Stored s = stored(who, id);
        UnitCtx u = days.unit(who, s.unitId());
        if ("HOLIDAY".equals(s.origin()) || !s.startsOn().isAfter(days.today(u))) throw new ApiStatusException(ErrorCode.CONFLICT);
        return s;
    }

    private Stored stored(AccountPrincipal who, UUID id) {
        return jdbc.sql("select unit_id, starts_on, notice_status, notice_mode, notice_at, origin from no_class_day where id = :id and organization_id = :org")
                .param("id", id).param("org", who.organizationId()).query((rs, n) -> {
                    OffsetDateTime at = rs.getObject(5, OffsetDateTime.class);
                    return new Stored(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4),
                            at == null ? null : at.toInstant(), rs.getString(6));
                }).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    /** R10: período, motivo, turmas e aviso; as aulas que saíram voltam e as recém afetadas são canceladas. */
    public Item update(AccountPrincipal who, UUID id, NoClassDays.Input in, String ip) {
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Stored s = editable(who, id);
            future.lockClasses(org, s.unitId(), null);
            Plan p = days.plan(who, in, true, List.of(s.unitId()));
            UnitCtx u = p.units().get(0);
            requireFree(org, u.id(), p.start(), p.end(), id);
            Item before = days.items(who, u, "and d.id = :id", Map.of("id", id), days.today(u)).get(0);
            int released = release(org, id);
            jdbc.sql("update no_class_day set starts_on = :s, ends_on = :e, reason = :reason, reason_code = :code "
                    + "where id = :id and organization_id = :org").param("s", p.start()).param("e", p.end()).param("reason", p.reason()).param("code", p.why().code())
                    .param("id", id).param("org", org).update();
            jdbc.sql("delete from no_class_day_class where no_class_day_id = :id and organization_id = :org").param("id", id).param("org", org).update();
            saveClasses(org, id, p.classIds());
            int cancelled = cancel(org, id, s.origin(), p.reason(), days.affected(org, u, p.start(), p.end(), p.classIds()));
            // R8: o aviso da hora já saiu e não muda; o da véspera é refeito com o período novo
            announcements.noClassDayEve(org, who.accountId(), new DayNotice(id, u.id(), p.start(), p.end(), p.reason(), p.classIds(), "SCHEDULED", days.eveAt(u, p.start())));
            Item after = days.items(who, u, "and d.id = :id", Map.of("id", id), days.today(u)).get(0);
            Map<String, Object> next = days.snapshot(after);
            next.put("releasedLessons", released);
            next.put("cancelledLessons", cancelled);
            audit.record(AuditEntry.coded(actor(who), "no_class_day.updated", "no_class_day", id.toString(), u.id(), days.snapshot(before), next, p.why(), ip));
            return after;
        });
    }

    /** R11: apaga o dia e devolve as aulas que ele cancelou; {@code notify} avisa que as aulas voltaram se o dia já foi avisado (D7). */
    public void delete(AccountPrincipal who, UUID id, boolean notify, String ip) {
        transactions.execute(() -> {
            UUID org = who.organizationId();
            Stored s = editable(who, id);
            future.lockClasses(org, s.unitId(), null);
            UnitCtx u = days.unit(who, s.unitId());
            Item before = days.items(who, u, "and d.id = :id", Map.of("id", id), days.today(u)).get(0);
            int released = release(org, id);
            announcements.noClassDayRemoved(org, who.accountId(), id, notify);
            jdbc.sql("delete from no_class_day where id = :id and organization_id = :org").param("id", id).param("org", org).update();
            Map<String, Object> next = new LinkedHashMap<>();
            next.put("notify", notify);
            next.put("releasedLessons", released);
            audit.record(new AuditEntry(actor(who), "no_class_day.deleted", "no_class_day", id.toString(), u.id(), days.snapshot(before), next, null, ip));
            return null;
        });
    }
}
