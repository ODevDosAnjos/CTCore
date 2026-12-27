package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-GRA-04: linha do tempo de graduações do aluno, por modalidade com graduação ligada, só leitura. Gestão com o alcance da ficha; Professor
 * só com a chave "ver ficha do aluno" e para aluno das suas turmas. Aluno e Responsável usam o portal (D8).
 */
@Service
public class StudentGraduations {
    public record Ref(UUID id, String name) {}

    public record Level(UUID id, String name, String color, String secondaryColor) {}

    public record Reason(String code, String text) {}

    public record Item(UUID id, Level level, int degree, LocalDate achievedOn, boolean origin, boolean hasProof, boolean correction, boolean corrected,
            Reason reason, Ref teacher, Ref registeredBy, String note, OffsetDateTime createdAt) {}

    public record Modality(Ref modality, List<Item> items) {}

    public record Timeline(boolean canCorrect, List<Modality> modalities) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Students students;
    private final StudentRecords records;

    public StudentGraduations(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Students students, StudentRecords records) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.students = students;
        this.records = records;
    }

    public Timeline timeline(AccountPrincipal who, UUID studentId) {
        if (who == null || who.role() == null || !Set.of(Role.COORDINATOR, Role.ADMINISTRATOR, Role.TEACHER).contains(who.role())) {
            throw new AccessDeniedException("Permission denied");
        }
        boolean teacher = who.role() == Role.TEACHER;
        var effective = permissions.effective(who);
        Access graduation = effective.get(Permission.GRADUATION);
        if (graduation == Access.NONE || (teacher && effective.get(Permission.STUDENT_RECORD) == Access.NONE)) throw new AccessDeniedException("Permission denied");
        return transactions.execute(() -> {
            // Professor: aluno de turma ativa dele (404 se não for); gestão: o alcance da ficha, com o mesmo 404 (RN-ALU-07).
            if (teacher && !records.teacherReach(who, studentId)) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            students.detail(who, studentId);
            Map<UUID, List<Item>> items = new LinkedHashMap<>();
            Map<UUID, Ref> modalities = new LinkedHashMap<>();
            jdbc.sql("select md.id, md.name, g.id, gl.id, gl.name, gl.color, gl.secondary_color, g.degree, g.achieved_on, g.origin, g.has_proof, g.corrects_id is not null, "
                    + "g.corrected, g.correction_reason_code, g.correction_reason_text, t.id, t.name, c.id, coalesce(nullif(btrim(c.name), ''), c.email), g.note, g.created_at "
                    + "from student_graduation g join modality md on md.id = g.modality_id "
                    + "join organization_modality om on om.organization_id = g.organization_id and om.modality_id = g.modality_id and om.graduation_enabled "
                    + "join graduation_level gl on gl.id = g.level_id left join teacher t on t.organization_id = g.organization_id and t.id = g.teacher_id "
                    + "left join account c on c.id = g.registered_by_account_id where g.organization_id = :org and g.student_id = :student "
                    + "order by md.name, md.id, g.achieved_on desc nulls last, g.origin, g.created_at desc, g.id desc")
                    .param("org", who.organizationId()).param("student", studentId).query((rs, n) -> {
                        UUID modality = rs.getObject(1, UUID.class);
                        modalities.putIfAbsent(modality, new Ref(modality, rs.getString(2)));
                        String code = rs.getString(14);
                        UUID teacherId = rs.getObject(16, UUID.class);
                        items.computeIfAbsent(modality, k -> new ArrayList<>()).add(new Item(rs.getObject(3, UUID.class),
                                new Level(rs.getObject(4, UUID.class), rs.getString(5), rs.getString(6), rs.getString(7)), rs.getInt(8), rs.getObject(9, LocalDate.class),
                                rs.getBoolean(10), rs.getBoolean(11), rs.getBoolean(12), rs.getBoolean(13), code == null ? null : new Reason(code, rs.getString(15)),
                                teacherId == null ? null : new Ref(teacherId, rs.getString(17)), new Ref(rs.getObject(18, UUID.class), rs.getString(19)), rs.getString(20),
                                rs.getObject(21, OffsetDateTime.class)));
                        return null;
                    }).list();
            return new Timeline(graduation == Access.FULL, modalities.entrySet().stream().map(e -> new Modality(e.getValue(), items.get(e.getKey()))).toList());
        });
    }
}
