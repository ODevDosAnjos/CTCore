package br.com.ctcore.billing;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.batch.BatchRequests;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.sql.Types;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-COB-11: cobrança avulsa de uma unidade para um aluno, vários marcados ou uma turma. Idempotente pelo {@code requestId} (RNF-12): para um aluno ele vira o id
 * da cobrança; em grupo, fica em {@link BatchRequests}. É do tipo {@code ONE_OFF}: sem mês, modalidade ou plano, fica fora de toda regra de mensalidade.
 */
@Service
public class OneOffCharges {
    static final long MAX_CENTS = 10_000_000L;
    static final int MAX_DESCRIPTION = 80;
    /** RNF-63: the limit when the target is a class; marked students take {@link BatchIds#MAX}. */
    static final int MAX_CLASS_STUDENTS = 200;

    public record Input(UUID requestId, UUID unitId, String description, Long amountCents, String dueOn) {}

    /** {@code created} falso quando é a repetição de um pedido já atendido (resposta 200). */
    public record Result(Charges.Row row, boolean created) {}

    /** {@code classId} nulo: alunos marcados; com ele, os alunos da turma que a tela conferiu. */
    public record BatchInput(UUID requestId, UUID unitId, UUID classId, List<UUID> studentIds, String description, Long amountCents, String dueOn) {}

    public record BatchCreated(int created, long totalCents) {}

    /** {@code created} falso quando é a repetição de um pedido já atendido (resposta 200). */
    public record BatchResult(BatchCreated body, boolean created) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Charges charges;
    private final Clock clock;
    private final BatchRequests batches;

    public OneOffCharges(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Charges charges, Clock clock,
            BatchRequests batches) {
        this.batches = batches;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.charges = charges;
        this.clock = clock;
    }

    private record Student(boolean minor, UUID guardian) {}

    private record Stored(UUID student, UUID unit, String description, long amount, LocalDate dueOn, String type) {}

