package br.com.ctcore.search;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.student.Students;
import br.com.ctcore.teacher.Teachers;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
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
 * RF-BUS-01: busca global da gestão (Coordenador e Administrador). Só lê: não grava auditoria e não registra o termo. O CPF serve para achar,
 * mas nunca sai na resposta (LGPD). Sem índice de trigrama; ponytail: criar o índice se a busca passar de 300 ms com 10 mil alunos.
 */
@Service
public class GlobalSearch {
    static final int LIMIT = 5;
    private static final String ACCENTS = "áàâãäéèêëíìîïóòôõöúùûüç", PLAIN = "aaaaaeeeeiiiiooooouuuuc";

    public record Person(String type, UUID id, String name, String photoUrl, String unitName, Integer age, UUID studentId, String studentName) {}

    public record ClassItem(UUID id, String name, String unitName, String modalityName) {}

    public record ChargeItem(UUID id, String studentName, String description, LocalDate referenceMonth, LocalDate dueOn, long amountCents, String status,
            String unitName) {}

    public record Result(List<Person> people, long peopleTotal, List<ClassItem> classes, long classesTotal, List<ChargeItem> charges, long chargesTotal) {}

    private static final Result EMPTY = new Result(List.of(), 0, List.of(), 0, List.of(), 0);

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Students students;
    private final Teachers teachers;
    private final Clock clock;

    public GlobalSearch(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Students students, Teachers teachers,
            Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.students = students;
        this.teachers = teachers;
        this.clock = clock;
    }

    private static String like(String s) {
        return "%" + s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    }

