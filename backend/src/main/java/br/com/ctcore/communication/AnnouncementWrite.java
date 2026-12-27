package br.com.ctcore.communication;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.communication.AnnouncementTargets.Destination;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.sql.Types;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RF-COM-02: prévia, criação (enviar agora ou agendar) e edição do agendado. Permissão e destino em {@link AnnouncementTargets}; texto em {@link AnnouncementText}. */
@Service
public class AnnouncementWrite {
    /** Entrada de {@code preview}, de {@code POST /announcements} e do {@code PUT} do agendado; datas e horas chegam como texto para o erro apontar o campo. */
    public record Draft(String targetKind, UUID classId, UUID modalityId, UUID unitId, String type, String title, String body, List<String> channels,
            String imageName, String pinnedUntil, String sendAt, UUID noClassDayId, String aboutDate, String aboutTime, List<UUID> studentIds) {}

    public record Preview(int recipients, int students, int adults, int guardians, int portal, int email, List<String> channels) {}

    public record Created(UUID id, String status, Integer recipients) {}

    /** O agendado que se pode editar, nos campos do {@link Draft}; `studentIds` só em `STUDENTS`. */
    public record Editable(String targetKind, UUID unitId, UUID classId, UUID modalityId, List<UUID> studentIds, String type, String title, String body,
            List<String> channels, LocalDate pinnedUntil, OffsetDateTime sendAt) {}

    /** RN-COM-07 (D5). */
    public static final int DAILY_LIMIT = 20;
    private static final java.util.Locale PT_BR = java.util.Locale.forLanguageTag("pt-BR");
    private static final String DEFAULT_ZONE = "America/Sao_Paulo";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final AnnouncementTargets targets;
    private final AnnouncementRecipients recipients;
    private final AnnouncementSender sender;
    private final AuditService audit;
    private final Clock clock;
    private final MessageSource messages;

