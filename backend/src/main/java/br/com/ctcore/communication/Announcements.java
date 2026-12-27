package br.com.ctcore.communication;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-COM-01: a lista de comunicados da gestão e o cancelamento do agendado. Quem vê (D2): Coordenador tudo; Administrador as unidades dele (sem "todas as
 * unidades"); Professor o que enviou e o destinado às suas turmas, já enviado e com o texto. O comunicado enviado não se apaga nem se edita (RN-COM-06). Só contagens de destinatários
 * e leituras na resposta, nunca dados de pessoa.
 */
@Service
public class Announcements {
    public record Target(String kind, UUID id, String name) {}

    /** {@code body}: texto sem os sinais, só para o Professor, que não tem outra rota para lê-lo (RN-COM-01); nulo para a gestão. */
    public record Item(UUID id, OffsetDateTime date, Target target, String title, String type, String author, String status, Integer recipients, long reads,
            LocalDate pinnedUntil, Integer estimatedRecipients, boolean editable, String body) {
        Item withEstimate(int n) {
            return new Item(id, date, target, title, type, author, status, recipients, reads, pinnedUntil, n, editable, body);
        }
    }

    public record DailyLimit(Unit unit, Org organization) {}

    public record Unit(UUID id, String name, long used, int limit) {}

    public record Org(long used, int limit) {}

    public record AnnouncementList(List<Item> items, int page, int size, long total) {}

    public record Filter(String from, String to, List<UUID> classId, List<String> type, List<UUID> unitId, List<UUID> authorId, List<UUID> modalityId) {}

    public record Author(UUID id, String name) {}

    public record Authors(List<Author> items) {}

    public static final Set<String> SORT_FIELDS = Set.of("date", "title", "type", "createdAt");
    static final Set<String> TYPES = Set.of("CANCELED_CLASS", "EXTRA_CLASS", "TEACHER_CHANGE", "SCHEDULE_CHANGE", "NO_CLASS_DAY", "GENERAL", "OTHER");
    /** S1: o "todas as unidades" não tem unidade; vale o fuso padrão da V3. */
    private static final String ZONE = "coalesce(u.timezone, 'America/Sao_Paulo')";
    /** Nome do destino; no CLASSES (dia sem aula), as turmas separadas por vírgula. */
    private static final String NAME = "case when a.target_kind = 'CLASSES' then (select string_agg(k.name, ', ' order by lower(k.name)) from announcement_class ac "
            + "join training_class k on k.organization_id = ac.organization_id and k.id = ac.class_id where ac.organization_id = a.organization_id and ac.announcement_id = a.id) "
            + "when a.target_kind = 'STUDENTS' then null else coalesce(c.name, m.name, u.name) end";
    private static final String JOINS = " from announcement a left join unit u on u.organization_id = a.organization_id and u.id = a.unit_id "
            + "left join training_class c on c.organization_id = a.organization_id and c.id = a.class_id left join modality m on m.id = a.modality_id "
            + "left join account au on au.id = a.author_account_id where ";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final AnnouncementWrite write;
    private final AnnouncementRecipients recipients;
    private final Clock clock;

    public Announcements(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, AnnouncementWrite write,
            AnnouncementRecipients recipients, Clock clock) {
        this.write = write;
        this.recipients = recipients;
        this.clock = clock;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
    }

    private static LocalDate date(String field, String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Dates.parse(value);
        } catch (DateTimeException e) {
            throw new ApiValidationException(field, "use AAAA-MM-DD");
        }
    }

    private void requireAnnouncements(AccountPrincipal who) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.ANNOUNCEMENTS) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    public AnnouncementList list(AccountPrincipal who, Filter f, PageRequest page) {
        // RN-COM-01 (issue 904): o Professor só lê, no alcance dele (reach); as demais rotas exigem a permissão.
        if (who == null || who.role() != Role.TEACHER) requireAnnouncements(who);
        LocalDate[] period = MultiFilter.period(f.from(), f.to());
        LocalDate from = period[0], to = period[1];
        List<UUID> classIds = MultiFilter.of("classId", f.classId()), unitIds = MultiFilter.of("unitId", f.unitId());
        List<UUID> authorIds = MultiFilter.of("authorId", f.authorId()), modalityIds = MultiFilter.of("modalityId", f.modalityId());
        List<String> types = MultiFilter.of("type", f.type());
        if (types != null && !TYPES.containsAll(types)) throw new ApiValidationException("type", "tipo de comunicado inválido");
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            if (unitIds != null) {
                for (UUID id : unitIds) {
                    jdbc.sql("select 1 from unit where organization_id = :org and id = :id").param("org", org).param("id", id).query(Integer.class).optional()
                            .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
                }
            }
            Map<String, Object> params = new HashMap<>();
            params.put("org", org);
            StringBuilder where = new StringBuilder("a.organization_id = :org");
            List<UUID> units = unitIds;
            if (!reach(who, where, params)) return new AnnouncementList(List.of(), page.page(), page.size(), 0);
            if (who.role() == Role.ADMINISTRATOR) {
                // R3: unidade fora do alcance do Administrador some do resultado, sem erro.
                units = MultiFilter.within(unitIds, who.units());
                if (units != null && units.isEmpty()) return new AnnouncementList(List.of(), page.page(), page.size(), 0);
            }
            if (authorIds != null) {
                where.append(" and a.author_account_id in (:author)");
                params.put("author", authorIds);
            }
            if (modalityIds != null) {
                // D4 (issue 658): o destino na modalidade e o de turma (ou turmas, no dia sem aula) da modalidade.
                where.append(" and (a.modality_id in (:mod) or a.class_id in (select k.id from training_class k where k.organization_id = a.organization_id and k.modality_id in (:mod)) "
                        + "or exists (select 1 from announcement_class ac join training_class k on k.organization_id = ac.organization_id and k.id = ac.class_id "
                        + "where ac.organization_id = a.organization_id and ac.announcement_id = a.id and k.modality_id in (:mod)))");
                params.put("mod", modalityIds);
            }
            if (units != null) {
                where.append(" and a.unit_id in (:unit)");
                params.put("unit", units);
            }
            if (classIds != null) {
                where.append(" and (a.class_id in (:class) or exists (select 1 from announcement_class ac where ac.organization_id = a.organization_id and ac.announcement_id = a.id and ac.class_id in (:class)))");
                params.put("class", classIds);
            }
            if (types != null) {
                where.append(" and a.type in (:type)");
                params.put("type", types);
            }
            if (from != null) {
                where.append(" and (coalesce(a.sent_at, a.scheduled_for) at time zone " + ZONE + ")::date >= :from");
                params.put("from", from);
            }
            if (to != null) {
                where.append(" and (coalesce(a.sent_at, a.scheduled_for) at time zone " + ZONE + ")::date <= :to");
                params.put("to", to);
            }
            String from_ = JOINS + where;
            long total = jdbc.sql("select count(*)" + from_).params(params).query(Long.class).single();
            var sort = page.sort() == null ? new PageRequest.Sort("createdAt", true) : page.sort();
            String direction = sort.desc() ? " desc" : " asc";
            String order = switch (sort.field()) {
                case "title" -> "lower(a.title)" + direction;
                case "type" -> "a.type" + direction;
                case "date" -> "coalesce(a.sent_at, a.scheduled_for)" + direction;
                default -> "a.created_at" + direction;
            };
            params.put("limit", page.size());
            params.put("offset", page.offset());
            // reads em subconsulta: um join duplicaria linhas na paginação.
            List<Item> items = jdbc.sql("select a.id, coalesce(a.sent_at, a.scheduled_for), a.target_kind, case when a.target_kind in ('CLASSES', 'STUDENTS') then null else coalesce(c.id, m.id, u.id) end, " + NAME + ", a.title, a.type, "
                    + "coalesce(nullif(btrim(au.name), ''), au.email), a.sent_at is null, a.recipient_count, "
                    + "(select count(*) from announcement_read r where r.announcement_id = a.id and r.organization_id = a.organization_id), a.pinned_until, "
                    + "a.sent_at is null and a.no_class_day_id is null, a.body" + from_
                    + " order by " + order + ", a.id limit :limit offset :offset").params(params)
                    .query((rs, n) -> new Item(rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class),
                            new Target(rs.getString(3), rs.getObject(4, UUID.class), rs.getString(5)), rs.getString(6), rs.getString(7), rs.getString(8),
                            rs.getBoolean(9) ? "SCHEDULED" : "SENT", rs.getObject(10) == null ? null : rs.getInt(10), rs.getLong(11), rs.getObject(12, LocalDate.class), null,
                            // RN-COM-06 (issue 1112): o Professor não edita.
                            rs.getBoolean(13) && who.role() != Role.TEACHER, who.role() == Role.TEACHER ? AnnouncementText.plain(rs.getString(14)) : null)).list();
            // Estimativa só das linhas agendadas da página (no máximo size consultas).
            items = items.stream().map(i -> "SCHEDULED".equals(i.status()) ? i.withEstimate(estimate(org, i.id())) : i).toList();
            return new AnnouncementList(items, page.page(), page.size(), total);
        });
    }

    /** Alcance de quem lista (D2), usado pela lista e pelos autores; {@code false} quando a pessoa não alcança nenhum comunicado. */
    private static boolean reach(AccountPrincipal who, StringBuilder where, Map<String, Object> params) {
        if (who.role() == Role.ADMINISTRATOR) {
            Set<UUID> reach = who.units() == null ? Set.of() : who.units();
            if (reach.isEmpty()) return false;
            where.append(" and a.unit_id in (:reach)");
            params.put("reach", reach);
        } else if (who.role() == Role.TEACHER) {
            // RN-COM-01: o agendado ainda pode mudar ou ser cancelado; o Professor só o vê depois do envio.
            where.append(" and a.sent_at is not null and (a.author_account_id = :acc or a.class_id in (" + AnnouncementTargets.TEACHER_CLASSES + ") or exists (select 1 from announcement_class ac where ac.organization_id = a.organization_id "
                    + "and ac.announcement_id = a.id and ac.class_id in (" + AnnouncementTargets.TEACHER_CLASSES + ")))");
            params.put("acc", who.accountId());
        }
        return true;
    }

    /** D5 (issue 658): os autores dos comunicados que a pessoa vê, para o filtro Autor; só id e nome (o e-mail só quando não há nome, como na lista). Só lê. */
    public Authors authors(AccountPrincipal who) {
        requireAnnouncements(who);
        return transactions.execute(() -> {
            Map<String, Object> params = new HashMap<>();
            params.put("org", who.organizationId());
            StringBuilder where = new StringBuilder("a.organization_id = :org");
            if (!reach(who, where, params)) return new Authors(List.of());
            return new Authors(jdbc.sql("select id, name from (select distinct au.id, coalesce(nullif(btrim(au.name), ''), au.email) as name from announcement a "
                    + "join account au on au.id = a.author_account_id where " + where + ") x order by lower(name), id").params(params).query((rs, n) -> new Author(rs.getObject(1, UUID.class), rs.getString(2))).list());
        });
    }

    private int estimate(UUID org, UUID id) {
        var d = jdbc.sql("select a.target_kind, a.class_id, a.modality_id, a.unit_id, array(select ac.class_id from announcement_class ac where ac.organization_id = a.organization_id "
                + "and ac.announcement_id = a.id), array(select s.student_id from announcement_student s where s.organization_id = a.organization_id "
                + "and s.announcement_id = a.id) from announcement a where a.organization_id = :org and a.id = :id").param("org", org).param("id", id)
                .query((rs, n) -> new AnnouncementTargets.Destination(rs.getString(1), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getObject(4, UUID.class),
                        "CLASSES".equals(rs.getString(1)) ? List.of((UUID[]) rs.getArray(5).getArray()) : null,
                        List.of((UUID[]) rs.getArray(6).getArray()))).single();
        return recipients.find(org, d, OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).recipients();
    }

    /** RN-COM-07: uso do limite do dia da unidade e, só para o Coordenador, o da organização inteira. Mesmo alcance de {@code list}; só lê. */
    public DailyLimit dailyLimit(AccountPrincipal who, UUID unitId) {
        requireAnnouncements(who);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            UUID id = unitId;
            if (id == null) {
                List<UUID> own = who.role() == Role.COORDINATOR ? jdbc.sql("select id from unit where organization_id = :org and active").param("org", org).query(UUID.class).list()
                        : List.copyOf(who.units() == null ? Set.<UUID>of() : who.units());
                if (own.size() != 1) throw new ApiValidationException("unitId", "obrigatório");
                id = own.get(0);
            }
            String name = jdbc.sql("select name from unit where organization_id = :org and id = :id").param("org", org).param("id", id).query(String.class).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (permissions.grant(who, Permission.ANNOUNCEMENTS, id) == Access.NONE) throw new AccessDeniedException("Permission denied");
            Instant now = clock.instant();
            String zone = write.zoneOf(org, id);
            Unit unit = new Unit(id, name, write.usedOn(org, id, zone, now.atZone(ZoneId.of(zone)).toLocalDate()), AnnouncementWrite.DAILY_LIMIT);
            // "Todas as unidades" não tem unidade: vale o fuso padrão, como no insert.
            Org all = who.role() != Role.COORDINATOR ? null : new Org(write.usedOn(org, null, write.zoneOf(org, null), now.atZone(ZoneId.of(write.zoneOf(org, null))).toLocalDate()), AnnouncementWrite.DAILY_LIMIT);
            return new DailyLimit(unit, all);
        });
    }

    private record Found(UUID unit, UUID author, boolean sent, String title, String kind, String targetName) {}

    /** R5: cancela o agendado (apaga a linha, D9). Sem trava (o papel não tem UPDATE): o {@code sent_at is null} do delete decide a corrida com o envio. */
    public void cancel(AccountPrincipal who, UUID id, String ip) {
        requireAnnouncements(who);
        transactions.execute(() -> {
            UUID org = who.organizationId();
            Found found = jdbc.sql("select a.unit_id, a.author_account_id, a.sent_at is not null, a.title, a.target_kind, coalesce(c.name, m.name, u.name) "
                    + "from announcement a left join unit u on u.organization_id = a.organization_id and u.id = a.unit_id "
                    + "left join training_class c on c.organization_id = a.organization_id and c.id = a.class_id left join modality m on m.id = a.modality_id "
                    + "where a.organization_id = :org and a.id = :id").param("org", org).param("id", id)
                    .query((rs, n) -> new Found(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getBoolean(3), rs.getString(4), rs.getString(5), rs.getString(6)))
                    .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (permissions.grant(who, Permission.ANNOUNCEMENTS, found.unit()) == Access.NONE
                    || who.role() == Role.TEACHER && !who.accountId().equals(found.author())) {
                throw new AccessDeniedException("Permission denied");
            }
            if (found.sent()) throw new ApiStatusException(ErrorCode.ANNOUNCEMENT_ALREADY_SENT);
            if (jdbc.sql("delete from announcement where organization_id = :org and id = :id and sent_at is null").param("org", org).param("id", id).update() != 1) {
                throw new ApiStatusException(ErrorCode.ANNOUNCEMENT_ALREADY_SENT);
            }
            Map<String, Object> before = new HashMap<>();
            before.put("title", found.title());
            before.put("target", found.kind() + (found.targetName() == null ? "" : ":" + found.targetName()));
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "announcement.cancel", "announcement", id.toString(),
                    found.unit(), before, Map.of(), null, ip));
            return null;
        });
    }
}
