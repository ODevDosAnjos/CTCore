package br.com.ctcore.home;

import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.student.Students;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Clock;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INI-03: resumo do Início do Professor (a próxima aula dele, com a lista simples dos alunos ativos (RN-PRO-04), e as demais dos próximos 7 dias, no fuso de cada unidade).
 * Só leitura, sem dados próprios (RN-INI-01) e sem auditoria. "Minhas aulas" é o critério da Agenda do Professor (titular, auxiliar ou professor da aula).
 */
@Service
public class TeacherHome {
    public record Ref(UUID id, String name) {}

    public record Student(UUID id, String name, String photoUrl, String belt, String beltColor, String beltSecondaryColor, int degree) {}

    public record Lesson(UUID id, String date, String startsAt, String endsAt, boolean cancelled, @JsonProperty("class") Ref trainingClass,
            String title, Ref unit, Ref modality, boolean substitute, Ref replaces, boolean canOpen, int activeStudents, List<Student> students) {}

    public record WeekLesson(UUID id, String date, String startsAt, String endsAt, boolean cancelled, @JsonProperty("class") Ref trainingClass,
            String title, Ref unit, Ref modality, boolean substitute, Ref replaces, boolean canOpen) {}

    public record View(Lesson next, List<WeekLesson> week, int unitCount) {}

    private record Row(boolean upcoming, boolean inWeek, WeekLesson lesson) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final Clock clock;

    public TeacherHome(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.clock = clock;
    }

    private static Ref ref(java.sql.ResultSet rs, int id, int name) throws java.sql.SQLException {
        UUID v = rs.getObject(id, UUID.class);
        return v == null ? null : new Ref(v, rs.getString(name));
    }