    public AnnouncementWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, AnnouncementTargets targets, AnnouncementRecipients recipients,
            AnnouncementSender sender, AuditService audit, Clock clock, MessageSource messages) {
        this.messages = messages;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.targets = targets;
        this.recipients = recipients;
        this.sender = sender;
        this.audit = audit;
        this.clock = clock;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** R3/D4: PORTAL sempre, depois EMAIL; PUSH e qualquer outro valor são recusados. */
    static List<String> channels(List<String> given) {
        List<String> in = given == null ? List.of() : given;
        for (String c : in) {
            if (!List.of("PORTAL", "EMAIL").contains(c)) throw new ApiValidationException("channels", "canal inválido: " + c);
        }
        List<String> result = new ArrayList<>(List.of("PORTAL"));
        if (in.contains("EMAIL")) result.add("EMAIL");
        return result;
    }

    String zoneOf(UUID org, UUID unit) {
        if (unit == null) return DEFAULT_ZONE;
        return jdbc.sql("select timezone from unit where organization_id = :org and id = :id").param("org", org).param("id", unit).query(String.class).optional().orElse(DEFAULT_ZONE);
    }

    /** RN-COM-07: enviados e agendados do dia local ({@code unit} nulo: o limite próprio de "todas as unidades"); a mesma conta do limite do {@code insert}. */
    long usedOn(UUID org, UUID unit, String zone, LocalDate day) {
        return jdbc.sql("select count(*) from announcement a where a.organization_id = :org and a.unit_id is not distinct from cast(:unit as uuid) "
                + "and (coalesce(a.sent_at, a.scheduled_for) at time zone :zone)::date = :day")
                .param("org", org).param("unit", unit, Types.OTHER).param("zone", zone).param("day", day).query(Long.class).single();
    }

    /** R2: nada é gravado. */
    public Preview preview(AccountPrincipal who, Draft d) {
        targets.requireAnnouncements(who);
        List<String> channels = channels(d.channels());
        return transactions.execute(() -> {
            Destination dest = targets.resolve(who, d.targetKind(), d.classId(), d.modalityId(), d.unitId(), d.studentIds());
            return previewOf(who.organizationId(), dest, channels, now());
        });
    }

    private Preview previewOf(UUID org, Destination dest, List<String> channels, OffsetDateTime now) {
        var found = recipients.find(org, dest, now);
        return new Preview(found.recipients(), found.students(), found.adults(), found.guardians(), found.recipients(), found.emails(), channels);
    }

    /** Campos do {@link Draft} já validados (o que não depende do destino). */
    private record Fields(String type, String title, String body, List<String> channels, OffsetDateTime sendAt, LocalDate pinnedUntil, LocalDate aboutDate,
            LocalTime aboutTime) {}

    /** R3, R4, R7, R8: valida, confere o destino, respeita o limite do dia, grava e, sem {@code sendAt}, envia na hora. */
    public Created create(AccountPrincipal who, Draft d, String ip) {
        targets.requireAnnouncements(who);
        OffsetDateTime now = now();
        Fields f = validate(d, now);
        return transactions.execute(() -> {
            Destination dest = targets.resolve(who, d.targetKind(), d.classId(), d.modalityId(), d.unitId(), d.studentIds());
            checkPinned(who.organizationId(), dest.unitId(), f.pinnedUntil(), now);
            if (d.noClassDayId() != null) checkDay(who.organizationId(), d.noClassDayId(), dest.unitId());
            if (f.sendAt() != null) checkWindow(who.organizationId(), dest.unitId(), f.sendAt(), f.aboutDate(), f.aboutTime(), d.noClassDayId());
            Created created = insert(who.organizationId(), who.accountId(), dest, f.type(), f.title(), f.body(), f.channels(), f.pinnedUntil(), f.sendAt(), now,
                    d.noClassDayId());
            if (d.noClassDayId() != null) linkDay(who.organizationId(), d.noClassDayId(), f.sendAt());
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("title", f.title());
            after.put("type", f.type());
            after.put("target", dest.kind());
            after.put("channels", String.join(",", f.channels()));
            after.put("status", created.status());
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "announcement.create", "announcement",
                    created.id().toString(), dest.unitId(), Map.of(), after, null, ip));
            return created.status().equals("SENT") ? new Created(created.id(), created.status(), sender.dispatch(who.organizationId(), created.id(), now)) : created;
        });
    }

    /** RN-COM-06 (issue 1112): leitura para editar, com os erros do {@link #update}; só lê. */
    public Editable find(AccountPrincipal who, UUID id) {
        targets.requireAnnouncements(who);
        record Row(boolean sent, boolean noClassDay, Editable value) {}
        return transactions.execute(() -> {
            Row row = jdbc.sql("select a.sent_at is not null, a.no_class_day_id is not null, a.target_kind, a.unit_id, a.class_id, a.modality_id, "
                    + "array(select s.student_id from announcement_student s where s.organization_id = a.organization_id and s.announcement_id = a.id order by s.student_id), "
                    + "a.type, a.title, a.body, a.channels, a.pinned_until, a.scheduled_for from announcement a where a.organization_id = :org and a.id = :id")
                    .param("org", who.organizationId()).param("id", id)
                    .query((rs, n) -> new Row(rs.getBoolean(1), rs.getBoolean(2), new Editable(rs.getString(3), rs.getObject(4, UUID.class), rs.getObject(5, UUID.class),
                            rs.getObject(6, UUID.class), "STUDENTS".equals(rs.getString(3)) ? List.of((UUID[]) rs.getArray(7).getArray()) : null, rs.getString(8),
                            rs.getString(9), rs.getString(10), List.of((String[]) rs.getArray(11).getArray()), rs.getObject(12, LocalDate.class),
                            rs.getObject(13, OffsetDateTime.class))))
                    .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            targets.requireReach(who, row.value().unitId());
            requireEditable(row.sent(), row.noClassDay());
            return row.value();
        });
    }

    private static void requireEditable(boolean sent, boolean noClassDay) {
        if (sent) throw new ApiStatusException(ErrorCode.ANNOUNCEMENT_ALREADY_SENT);
        if (noClassDay) {
            throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("noClassDayId", "o comunicado de dia sem aula se altera na agenda")));
        }
    }

    /** O agendado como está gravado, travado para a edição. */
    private record Current(UUID unitId, boolean sent, boolean noClassDay, String title, String type, String target, String channels, OffsetDateTime sendAt,
            String studentIds) {}

    private static String target(String kind, UUID classId, UUID modalityId) {
        UUID id = classId != null ? classId : modalityId;
        return id == null ? kind : kind + ":" + id;
    }

    /** O destino é o tipo (com turma ou modalidade), a unidade e, em alunos selecionados, os ids em ordem. */
    private static Map<String, Object> audited(String title, String type, String target, UUID unitId, String studentIds, String channels, OffsetDateTime sendAt) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("title", title);
        m.put("type", type);
        m.put("target", target);
        m.put("unitId", unitId == null ? null : unitId.toString());
        m.put("studentIds", studentIds);
        m.put("channels", channels);
        m.put("sendAt", sendAt.toInstant().toString());
        return m;
    }

    /**
     * RN-COM-06 (issue 375): substitui o comunicado ainda agendado e devolve a prévia do destino novo. Precisa alcançar o destino antigo e o novo; o autor é
     * mantido. A linha fica travada até o fim, para o envio ({@link AnnouncementSender#dispatch}) não sair com o conteúdo antigo.
     */
    public Preview update(AccountPrincipal who, UUID id, Draft d, String ip) {
        targets.requireAnnouncements(who);
        OffsetDateTime now = now();
        if (d.noClassDayId() != null) throw new ApiValidationException("noClassDayId", "o comunicado de dia sem aula se altera na agenda");
        Fields f = validate(d, now);
        if (f.sendAt() == null) throw new ApiValidationException("sendAt", "obrigatório");
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Current old = jdbc.sql("select unit_id, sent_at is not null, no_class_day_id is not null, title, type, target_kind, class_id, modality_id, "
                    + "array_to_string(channels, ','), scheduled_for, (select string_agg(s.student_id::text, ',' order by s.student_id::text) from announcement_student s "
                    + "where s.organization_id = a.organization_id and s.announcement_id = a.id) from announcement a where a.organization_id = :org and a.id = :id for update")
                    .param("org", org).param("id", id)
                    .query((rs, n) -> new Current(rs.getObject(1, UUID.class), rs.getBoolean(2), rs.getBoolean(3), rs.getString(4), rs.getString(5),
                            target(rs.getString(6), rs.getObject(7, UUID.class), rs.getObject(8, UUID.class)), rs.getString(9), rs.getObject(10, OffsetDateTime.class), rs.getString(11)))
                    .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            targets.requireReach(who, old.unitId());
            requireEditable(old.sent(), old.noClassDay());
            Destination dest = targets.resolve(who, d.targetKind(), d.classId(), d.modalityId(), d.unitId(), d.studentIds());
            checkPinned(org, dest.unitId(), f.pinnedUntil(), now);
            checkWindow(org, dest.unitId(), f.sendAt(), f.aboutDate(), f.aboutTime(), null);
            // D4: o limite só vale para quem entra no dia; corrigir o texto num dia já cheio passa.
            if (!Objects.equals(old.unitId(), dest.unitId()) || !localDay(org, old.unitId(), old.sendAt()).equals(localDay(org, dest.unitId(), f.sendAt()))) {
                checkDailyLimit(org, dest.unitId(), f.sendAt());
            }
            if (jdbc.sql("update announcement set unit_id = :unit, target_kind = :kind, class_id = :class, modality_id = :mod, type = :type, title = :title, "
                    + "body = :body, channels = cast(:channels as text[]), scheduled_for = :when, pinned_until = :pinned where organization_id = :org and id = :id and sent_at is null")
                    .param("unit", dest.unitId(), Types.OTHER).param("kind", dest.kind()).param("class", dest.classId(), Types.OTHER)
                    .param("mod", dest.modalityId(), Types.OTHER).param("type", f.type()).param("title", f.title()).param("body", f.body())
                    .param("channels", "{" + String.join(",", f.channels()) + "}").param("when", f.sendAt()).param("pinned", f.pinnedUntil(), Types.DATE)
                    .param("org", org).param("id", id).update() != 1) {
                throw new ApiStatusException(ErrorCode.ANNOUNCEMENT_ALREADY_SENT);
            }
            jdbc.sql("delete from announcement_class where organization_id = :org and announcement_id = :id").param("org", org).param("id", id).update();
            jdbc.sql("delete from announcement_student where organization_id = :org and announcement_id = :id").param("org", org).param("id", id).update();
            linkTargets(org, id, dest);
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "announcement.update", "announcement",
                    id.toString(), dest.unitId(), audited(old.title(), old.type(), old.target(), old.unitId(), old.studentIds(), old.channels(), old.sendAt()),
                    audited(f.title(), f.type(), target(dest.kind(), dest.classId(), dest.modalityId()), dest.unitId(),
                            dest.studentIds() == null ? null : dest.studentIds().stream().map(UUID::toString).sorted().collect(Collectors.joining(",")),
                            String.join(",", f.channels()), f.sendAt()), null, ip));
            return previewOf(org, dest, f.channels(), now);
        });
    }

    private void checkPinned(UUID org, UUID unit, LocalDate pinnedUntil, OffsetDateTime now) {
        if (pinnedUntil != null && pinnedUntil.isBefore(now.atZoneSameInstant(ZoneId.of(zoneOf(org, unit))).toLocalDate())) {
            throw new ApiValidationException("pinnedUntil", "não pode ser anterior a hoje");
        }
    }

    private Fields validate(Draft d, OffsetDateTime now) {
        // RN-COM-05 (issue 911): o campo segue no Draft só para ser recusado; campo desconhecido seria ignorado sem aviso.
        if (d.imageName() != null && !d.imageName().isBlank()) throw new ApiValidationException("imageName", "comunicado não tem imagem");
        String type = d.type();
        if (type == null || !Announcements.TYPES.contains(type)) throw new ApiValidationException("type", "tipo de comunicado inválido");
        String title = d.title() == null ? "" : d.title().strip();
        if (title.isEmpty() || title.length() > 120) throw new ApiValidationException("title", "de 1 a 120 caracteres");
        String body = AnnouncementText.validate(d.body());
        List<String> channels = channels(d.channels());
        OffsetDateTime sendAt = null;
        if (d.sendAt() != null && !d.sendAt().isBlank()) {
            try {
                sendAt = Dates.parseDateTime(d.sendAt());
            } catch (DateTimeException e) {
                throw new ApiValidationException("sendAt", "use data e hora, como 2026-11-03T19:00:00-03:00");
            }
            if (!sendAt.isAfter(now)) throw new ApiValidationException("sendAt", "precisa ser no futuro");
        }
        LocalDate pinned = null;
        if (d.pinnedUntil() != null && !d.pinnedUntil().isBlank()) {
            try {
                pinned = Dates.parse(d.pinnedUntil());
            } catch (DateTimeException e) {
                throw new ApiValidationException("pinnedUntil", "use AAAA-MM-DD");
            }
        }
        if (d.noClassDayId() != null && !"NO_CLASS_DAY".equals(type)) throw new ApiValidationException("type", "o comunicado ligado a um dia sem aula é do tipo NO_CLASS_DAY");
        LocalDate aboutDate = about("aboutDate", d.aboutDate(), Dates::parse, "use AAAA-MM-DD");
        LocalTime aboutTime = about("aboutTime", d.aboutTime(), LocalTime::parse, "use HH:MM");
        if (aboutTime != null && aboutDate == null) throw new ApiValidationException("aboutTime", "informe também aboutDate");
        return new Fields(type, title, body, channels, sendAt, pinned, aboutDate, aboutTime);
    }

    private static <T> T about(String field, String value, java.util.function.Function<String, T> parse, String hint) {
        if (value == null || value.isBlank()) return null;
        try {
            return parse.apply(value);
        } catch (DateTimeException e) {
            throw new ApiValidationException(field, hint);
        }
    }

    /**
     * RNF-53 (issue 658, D2): o agendado sai antes do fato de que trata. O início do fato é {@code aboutDate} + {@code aboutTime} (00:00 sem hora) ou o
     * primeiro dia do dia sem aula, no fuso da unidade do destino. Sem fato, vale só "no futuro".
     */
    private void checkWindow(UUID org, UUID unit, OffsetDateTime sendAt, LocalDate aboutDate, LocalTime aboutTime, UUID noClassDayId) {
        LocalDateTime start = null;
        if (aboutDate != null) start = aboutDate.atTime(aboutTime == null ? LocalTime.MIDNIGHT : aboutTime);
        if (noClassDayId != null) {
            LocalDate first = jdbc.sql("select starts_on from no_class_day where organization_id = :org and id = :id").param("org", org).param("id", noClassDayId)
                    .query(LocalDate.class).single();
            if (start == null || first.atStartOfDay().isBefore(start)) start = first.atStartOfDay();
        }
        if (start != null && sendAt.toInstant().isAfter(start.atZone(ZoneId.of(zoneOf(org, unit))).toInstant())) {
            throw new ApiValidationException("sendAt", "precisa ser antes do início do fato de que o comunicado trata");
        }
    }

    /** R11/CA20: dia ainda não avisado, da unidade do destino; o dia passa a "Agendado" (a tarefa ou o envio na hora o põe em "Enviado"). */
    private void checkDay(UUID org, UUID day, UUID unit) {
        var row =jdbc.sql("select unit_id, notice_status from no_class_day where organization_id = :org and id = :id").param("org", org).param("id", day)
                .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getString(2)}).optional()
                .orElseThrow(() -> new ApiValidationException("noClassDayId", "dia sem aula não encontrado"));
        if (!"Ainda não avisado".equals(row[1]) || !row[0].equals(unit)) {
            throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("noClassDayId", "o dia já foi avisado ou é de outra unidade")));
        }
    }

    private void linkDay(UUID org, UUID day, OffsetDateTime sendAt) {
        jdbc.sql("update no_class_day set notice_mode = :mode, notice_at = :at, notice_status = :status where organization_id = :org and id = :id")
                .param("mode", sendAt == null ? "NOW" : "SCHEDULED").param("at", sendAt, Types.TIMESTAMP_WITH_TIMEZONE)
                .param("status", sendAt == null ? "Ainda não avisado" : "Agendado").param("org", org).param("id", day).update();
    }

    /** Dados do aviso de um dia sem aula (RN-AGE-10); {@code mode} é NONE, NOW ou SCHEDULED. */
    public record DayNotice(UUID dayId, UUID unitId, LocalDate start, LocalDate end, String reason, List<UUID> classIds, String mode, java.time.Instant sendAt) {}

    private static String period(LocalDate start, LocalDate end) {
        var f = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");
        return start.equals(end) ? start.format(f) : start.format(f) + " a " + end.format(f);
    }

    /**
     * R11, na transação de quem chama: mantém um único comunicado do dia; {@code author} nulo é o aviso automático do feriado ("Sistema", issue 657). Enviado fica como está; agendado é refeito com os dados novos (ou apagado, se o
     * modo é NONE); NOW envia na hora e o remetente põe o dia em "Enviado".
     */
    public void noClassDayNotice(UUID org, UUID author, DayNotice n) {
        Boolean sent = jdbc.sql("select sent_at is not null from announcement where organization_id = :org and no_class_day_id = :day and no_class_day_phase = 'MAIN'").param("org", org).param("day", n.dayId())
                .query(Boolean.class).optional().orElse(null);
        if (Boolean.TRUE.equals(sent)) return;
        if (sent != null) jdbc.sql("delete from announcement where organization_id = :org and no_class_day_id = :day and no_class_day_phase = 'MAIN'").param("org", org).param("day", n.dayId()).update();
        if ("NONE".equals(n.mode())) return;
        boolean classes = !n.classIds().isEmpty();
        Destination dest = new Destination(classes ? "CLASSES" : "UNIT", null, null, n.unitId(), classes ? n.classIds() : null);
        String when = period(n.start(), n.end());
        OffsetDateTime now = now();
        OffsetDateTime at = "SCHEDULED".equals(n.mode()) ? n.sendAt().atOffset(ZoneOffset.UTC) : null;
        Created created = insert(org, author, dest, "NO_CLASS_DAY", messages.getMessage("announcement.noClassDay.title", null, PT_BR),
                messages.getMessage("announcement.noClassDay.body", new Object[] {when, n.reason()}, PT_BR), List.of("PORTAL", "EMAIL"), null, at, now, n.dayId());
        if (at == null) sender.dispatch(org, created.id(), now);
    }

    /**
     * Issue 909 (RN-AGE-10): o aviso da véspera do recesso, agendado em {@code n.sendAt()}. Refaz o ainda não enviado; sem horário (menos de um dia para o
     * início) só apaga o antigo. O aviso da hora (MAIN) não é tocado.
     */
    public void noClassDayEve(UUID org, UUID author, DayNotice n) {
        jdbc.sql("delete from announcement where organization_id = :org and no_class_day_id = :day and no_class_day_phase = 'EVE' and sent_at is null")
                .param("org", org).param("day", n.dayId()).update();
        if (n.sendAt() == null) return;
        boolean classes = !n.classIds().isEmpty();
        Destination dest = new Destination(classes ? "CLASSES" : "UNIT", null, null, n.unitId(), classes ? n.classIds() : null);
        insert(org, author, dest, "NO_CLASS_DAY", messages.getMessage("announcement.noClassDayEve.title", null, PT_BR),
                messages.getMessage("announcement.noClassDayEve.body", new Object[] {period(n.start(), n.end()), n.reason()}, PT_BR), List.of("PORTAL", "EMAIL"), null,
                n.sendAt().atOffset(ZoneOffset.UTC), now(), n.dayId(), "EVE");
    }

    /**
     * R11, R8 (issue 909): dia desfeito. Os comunicados ainda agendados saem; se o da hora já foi enviado e o pedido marcou avisar, sai "Aviso geral" de aulas de
     * volta para o mesmo destino.
     */
    public void noClassDayRemoved(UUID org, UUID author, UUID dayId, boolean notify) {
        var sentMain = jdbc.sql("select target_kind, class_id, modality_id, unit_id, array(select class_id from announcement_class c "
                + "where c.organization_id = a.organization_id and c.announcement_id = a.id) from announcement a where a.organization_id = :org and a.no_class_day_id = :day "
                + "and a.no_class_day_phase = 'MAIN' and a.sent_at is not null")
                .param("org", org).param("day", dayId).query((rs, n) -> new Object[] {rs.getString(1), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                        rs.getObject(4, UUID.class), rs.getArray(5).getArray()}).optional().orElse(null);
        jdbc.sql("delete from announcement where organization_id = :org and no_class_day_id = :day and sent_at is null").param("org", org).param("day", dayId).update();
        if (sentMain == null || !notify) return;
        List<UUID> classes = List.of((UUID[]) sentMain[4]);
        Destination dest = new Destination((String) sentMain[0], (UUID) sentMain[1], (UUID) sentMain[2], (UUID) sentMain[3], "CLASSES".equals(sentMain[0]) ? classes : null);
        OffsetDateTime now = now();
        Created created = insert(org, author, dest, "GENERAL", messages.getMessage("announcement.classesBack.title", null, PT_BR),
                messages.getMessage("announcement.classesBack.body", null, PT_BR), List.of("PORTAL", "EMAIL"), null, null, now, null);
        sender.dispatch(org, created.id(), now, true); // RN-COM-13: quem soube do Recesso sabe que as aulas voltaram
    }

    /**
     * Grava a linha (agendada para {@code sendAt} ou, sem ele, para agora: o envio logo a seguir a reivindica) com o limite do dia (R8). O envio na hora
     * fica a cargo de quem chama, depois da auditoria.
     */
    Created insert(UUID org, UUID author, Destination dest, String type, String title, String body, List<String> channels, LocalDate pinnedUntil,
            OffsetDateTime sendAt, OffsetDateTime now, UUID noClassDayId) {
        return insert(org, author, dest, type, title, body, channels, pinnedUntil, sendAt, now, noClassDayId, "MAIN");
    }

    Created insert(UUID org, UUID author, Destination dest, String type, String title, String body, List<String> channels, LocalDate pinnedUntil,
            OffsetDateTime sendAt, OffsetDateTime now, UUID noClassDayId, String phase) {
        OffsetDateTime when = sendAt != null ? sendAt : now;
        // Issue 657 (D3): o aviso automático (sem autor) não conta para o limite, senão a geração de aulas falharia.
        if (author != null) checkDailyLimit(org, dest.unitId(), when);
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into announcement (id, organization_id, unit_id, target_kind, class_id, modality_id, type, title, body, channels, scheduled_for, author_account_id, "
                + "pinned_until, no_class_day_id, no_class_day_phase) values (:id, :org, :unit, :kind, :class, :mod, :type, :title, :body, cast(:channels as text[]), :when, :author, "
                + ":pinned, :day, :phase)")
                .param("id", id).param("org", org).param("unit", dest.unitId(), Types.OTHER).param("kind", dest.kind()).param("class", dest.classId(), Types.OTHER)
                .param("mod", dest.modalityId(), Types.OTHER).param("type", type).param("title", title).param("body", body)
                .param("channels", "{" + String.join(",", channels) + "}").param("when", when).param("author", author, Types.OTHER).param("pinned", pinnedUntil, Types.DATE).param("day", noClassDayId, Types.OTHER).param("phase", phase).update();
        linkTargets(org, id, dest);
        return new Created(id, sendAt == null ? "SENT" : "SCHEDULED", null);
    }

    private LocalDate localDay(UUID org, UUID unit, OffsetDateTime when) {
        return when.atZoneSameInstant(ZoneId.of(zoneOf(org, unit))).toLocalDate();
    }

    /** RN-COM-07: trava o par (organização, unidade) até o fim da transação e recusa o 21º do dia. */
    private void checkDailyLimit(UUID org, UUID unit, OffsetDateTime when) {
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(:key, 0))").param("key", org + ":" + (unit == null ? "ORGANIZATION" : unit)).query().singleRow();
        if (usedOn(org, unit, zoneOf(org, unit), localDay(org, unit, when)) >= DAILY_LIMIT) throw new ApiStatusException(ErrorCode.ANNOUNCEMENT_DAILY_LIMIT);
    }

    private void linkTargets(UUID org, UUID id, Destination dest) {
        if (dest.classIds() != null) {
            for (UUID classId : dest.classIds()) {
                jdbc.sql("insert into announcement_class (organization_id, announcement_id, class_id) values (:org, :id, :class)").param("org", org).param("id", id)
                        .param("class", classId).update();
            }
        }
        if (dest.studentIds() != null) {
            for (UUID studentId : dest.studentIds()) {
                jdbc.sql("insert into announcement_student (organization_id, announcement_id, student_id) values (:org, :id, :student)").param("org", org).param("id", id)
                        .param("student", studentId).update();
            }
        }
    }
}
