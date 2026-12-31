package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.billing.ChargeForecast;
import br.com.ctcore.billing.NextDueRule;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.InviteRules;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.ContactData;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Supplier;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-MAT-06: cadastro rápido de alunos em grade. Cada linha usa o mesmo caminho do cadastro e da "Nova matrícula"; a conferência ({@code dryRun}) roda a
 * regra real numa transação por linha, sempre desfeita, e a gravação grava o lote numa transação só (tudo ou nada, RNF-13).
 * O aluno nasce sem CPF (selo "Cadastro incompleto") e sem endereço; o convite do portal fica pendente, sem e-mail (D7).
 */
@Service
public class StudentQuickRegistration {
    static final int MAX_ROWS = 200;

    /** {@code alreadyTraining} e {@code nextDueOn}: "Já treina aqui" e o próximo vencimento da linha matriculada (RN-MAT-26). */
    public record Row(String name, LocalDate birthDate, String phone, String email, String guardianName, String guardianPhone, UUID modalityId, UUID classId,
            UUID planId, Boolean confirmDuplicate, AgeConfirmation ageConfirmation, Boolean alreadyTraining, LocalDate nextDueOn) {}

    /** {@code confirmedCharges}: a quantidade e o total do lote que a tela mostrou antes de salvar (RN-MAT-26). */
    public record Input(UUID unitId, Boolean dryRun, List<Row> rows, ChargeForecast.Confirmation confirmedCharges) {}

    public record Duplicate(UUID id, String name, String photoUrl) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record RowCheck(int index, List<ApiError.Field> errors, Duplicate duplicate, Integer duplicateOfRow, AgeConfirmation ageWarning, ChargeForecast forecast) {}

    public record Check(List<RowCheck> rows) {}

    public record Item(UUID id, String name) {}

    public record Created(int created, List<Item> students) {}

    /** Desfaz a transação de uma linha conferida sem gravar. */
    private static final class Undo extends RuntimeException {
        Undo() {
            super(null, null, false, false);
        }
    }

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final StudentRegistration registration;
    private final EnrollmentConclusion conclusion;
    private final Enrollments enrollments;
    private final StudentAccess access;
    private final Permissions permissions;
    private final Clock clock;

    public StudentQuickRegistration(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, StudentRegistration registration,
            EnrollmentConclusion conclusion, Enrollments enrollments, StudentAccess access, Permissions permissions, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.registration = registration;
        this.conclusion = conclusion;
        this.enrollments = enrollments;
        this.access = access;
        this.permissions = permissions;
        this.clock = clock;
    }