    public Result search(AccountPrincipal who, String q, UUID unitId) {
        if (who == null || who.organizationId() == null || who.role() != Role.COORDINATOR && who.role() != Role.ADMINISTRATOR) {
            throw new AccessDeniedException("Permission denied");
        }
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        return transactions.execute(() -> {
            if (unitId != null) {
                boolean found = jdbc.sql("select count(*) from unit where organization_id = :org and id = :id").param("org", who.organizationId())
                        .param("id", unitId).query(Long.class).single() > 0;
                if (!found || admin && !reach.contains(unitId)) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            }
            String term = q == null ? "" : Modalities.normalize(q);
            if (term.length() < 2 || admin && reach.isEmpty()) return EMPTY;
            Map<Permission, Access> access = permissions.effective(who);
            Map<String, Object> p = new HashMap<>();
            p.put("org", who.organizationId());
            p.put("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
            p.put("name", like(term));
            String digits = Students.contactDigits(q);
            p.put("cpf", digits == null ? "-" : digits + "%");
            p.put("phone", digits == null ? "-" : like(digits));
            if (admin) p.put("reach", reach);
            if (unitId != null) p.put("unit", unitId);

            List<Person> people = List.of();
            long peopleTotal = 0;
            List<String> parts = new ArrayList<>();
            if (access.get(Permission.STUDENT_MANAGE) != Access.NONE) {
                parts.add(studentPart(admin));
                parts.add(guardianPart(admin));
            }
            if (access.get(Permission.TEACHERS) != Access.NONE) parts.add(teacherPart(admin));
            if (!parts.isEmpty()) {
                String union = String.join(" union all ", parts);
                peopleTotal = jdbc.sql("select count(*) from (" + union + ") x").params(p).query(Long.class).single();
                String order = (unitId == null ? "" : "(case when unit_id = :unit then 0 else 1 end), ") + "name_key, id";
                people = jdbc.sql("select * from (" + union + ") x order by " + order + " limit " + LIMIT).params(p)
                        .query((rs, n) -> new Person(rs.getString("type"), rs.getObject("id", UUID.class), rs.getString("name"), photo(rs.getString("type"), rs.getString("photo")),
                                rs.getString("unit_name"), (Integer) rs.getObject("age"), rs.getObject("student_id", UUID.class), rs.getString("student_name")))
                        .list();
            }

            List<ClassItem> classes = List.of();
            long classesTotal = 0;
            if (access.get(Permission.CLASSES_MANAGE) != Access.NONE) {
                String from = " from training_class c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id join modality m on m.id = c.modality_id "
                        + "where c.organization_id = :org and c.name_key like :name escape '\\'" + (admin ? " and c.unit_id in (:reach)" : "");
                classesTotal = jdbc.sql("select count(*)" + from).params(p).query(Long.class).single();
                classes = jdbc.sql("select c.id, c.name, u.name, m.name" + from + " order by " + (unitId == null ? "" : "(case when c.unit_id = :unit then 0 else 1 end), ")
                        + "c.name_key, c.id limit " + LIMIT).params(p)
                        .query((rs, n) -> new ClassItem(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4))).list();
            }

            List<ChargeItem> charges = List.of();
            long chargesTotal = 0;
            if (access.get(Permission.COLLECTIONS) != Access.NONE) {
                String from = " from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
                        + "join student st on st.organization_id = c.organization_id and st.id = c.student_id "
                        + "left join payment p on p.organization_id = c.organization_id and p.charge_id = c.id and p.status = 'CONFIRMED' "
                        + "left join guardian g on g.organization_id = c.organization_id and g.id = c.payer_guardian_id left join account ga on ga.id = g.account_id and ga.status <> 'DEACTIVATED' "
                        + "where c.organization_id = :org and (st.name_key like :name escape '\\' or st.cpf like :cpf or g.cpf like :cpf "
                        + "or lower(st.email) like :name escape '\\' or lower(ga.email) like :name escape '\\' "
                        + "or regexp_replace(coalesce(st.phone, ''), '\\D', '', 'g') like :phone or regexp_replace(coalesce(g.phone, ''), '\\D', '', 'g') like :phone)"
                        + (admin ? " and c.unit_id in (:reach)" : "");
                chargesTotal = jdbc.sql("select count(*)" + from).params(p).query(Long.class).single();
                charges = jdbc.sql("select c.id, st.name, c.description, c.reference_month, c.due_on, c.amount_cents, " + Charges.SITUATION + ", u.name" + from + " order by "
                        + (unitId == null ? "" : "(case when c.unit_id = :unit then 0 else 1 end), ") + "c.due_on desc, c.id limit " + LIMIT).params(p)
                        .query((rs, n) -> new ChargeItem(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, LocalDate.class),
                                rs.getObject(5, LocalDate.class), rs.getLong(6), rs.getString(7), rs.getString(8))).list();
            }
            return new Result(people, peopleTotal, classes, classesTotal, charges, chargesTotal);
        });
    }

    private String photo(String type, String photo) {
        return "STUDENT".equals(type) ? students.photoUrl(photo) : "TEACHER".equals(type) ? teachers.photoUrl(photo) : null;
    }

    private static String contact(String email, String phone) {
        return "lower(coalesce(" + email + ", '')) like :name escape '\\' or regexp_replace(coalesce(" + phone + ", ''), '\\D', '', 'g') like :phone";
    }

    private String studentPart(boolean admin) {
        return "select 'STUDENT' type, s.id, s.name, s.name_key, s.photo, u.name unit_name, u.id unit_id, "
                + "cast(extract(year from age((cast(:now as timestamptz) at time zone u.timezone)::date, s.birth_date)) as int) age, "
                + "cast(null as uuid) student_id, cast(null as text) student_name from student s join unit u on u.organization_id = s.organization_id and u.id = s.registered_unit_id "
                + "where s.organization_id = :org and (s.name_key like :name escape '\\' or s.cpf like :cpf or " + contact("s.email", "s.phone") + ")"
                + (admin ? " and " + Students.inUnits(":reach") : "");
    }

    private String guardianPart(boolean admin) {
        String key = "translate(lower(g.name), '" + ACCENTS + "', '" + PLAIN + "')";
        return "select 'GUARDIAN' type, g.id, g.name, " + key + " name_key, cast(null as text) photo, l.unit_name, l.unit_id, cast(null as int) age, l.student_id, l.student_name "
                + "from guardian g join account a on a.id = g.account_id join lateral (select s.id student_id, s.name student_name, u.name unit_name, u.id unit_id "
                + "from student_guardian sg join student s on s.organization_id = sg.organization_id and s.id = sg.student_id "
                + "join unit u on u.organization_id = s.organization_id and u.id = s.registered_unit_id where sg.organization_id = g.organization_id and sg.guardian_id = g.id"
                + (admin ? " and " + Students.inUnits(":reach") : "") + " order by s.name_key, s.id limit 1) l on true "
                + "where g.organization_id = :org and (" + key + " like :name escape '\\' or g.cpf like :cpf or " + contact("a.email", "g.phone") + ")";
    }

    private String teacherPart(boolean admin) {
        return "select 'TEACHER' type, t.id, t.name, t.name_key, t.photo, l.unit_name, l.unit_id, cast(null as int) age, cast(null as uuid) student_id, cast(null as text) student_name "
                + "from teacher t left join lateral (select u.name unit_name, u.id unit_id from teacher_unit tu join unit u on u.organization_id = tu.organization_id and u.id = tu.unit_id "
                + "where tu.teacher_id = t.id" + (admin ? " and tu.unit_id in (:reach)" : "") + " order by u.name, u.id limit 1) l on true "
                + "where t.organization_id = :org" + (admin ? " and l.unit_id is not null" : "")
                + " and (t.name_key like :name escape '\\' or t.cpf like :cpf or " + contact("t.email", "t.phone") + ")";
    }
}
