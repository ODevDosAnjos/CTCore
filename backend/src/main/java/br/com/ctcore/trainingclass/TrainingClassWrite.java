package br.com.ctcore.trainingclass;

import br.com.ctcore.agenda.FutureLessons;
import br.com.ctcore.agenda.Holidays;
import br.com.ctcore.agenda.LessonGenerator;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.communication.ClassNotices;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-TUR-03: criar e editar turma, e as opções do formulário. Organização, perfil e alcance vêm da sessão. A unidade não muda depois
 * de criada (D2) e turma desativada não é editável (D3). Não há presença nem frequência aqui (RN-TUR-06).
 */
@Service
public class TrainingClassWrite {
    private static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");

    public record SlotInput(Integer weekday, String startsAt, String endsAt) {}

    public record Input(UUID unitId, String style, String level, UUID modalityId, UUID ageRangeId, List<SlotInput> schedule,
            UUID headTeacherId, List<UUID> assistantIds, Boolean notifyClass) {}

    /** RN-TUR-05: cada professor traz as modalidades que ensina, para a janela só oferecer quem ensina a da turma. */
    public record TeacherOption(UUID id, String name, List<UUID> modalityIds) {}

    /** RF-TUR-03 (D5): feriados nacionais de hoje, no fuso da unidade, até 56 dias depois. */
    public record HolidayRef(String code, String date) {}

    /** RN-MOD-05: a janela só oferece os estilos da modalidade escolhida, na ordem da tabela. */
    public record ModalityOption(UUID id, String name, List<TrainingClasses.Choice> styles) {}

    public record UnitOption(UUID id, String name, List<ModalityOption> modalities, List<TeacherOption> teachers, List<HolidayRef> holidays) {}

    public record Options(List<UnitOption> units, List<TrainingClasses.AgeRangeRef> ageRanges, List<TrainingClasses.Choice> levels) {}

    private record Clean(UUID unitId, String style, String level, UUID modalityId, UUID ageRangeId, List<TrainingClasses.Slot> schedule,
            UUID headId, Set<UUID> assistants, Boolean notifyClass) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final TrainingClasses classes;
    private final ClassScheduleChange scheduleChange;
    private final AuditService audit;
    private final LessonGenerator lessons;
    private final Clock clock;
    private final FutureLessons future;
    private final ClassNotices notices;