    public View read(AccountPrincipal who) {
        if (who == null || who.role() != Role.TEACHER) throw new AccessDeniedException("Permission denied");
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            UUID me = jdbc.sql("select id from teacher where organization_id = :org and account_id = :acc")
                    .param("org", org).param("acc", who.accountId()).query(UUID.class).optional().orElse(null);
            if (me == null) return new View(null, List.of(), 0);
            Map<String, Object> params = new HashMap<>();
            params.put("org", org);
            params.put("me", me);
            params.put("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
            Map<UUID, UUID> modalityOfClass = new HashMap<>();
            List<Row> rows = jdbc.sql("select l.id, l.lesson_date = " + Charges.today("u") + ", l.lesson_date, l.starts_at, l.ends_at, l.cancelled, c.id, c.name, "
                    + "l.title, u.id, u.name, m.id, m.name, l.substitute, (l.substitute and l.teacher_id = :me and h.id is not null and h.id <> :me), "
                    + "h.id, h.name, (c.head_teacher_id = :me or exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id = :me "
                    + "and a.organization_id = :org)), l.teacher_id = :me, c.modality_id, "
                    + "l.lesson_date + l.ends_at > cast(:now as timestamptz) at time zone u.timezone, l.lesson_date <= " + Charges.today("u") + " + 6 "
                    + "from lesson l join unit u on u.id = l.unit_id and u.organization_id = l.organization_id "
                    + "left join training_class c on c.id = l.class_id and c.organization_id = l.organization_id "
                    + "left join teacher h on h.id = c.head_teacher_id and h.organization_id = l.organization_id "
                    + "join modality m on m.id = coalesce(l.modality_id, c.modality_id) "
                    + "where l.organization_id = :org and l.lesson_date >= " + Charges.today("u") + " "
                    + "and (c.head_teacher_id = :me or l.teacher_id = :me or exists (select 1 from training_class_assistant a where a.class_id = c.id "
                    + "and a.teacher_id = :me and a.organization_id = :org)) order by l.lesson_date, l.starts_at, u.name, coalesce(c.name_key, l.title), l.id")
                    .params(params).query((rs, i) -> {
                        UUID classId = rs.getObject(7, UUID.class);
                        if (classId != null) modalityOfClass.put(classId, rs.getObject(20, UUID.class));
                        boolean today = rs.getBoolean(2), substitute = rs.getBoolean(14), inClass = rs.getBoolean(18), mine = rs.getBoolean(19);
                        // RN-PRO-06: o substituto só abre a aula no dia dela; a avulsa dele abre sempre.
                        boolean canOpen = inClass || (mine && (classId == null || substitute && today));
                        return new Row(rs.getBoolean(21), rs.getBoolean(22), new WeekLesson(rs.getObject(1, UUID.class),
                                rs.getObject(3, java.time.LocalDate.class).toString(), rs.getObject(4, LocalTime.class).toString(),
                                rs.getObject(5, LocalTime.class).toString(), rs.getBoolean(6), classId == null ? null : new Ref(classId, rs.getString(8)),
                                rs.getString(9), new Ref(rs.getObject(10, UUID.class), rs.getString(11)), new Ref(rs.getObject(12, UUID.class), rs.getString(13)),
                                substitute, rs.getBoolean(15) ? ref(rs, 16, 17) : null, canOpen));
                    }).list();
            WeekLesson first = rows.stream().filter(r -> r.upcoming() && !r.lesson().cancelled()).map(Row::lesson).findFirst().orElse(null);
            List<WeekLesson> week = rows.stream().filter(r -> r.inWeek() && r.lesson() != first).map(Row::lesson).toList();
            Lesson next = null;
            if (first != null) {
                List<Student> list = first.trainingClass() == null ? List.of()
                        : students(org, first.trainingClass().id(), modalityOfClass.get(first.trainingClass().id()));
                next = new Lesson(first.id(), first.date(), first.startsAt(), first.endsAt(), false, first.trainingClass(), first.title(), first.unit(),
                        first.modality(), first.substitute(), first.replaces(), first.canOpen(), list.size(),
                        first.canOpen() ? list : List.of()); // RN-PRO-06: sem poder abrir a aula, só a contagem, nenhum aluno.
            }
            Stream<Ref> units = Stream.concat(Stream.ofNullable(next).map(Lesson::unit), week.stream().map(WeekLesson::unit));
            return new View(next, week, (int) units.map(Ref::id).distinct().count());
        });
    }

    /** Alunos ativos da turma (principal ou outro horário), uma vez cada, por nome, com a faixa mais recente da modalidade da turma. */
    private List<Student> students(UUID org, UUID classId, UUID modalityId) {
        Map<UUID, Student> unique = new LinkedHashMap<>();
        jdbc.sql("select s.id, s.name, s.photo, g.name, g.color, g.secondary_color, coalesce(g.degree, 0) "
                + "from enrollment_modality m join student s on s.organization_id = m.organization_id and s.id = m.student_id "
                + "left join lateral (select gl.name, gl.color, gl.secondary_color, sg.degree from student_graduation sg join graduation_level gl on gl.id = sg.level_id "
                + "where sg.organization_id = s.organization_id and sg.student_id = s.id and sg.modality_id = :modality and not sg.corrected "
                + "order by sg.achieved_on desc nulls last, sg.created_at desc limit 1) g on true "
                + "where m.organization_id = :org and m.status = 'ACTIVE' and (m.primary_class_id = :class or exists (select 1 from enrollment_modality_class o "
                + "where o.organization_id = m.organization_id and o.modality_row_id = m.id and o.class_id = :class)) order by s.name_key, s.name, s.id")
                .param("org", org).param("class", classId).param("modality", modalityId)
                .query((rs, n) -> new Student(rs.getObject(1, UUID.class), rs.getString(2), students.photoUrl(rs.getString(3)), rs.getString(4),
                        rs.getString(5), rs.getString(6), rs.getInt(7)))
                .list().forEach(s -> unique.putIfAbsent(s.id(), s));
        return List.copyOf(unique.values());
    }
}
