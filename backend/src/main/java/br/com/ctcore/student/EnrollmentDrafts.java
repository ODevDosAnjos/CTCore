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
 * RN-MAT-24 (#900): a matrícula em andamento, identificada pela organização e pelo CPF (o aluno novo só nasce na conclusão). O conteúdo é opaco (o
 * assistente o revalida inteiro na conclusão), limitado a 64 KB e nunca vai para a auditoria nem para o log; só a troca de etapa e o descarte são
 * auditados, sem CPF. O rascunho de quem já é aluno segue o alcance da ficha; o de pessoa nova vale para a organização (D9).
 */
@Service
public class EnrollmentDrafts {
    static final Set<String> STEPS = Set.of("STUDENT", "MODALITIES", "SUMMARY");
    static final int MAX_BYTES = 64 * 1024;

    public record Input(String cpf, String step, JsonNode data) {}

    public record Draft(String step, JsonNode data, OffsetDateTime updatedAt) {}

    private record Saved(UUID id, String step) {}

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

    public Draft get(AccountPrincipal who, String rawCpf) {
        students.requireAccess(who);
        String cpf = required(rawCpf);
        return transactions.execute(() -> {
            existing(who, cpf);
            return jdbc.sql("select step, data::text, updated_at from enrollment_draft where organization_id = :org and cpf = :cpf")
                    .param("org", who.organizationId()).param("cpf", cpf)
                    .query((rs, n) -> new Draft(rs.getString(1), read(rs.getString(2)), rs.getObject(3, OffsetDateTime.class))).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        });
    }

    public Draft save(AccountPrincipal who, Input in, String ip) {
        students.requireAccess(who);
        String cpf = required(in == null ? null : in.cpf());
        if (in.step() == null || !STEPS.contains(in.step())) throw new ApiValidationException("step", "STUDENT, MODALITIES ou SUMMARY");
        if (in.data() == null || in.data().isNull()) throw new ApiValidationException("data", "obrigatório");
        String data = write(in.data());
        if (data.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) throw new ApiValidationException("data", "até 64 KB");
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Students.Detail student = existing(who, cpf);
            if (student != null) {
                students.requireNotAnonymized(org, student.id());
                boolean active = jdbc.sql("select count(*) from enrollment_modality where organization_id = :org and student_id = :s and status <> 'ENDED'")
                        .param("org", org).param("s", student.id()).query(Integer.class).single() > 0;
                if (active) throw new ApiStatusException(ErrorCode.CONFLICT); // o aluno já tem matrícula em aberto: não há o que retomar
            }
            Saved before = jdbc.sql("select id, step from enrollment_draft where organization_id = :org and cpf = :cpf").param("org", org)
                    .param("cpf", cpf).query((rs, n) -> new Saved(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElse(null);
            OffsetDateTime now = OffsetDateTime.now(clock);
            UUID id = jdbc.sql("insert into enrollment_draft (organization_id, cpf, step, data, updated_at, updated_by) "
                    + "values (:org, :cpf, :step, cast(:data as jsonb), :now, :by) on conflict (organization_id, cpf) do update set step = excluded.step, "
                    + "data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by returning id")
                    .param("org", org).param("cpf", cpf).param("step", in.step()).param("data", data).param("now", now).param("by", who.accountId())
                    .query(UUID.class).single();
            if (before == null || !in.step().equals(before.step())) { // D2: só a troca de etapa entra na auditoria, sem o conteúdo
                Map<String, Object> b = new LinkedHashMap<>(), a = new LinkedHashMap<>();
                b.put("step", before == null ? null : before.step());
                a.put("step", in.step());
                audit.record(new AuditEntry(actor(who), "student.enrollment_draft_saved", "enrollment_draft", id.toString(),
                        student == null ? null : student.registeredUnitId(), b, a, null, ip));
            }
            return new Draft(in.step(), in.data(), now);
        });
    }

    /** Idempotente: sem rascunho, nada muda e nada é auditado. */
    public void discard(AccountPrincipal who, String rawCpf, String ip) {
        students.requireAccess(who);
        String cpf = required(rawCpf);
        transactions.execute(() -> {
            Students.Detail student = existing(who, cpf);
            Saved gone = jdbc.sql("delete from enrollment_draft where organization_id = :org and cpf = :cpf returning id, step").param("org", who.organizationId())
                    .param("cpf", cpf).query((rs, n) -> new Saved(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElse(null);
            if (gone != null) {
                Map<String, Object> b = new LinkedHashMap<>(), a = new LinkedHashMap<>();
                b.put("step", gone.step());
                a.put("step", null);
                audit.record(new AuditEntry(actor(who), "student.enrollment_draft_discarded", "enrollment_draft", gone.id().toString(),
                        student == null ? null : student.registeredUnitId(), b, a, null, ip));
            }
            return null;
        });
    }

    /** Dentro da transação da conclusão (ou da anonimização): não sobra rascunho do CPF. */
    void deleteFor(UUID org, String cpf) {
        if (cpf == null) return;
        jdbc.sql("delete from enrollment_draft where organization_id = :org and cpf = :cpf").param("org", org).param("cpf", cpf).update();
    }

    private static String required(String raw) {
        String cpf = StudentRegistration.cpf("cpf", raw);
        if (cpf == null) throw new ApiValidationException("cpf", "obrigatório");
        return cpf;
    }

    /** O aluno da organização com esse CPF, com o alcance de quem chama (fora dele, 404); nulo para pessoa nova. */
    private Students.Detail existing(AccountPrincipal who, String cpf) {
        return students.byCpf(who.organizationId(), cpf).map(ref -> students.detail(who, ref.id())).orElse(null);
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
