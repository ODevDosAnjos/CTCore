package br.com.ctcore.student;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.identity.AccountDataExport;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.storage.FileStorage;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-LGP-01 (RN-LGP-04, issue 117): o arquivo com os dados de aluno, pelo portal (Aluno e Responsável, os alunos ligados à conta na organização da sessão) e pela ficha
 * (gestão, um aluno). Toda consulta lista as colunas (nunca {@code select *}) e filtra por organização e aluno; ficam de fora senha, token, URL assinada, id de conta,
 * observação e motivo internos, comprovante, dado de responsável e IP inteiro (RN-ACE-25). A auditoria é uma linha por aluno, sem o conteúdo.
 */
@Service
public class StudentDataExport {
    public record Registration(String name, LocalDate birthDate, String cpf, String email, String phone, String gender, String referral, String postalCode, String street,
            String number, String complement, String district, String city, String state, String emergencyName, String emergencyRelationship, String emergencyPhone,
            String pendingGuardianName, String pendingGuardianPhone, String registeredUnit, OffsetDateTime createdAt, AccountDataExport.Photo photo) {}

    public record Modality(String unit, String modality, String mainClass, String plan, int dueDay, String status, OffsetDateTime startedAt, OffsetDateTime endedAt,
            List<Pause> pauses) {}

    public record Pause(LocalDate startsOn, LocalDate returnsOn, String mode, Long amountCents, String reason, String reasonText, LocalDate endedOn) {}

    public record Enrollment(OffsetDateTime enrolledAt, List<Modality> modalities) {}

    public record Graduation(String modality, String level, int degree, LocalDate achievedOn, boolean origin, boolean hasProof, boolean corrected, OffsetDateTime createdAt) {}

    public record Charge(UUID id, String type, LocalDate referenceMonth, String description, LocalDate dueOn, long planCents, long benefitCents, long amountCents,
            String status, OffsetDateTime createdAt) {}

    public record Payment(UUID chargeId, long amountCents, String method, String origin, OffsetDateTime paidAt, String status) {}

    public record TermAcceptance(String kind, String event, int version, OffsetDateTime at, String ip) {}

    public record ModalityConfirmation(String plan, long planValueCents, OffsetDateTime at, String ip) {}

    public record Acceptances(List<TermAcceptance> terms, List<ModalityConfirmation> modalityConfirmations) {}

    public record Item(Registration registration, List<Enrollment> enrollments, List<Graduation> graduations, List<Charge> charges, List<Payment> payments,
            Acceptances acceptances) {}

    public record File(OffsetDateTime generatedAt, String organization, List<Item> students) {}

    private record Loaded(UUID id, UUID unitId, String photo, Item item) {}

    private record Data(String organization, List<Loaded> students) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final ScopedAudit audit;
    private final FileStorage storage;
    private final Clock clock;

    public StudentDataExport(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, ScopedAudit audit, FileStorage storage, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.audit = audit;
        this.storage = storage;
        this.clock = clock;
    }

    /** Portal: os alunos ligados à conta (o próprio, ou os filhos do Responsável) na organização da sessão; nunca recebe id de aluno. */
    public File forPortal(AccountPrincipal who, String ip) {
        if (who == null || (who.role() != Role.STUDENT && who.role() != Role.GUARDIAN)) throw new AccessDeniedException("Portal session required");
        return build(who, ip, null, () -> jdbc.sql("select s.id from student s where " + PortalShell.LINKED + " order by s.name, s.id")
                .param("org", who.organizationId()).param("acc", who.accountId()).query(UUID.class).list());
    }

    /** Ficha: um aluno, para a gestão (STUDENT_MANAGE) com o alcance da ficha; Professor não baixa. Fora do alcance ou de outra organização: 404. */
    public File forStudent(AccountPrincipal who, UUID id, String ip) {
        if (who == null || who.role() == null || !who.role().management() || who.role() == Role.TEACHER) throw new AccessDeniedException("Permission denied");
        students.requireAccess(who);
        // Cobranças e pagamentos do Administrador: só as unidades do alcance dele, como em Charges.list.
        return build(who, ip, who.role() == Role.ADMINISTRATOR ? who.units() : null, () -> {
            students.detail(who, id);
            return List.of(id);
        });
    }

