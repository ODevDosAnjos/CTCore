package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.LogoImage;
import br.com.ctcore.storage.FileStorage;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-ALU-04: edição dos dados pessoais e da foto do aluno pela gestão. Mesmas validações do cadastro; a unidade de cadastro e os
 * responsáveis não mudam aqui (D1). Campos fora do contrato nunca são lidos (RN-LGP-02).
 */
@Service
public class StudentEdit {
    private static final Logger LOG = LoggerFactory.getLogger(StudentEdit.class);

    public record Update(String name, LocalDate birthDate, String postalCode, String street, String number, String complement, String district,
            String city, String state, String cpf, String email, String phone, String gender, String referral, String emergencyName,
            String emergencyRelationship, String emergencyPhone, Boolean confirmDuplicate) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final StudentRegistration registration;
    private final AuditService audit;
    private final FileStorage storage;
    private final StudentAccess access;

    public StudentEdit(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, StudentRegistration registration,
            AuditService audit, FileStorage storage, StudentAccess access) {
        this.access = access;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.registration = registration;
        this.audit = audit;
        this.storage = storage;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    public Students.Detail update(AccountPrincipal who, UUID id, Update in, String ip) {
        students.requireAccess(who);
        if (in == null) throw new ApiValidationException("name", "obrigatório");
        var c = registration.personal(new StudentRegistration.Input(null, in.name(), in.birthDate(), in.postalCode(), in.street(), in.number(),
                in.complement(), in.district(), in.city(), in.state(), in.cpf(), in.email(), in.phone(), in.gender(), in.referral(), in.emergencyName(),
                in.emergencyRelationship(), in.emergencyPhone(), in.confirmDuplicate(), null),
                transactions.execute(() -> students.studentZone(who.organizationId(), id)));
        try {
            return transactions.execute(() -> apply(who, id, c, ip));
        } catch (DuplicateKeyException e) {
            // Two requests with the same new CPF raced past the check: the unique index decided (RN-ALU-04).
            throw StudentRegistration.exists(ErrorCode.STUDENT_CPF_EXISTS, transactions.execute(() -> students.byCpf(who.organizationId(), c.cpf()))
                    .orElseThrow(() -> e));
        }
    }

    private Students.Detail apply(AccountPrincipal who, UUID id, StudentRegistration.Clean c, String ip) {
        Students.Detail old = students.detail(who, id);
        students.requireNotAnonymized(who.organizationId(), id);
        if (!c.adult() && old.guardians().isEmpty()) {
            throw new ApiValidationException("birthDate", "aluno menor de 18 anos precisa de ao menos um responsável");
        }
        if (c.cpf() != null) {
            var found = students.byCpf(who.organizationId(), c.cpf());
            if (found.isPresent() && !found.get().id().equals(id)) throw StudentRegistration.exists(ErrorCode.STUDENT_CPF_EXISTS, found.get());
        } else if (!c.confirm() && (!old.name().equals(c.name()) || !old.birthDate().equals(c.birthDate()))) {
            var found = students.byNameAndBirth(who.organizationId(), Modalities.normalize(c.name()), c.birthDate(), id);
            if (found.isPresent()) throw StudentRegistration.exists(ErrorCode.STUDENT_POSSIBLE_DUPLICATE, found.get());
        }
        Map<String, Object> before = new LinkedHashMap<>(), after = new LinkedHashMap<>();
        diff(before, after, "name", old.name(), c.name());
        diff(before, after, "birthDate", old.birthDate(), c.birthDate());
        diff(before, after, "gender", old.gender(), c.gender());
        diff(before, after, "referral", old.referral(), c.referral());
        // Dado pessoal vai só como "alterado" (RN-LGP-03).
        if (!Objects.equals(tuple(old.postalCode(), old.street(), old.number(), old.complement(), old.district(), old.city(), old.state()),
                tuple(c.postalCode(), c.street(), c.number(), c.complement(), c.district(), c.city(), c.state()))) after.put("address", "alterado");
        if (!Objects.equals(old.cpf(), c.cpf())) after.put("cpf", "alterado");
        if (!Objects.equals(old.email(), c.email())) after.put("email", "alterado");
        if (!Objects.equals(old.phone(), c.phone())) after.put("phone", "alterado");
        if (!Objects.equals(tuple(old.emergencyName(), old.emergencyRelationship(), old.emergencyPhone()),
                tuple(c.emergencyName(), c.emergencyRelationship(), c.emergencyPhone()))) after.put("emergencyContact", "alterado");
        if (after.isEmpty()) return old;
        boolean emailChanged = !Objects.equals(login(old.email()), login(c.email()));
        jdbc.sql("update student set name = :name, name_key = :key, birth_date = :birth, cpf = :cpf, email = :email, phone = :phone, postal_code = :postal, "
                + "street = :street, number = :number, complement = :complement, district = :district, city = :city, state = :state, gender = :gender, "
                + "referral = :referral, emergency_name = :eName, emergency_relationship = :eRel, emergency_phone = :ePhone, "
                + "email_problem_at = case when :emailChanged then null else email_problem_at end where organization_id = :org and id = :id")
                .param("name", c.name()).param("key", Modalities.normalize(c.name())).param("birth", c.birthDate()).param("cpf", c.cpf())
                .param("email", c.email()).param("phone", c.phone()).param("postal", c.postalCode()).param("street", c.street())
                .param("number", c.number()).param("complement", c.complement()).param("district", c.district()).param("city", c.city())
                .param("state", c.state()).param("gender", c.gender()).param("referral", c.referral()).param("eName", c.emergencyName())
                .param("eRel", c.emergencyRelationship()).param("ePhone", c.emergencyPhone()).param("emailChanged", emailChanged).param("org", who.organizationId()).param("id", id).update();
        if (!c.adult() || emailChanged) { // RN-ACE-28: o convite ainda não aceito era do e-mail anterior
            access.dropPending(who, id).ifPresent(account -> {
                before.put("accountId", account.toString());
                after.put("accountId", null);
            });
        }
        audit.record(new AuditEntry(actor(who), "student.updated", "student", id.toString(), old.registeredUnitId(), before, after, null, ip));
        return students.detail(who, id);
    }

    /** O e-mail como a conta o compara: sem caixa nem espaços. */
    private static String login(String email) {
        return email == null ? null : email.strip().toLowerCase(Locale.ROOT);
    }

    private static java.util.List<String> tuple(String... values) {
        return java.util.Arrays.asList(values);
    }

    private static void diff(Map<String, Object> before, Map<String, Object> after, String key, Object old, Object now) {
        if (Objects.equals(old, now)) return;
        before.put(key, old == null ? null : old.toString());
        after.put(key, now == null ? null : now.toString());
    }

    public Students.Detail replacePhoto(AccountPrincipal who, UUID id, byte[] content, String ip) {
        students.requireAccess(who);
        // Sem alcance ou fora da organização: 404 antes de gravar o arquivo.
        savePhoto(who.organizationId(), id, content, actor(who), ip, () -> transactions.execute(() -> {
            students.detail(who, id);
            students.requireNotAnonymized(who.organizationId(), id);
            return null;
        }));
        return transactions.execute(() -> students.detail(who, id));
    }

    public Students.Detail removePhoto(AccountPrincipal who, UUID id, String ip) {
        students.requireAccess(who);
        // Sem alcance ou fora da organização: 404 (o detalhe confere o alcance antes da troca).
        transactions.execute(() -> {
            students.detail(who, id);
            students.requireNotAnonymized(who.organizationId(), id);
            return null;
        });
        clearPhoto(who.organizationId(), id, actor(who), ip);
        return transactions.execute(() -> students.detail(who, id));
    }

    /** Miolo comum à gestão e ao portal: valida a imagem, confere o acesso, grava o arquivo, troca a coluna com auditoria e descarta o anterior. */
    void savePhoto(UUID org, UUID id, byte[] content, AuditActor actor, String ip, Runnable access) {
        // O acesso vem antes da validação do arquivo: quem não alcança o aluno recebe 404, nunca 422.
        access.run();
        LogoImage image;
        try {
            image = LogoImage.parse(content);
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException("file", e.getMessage());
        }
        String name = "student-" + UUID.randomUUID() + "." + image.extension();
        storage.put(name, image.bytes(), image.contentType());
        String previous;
        try {
            previous = transactions.execute(() -> setPhoto(org, id, name, actor, ip));
        } catch (RuntimeException e) {
            discard(name);
            throw e;
        }
        if (previous != null) discard(previous);
    }

    void clearPhoto(UUID org, UUID id, AuditActor actor, String ip) {
        String previous = transactions.execute(() -> setPhoto(org, id, null, actor, ip));
        if (previous != null) discard(previous);
    }

    private record PhotoRow(String photo, UUID unitId) {}

    /** Dentro da transação: troca a coluna e audita; devolve o arquivo anterior. Pelo portal o nome do arquivo não vai para a auditoria (R16). */
    private String setPhoto(UUID org, UUID id, String name, AuditActor actor, String ip) {
        PhotoRow row = jdbc.sql("select photo, registered_unit_id from student where organization_id = :org and id = :id").param("org", org).param("id", id)
                .query((rs, n) -> new PhotoRow(rs.getString(1), rs.getObject(2, UUID.class))).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (Objects.equals(row.photo(), name)) return null;
        jdbc.sql("update student set photo = :photo where organization_id = :org and id = :id").param("photo", name)
                .param("org", org).param("id", id).update();
        boolean portal = actor.type() == AuditActor.Type.PORTAL;
        Map<String, Object> old = new LinkedHashMap<>(), next = new LinkedHashMap<>();
        old.put("photo", portal && row.photo() != null ? "informada" : row.photo());
        next.put("photo", portal && name != null ? "informada" : name);
        audit.record(new AuditEntry(actor, name == null ? "student.photo_removed" : "student.photo_updated", "student", id.toString(), row.unitId(), old, next,
                null, ip));
        return row.photo();
    }

    // Arquivo antigo (ou novo, se a transação falhou): falha ao apagar vai para o log e não desfaz a troca.
    private void discard(String name) {
        try {
            storage.delete(name);
        } catch (RuntimeException e) {
            LOG.warn("Could not delete student file {}: {}", name, e.getClass().getSimpleName());
        }
    }
}
