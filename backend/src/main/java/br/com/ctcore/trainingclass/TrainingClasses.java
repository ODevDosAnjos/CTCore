package br.com.ctcore.trainingclass;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.LastChange;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-TUR-01: lista de turmas da organização. Organização, perfil e alcance vêm da sessão. O Coordenador vê todas as unidades;
 * o Administrador, as dele. Presença e frequência não existem aqui (RN-TUR-06).
 */
@Service
public class TrainingClasses {
    static final Set<String> SORT = Set.of("name", "createdAt");
    static final int BLOCKERS = 5;
    private static final Set<String> STATUSES = Set.of("ACTIVE", "INACTIVE");

    /** RN-PRO-05: turma ativa cujo titular está inativo. Única definição: lista, ficha, Inícios e notificação. */
    private static final String NO_ACTIVE_HEAD = "(c.status = 'ACTIVE' and exists (select 1 from teacher ht "
            + "where ht.organization_id = c.organization_id and ht.id = c.head_teacher_id and ht.status <> 'ACTIVE'))";

    public record Filter(String q, List<UUID> modalityId, List<UUID> teacherId, List<UUID> ageRangeId, List<Integer> weekday, String status,
            Boolean withoutActiveHead) {}

    public record Ref(UUID id, String name) {}

    public record AgeRangeRef(UUID id, String name, int minAge, Integer maxAge) {}

    public record Slot(int weekday, String startsAt, String endsAt) {}

    /** RN-MOD-05: código e rótulo do estilo ou do nível ou público. */
    public record Choice(String code, String name) {}

    public record Row(UUID id, String name, Ref unit, Ref modality, AgeRangeRef ageRange, Choice style, Choice level, List<Slot> schedule, Ref head,
            List<Ref> assistants, int activeStudents, String status, boolean withoutActiveHead) {}

    /** Turma que ficou sem professor ativo quando o titular foi inativado. */
    public record Orphan(UUID id, String name, UUID unitId) {}

    public record NextClass(String date, String startsAt, String endsAt, Ref teacher) {}

    public record Student(UUID id, String name, boolean primary, String belt, String beltColor, String beltSecondaryColor, int degree) {}

    public record Blocker(UUID id, String name, String modality) {}

    public record Deactivation(boolean allowed, int blockingStudents, List<Blocker> blockingList) {}

    public record Counts(long active, long inactive) {}

    public record ClassList(List<Row> items, int page, int size, long total, Counts counts) {}

    public record Detail(UUID id, String name, String status, boolean withoutActiveHead, Ref unit, Ref modality, AgeRangeRef ageRange, Choice style,
            Choice level, List<Slot> schedule, Ref head,
            List<Ref> assistants, int activeStudents, NextClass nextClass,
            List<Student> students, Deactivation deactivation,
            LastChange lastChange, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean scheduleChanged) {
        Detail withScheduleChanged(boolean changed) {
            return new Detail(id, name, status, withoutActiveHead, unit, modality, ageRange, style, level, schedule, head, assistants, activeStudents,
                    nextClass, students, deactivation, lastChange, changed);
        }
    }

    private record Head(UUID id, String name, Ref unit, Ref modality, AgeRangeRef ageRange, Ref head, String status, Choice style, Choice level,
            boolean withoutActiveHead) {}

    private record Loaded(long total, long active, long inactive, List<Head> heads, Map<UUID, List<Slot>> schedule, Map<UUID, List<Ref>> assistants, Map<UUID, Integer> students) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Clock clock;

    public TrainingClasses(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Clock clock) {
        this.clock = clock;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
    }