    public TrainingClassWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, TrainingClasses classes,
            ClassScheduleChange scheduleChange, AuditService audit, LessonGenerator lessons, Clock clock, FutureLessons future,
            ClassNotices notices) {
        this.notices = notices;
        this.future = future;
        this.lessons = lessons;
        this.clock = clock;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.classes = classes;
        this.scheduleChange = scheduleChange;
        this.audit = audit;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static Clean clean(Input in) {
        if (in == null || in.modalityId() == null) throw new ApiValidationException("modalityId", "obrigatório");
        if (in.headTeacherId() == null) throw new ApiValidationException("headTeacherId", "obrigatório");
        if (in.level() != null && TrainingClasses.levelName(in.level()) == null) throw new ApiValidationException("level", "valor inválido");
        List<TrainingClasses.Slot> schedule = slots(in.schedule());
        Set<UUID> assistants = new LinkedHashSet<>();
        for (UUID a : in.assistantIds() == null ? List.<UUID>of() : in.assistantIds()) {
            if (a == null || a.equals(in.headTeacherId()) || !assistants.add(a)) {
                throw new ApiValidationException("assistantIds", "auxiliar repetido ou igual ao titular");
            }
        }
        return new Clean(in.unitId(), in.style(), in.level(), in.modalityId(), in.ageRangeId(), schedule, in.headTeacherId(), assistants,
                in.notifyClass());
    }

    private static List<TrainingClasses.Slot> slots(List<SlotInput> asked) {
        if (asked == null || asked.isEmpty()) throw new ApiValidationException("schedule", "informe ao menos um horário");
        Set<Integer> days = new HashSet<>();
        List<TrainingClasses.Slot> out = new ArrayList<>();
        for (SlotInput s : asked) {
            if (s == null || s.weekday() == null || s.weekday() < 1 || s.weekday() > 7 || !days.add(s.weekday())) {
                throw new ApiValidationException("schedule", "dia de 1 a 7, sem repetir");
            }
            if (s.startsAt() == null || s.endsAt() == null || !TIME.matcher(s.startsAt()).matches() || !TIME.matcher(s.endsAt()).matches()
                    || LocalTime.parse(s.endsAt()).compareTo(LocalTime.parse(s.startsAt())) <= 0) {
                throw new ApiValidationException("schedule", "horário HH:mm, com término depois do início");
            }
            out.add(new TrainingClasses.Slot(s.weekday(), s.startsAt(), s.endsAt()));
        }
        out.sort(Comparator.comparingInt(TrainingClasses.Slot::weekday));
        return out;
    }

    public TrainingClasses.Detail create(AccountPrincipal who, Input input, String ip) {
        classes.requireAccess(who);
        Clean c = clean(input);
        if (c.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
        return transactions.execute(() -> {
            future.lock(who.organizationId()); // o titular pode estar saindo da unidade ou sendo inativado
            if (who.role() == Role.ADMINISTRATOR && (who.units() == null || !who.units().contains(c.unitId()))) {
                throw new AccessDeniedException("Unit out of reach");
            }
            int unit = jdbc.sql("select count(*) from unit where organization_id = :org and active and id = :id")
                    .param("org", who.organizationId()).param("id", c.unitId()).query(Integer.class).single();
            if (unit == 0) throw new ApiValidationException("unitId", "escolha uma academia ativa");
            checkReferences(who, c, c.unitId());
            String name = generatedName(who, c);
            refuseTakenName(who, c.unitId(), name, null);
            UUID id = UUID.randomUUID();
            try {
                jdbc.sql("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, age_range_id, style, level, "
                        + "head_teacher_id) values (:id, :org, :unit, :name, :key, :modality, :age, :style, :level, :head)")
                        .param("id", id).param("org", who.organizationId()).param("unit", c.unitId()).param("name", name)
                        .param("key", Modalities.normalize(name)).param("style", c.style()).param("level", c.level())
                        .param("modality", c.modalityId()).param("age", c.ageRangeId())
                        .param("head", c.headId()).update();
            } catch (DuplicateKeyException e) {
                throw nameTaken();
            }
            replaceChildren(who, id, c);
            lessons.forClass(who.organizationId(), id, clock.instant(), actor(who), "CLASS_CREATED", ip); // RN-AGE-01 (D3)
            audit.record(new AuditEntry(actor(who), "class.created", "training_class", id.toString(), c.unitId(), null,
                    snapshot(name, styleName(c.modalityId(), c.style()), TrainingClasses.levelName(c.level()), c.modalityId(), c.ageRangeId(),
                            c.schedule(), c.headId(), c.assistants()),
                    null, ip));
            return classes.get(who, id);
        });
    }

    public TrainingClasses.Detail update(AccountPrincipal who, UUID id, Input input, String ip) {
        classes.requireAccess(who);
        Clean c = clean(input);
        return transactions.execute(() -> {
            future.lock(who.organizationId());
            jdbc.sql("select id from training_class where id = :id and organization_id = :org for update")
                    .param("id", id).param("org", who.organizationId()).query(UUID.class).optional();
            TrainingClasses.Detail before = classes.get(who, id); // permissão, alcance e 404; depois da trava, para comparar com o que a edição anterior gravou
            UUID unit = before.unit().id();
            if (before.status().equals("INACTIVE")) throw new ApiStatusException(ErrorCode.CONFLICT);
            if (!before.modality().id().equals(c.modalityId()) && classes.hasStudents(id)) { // RN-TUR-01
                throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("modalityId", "a turma tem alunos; a modalidade não muda")));
            }
            checkReferences(who, c, unit);
            String name = generatedName(who, c);
            refuseTakenName(who, unit, name, id);
            try {
                jdbc.sql("update training_class set name = :name, name_key = :key, modality_id = :modality, age_range_id = :age, style = :style, "
                        + "level = :level, head_teacher_id = :head where id = :id and organization_id = :org")
                        .param("name", name).param("key", Modalities.normalize(name)).param("style", c.style()).param("level", c.level())
                        .param("modality", c.modalityId())
                        .param("age", c.ageRangeId()).param("head", c.headId())
                        .param("id", id).param("org", who.organizationId()).update();
            } catch (DuplicateKeyException e) {
                throw nameTaken();
            }
            replaceChildren(who, id, c);
            boolean newHead = !before.head().id().equals(c.headId());
            int toNewHead = newHead ? future.headChanged(who.organizationId(), id, c.headId()) : 0; // antes de refazer o horário
            boolean changed = !before.schedule().equals(c.schedule());
            boolean notify = (changed || newHead) && !Boolean.FALSE.equals(c.notifyClass());
            if (changed) scheduleChange.changed(id, before.schedule(), c.schedule(), actor(who), ip);
            Set<Integer> newTimes = c.schedule().stream().filter(s -> !before.schedule().contains(s)).map(TrainingClasses.Slot::weekday)
                    .collect(Collectors.toSet()); // dias que entraram ou mudaram de hora
            if (notify) notices.classChanged(who.organizationId(), id, changed, newTimes, toNewHead > 0); // RN-AGE-02: depois das aulas refeitas, um e-mail só
            Set<UUID> oldAssistants = new LinkedHashSet<>(before.assistants().stream().map(TrainingClasses.Ref::id).toList());
            Map<String, Object> old = snapshot(before.name(), before.style() == null ? null : before.style().name(),
                    before.level() == null ? null : before.level().name(), before.modality().id(), before.ageRange() == null ? null : before.ageRange().id(),
                    before.schedule(), before.head().id(), oldAssistants);
            Map<String, Object> next = snapshot(name, styleName(c.modalityId(), c.style()), TrainingClasses.levelName(c.level()), c.modalityId(),
                    c.ageRangeId(), c.schedule(), c.headId(), c.assistants());
            if (changed || newHead) next.put("notifyClass", notify);
            if (newHead) next.put("lessonsToNewHead", toNewHead);
            audit.record(new AuditEntry(actor(who), "class.updated", "training_class", id.toString(), unit, old, next, null, ip));
            return classes.get(who, id).withScheduleChanged(changed);
        });
    }

    /**
     * RN-PRO-05: troca só o titular de uma turma ativa, dentro da transação de quem chama (inativação de professor). Valida o novo titular
     * como na edição (ativo, da unidade, ensina a modalidade) e audita {@code class.updated}.
     */
    public void replaceHead(AccountPrincipal who, UUID classId, UUID newHeadId, String ip) {
        record Row(UUID unit, UUID modality, UUID head) {}
        Row row = jdbc.sql("select unit_id, modality_id, head_teacher_id from training_class where id = :id and organization_id = :org and status = 'ACTIVE' for update")
                .param("id", classId).param("org", who.organizationId())
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class))).single();
        if (!activeTeachers(who, row.unit(), row.modality(), Set.of(newHeadId))) {
            throw new ApiValidationException("replacements", "escolha um professor ativo da academia que ensine a modalidade");
        }
        jdbc.sql("update training_class set head_teacher_id = :head where id = :id and organization_id = :org")
                .param("head", newHeadId).param("id", classId).param("org", who.organizationId()).update();
        jdbc.sql("delete from training_class_assistant where organization_id = :org and class_id = :id and teacher_id = :t")
                .param("org", who.organizationId()).param("id", classId).param("t", newHeadId).update();
        int toNewHead = future.headChanged(who.organizationId(), classId, newHeadId);
        notices.classChanged(who.organizationId(), classId, false, Set.of(), toNewHead > 0);
        audit.record(new AuditEntry(actor(who), "class.updated", "training_class", classId.toString(), row.unit(),
                Map.of("headTeacherId", row.head().toString()), Map.of("headTeacherId", newHeadId.toString(), "lessonsToNewHead", toNewHead), null, ip));
    }

    /** D8: unidades ativas do alcance, com modalidades oferecidas e professores ativos de cada uma, e as faixas da organização. */
    public Options options(AccountPrincipal who) {
        classes.requireAccess(who);
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        if (admin && reach.isEmpty()) return new Options(List.of(), List.of(), TrainingClasses.LEVELS);
        return transactions.execute(() -> {
            var units = jdbc.sql("select id, name, timezone from unit where organization_id = :org and active" + (admin ? " and id in (:reach)" : "")
                    + " order by name, id").param("org", who.organizationId());
            if (admin) units = units.param("reach", reach);
            Map<UUID, List<TrainingClasses.Choice>> styles = new HashMap<>(); // catálogo global, igual para todas as academias
            jdbc.sql("select modality_id, code, name from modality_style order by modality_id, position")
                    .query((rs, n) -> styles.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                            .add(new TrainingClasses.Choice(rs.getString(2), rs.getString(3)))).list();
            List<UnitOption> out = units.query((rs, n) -> new UnitOption(rs.getObject(1, UUID.class), rs.getString(2), null, null, holidays(rs.getString(3)))).list().stream()
                    .map(u -> new UnitOption(u.id(), u.name(),
                            jdbc.sql("select m.id, m.name from modality m join organization_modality o on o.modality_id = m.id and o.organization_id = :org and o.active "
                                    + "join unit_modality um on um.modality_id = m.id and um.unit_id = :unit and um.offered order by m.name, m.id")
                                    .param("org", who.organizationId()).param("unit", u.id())
                                    .query((rs, n) -> new ModalityOption(rs.getObject(1, UUID.class), rs.getString(2),
                                            styles.getOrDefault(rs.getObject(1, UUID.class), List.of()))).list(),
                            jdbc.sql("select t.id, t.name, coalesce(array_agg(tm.modality_id order by tm.modality_id) filter (where tm.modality_id is not null), '{}') "
                                    + "from teacher t join teacher_unit tu on tu.teacher_id = t.id and tu.unit_id = :unit "
                                    + "left join teacher_modality tm on tm.teacher_id = t.id "
                                    + "where t.organization_id = :org and t.status = 'ACTIVE' group by t.id, t.name, t.name_key order by t.name_key, t.id")
                                    .param("org", who.organizationId()).param("unit", u.id())
                                    .query((rs, n) -> new TeacherOption(rs.getObject(1, UUID.class), rs.getString(2),
                                            List.of((UUID[]) rs.getArray(3).getArray()))).list(), u.holidays()))
                    .toList();
            List<TrainingClasses.AgeRangeRef> ages = jdbc.sql("select id, name, min_age, max_age from age_range where organization_id = :org order by min_age, name, id")
                    .param("org", who.organizationId())
                    .query((rs, n) -> new TrainingClasses.AgeRangeRef(rs.getObject(1, UUID.class), rs.getString(2), rs.getInt(3), (Integer) rs.getObject(4)))
                    .list();
            return new Options(out, ages, TrainingClasses.LEVELS);
        });
    }

    /** Modalidade oferecida e ativa, estilo dela, faixa da organização, titular e auxiliares ativos da unidade (400 no campo). */
    private void checkReferences(AccountPrincipal who, Clean c, UUID unit) {
        int offered = jdbc.sql("select count(*) from organization_modality o join unit_modality um on um.modality_id = o.modality_id "
                + "and um.unit_id = :unit and um.offered where o.organization_id = :org and o.modality_id = :m and o.active")
                .param("org", who.organizationId()).param("unit", unit).param("m", c.modalityId()).query(Integer.class).single();
        if (offered == 0) throw new ApiValidationException("modalityId", "escolha uma modalidade ativa oferecida pela academia");
        if (c.style() != null && styleName(c.modalityId(), c.style()) == null) { // RN-MOD-05
            throw new ApiValidationException("style", "escolha um estilo da modalidade");
        }
        if (c.ageRangeId() != null && jdbc.sql("select count(*) from age_range where organization_id = :org and id = :id")
                .param("org", who.organizationId()).param("id", c.ageRangeId()).query(Integer.class).single() == 0) {
            throw new ApiValidationException("ageRangeId", "faixa etária inválida");
        }
        if (!activeTeachers(who, unit, c.modalityId(), Set.of(c.headId()))) {
            throw new ApiValidationException("headTeacherId", "escolha um professor ativo da academia que ensine a modalidade");
        }
        if (!c.assistants().isEmpty() && !activeTeachers(who, unit, c.modalityId(), c.assistants())) {
            throw new ApiValidationException("assistantIds", "escolha professores ativos da academia que ensinem a modalidade");
        }
    }

    /** RN-TUR-05, RN-PRO-09: ativos, da unidade e com a modalidade da turma em "modalidades que ensina". */
    private boolean activeTeachers(AccountPrincipal who, UUID unit, UUID modalityId, Set<UUID> ids) {
        int found = jdbc.sql("select count(*) from teacher t where t.organization_id = :org and t.status = 'ACTIVE' and t.id in (:ids) "
                + "and exists (select 1 from teacher_unit tu where tu.teacher_id = t.id and tu.unit_id = :unit) "
                + "and exists (select 1 from teacher_modality tm where tm.teacher_id = t.id and tm.modality_id = :m)")
                .param("org", who.organizationId()).param("ids", ids).param("unit", unit).param("m", modalityId).query(Integer.class).single();
        return found == ids.size();
    }

    /** RN-TUR-01: nome único na unidade entre turmas ativas, sem caixa nem acento; a própria turma não conta. */
    private void refuseTakenName(AccountPrincipal who, UUID unit, String name, UUID self) {
        int taken = jdbc.sql("select count(*) from training_class where organization_id = :org and unit_id = :unit and name_key = :key "
                + "and status = 'ACTIVE' and (cast(:self as uuid) is null or id <> :self)")
                .param("org", who.organizationId()).param("unit", unit).param("key", Modalities.normalize(name)).param("self", self)
                .query(Integer.class).single();
        if (taken > 0) throw nameTaken();
    }

    /** RN-MOD-05: rótulo do estilo naquela modalidade; nulo sem código ou se o estilo não é dela. */
    private String styleName(UUID modality, String code) {
        if (code == null) return null;
        return jdbc.sql("select name from modality_style where modality_id = :m and code = :code")
                .param("m", modality).param("code", code).query(String.class).optional().orElse(null);
    }

    /** RN-TUR-01: nome gerado dos nomes da modalidade, da faixa e do estilo (já conferidos em {@link #checkReferences}) e do nível. */
    private String generatedName(AccountPrincipal who, Clean c) {
        String modality = jdbc.sql("select name from modality where id = :id").param("id", c.modalityId()).query(String.class).single();
        String ageRange = c.ageRangeId() == null ? null : jdbc.sql("select name from age_range where organization_id = :org and id = :id")
                .param("org", who.organizationId()).param("id", c.ageRangeId()).query(String.class).single();
        return TrainingClasses.className(modality, ageRange, styleName(c.modalityId(), c.style()), TrainingClasses.levelName(c.level()), c.schedule());
    }

    /** RF-TUR-03 (D5): feriados nacionais de hoje, no fuso da unidade, até 56 dias depois (8 semanas). */
    private List<HolidayRef> holidays(String timezone) {
        LocalDate today = LocalDate.now(clock.withZone(ZoneId.of(timezone)));
        return Holidays.between(today, today.plusDays(56)).stream().map(h -> new HolidayRef(h.code(), h.date().toString())).toList();
    }

    private static ApiStatusException nameTaken() {
        return new ApiStatusException(ErrorCode.CONFLICT); // D3: sem campo, a colisão vem da combinação
    }

    private void replaceChildren(AccountPrincipal who, UUID id, Clean c) {
        jdbc.sql("delete from training_class_schedule where organization_id = :org and class_id = :id").param("org", who.organizationId()).param("id", id).update();
        jdbc.sql("delete from training_class_assistant where organization_id = :org and class_id = :id").param("org", who.organizationId()).param("id", id).update();
        for (TrainingClasses.Slot s : c.schedule()) {
            jdbc.sql("insert into training_class_schedule (organization_id, class_id, weekday, starts_at, ends_at) values (:org, :id, :d, :s, :e)")
                    .param("org", who.organizationId()).param("id", id).param("d", s.weekday()).param("s", LocalTime.parse(s.startsAt()))
                    .param("e", LocalTime.parse(s.endsAt())).update();
        }
        for (UUID a : c.assistants()) {
            jdbc.sql("insert into training_class_assistant (organization_id, class_id, teacher_id) values (:org, :id, :t)")
                    .param("org", who.organizationId()).param("id", id).param("t", a).update();
        }
    }

    private static Map<String, Object> snapshot(String name, String style, String level, UUID modality, UUID age, List<TrainingClasses.Slot> schedule,
            UUID head, Set<UUID> assistants) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("style", style);
        m.put("level", level);
        m.put("modalityId", modality == null ? null : modality.toString());
        m.put("ageRangeId", age == null ? null : age.toString());
        m.put("schedule", schedule.stream().map(s -> s.weekday() + " " + s.startsAt() + "-" + s.endsAt()).toList());
        m.put("headTeacherId", head.toString());
        m.put("assistantIds", new TreeSet<>(assistants).stream().map(UUID::toString).toList());
        return m;
    }
}