    /** Confere (200, {@link Check}) ou grava (201, {@link Created}) conforme {@code dryRun}. */
    public Object run(AccountPrincipal who, Input in, String ip) {
        students.requireAccess(who);
        if (in == null || in.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
        if (in.rows() == null || in.rows().isEmpty() || in.rows().size() > MAX_ROWS) throw new ApiValidationException("rows", "de 1 a " + MAX_ROWS + " linhas");
        if (in.rows().stream().anyMatch(r -> r == null)) throw new ApiValidationException("rows", "linha vazia");
        ZoneId zone = transactions.execute(() -> unit(who, in.unitId()));
        if (Boolean.TRUE.equals(in.dryRun())) return new Check(check(who, in, zone, ip, true));
        // A gravação não ensaia o lote antes de gravar (CA18): só formato e duplicidade; o ensaio linha a linha roda só quando algo já recusou.
        if (blocked(in, check(who, in, zone, ip, false))) refuse(in, check(who, in, zone, ip, true));
        List<Item> created;
        try {
            created = transactions.execute(() -> {
                List<Item> list = new ArrayList<>();
                List<ChargeForecast.Item> charges = new ArrayList<>();
                for (Row row : in.rows()) list.add(apply(who, in.unitId(), zone, row, row.ageConfirmation(), ip, forecast -> charges.addAll(forecast.charges())));
                ChargeForecast.of(charges).requireConfirmed(in.confirmedCharges()); // RN-MAT-26: o total é o do lote; a recusa desfaz tudo
                return list;
            });
        } catch (ApiValidationException | ApiStatusException | AccessDeniedException e) { // o lote já foi desfeito; aponta as linhas
            if (!(e instanceof ApiStatusException status && status.code == ErrorCode.CHARGES_NOT_CONFIRMED)) refuse(in, check(who, in, zone, ip, true));
            throw e;
        }
        return new Created(created.size(), created);
    }

    private static boolean unconfirmed(Input in, RowCheck c) {
        return (c.duplicate() != null || c.duplicateOfRow() != null) && !Boolean.TRUE.equals(in.rows().get(c.index()).confirmDuplicate());
    }

    /** RN-MAT-23: a linha fora da faixa etária sem a confirmação do que o ensaio viu. */
    private static boolean unconfirmedAge(Input in, RowCheck c) {
        return c.ageWarning() != null && !c.ageWarning().equals(in.rows().get(c.index()).ageConfirmation());
    }

    private static boolean blocked(Input in, List<RowCheck> checks) {
        return checks.stream().anyMatch(c -> !c.errors().isEmpty() || unconfirmed(in, c));
    }

    /**
     * 422 com todos os erros de linha; sem eles, 409 com as duplicidades sem a marca; depois, 409 com as linhas fora da faixa etária sem a confirmação;
     * sem nenhum dos três, não faz nada.
     */
    private static void refuse(Input in, List<RowCheck> checks) {
        List<ApiError.Field> fields = new ArrayList<>();
        for (RowCheck c : checks) c.errors().forEach(e -> fields.add(new ApiError.Field("rows[" + c.index() + "]." + e.field(), e.message())));
        if (!fields.isEmpty()) throw new ApiStatusException(ErrorCode.UNPROCESSABLE, fields);
        for (RowCheck c : checks) if (unconfirmed(in, c)) fields.add(new ApiError.Field("rows[" + c.index() + "]", "possível duplicidade"));
        if (!fields.isEmpty()) throw new ApiStatusException(ErrorCode.STUDENT_POSSIBLE_DUPLICATE, fields);
        for (RowCheck c : checks) if (unconfirmedAge(in, c)) fields.add(new ApiError.Field("rows[" + c.index() + "].classId", c.ageWarning().message()));
        if (!fields.isEmpty()) throw new ApiStatusException(ErrorCode.AGE_RANGE_NOT_CONFIRMED, fields);
    }

    /** Unidade da organização (404 se não existe), ativa, no alcance e com permissão de quem chama; devolve o fuso. */
    private ZoneId unit(AccountPrincipal who, UUID unitId) {
        var found = jdbc.sql("select timezone, active from unit where organization_id = :org and id = :id").param("org", who.organizationId()).param("id", unitId)
                .query((rs, n) -> new Object[] {ZoneId.of(rs.getString(1)), rs.getBoolean(2)}).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (permissions.grant(who, Permission.STUDENT_MANAGE, unitId) == Access.NONE
                || (who.role() == Role.ADMINISTRATOR && (who.units() == null || !who.units().contains(unitId)))) {
            throw new AccessDeniedException("Permission denied");
        }
        if (!(Boolean) found[1]) throw new ApiValidationException("unitId", "academia inválida");
        return (ZoneId) found[0];
    }

    private List<RowCheck> check(AccountPrincipal who, Input in, ZoneId zone, String ip, boolean rehearse) {
        List<RowCheck> out = new ArrayList<>();
        Map<String, Integer> first = new HashMap<>(); // nome sem acento e nascimento → primeira linha do lote
        for (int i = 0; i < in.rows().size(); i++) {
            Row row = in.rows().get(i);
            List<ApiError.Field> errors = formatErrors(row, zone);
            Duplicate[] dup = new Duplicate[1];
            AgeConfirmation[] age = new AgeConfirmation[1];
            ChargeForecast[] forecast = new ChargeForecast[1];
            try {
                transactions.execute(() -> {
                    if (okNameAndBirth(row, zone)) {
                        dup[0] = students.byNameAndBirth(who.organizationId(), Modalities.normalize(row.name()), row.birthDate(), null)
                                .map(r -> new Duplicate(r.id(), r.name(), r.photoUrl())).orElse(null);
                    }
                    if (rehearse && errors.isEmpty()) {
                        if (row.classId() != null) {
                            age[0] = enrollments.ageWarning(who.organizationId(), in.unitId(), row.classId(), row.birthDate()).orElse(null);
                        }
                        // RN-MAT-23: o aviso não é erro; o ensaio segue confirmado, para os outros erros da linha aparecerem.
                        apply(who, in.unitId(), zone, row, age[0], ip, f -> forecast[0] = f);
                    }
                    throw new Undo();
                });
            } catch (Undo done) {
                // linha conferida: nada foi gravado
            } catch (ApiValidationException e) {
                errors.addAll(e.fields);
            } catch (ApiStatusException e) {
                errors.addAll(e.fields.isEmpty() ? List.of(new ApiError.Field("modalityId", "modalidade, turma ou plano não encontrado")) : fieldsOf(e));
            } catch (AccessDeniedException e) {
                errors.add(new ApiError.Field("email", "e-mail indisponível para convite"));
            }
            Integer sameAs = null;
            if (okNameAndBirth(row, zone)) sameAs = first.putIfAbsent(Modalities.normalize(row.name()) + "|" + row.birthDate(), i);
            out.add(new RowCheck(i, errors, dup[0], sameAs, age[0], errors.isEmpty() ? forecast[0] : null));
        }
        return out;
    }

    /** A turma é pedida como {@code primaryClassId} pela matrícula; na grade o campo é {@code classId}. */
    private static List<ApiError.Field> fieldsOf(ApiStatusException e) {
        return e.fields.stream().map(f -> "primaryClassId".equals(f.field()) ? new ApiError.Field("classId", f.message()) : f).toList();
    }

    private boolean okNameAndBirth(Row r, ZoneId zone) {
        return r.name() != null && r.name().strip().length() >= 2 && r.name().strip().length() <= 80 && r.birthDate() != null
                && r.birthDate().isBefore(LocalDate.ofInstant(clock.instant(), zone));
    }

    /** Regras de formato da linha (R3 a R5), sem tocar no banco; todos os erros de uma vez. */
    List<ApiError.Field> formatErrors(Row r, ZoneId zone) {
        List<ApiError.Field> errors = new ArrayList<>();
        String name = r.name() == null ? "" : r.name().strip();
        if (name.length() < 2 || name.length() > 80) errors.add(new ApiError.Field("name", "de 2 a 80 caracteres"));
        LocalDate today = LocalDate.ofInstant(clock.instant(), zone);
        if (r.birthDate() == null) errors.add(new ApiError.Field("birthDate", "obrigatório"));
        else if (!r.birthDate().isBefore(today)) errors.add(new ApiError.Field("birthDate", "informe uma data no passado"));
        valid(errors, "phone", () -> ContactData.phone("phone", r.phone()));
        valid(errors, "email", () -> ContactData.email("email", PersonalData.blank(r.email())));
        String guardianName = PersonalData.blank(r.guardianName());
        valid(errors, "guardianPhone", () -> ContactData.phone("guardianPhone", r.guardianPhone()));
        if (guardianName != null && guardianName.length() > 80) errors.add(new ApiError.Field("guardianName", "de 2 a 80 caracteres"));
        if (r.birthDate() != null && r.birthDate().isBefore(today)) {
            if (InviteRules.adult(r.birthDate(), today)) {
                if (guardianName != null) errors.add(new ApiError.Field("guardianName", "só vale para aluno menor de 18 anos"));
                if (PersonalData.blank(r.guardianPhone()) != null) errors.add(new ApiError.Field("guardianPhone", "só vale para aluno menor de 18 anos"));
            } else {
                if (guardianName == null || guardianName.length() < 2) errors.add(new ApiError.Field("guardianName", "obrigatório para menor de 18 anos"));
                if (PersonalData.blank(r.guardianPhone()) == null) errors.add(new ApiError.Field("guardianPhone", "obrigatório para menor de 18 anos"));
            }
        }
        int given = (r.modalityId() == null ? 0 : 1) + (r.classId() == null ? 0 : 1) + (r.planId() == null ? 0 : 1);
        if (given != 0 && given != 3) { // D4: modalidade, turma e plano são tudo ou nada
            if (r.modalityId() == null) errors.add(new ApiError.Field("modalityId", "informe modalidade, turma e plano, ou nenhum"));
            if (r.classId() == null) errors.add(new ApiError.Field("classId", "informe modalidade, turma e plano, ou nenhum"));
            if (r.planId() == null) errors.add(new ApiError.Field("planId", "informe modalidade, turma e plano, ou nenhum"));
        }
        boolean marked = Boolean.TRUE.equals(r.alreadyTraining());
        if (given == 0 && (marked || r.nextDueOn() != null)) {
            errors.add(new ApiError.Field("alreadyTraining", "\"Já treina aqui\" só vale com modalidade, turma e plano"));
        } else if (marked) { // RN-MAT-26: os planos de vários meses passam os meses deles (#1271)
            NextDueRule.problem(r.nextDueOn(), today, 1).ifPresent(problem -> errors.add(new ApiError.Field("nextDueOn", problem)));
        } else if (r.nextDueOn() != null) {
            errors.add(new ApiError.Field("nextDueOn", "só vale com a marca \"Já treina aqui\""));
        }
        return errors;
    }

    private static void valid(List<ApiError.Field> errors, String field, Supplier<Object> check) {
        try {
            check.get();
        } catch (ApiValidationException e) {
            errors.add(new ApiError.Field(field, e.fields.get(0).message()));
        }
    }

    /** Grava uma linha dentro da transação aberta por quem chama: aluno, responsável provisório, matrícula ou convite pendente. Linha já conferida. */
    private Item apply(AccountPrincipal who, UUID unitId, ZoneId zone, Row r, AgeConfirmation age, String ip, Consumer<ChargeForecast> charges) {
        String name = r.name().strip();
        LocalDate today = LocalDate.ofInstant(clock.instant(), zone);
        boolean adult = InviteRules.adult(r.birthDate(), today);
        String email = PersonalData.blank(r.email());
        // confirm = true: a duplicidade já foi decidida na conferência (marca "É outra pessoa").
        var clean = new StudentRegistration.Clean(unitId, name, r.birthDate(), adult, null, null, null, null, null, null, null, null, email,
                ContactData.phone("phone", r.phone()), null, null, null, null, null, true, List.of());
        Students.Detail student = registration.insert(who, clean, ip, new ArrayList<>());
        UUID id = student.id();
        if (!adult) { // D3: responsável provisório, sem conta nem convite
            jdbc.sql("update student set pending_guardian_name = :n, pending_guardian_phone = :p where organization_id = :org and id = :id")
                    .param("n", PersonalData.blank(r.guardianName())).param("p", ContactData.phone("guardianPhone", r.guardianPhone())).param("org", who.organizationId())
                    .param("id", id).update();
        }
        if (r.modalityId() != null) { // mesmo caminho da "Nova matrícula": primeira cobrança e taxa da unidade; o convite fica pendente, sem e-mail (D7)
            List<AgeConfirmation> confirmed = age == null ? List.of() : List.of(age);
            var modality = new EnrollmentConclusion.ModalityRequest(unitId, r.modalityId(), r.classId(), List.of(), r.planId(), null, null, confirmed);
            var request = new EnrollmentConclusion.Request(List.of(modality), List.of(), null, r.alreadyTraining(), r.nextDueOn(), null);
            var inputs = List.of(new Enrollments.ModalityInput(unitId, r.modalityId(), r.classId(), List.of(), r.planId(), confirmed));
            conclusion.concludeInside(who, id, request, inputs, ip, new String[2], new Students.Detail[1], false, charges);
        } else {
            access.invite(who, student, ip);
        }
        return new Item(id, name);
    }
}