    public ClassList list(AccountPrincipal who, Filter f, PageRequest page) {
        requireAccess(who);
        String st = f.status() == null || f.status().isBlank() ? null : f.status().strip().toUpperCase(Locale.ROOT);
        if (st != null && !STATUSES.contains(st)) throw new ApiValidationException("status", "valor inválido");
        List<UUID> modalityIds = MultiFilter.of("modalityId", f.modalityId()), teacherIds = MultiFilter.of("teacherId", f.teacherId());
        List<UUID> ageRangeIds = MultiFilter.of("ageRangeId", f.ageRangeId());
        List<Integer> weekdays = MultiFilter.of("weekday", f.weekday());
        if (weekdays != null && weekdays.stream().anyMatch(d -> d == null || d < 1 || d > 7)) throw new ApiValidationException("weekday", "deve ser de 1 a 7");
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        if (admin && reach.isEmpty()) return new ClassList(List.of(), page.page(), page.size(), 0, new Counts(0, 0));

        StringBuilder where = new StringBuilder("c.organization_id = :org");
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        if (f.q() != null && !f.q().isBlank()) {
            where.append(" and c.name_key like :q escape '\\'");
            params.put("q", "%" + Modalities.normalize(f.q()).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        }
        if (modalityIds != null) {
            where.append(" and c.modality_id in (:modality)");
            params.put("modality", modalityIds);
        }
        if (teacherIds != null) {
            where.append(" and (c.head_teacher_id in (:teacher) or exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id in (:teacher)))");
            params.put("teacher", teacherIds);
        }
        if (ageRangeIds != null) {
            where.append(" and c.age_range_id in (:ageRange)");
            params.put("ageRange", ageRangeIds);
        }
        if (weekdays != null) {
            where.append(" and exists (select 1 from training_class_schedule s where s.class_id = c.id and s.weekday in (:weekday))");
            params.put("weekday", weekdays);
        }
        if (st != null) {
            where.append(" and c.status = :status");
            params.put("status", st);
        }
        if (Boolean.TRUE.equals(f.withoutActiveHead())) where.append(" and ").append(NO_ACTIVE_HEAD);
        if (admin) {
            where.append(" and c.unit_id in (:reach)");
            params.put("reach", reach);
        }
        // D3: a ordem padrão é a criação, mais recente primeiro; "name" ordena pelo nome. O id desempata.
        var sort = page.sort() == null ? new PageRequest.Sort("createdAt", true) : page.sort();
        String dir = sort.desc() ? " desc" : " asc";
        String order = ("name".equals(sort.field()) ? "c.name_key" + dir + ", c.name" + dir : "c.created_at" + dir) + ", c.id" + dir;

        Loaded loaded = transactions.execute(() -> {
            long total = jdbc.sql("select count(*) from training_class c where " + where).params(params).query(Long.class).single();
            List<Head> heads = jdbc.sql("select c.id, c.name, u.id, u.name, m.id, m.name, r.id, r.name, r.min_age, r.max_age, h.id, h.name, c.status, c.style, ms.name, c.level, " + NO_ACTIVE_HEAD + " "
                    + "from training_class c join unit u on u.id = c.unit_id join modality m on m.id = c.modality_id "
                    + "left join age_range r on r.id = c.age_range_id join teacher h on h.id = c.head_teacher_id "
                    + "left join modality_style ms on ms.modality_id = c.modality_id and ms.code = c.style "
                    + "where " + where + " order by " + order + " limit :limit offset :offset")
                    .params(params).param("limit", page.size()).param("offset", page.offset())
                    .query((rs, n) -> new Head(rs.getObject(1, UUID.class), rs.getString(2),
                            new Ref(rs.getObject(3, UUID.class), rs.getString(4)), new Ref(rs.getObject(5, UUID.class), rs.getString(6)),
                            rs.getObject(7, UUID.class) == null ? null
                                    : new AgeRangeRef(rs.getObject(7, UUID.class), rs.getString(8), rs.getInt(9), (Integer) rs.getObject(10)),
                            new Ref(rs.getObject(11, UUID.class), rs.getString(12)), rs.getString(13), style(rs.getString(14), rs.getString(15)),
                            level(rs.getString(16)), rs.getBoolean(17))).list();
            List<UUID> ids = heads.stream().map(Head::id).toList();
            Map<UUID, List<Slot>> schedule = new HashMap<>();
            Map<UUID, List<Ref>> assistants = new HashMap<>();
            children(who.organizationId(), ids, schedule, assistants);
            Map<UUID, Integer> counts = new HashMap<>();
            heads.forEach(h -> counts.put(h.id(), activeStudents(h.id())));
            // Contagem do subtítulo: o alcance, sem os demais filtros.
            String scope = "c.organization_id = :org" + (admin ? " and c.unit_id in (:reach)" : "");
            Map<String, Object> scopeParams = new HashMap<>();
            scopeParams.put("org", who.organizationId());
            if (admin) scopeParams.put("reach", reach);
            long[] byStatus = jdbc.sql("select count(*) filter (where c.status = 'ACTIVE'), count(*) filter (where c.status = 'INACTIVE') from training_class c where " + scope)
                    .params(scopeParams).query((rs, n) -> new long[] {rs.getLong(1), rs.getLong(2)}).single();
            return new Loaded(total, byStatus[0], byStatus[1], heads, schedule, assistants, counts);
        });
        List<Row> rows = loaded.heads().stream().map(h -> {
            int students = loaded.students().get(h.id());
            return new Row(h.id(), h.name(), h.unit(), h.modality(), h.ageRange(), h.style(), h.level(), loaded.schedule().getOrDefault(h.id(), List.of()), h.head(),
                    loaded.assistants().getOrDefault(h.id(), List.of()), students, h.status(),
                    h.withoutActiveHead());
        }).toList();
        return new ClassList(rows, page.page(), page.size(), loaded.total(), new Counts(loaded.active(), loaded.inactive()));
    }

    /** Horários (por dia) e auxiliares das turmas; roda dentro da transação da organização. */
    private void children(UUID org, List<UUID> ids, Map<UUID, List<Slot>> schedule, Map<UUID, List<Ref>> assistants) {
        if (ids.isEmpty()) return;
        jdbc.sql("select class_id, weekday, starts_at, ends_at from training_class_schedule where organization_id = :org and class_id in (:ids) order by weekday")
                .param("org", org).param("ids", ids)
                .query((rs, n) -> schedule.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                        .add(new Slot(rs.getInt(2), rs.getObject(3, LocalTime.class).toString(), rs.getObject(4, LocalTime.class).toString()))).list();
        jdbc.sql("select a.class_id, t.id, t.name from training_class_assistant a join teacher t on t.id = a.teacher_id "
                + "where a.organization_id = :org and a.class_id in (:ids) order by t.name_key, t.id")
                .param("org", org).param("ids", ids)
                .query((rs, n) -> assistants.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                        .add(new Ref(rs.getObject(2, UUID.class), rs.getString(3)))).list();
    }

    void requireAccess(AccountPrincipal who) {
        if (who.role() == null || permissions.effective(who).get(Permission.CLASSES_MANAGE) == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    /** RN-PRO-05: quantas turmas sem professor ativo há em cada unidade; sem nenhuma, a unidade não vem. Roda na transação da organização. */
    public Map<UUID, Long> withoutActiveHeadByUnit(UUID org, Collection<UUID> units) {
        Map<UUID, Long> counts = new HashMap<>();
        jdbc.sql("select c.unit_id, count(*) from training_class c where c.organization_id = :org and c.unit_id in (:units) and " + NO_ACTIVE_HEAD + " group by c.unit_id")
                .param("org", org).param("units", units).query((rs, n) -> counts.put(rs.getObject(1, UUID.class), rs.getLong(2))).list();
        return counts;
    }

    /** RN-PRO-05: turmas que este professor, já inativado, deixou sem titular. Roda na transação da organização. */
    public List<Orphan> orphansOf(UUID org, UUID teacherId) {
        return jdbc.sql("select c.id, c.name, c.unit_id from training_class c where c.organization_id = :org and c.head_teacher_id = :teacher and " + NO_ACTIVE_HEAD
                + " order by c.name_key, c.id").param("org", org).param("teacher", teacherId)
                .query((rs, n) -> new Orphan(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class))).list();
    }

    /** RF-TUR-02: painel da turma. Fora do alcance do Administrador ou de outra organização, 404. */
    public Detail get(AccountPrincipal who, UUID id) {
        requireAccess(who);
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        if (admin && reach.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        return transactions.execute(() -> {
            var query = jdbc.sql("select c.id, c.name, u.id, u.name, m.id, m.name, r.id, r.name, r.min_age, r.max_age, h.id, h.name, c.status, c.style, ms.name, c.level, " + NO_ACTIVE_HEAD + " "
                    + "from training_class c join unit u on u.id = c.unit_id join modality m on m.id = c.modality_id "
                    + "left join age_range r on r.id = c.age_range_id join teacher h on h.id = c.head_teacher_id "
                    + "left join modality_style ms on ms.modality_id = c.modality_id and ms.code = c.style "
                    + "where c.organization_id = :org and c.id = :id" + (admin ? " and c.unit_id in (:reach)" : ""))
                    .param("org", who.organizationId()).param("id", id);
            if (admin) query = query.param("reach", reach);
            Head h = query.query((rs, n) -> new Head(rs.getObject(1, UUID.class), rs.getString(2),
                    new Ref(rs.getObject(3, UUID.class), rs.getString(4)), new Ref(rs.getObject(5, UUID.class), rs.getString(6)),
                    rs.getObject(7, UUID.class) == null ? null
                            : new AgeRangeRef(rs.getObject(7, UUID.class), rs.getString(8), rs.getInt(9), (Integer) rs.getObject(10)),
                    new Ref(rs.getObject(11, UUID.class), rs.getString(12)), rs.getString(13), style(rs.getString(14), rs.getString(15)),
                    level(rs.getString(16)), rs.getBoolean(17)))
                    .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            Map<UUID, List<Slot>> schedule = new HashMap<>();
            Map<UUID, List<Ref>> assistants = new HashMap<>();
            children(who.organizationId(), List.of(id), schedule, assistants);
            int students = activeStudents(id);
            int blocking = primaryStudents(id);
            LastChange last = LastChange.find(jdbc, who.organizationId(), "training_class", id, List.of("class.created", "class.updated", "class.deactivated"));
            return new Detail(h.id(), h.name(), h.status(), h.withoutActiveHead(), h.unit(), h.modality(), h.ageRange(), h.style(), h.level(),
                    schedule.getOrDefault(id, List.of()), h.head(),
                    assistants.getOrDefault(id, List.of()), students, nextClass(id),
                    students(id, h.modality().id()), new Deactivation(h.status().equals("ACTIVE") && blocking == 0, blocking, primaryStudentList(id, BLOCKERS)), last, null);
        });
    }

    /** RF-TUR-02: primeira aula não cancelada que ainda não terminou, pelo relógio no fuso da unidade; nula se não houver. */
    NextClass nextClass(UUID classId) {
        return jdbc.sql("select l.lesson_date, l.starts_at, l.ends_at, t.id, t.name from lesson l join unit u on u.id = l.unit_id and u.organization_id = l.organization_id "
                + "left join teacher t on t.organization_id = l.organization_id and t.id = l.teacher_id "
                + "where l.class_id = :id and not l.cancelled and (l.lesson_date + l.ends_at) > (cast(:now as timestamptz) at time zone u.timezone) "
                + "order by l.lesson_date, l.starts_at limit 1")
                .param("id", classId).param("now", java.time.OffsetDateTime.ofInstant(clock.instant(), java.time.ZoneOffset.UTC))
                .query((rs, n) -> new NextClass(rs.getObject(1, LocalDate.class).toString(), rs.getObject(2, LocalTime.class).toString(),
                        rs.getObject(3, LocalTime.class).toString(),
                        rs.getObject(4) == null ? null : new Ref(rs.getObject(4, UUID.class), rs.getString(5))))
                .optional().orElse(null);
    }

    /** Alunos ativos da turma (principal ou outro horário), com a marca de turma principal (RN-TUR-04). Roda na transação da organização. */
    List<Student> students(UUID classId, UUID modalityId) {
        return jdbc.sql("select s.id, s.name, m.primary_class_id = :class, g.name, g.color, g.secondary_color, coalesce(g.degree, 0) "
                + "from enrollment_modality m join student s on s.organization_id = m.organization_id and s.id = m.student_id "
                + "left join lateral (select gl.name, gl.color, gl.secondary_color, sg.degree from student_graduation sg join graduation_level gl on gl.id = sg.level_id "
                + "where sg.organization_id = s.organization_id and sg.student_id = s.id and sg.modality_id = :modality and not sg.corrected "
                + "order by sg.achieved_on desc nulls last, sg.created_at desc limit 1) g on true where m.status = 'ACTIVE' and (m.primary_class_id = :class or exists (select 1 from enrollment_modality_class o "
                + "where o.organization_id = m.organization_id and o.modality_row_id = m.id and o.class_id = :class)) order by s.name_key, s.name, s.id")
                .param("class", classId).param("modality", modalityId)
                .query((rs, n) -> new Student(rs.getObject(1, UUID.class), rs.getString(2), rs.getBoolean(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getInt(7))).list();
    }

    /** RN-TUR-03: os primeiros alunos (por nome) que têm a turma como principal, com a modalidade. Roda na transação da organização. */
    List<Blocker> primaryStudentList(UUID classId, int limit) {
        return jdbc.sql("select s.id, s.name, md.name from enrollment_modality m join student s on s.organization_id = m.organization_id and s.id = m.student_id "
                + "join modality md on md.id = m.modality_id where m.primary_class_id = :class and m.status <> 'ENDED' order by s.name_key, s.name, s.id limit :limit")
                .param("class", classId).param("limit", limit)
                .query((rs, n) -> new Blocker(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3))).list();
    }

    /** Alunos ativos que têm esta turma como principal (RN-TUR-03). */
    int primaryStudents(UUID classId) {
        return jdbc.sql("select count(*) from enrollment_modality where primary_class_id = :class and status <> 'ENDED'")
                .param("class", classId).query(Integer.class).single();
    }

    /** RN-TUR-01: alguém tem a turma, principal ou outro horário, em matrícula não encerrada; o bloqueado continua na turma. */
    boolean hasStudents(UUID classId) {
        return jdbc.sql("select exists (select 1 from enrollment_modality m where m.status <> 'ENDED' and (m.primary_class_id = :class "
                + "or exists (select 1 from enrollment_modality_class o where o.organization_id = m.organization_id and o.modality_row_id = m.id "
                + "and o.class_id = :class)))").param("class", classId).query(Boolean.class).single();
    }

    /** RN-TUR-04: a turma é a principal do aluno na modalidade; nas demais, é outro horário. */
    static boolean isPrimary(UUID classId, UUID studentPrimaryClassId) {
        return classId.equals(studentPrimaryClassId);
    }

    /** Alunos distintos ativos da turma, principal ou outro horário (RN-TUR-02). */
    int activeStudents(UUID classId) {
        return jdbc.sql("select count(distinct m.student_id) from enrollment_modality m where m.status = 'ACTIVE' and (m.primary_class_id = :class "
                + "or exists (select 1 from enrollment_modality_class o where o.organization_id = m.organization_id and o.modality_row_id = m.id "
                + "and o.class_id = :class))").param("class", classId).query(Integer.class).single();
    }

    /** Mesmo ponto para outros pacotes (painel da aula, RF-AGE-02). */
    public int activeStudentsOf(UUID classId) {
        return activeStudents(classId);
    }

    /** RN-MOD-05: nível ou público, iguais para todas as modalidades; os estilos de cada uma ficam em {@code modality_style}. */
    static final List<Choice> LEVELS = List.of(new Choice("BEGINNER", "Iniciante"), new Choice("INTERMEDIATE", "Intermediário"),
            new Choice("ADVANCED", "Avançado"), new Choice("COMPETITION", "Competição"), new Choice("WOMEN", "Feminino"));

    static Choice level(String code) {
        return LEVELS.stream().filter(l -> l.code().equals(code)).findFirst().orElse(null);
    }

    /** Rótulo do nível ou público, para quem monta o nome fora deste pacote; nulo sem código. */
    public static String levelName(String code) {
        Choice level = level(code);
        return level == null ? null : level.name();
    }

    private static Choice style(String code, String name) {
        return code == null ? null : new Choice(code, name);
    }

    private static final String[] DAYS = {"Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"};

    /**
     * RN-TUR-01: "Modalidade · Faixa · Estilo · Nível ou público · dias e hora de início", cada parte só quando houver. Dias agrupados pela
     * hora de início ("Seg, Qua e Sex 19h"), grupos na ordem da semana separados por ", ". Estilo e nível chegam como texto. Mesmo texto da
     * V163 e de {@code className} do front; os casos de {@code class-names.json} prendem os dois.
     */
    public static String className(String modality, String ageRange, String style, String level, List<Slot> schedule) {
        Map<String, List<Integer>> byStart = new java.util.LinkedHashMap<>();
        schedule.stream().sorted(java.util.Comparator.comparingInt(Slot::weekday))
                .forEach(s -> byStart.computeIfAbsent(s.startsAt(), k -> new ArrayList<>()).add(s.weekday()));
        List<String> groups = new ArrayList<>();
        byStart.forEach((start, days) -> {
            LocalTime t = LocalTime.parse(start);
            groups.add(weekdays(days) + " " + t.getHour() + "h" + (t.getMinute() == 0 ? "" : String.format("%02d", t.getMinute())));
        });
        List<String> parts = new ArrayList<>();
        parts.add(modality);
        if (ageRange != null) parts.add(ageRange);
        if (style != null) parts.add(style);
        if (level != null) parts.add(level);
        if (!groups.isEmpty()) parts.add(String.join(", ", groups));
        return String.join(" · ", parts);
    }

    /** "Seg, Qua e Sex", de 1 (segunda) a 7. */
    public static String weekdays(List<Integer> days) {
        List<String> names = days.stream().map(d -> DAYS[d - 1]).toList();
        return names.size() == 1 ? names.get(0) : String.join(", ", names.subList(0, names.size() - 1)) + " e " + names.get(names.size() - 1);
    }
}