    public Result create(AccountPrincipal who, UUID studentId, Input in, String ip) {
        requireCollections(who);
        if (in == null || in.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
        Fields fields = fields(in.description(), in.amountCents(), in.dueOn());
        UUID org = who.organizationId(), unit = in.unitId();
        return transactions.execute(() -> {
            requireUnit(who, unit);
            LocalDate today = todayOf(unit);
            Student student = jdbc.sql("select (birth_date + interval '18 years')::date > cast(:today as date), "
                    + "(select guardian_id from student_guardian where student_id = s.id and financial limit 1) from student s where s.id = :id and s.organization_id = :org")
                    .param("today", today).param("id", studentId).param("org", org)
                    .query((rs, n) -> new Student(rs.getBoolean(1), rs.getObject(2, UUID.class))).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (jdbc.sql("select anonymized_at is not null from student where organization_id = :org and id = :id").param("org", org).param("id", studentId)
                    .query(Boolean.class).single()) throw new ApiStatusException(ErrorCode.STUDENT_ANONYMIZED);
            requireNotPast(fields.dueOn(), today);
            boolean enrolled = jdbc.sql("select exists (select 1 from enrollment_modality where student_id = :student and unit_id = :unit and organization_id = :org)")
                    .param("student", studentId).param("unit", unit).param("org", org).query(Boolean.class).single();
            if (!enrolled || student.minor() && student.guardian() == null) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
            UUID id = in.requestId() == null ? UUID.randomUUID() : in.requestId();
            int inserted = insert(who, id, unit, studentId, student.minor() ? student.guardian() : null, fields);
            if (inserted == 0) return repeated(org, id, studentId, unit, fields.description(), fields.amountCents(), fields.dueOn());
            record(who, id, unit, studentId, fields, ip);
            return new Result(charges.one(org, id), true);
        });
    }

    /**
     * RN-COB-11, RNF-13, RNF-63: uma cobrança por aluno, com a mesma regra, permissão e auditoria da individual, tudo ou nada. A recusa diz todas as falhas em
     * {@code studentIds[n]}, e só leva o nome de quem tem matrícula na unidade pedida.
     */
    public BatchResult createBatch(AccountPrincipal who, BatchInput in, String ip) {
        requireCollections(who);
        if (in == null || in.requestId() == null) throw new ApiValidationException("requestId", "obrigatório");
        if (in.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
        Fields fields = fields(in.description(), in.amountCents(), in.dueOn());
        UUID org = who.organizationId(), unit = in.unitId(), classId = in.classId(), request = in.requestId();
        List<UUID> ids = BatchIds.require("studentIds", in.studentIds(), classId == null ? BatchIds.MAX : MAX_CLASS_STUDENTS);
        String hash = batches.hash(BatchRequests.Action.ONE_OFF_CHARGES, who.accountId(), unit, classId, fields.description(), fields.amountCents(),
                fields.dueOn().toString(), ids.stream().map(UUID::toString).sorted().toList());
        return transactions.execute(() -> {
            var done = batches.begin(org, request, BatchRequests.Action.ONE_OFF_CHARGES, hash, who.accountId(), BatchCreated.class);
            if (done.isPresent()) return new BatchResult(done.get(), false);
            requireUnit(who, unit);
            LocalDate today = todayOf(unit);
            requireNotPast(fields.dueOn(), today);
            if (classId != null) requireClass(org, unit, classId);
            Map<UUID, Target> targets = targets(org, unit, classId, ids, today);
            for (UUID studentId : ids) {
                UUID id = UUID.randomUUID();
                Target target = targets.get(studentId);
                insert(who, id, unit, studentId, target.minor() ? target.guardian() : null, fields);
                record(who, id, unit, studentId, fields, ip);
            }
            BatchCreated created = new BatchCreated(ids.size(), ids.size() * fields.amountCents());
            batches.finish(org, request, created);
            return new BatchResult(created, true);
        });
    }

    private record Fields(String description, long amountCents, LocalDate dueOn) {}

    private record Target(UUID id, String name, boolean anonymized, boolean minor, UUID guardian, boolean enrolled, boolean inClass) {}

    /**
     * Trava os alunos por id (troca de turma, anonimização e encerramento também os travam) e só então os lê, numa instrução à parte, para ver o que foi gravado
     * enquanto se esperava. Aluno que não existe nesta organização é 404 do lote, sem dizer qual.
     */
    private Map<UUID, Target> targets(UUID org, UUID unit, UUID classId, List<UUID> ids, LocalDate today) {
        List<UUID> locked = jdbc.sql("select id from student where organization_id = :org and id in (:ids) order by id for no key update")
                .param("org", org).param("ids", ids).query(UUID.class).list();
        if (locked.size() != ids.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        Map<UUID, Target> found = jdbc.sql("select s.id, s.name, s.anonymized_at is not null, (s.birth_date + interval '18 years')::date > cast(:today as date), "
                + "(select g.guardian_id from student_guardian g where g.organization_id = s.organization_id and g.student_id = s.id and g.financial limit 1), "
                + "exists (select 1 from enrollment_modality m where m.organization_id = s.organization_id and m.student_id = s.id and m.unit_id = :unit), "
                // Na turma: matrícula Ativa que a tem como principal ou como outro horário, o critério das listas de turma (bloqueado não entra).
                + "exists (select 1 from enrollment_modality m where m.organization_id = s.organization_id and m.student_id = s.id and m.status = 'ACTIVE' "
                + "and (m.primary_class_id = cast(:class as uuid) or exists (select 1 from enrollment_modality_class o where o.organization_id = m.organization_id "
                + "and o.modality_row_id = m.id and o.class_id = cast(:class as uuid)))) from student s where s.organization_id = :org and s.id in (:ids)")
                .param("org", org).param("unit", unit).param("class", classId, Types.OTHER).param("today", today).param("ids", ids)
                .query((rs, n) -> new Target(rs.getObject(1, UUID.class), rs.getString(2), rs.getBoolean(3), rs.getBoolean(4), rs.getObject(5, UUID.class),
                        rs.getBoolean(6), rs.getBoolean(7)))
                .list().stream().collect(Collectors.toMap(Target::id, Function.identity()));
        require(classId, ids, found);
        return found;
    }

    /** Todas as falhas de uma vez; 409 se alguma for de estado (anonimizado, saiu da turma), senão 422. */
    private static void require(UUID classId, List<UUID> ids, Map<UUID, Target> targets) {
        List<ApiError.Field> failures = new ArrayList<>();
        boolean conflict = false;
        for (int n = 0; n < ids.size(); n++) {
            Target target = targets.get(ids.get(n));
            String at = "studentIds[" + n + "]";
            if (target.anonymized()) {
                failures.add(new ApiError.Field(at, "cadastro anonimizado"));
                conflict = true;
            } else if (!target.enrolled()) {
                // Sem nome: pode ser aluno de uma unidade que quem pede não alcança.
                failures.add(new ApiError.Field(at, "aluno sem matrícula nesta academia"));
            } else if (classId != null && !target.inClass()) {
                failures.add(new ApiError.Field(at, target.name() + ": não está mais nesta turma"));
                conflict = true;
            } else if (target.minor() && target.guardian() == null) {
                failures.add(new ApiError.Field(at, target.name() + ": menor sem responsável financeiro"));
            }
        }
        if (!failures.isEmpty()) throw new ApiStatusException(conflict ? ErrorCode.CONFLICT : ErrorCode.UNPROCESSABLE, failures);
    }

    private void requireCollections(AccountPrincipal who) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    private void requireUnit(AccountPrincipal who, UUID unit) {
        if (permissions.grant(who, Permission.COLLECTIONS, unit) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private void requireClass(UUID org, UUID unit, UUID classId) {
        if (!jdbc.sql("select exists (select 1 from training_class where organization_id = :org and id = :id and unit_id = :unit)")
                .param("org", org).param("id", classId).param("unit", unit).query(Boolean.class).single()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private static Fields fields(String description, Long amountCents, String dueOn) {
        String text = description == null ? "" : description.strip();
        if (text.isEmpty() || text.length() > MAX_DESCRIPTION) throw new ApiValidationException("description", "de 1 a " + MAX_DESCRIPTION + " caracteres");
        if (amountCents == null || amountCents < 1 || amountCents > MAX_CENTS) throw new ApiValidationException("amountCents", "de 1 a " + MAX_CENTS);
        return new Fields(text, amountCents, parse(dueOn));
    }

    private static void requireNotPast(LocalDate dueOn, LocalDate today) {
        if (dueOn.isBefore(today)) throw new ApiValidationException("dueOn", "não pode ser anterior a hoje");
    }

    /** Zero quando o id já existe. */
    private int insert(AccountPrincipal who, UUID id, UUID unit, UUID student, UUID payer, Fields fields) {
        return jdbc.sql("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, description, due_on, amount_cents, origin, created_by_account_id) "
                + "values (:id, :org, :unit, :student, :payer, 'ONE_OFF', :description, :due, :amount, 'MANUAL', :by) on conflict (id) do nothing")
                .param("id", id).param("org", who.organizationId()).param("unit", unit).param("student", student).param("payer", payer)
                .param("description", fields.description()).param("due", fields.dueOn()).param("amount", fields.amountCents()).param("by", who.accountId()).update();
    }

    private void record(AccountPrincipal who, UUID id, UUID unit, UUID student, Fields fields, String ip) {
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("type", "ONE_OFF");
        after.put("origin", "MANUAL");
        after.put("studentId", student.toString());
        after.put("description", fields.description());
        after.put("amountCents", fields.amountCents());
        after.put("dueOn", fields.dueOn().toString());
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "charge.created", "charge", id.toString(), unit, Map.of(),
                after, null, ip));
    }

    /** Mesmo id: só é repetição se tudo bate; outro dado, ou id de outra organização, é conflito. */
    private Result repeated(UUID org, UUID id, UUID student, UUID unit, String description, long amount, LocalDate dueOn) {
        Stored s = jdbc.sql("select student_id, unit_id, description, amount_cents, due_on, type from charge where organization_id = :org and id = :id")
                .param("org", org).param("id", id)
                .query((rs, n) -> new Stored(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getLong(4), rs.getObject(5, LocalDate.class), rs.getString(6)))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
        if (!s.equals(new Stored(student, unit, description, amount, dueOn, "ONE_OFF"))) throw new ApiStatusException(ErrorCode.CONFLICT);
        return new Result(charges.one(org, id), false);
    }

    private static LocalDate parse(String value) {
        if (value == null) throw new ApiValidationException("dueOn", "obrigatório");
        try {
            return Dates.parse(value);
        } catch (DateTimeParseException e) {
            throw new ApiValidationException("dueOn", "use AAAA-MM-DD");
        }
    }

    private LocalDate todayOf(UUID unit) {
        String zone = jdbc.sql("select timezone from unit where id = :unit").param("unit", unit).query(String.class).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        return LocalDate.now(clock.withZone(ZoneId.of(zone)));
    }
}
