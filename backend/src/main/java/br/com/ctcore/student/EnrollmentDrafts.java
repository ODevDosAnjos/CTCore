package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-MAT-24 (#659, D1, D2, D9): a matrícula em andamento do aluno, guardada no servidor. O conteúdo é opaco (o assistente o revalida inteiro na
 * conclusão), limitado a 64 KB e nunca vai para a auditoria nem para o log; só a troca de etapa e o descarte são auditados.
 */
@Service
public class EnrollmentDrafts {
    static final Set<String> STEPS = Set.of("STUDENT", "MODALITIES", "SUMMARY");
    static final int MAX_BYTES = 64 * 1024;

    public record Input(String step, JsonNode data) {}

    public record Draft(String step, JsonNode data, OffsetDateTime updatedAt) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final AuditService audit;
    private final ObjectMapper json;
    private final Clock clock;

    public EnrollmentDrafts(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, AuditService audit, ObjectMapper json,
            Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.audit = audit;
        this.json = json;
        this.clock = clock;
    }

    public Draft get(AccountPrincipal who, UUID studentId) {
        students.requireAccess(who);
        return transactions.execute(() -> {
            students.detail(who, studentId);
            return jdbc.sql("select step, data::text, updated_at from enrollment_draft where organization_id = :org and student_id = :s")
                    .param("org", who.organizationId()).param("s", studentId)
                    .query((rs, n) -> new Draft(rs.getString(1), read(rs.getString(2)), rs.getObject(3, OffsetDateTime.class))).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        });
    }

    public Draft save(AccountPrincipal who, UUID studentId, Input in, String ip) {
        students.requireAccess(who);
        if (in == null || in.step() == null || !STEPS.contains(in.step())) throw new ApiValidationException("step", "STUDENT, MODALITIES ou SUMMARY");
        if (in.data() == null || in.data().isNull()) throw new ApiValidationException("data", "obrigatório");
        String data = write(in.data());
        if (data.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) throw new ApiValidationException("data", "até 64 KB");
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Students.Detail student = students.detail(who, studentId);
            students.requireNotAnonymized(org, studentId);
            boolean active = jdbc.sql("select count(*) from enrollment_modality where organization_id = :org and student_id = :s and status = 'ACTIVE'")
                    .param("org", org).param("s", studentId).query(Integer.class).single() > 0;
            if (active) throw new ApiStatusException(ErrorCode.CONFLICT); // o aluno já tem matrícula ativa: não há o que retomar
            String before = jdbc.sql("select step from enrollment_draft where organization_id = :org and student_id = :s").param("org", org)
                    .param("s", studentId).query(String.class).optional().orElse(null);
            OffsetDateTime now = OffsetDateTime.now(clock);
            jdbc.sql("insert into enrollment_draft (organization_id, student_id, step, data, updated_at, updated_by) values (:org, :s, :step, cast(:data as jsonb), :now, :by) "
                    + "on conflict (organization_id, student_id) do update set step = excluded.step, data = excluded.data, updated_at = excluded.updated_at, "
                    + "updated_by = excluded.updated_by").param("org", org).param("s", studentId).param("step", in.step()).param("data", data)
                    .param("now", now).param("by", who.accountId()).update();
            if (!in.step().equals(before)) { // D2: só a troca de etapa entra na auditoria, sem o conteúdo
                Map<String, Object> b = new LinkedHashMap<>(), a = new LinkedHashMap<>();
                b.put("step", before);
                a.put("step", in.step());
                audit.record(new AuditEntry(actor(who), "student.enrollment_draft_saved", "student", studentId.toString(), student.registeredUnitId(), b, a, null, ip));
            }
            return new Draft(in.step(), in.data(), now);
        });
    }

    /** Idempotente: sem rascunho, nada muda e nada é auditado. */
    public void discard(AccountPrincipal who, UUID studentId, String ip) {
        students.requireAccess(who);
        transactions.execute(() -> {
            Students.Detail student = students.detail(who, studentId);
            String step = jdbc.sql("delete from enrollment_draft where organization_id = :org and student_id = :s returning step").param("org", who.organizationId())
                    .param("s", studentId).query(String.class).optional().orElse(null);
            if (step != null) {
                Map<String, Object> b = new LinkedHashMap<>(), a = new LinkedHashMap<>();
                b.put("step", step);
                a.put("step", null);
                audit.record(new AuditEntry(actor(who), "student.enrollment_draft_discarded", "student", studentId.toString(), student.registeredUnitId(), b, a, null, ip));
            }
            return null;
        });
    }

    /** Dentro da transação da conclusão: a matrícula concluída não tem mais rascunho. */
    void deleteFor(UUID org, UUID studentId) {
        jdbc.sql("delete from enrollment_draft where organization_id = :org and student_id = :s").param("org", org).param("s", studentId).update();
    }

    private String write(JsonNode node) {
        try {
            return json.writeValueAsString(node);
        } catch (JsonProcessingException e) {
            throw new ApiValidationException("data", "inválido");
        }
    }

    private JsonNode read(String text) {
        try {
            return json.readTree(text);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("enrollment_draft.data is not JSON", e);
        }
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }
}