    private File build(AccountPrincipal who, String ip, Set<UUID> reach, java.util.function.Supplier<List<UUID>> ids) {
        UUID org = who.organizationId();
        Data data = transactions.execute(() -> new Data(
                jdbc.sql("select name from organization where id = :org").param("org", org).query(String.class).single(),
                ids.get().stream().map(id -> load(org, id, reach)).toList()));
        // O armazenamento é lido fora da transação; falha que não seja "não encontrado" derruba o download inteiro, antes da auditoria.
        List<Item> items = data.students().stream().map(l -> withPhoto(l)).toList();
        AuditActor actor = new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
        data.students().forEach(l -> audit.record(org, new AuditEntry(actor, "student.data_downloaded", "student", l.id().toString(), l.unitId(), null, null, null, ip)));
        return new File(OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC), data.organization(), items);
    }

    private Loaded load(UUID org, UUID id, Set<UUID> reach) {
        Map<String, ?> scope = reach == null ? Map.of() : Map.of("reach", reach);
        record Head(Registration registration, String photo, UUID unitId) {}
        Head head = jdbc.sql("select s.name, s.birth_date, s.cpf, s.email, s.phone, s.gender, s.referral, s.postal_code, s.street, s.number, s.complement, s.district, s.city, "
                + "s.state, s.emergency_name, s.emergency_relationship, s.emergency_phone, s.pending_guardian_name, s.pending_guardian_phone, u.name, s.created_at, s.photo, s.registered_unit_id from student s "
                + "join unit u on u.organization_id = s.organization_id and u.id = s.registered_unit_id where s.organization_id = :org and s.id = :id")
                .param("org", org).param("id", id)
                .query((rs, n) -> new Head(new Registration(rs.getString(1), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6),
                        rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getString(11), rs.getString(12), rs.getString(13), rs.getString(14),
                        rs.getString(15), rs.getString(16), rs.getString(17), rs.getString(18), rs.getString(19), rs.getString(20), time(rs, 21), null), rs.getString(22), rs.getObject(23, UUID.class)))
                .single();
        List<Enrollment> enrollments = jdbc.sql("select e.id, e.enrolled_at from enrollment e where e.organization_id = :org and e.student_id = :id order by e.enrolled_at, e.id")
                .param("org", org).param("id", id)
                .query((rs, n) -> new Enrollment(time(rs, 2), modalities(org, rs.getObject(1, UUID.class)))).list();
        List<Graduation> graduations = jdbc.sql("select m.name, l.name, g.degree, g.achieved_on, g.origin, g.has_proof, g.corrected, g.created_at from student_graduation g "
                + "join modality m on m.id = g.modality_id join graduation_level l on l.organization_id = g.organization_id and l.id = g.level_id "
                + "where g.organization_id = :org and g.student_id = :id order by g.created_at, g.id").param("org", org).param("id", id)
                .query((rs, n) -> new Graduation(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getObject(4, LocalDate.class), rs.getBoolean(5), rs.getBoolean(6),
                        rs.getBoolean(7), time(rs, 8))).list();
        List<Charge> charges = jdbc.sql("select c.id, c.type, c.reference_month, c.description, c.due_on, c.plan_cents, c.benefit_cents, c.amount_cents, c.status, c.created_at "
                + "from charge c where c.organization_id = :org and c.student_id = :id " + (reach == null ? "" : "and c.unit_id in (:reach) ")
                + "order by c.due_on, c.created_at, c.id").param("org", org).param("id", id).params(scope)
                .query((rs, n) -> new Charge(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, LocalDate.class), rs.getString(4), rs.getObject(5, LocalDate.class),
                        rs.getLong(6), rs.getLong(7), rs.getLong(8), rs.getString(9), time(rs, 10))).list();
        List<Payment> payments = jdbc.sql("select p.charge_id, p.amount_cents, p.method, p.origin, p.paid_at, p.status from payment p "
                + "where p.organization_id = :org and p.student_id = :id " + (reach == null ? "" : "and exists (select 1 from charge c where c.organization_id = p.organization_id "
                + "and c.id = p.charge_id and c.unit_id in (:reach)) ") + "order by p.paid_at, p.id").param("org", org).param("id", id).params(scope)
                .query((rs, n) -> new Payment(rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3), rs.getString(4), time(rs, 5), rs.getString(6))).list();
        Acceptances acceptances = new Acceptances(
                jdbc.sql("select t.kind, t.event, t.version, t.accepted_at, t.ip from term_acceptance t where t.organization_id = :org and t.student_id = :id "
                        + "order by t.accepted_at, t.id").param("org", org).param("id", id)
                        .query((rs, n) -> new TermAcceptance(rs.getString(1), rs.getString(2), rs.getInt(3), time(rs, 4), AccountDataExport.mask(rs.getString(5)))).list(),
                jdbc.sql("select p.name, m.plan_value_cents, m.confirmed_at, m.ip from modality_confirmation m join plan p on p.organization_id = m.organization_id and p.id = m.plan_id "
                        + "where m.organization_id = :org and m.student_id = :id order by m.confirmed_at, m.id").param("org", org).param("id", id)
                        .query((rs, n) -> new ModalityConfirmation(rs.getString(1), rs.getLong(2), time(rs, 3), AccountDataExport.mask(rs.getString(4)))).list());
        return new Loaded(id, head.unitId(), head.photo(), new Item(head.registration(), enrollments, graduations, charges, payments, acceptances));
    }

    private List<Modality> modalities(UUID org, UUID enrollment) {
        return jdbc.sql("select u.name, md.name, c.name, p.name, e.due_day, em.status, em.started_at, em.ended_at, em.id from enrollment_modality em "
                + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id join modality md on md.id = em.modality_id "
                + "join training_class c on c.organization_id = em.organization_id and c.id = em.primary_class_id "
                + "join plan p on p.organization_id = em.organization_id and p.id = em.plan_id "
                + "join enrollment e on e.organization_id = em.organization_id and e.id = em.enrollment_id "
                + "where em.organization_id = :org and em.enrollment_id = :e order by em.started_at, em.id").param("org", org).param("e", enrollment)
                .query((rs, n) -> new Modality(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5), rs.getString(6), time(rs, 7), time(rs, 8), pauses(org, rs.getObject(9, UUID.class)))).list();
    }

    private List<Pause> pauses(UUID org, UUID row) {
        return jdbc.sql("select starts_on, returns_on, mode, amount_cents, reason, reason_text, ended_on from enrollment_pause "
                + "where organization_id = :org and enrollment_modality_id = :row order by created_at, id").param("org", org).param("row", row)
                .query((rs, n) -> new Pause(rs.getObject(1, LocalDate.class), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getObject(4, Long.class),
                        rs.getString(5), rs.getString(6), rs.getObject(7, LocalDate.class))).list();
    }

    private Item withPhoto(Loaded l) {
        Registration r = l.item().registration();
        return new Item(new Registration(r.name(), r.birthDate(), r.cpf(), r.email(), r.phone(), r.gender(), r.referral(), r.postalCode(), r.street(), r.number(),
                r.complement(), r.district(), r.city(), r.state(), r.emergencyName(), r.emergencyRelationship(), r.emergencyPhone(), r.pendingGuardianName(), r.pendingGuardianPhone(), r.registeredUnit(), r.createdAt(),
                photo(l.photo())), l.item().enrollments(), l.item().graduations(), l.item().charges(), l.item().payments(), l.item().acceptances());
    }

    private AccountDataExport.Photo photo(String name) {
        if (name == null) return null;
        // O nome é o que StudentEdit gravou: a extensão é o tipo achado no conteúdo.
        String type = name.endsWith(".png") ? "image/png" : name.endsWith(".webp") ? "image/webp" : "image/jpeg";
        try {
            return new AccountDataExport.Photo(type, Base64.getEncoder().encodeToString(storage.get(name)));
        } catch (FileStorage.NotFound e) {
            return null;
        }
    }

    private static OffsetDateTime time(ResultSet rs, int column) throws SQLException {
        return rs.getObject(column, OffsetDateTime.class);
    }
}
