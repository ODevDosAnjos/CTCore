package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.benefit.BenefitWrite;
import br.com.ctcore.benefit.Benefits;
import br.com.ctcore.billing.ChargeForecast;
import br.com.ctcore.billing.ChargePricing;
import br.com.ctcore.billing.DueDates;
import br.com.ctcore.billing.EnrollmentSchedule;
import br.com.ctcore.billing.FirstCharges;
import br.com.ctcore.billing.MonthlyCharges;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.billing.NextDueRule;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.reason.Reasons.Context;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.trainingclass.TrainingClasses;
import java.time.Period;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-MAT-01: a "Nova matrícula" no servidor. A prévia calcula o resumo sem gravar nada; a conclusão grava matrícula, benefício, graduação de origem
 * e o início da matrícula por unidade numa transação só (as outras classes entram nela, sem abrir transação isolada) e convida o aluno adulto
 * depois do commit. A primeira cobrança sai na mesma transação ({@link FirstCharges}); não registra aceite de termo (#85, D4).
 */
@Service
public class EnrollmentConclusion {
    private static final Logger LOG = LoggerFactory.getLogger(EnrollmentConclusion.class);
    /** RN-MAT-05: a primeira cobrança vence na data da matrícula, com 5 dias de tolerância. */
    static final int TOLERANCE_DAYS = 5;

    public record BenefitInput(String type, BigDecimal value, String reason, String reasonText, LocalDate validUntil) {}

    public record OriginInput(UUID levelId, Integer degree, LocalDate achievedOn, String proofKey) {}

    public record ModalityRequest(UUID unitId, UUID modalityId, UUID primaryClassId, List<UUID> otherClassIds, UUID planId,
            BenefitInput benefit, OriginInput origin, List<AgeConfirmation> ageConfirmations) {}

    public record UnitRequest(UUID unitId, Boolean feeExempt, String feeExemptReason, String feeExemptReasonText) {}

    /**
     * {@code alreadyTraining} e {@code nextDueOn}: a marca "Já treina aqui" e o próximo vencimento (RN-MAT-26); {@code confirmedCharges}: a quantidade e o total
     * que a tela mostrou, sem os quais a conclusão não grava.
     */
    public record Request(List<ModalityRequest> modalities, List<UnitRequest> units, UUID portalRequestId, Boolean alreadyTraining, LocalDate nextDueOn,
            ChargeForecast.Confirmation confirmedCharges) {
        public Request(List<ModalityRequest> modalities, List<UnitRequest> units) {
            this(modalities, units, null, null, null, null);
        }

        boolean marked() {
            return Boolean.TRUE.equals(alreadyTraining);
        }

        /** O vencimento informado de quem já treina; nulo sem a marca. */
        LocalDate paidUntil() {
            return marked() ? nextDueOn : null;
        }
    }

    /**
     * {@code firstCents}: o que se cobra agora por esta modalidade (0 quando o período já está pago ou o benefício zera o valor); {@code proratedDays}: os dias
     * avulsos dessa cobrança, até o vencimento do aluno (RN-MAT-22), 0 no mês inteiro; {@code nextDueOn}: o vencimento da mensalidade seguinte.
     */
    public record ModalitySummary(UUID unitId, UUID modalityId, UUID planId, String planName, long planCents, long discountCents, long monthlyCents, long firstCents,
            int proratedDays, LocalDate nextDueOn) {}

    /**
     * {@code dueDay}: o dia de vencimento do aluno (RN-COB-01); {@code firstDueOn}: hoje; {@code secondDueOn}: o próximo vencimento depois da matrícula e
     * {@code secondChargeCents}: o que vence nele, 0 quando não há o que cobrar (RN-COB-04).
     */
    public record UnitSummary(UUID unitId, String unitName, int dueDay, LocalDate firstDueOn, int toleranceDays, long feeCents, boolean feeExempt,
            String feeExemptReason, String feeExemptReasonText, long firstChargeCents, LocalDate secondDueOn, long secondChargeCents) {}

    /** RN-MAT-19: cobranças em aberto do aluno nas unidades do pedido, para o Administrador decidir (a decisão por cobrança é da #73). */
    public record OpenDebt(int count, long totalCents) {}

    /**
     * {@code ageWarnings}: RN-MAT-23, as turmas do pedido fora da faixa etária, confirmadas ou não; {@code forecast}: RN-MAT-26, as cobranças que vão nascer,
     * agora e, para quem já treina, na data da primeira mensalidade.
     */
    public record Preview(List<ModalitySummary> modalities, List<UnitSummary> units, OpenDebt openDebt, List<AgeConfirmation> ageWarnings,
            ChargeForecast forecast) {}

    /** {@code inviteStatus}: SENT, FAILED, MINOR (sem convite próprio), EXISTING_ACCOUNT (conta ativa), NO_EMAIL ou EMAIL_IN_USE (de outra pessoa da academia, RN-ACE-28). */
    public record Concluded(UUID studentId, Enrollments.Enrollment enrollment, Preview summary, boolean termPending, String inviteStatus,
            List<FirstCharges.Charge> charges) {}

    /** #900: prévia e conclusão de quem ainda não é aluno (nada existe antes de concluir, RN-MAT-24). */
    public record NewPreview(LocalDate birthDate, List<ModalityRequest> modalities, List<UnitRequest> units, Boolean alreadyTraining, LocalDate nextDueOn) {}

    public record NewRequest(StudentRegistration.Input student, List<ModalityRequest> modalities, List<UnitRequest> units, Boolean alreadyTraining,
            LocalDate nextDueOn, ChargeForecast.Confirmation confirmedCharges) {}

    /** {@code dueDay}: o dia de vencimento gravado na matrícula; nulo quando ela não existe. */
    private record Facts(UUID studentId, Integer dueDay, int activeCount, Set<UUID> feeHandled) {
        boolean returning() {
            return dueDay != null && activeCount == 0;
        }
    }

    private record UnitRow(UUID id, String name, boolean active, ZoneId zone, boolean feeEnabled, long feeCents) {}

    /** O resumo e, na ordem das modalidades pedidas, o que cada uma cobra agora e quando vence a próxima. */
    private record Computed(Preview preview, List<EnrollmentSchedule.Result> schedules) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final Enrollments enrollments;
    private final BenefitWrite benefits;
    private final Permissions permissions;
    private final AuditService audit;
    private final InviteService invites;
    private final OriginProof proofs;
    private final Clock clock;
    private final TrainingClasses classes;
    private final FirstCharges firstCharges;
    private final MonthlyCharges monthlyCharges;
    private final WelcomeEmail welcome;
    private final EnrollmentDrafts drafts;
    private final PortalRequests requests;
    private final StudentRegistration registration;
    private final StudentGuardians guardians;
    private final StudentAccess access;

    public EnrollmentConclusion(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, Enrollments enrollments,
            BenefitWrite benefits, Permissions permissions, AuditService audit, InviteService invites, OriginProof proofs, Clock clock,
            TrainingClasses classes, FirstCharges firstCharges, MonthlyCharges monthlyCharges, WelcomeEmail welcome, EnrollmentDrafts drafts, PortalRequests requests,
            StudentRegistration registration, StudentGuardians guardians, StudentAccess access) {
        this.monthlyCharges = monthlyCharges;
        this.access = access;
        this.registration = registration;
        this.guardians = guardians;
        this.requests = requests;
        this.drafts = drafts;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.enrollments = enrollments;
        this.benefits = benefits;
        this.permissions = permissions;
        this.audit = audit;
        this.invites = invites;
        this.proofs = proofs;
        this.clock = clock;
        this.classes = classes;
        this.firstCharges = firstCharges;
        this.welcome = welcome;
    }

    private static ApiStatusException rule(String field, String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field(field, message)));
    }

    /** RN-MAT-03 (RNF-47): motivo da isenção; falha vira 422 no campo, como as demais regras da conclusão. */
    private static Clean feeReason(UnitRequest ask) {
        try {
            return Reasons.validate(Context.FEE_EXEMPT, ask.feeExemptReason(), ask.feeExemptReasonText(), "feeExemptReason", "feeExemptReasonText");
        } catch (ApiValidationException e) {
            throw rule(e.fields.get(0).field(), e.fields.get(0).message());
        }
    }

    private static ApiStatusException missing() {
        return new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    /** RN-MAT-05: a taxa vale se a unidade a ligou e o aluno ainda não tem taxa cobrada nem isenção nela, ou se é retorno de ex-aluno (RN-MAT-19, R21). */
    static long fee(boolean enabled, long cents, boolean handled, boolean returning) {
        return enabled && (returning || !handled) ? cents : 0;
    }

    private static List<Enrollments.ModalityInput> inputs(Request req) {
        if (req == null || req.modalities() == null) return null;
        List<Enrollments.ModalityInput> list = new ArrayList<>();
        for (ModalityRequest m : req.modalities()) {
            list.add(m == null ? null
                    : new Enrollments.ModalityInput(m.unitId(), m.modalityId(), m.primaryClassId(), m.otherClassIds(), m.planId(), m.ageConfirmations()));
        }
        return list;
    }

    private void requireManage(AccountPrincipal who, UUID unitId) {
        if (permissions.grant(who, Permission.STUDENT_MANAGE, unitId) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    /** R1: o resumo da matrícula, sem gravar nada. */
    public Preview preview(AccountPrincipal who, UUID studentId, Request req) {
        students.requireAccess(who);
        List<Enrollments.ModalityInput> inputs = inputs(req);
        Enrollments.checkInputs(inputs);
        return transactions.execute(() -> {
            enrollments.requireUnits(who, inputs);
            LocalDate birth = students.inOrganization(who.organizationId(), studentId).birthDate();
            return compute(who, req, facts(who.organizationId(), studentId), birth).preview();
        });
    }

    /** #900: o mesmo resumo para quem ainda não é aluno: sem taxa já tratada nem débito. */
    public Preview previewNew(AccountPrincipal who, NewPreview in) {
        students.requireAccess(who);
        if (in == null || in.birthDate() == null) throw new ApiValidationException("birthDate", "obrigatório");
        Request req = new Request(in.modalities(), in.units(), null, in.alreadyTraining(), in.nextDueOn(), null);
        List<Enrollments.ModalityInput> inputs = inputs(req);
        Enrollments.checkInputs(inputs);
        return transactions.execute(() -> compute(who, req, new Facts(null, null, 0, Set.of()), in.birthDate()).preview());
    }

    /** RF-MAT-02, R1 e R2: faixa etária da turma, sem gravar nada. Fora da faixa, a gravação pede a confirmação da gestão (RN-MAT-23). */
    public ClassWarnings warnings(AccountPrincipal who, UUID studentId, UUID classId) {
        students.requireAccess(who);
        if (classId == null) throw new ApiValidationException("classId", "obrigatório");
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            var c = jdbc.sql("select c.unit_id, u.timezone, a.id, a.name, a.min_age, a.max_age from training_class c "
                    + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
                    + "left join age_range a on a.organization_id = c.organization_id and a.id = c.age_range_id where c.organization_id = :org and c.id = :id")
                    .param("org", org).param("id", classId).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), ZoneId.of(rs.getString(2)),
                            rs.getObject(3) == null ? null : new TrainingClasses.AgeRangeRef(rs.getObject(3, UUID.class), rs.getString(4),
                                    rs.getInt(5), (Integer) rs.getObject(6))})
                    .optional().orElseThrow(EnrollmentConclusion::missing);
            requireManage(who, (UUID) c[0]); // antes do aluno (RN-ALU-06)
            LocalDate birth = students.inOrganization(org, studentId).birthDate();
            int age = Period.between(birth, LocalDate.ofInstant(clock.instant(), (ZoneId) c[1])).getYears();
            var range = (TrainingClasses.AgeRangeRef) c[2];
            return new ClassWarnings(age, range, ClassWarnings.outOfRange(age, range));
        });
    }

    /**
     * #900, RN-MAT-24: cria aluno, responsáveis, matrícula, benefício, graduação de origem e primeira cobrança numa transação só. A unidade de
     * cadastro é a da primeira modalidade (D3); "Como conheceu" não é perguntado aqui.
     */
    public Concluded concludeNew(AccountPrincipal who, NewRequest in, String ip) {
        students.requireAccess(who);
        if (in == null || in.student() == null) throw new ApiValidationException("name", "obrigatório");
        Request req = new Request(in.modalities(), in.units(), null, in.alreadyTraining(), in.nextDueOn(), in.confirmedCharges());
        List<Enrollments.ModalityInput> inputs = inputs(req);
        Enrollments.checkInputs(inputs);
        StudentRegistration.Input s = in.student();
        StudentRegistration.Clean clean = registration.clean(who, new StudentRegistration.Input(inputs.get(0).unitId(), s.name(), s.birthDate(),
                s.postalCode(), s.street(), s.number(), s.complement(), s.district(), s.city(), s.state(), s.cpf(), s.email(), s.phone(), s.gender(), null,
                s.emergencyName(), s.emergencyRelationship(), s.emergencyPhone(), s.confirmDuplicate(), s.guardians()));
        String[] mail = new String[2];
        Students.Detail[] seen = new Students.Detail[1];
        List<StudentGuardians.Mail> guardianMails = new ArrayList<>();
        Concluded done;
        try {
            done = transactions.execute(() -> {
                for (Enrollments.ModalityInput m : inputs) requireUnit(who.organizationId(), m.unitId()); // antes de gravar o aluno: 404, não 400
                Students.Detail student = registration.insert(who, clean, ip, guardianMails);
                return concludeInside(who, student.id(), req, inputs, ip, mail, seen, true, f -> f.requireConfirmed(req.confirmedCharges()));
            });
        } catch (DuplicateKeyException e) { // dois pedidos com o mesmo CPF passaram pela conferência: o índice único decidiu (RN-ALU-04)
            if (clean.cpf() == null) throw e;
            throw StudentRegistration.exists(ErrorCode.STUDENT_CPF_EXISTS,
                    transactions.execute(() -> students.byCpf(who.organizationId(), clean.cpf())).orElseThrow(() -> e));
        }
        guardians.send(who.organizationId(), guardianMails);
        return afterCommit(who, done.studentId(), done, mail, seen[0], req.marked());
    }

    /** R4: grava tudo ou nada; a segunda chamada com a mesma modalidade é 409 e não muda nada. */
    public Concluded conclude(AccountPrincipal who, UUID studentId, Request req, String ip) {
        students.requireAccess(who);
        List<Enrollments.ModalityInput> inputs = inputs(req);
        Enrollments.checkInputs(inputs);
        String[] mail = new String[2]; // e-mail e código do convite, para enviar depois do commit
        Students.Detail[] seen = new Students.Detail[1];
        PortalRequests.Saved[] approved = new PortalRequests.Saved[1];
        Concluded done = transactions.execute(() -> {
            Concluded concluded = concludeInside(who, studentId, req, inputs, ip, mail, seen, false, f -> f.requireConfirmed(req.confirmedCharges()));
            if (req.portalRequestId() != null) { // RN-MAT-16: o pedido de nova modalidade só fica Aprovado com a matrícula gravada
                approved[0] = requests.approveApplied(who, req.portalRequestId(), studentId, "NEW_MODALITY", null,
                        inputs.stream().map(m -> new UUID[] {m.unitId(), m.modalityId()}).toList(), ip);
            }
            return concluded;
        });
        if (approved[0] != null) requests.mail(who.organizationId(), approved[0]);
        return afterCommit(who, studentId, done, mail, seen[0], req.marked());
    }

    /** Os e-mails saem depois do commit: boas-vindas e, para o adulto, o convite. Quem já treina não recebe boas-vindas, só o convite (RN-MAT-26). */
    private Concluded afterCommit(AccountPrincipal who, UUID studentId, Concluded done, String[] mail, Students.Detail student, boolean alreadyTraining) {
        String unitName = done.summary().units().get(0).unitName(); // D6: a primeira unidade da matrícula
        if (mail[1] == null) {
            if (student.minor() && !alreadyTraining) welcome.send(who.organizationId(), studentId, student.name(), unitName, true, null); // o convite dos responsáveis saiu no cadastro
            return done;
        }
        try {
            invites.sendInvite(who.organizationId(), mail[0], mail[1]);
            if (!alreadyTraining) welcome.send(who.organizationId(), studentId, student.name(), unitName, false, mail[0]);
            return new Concluded(studentId, done.enrollment(), done.summary(), done.termPending(), "SENT", done.charges());
        } catch (RuntimeException e) { // R8: a matrícula já está gravada; a falha fica no log (sem e-mail nem código)
            LOG.warn("Student invite e-mail was not sent after enrollment: {}", e.getClass().getSimpleName());
            return new Concluded(studentId, done.enrollment(), done.summary(), done.termPending(), "FAILED", done.charges());
        }
    }

    /**
     * O corpo da conclusão, dentro de uma transação da organização aberta por quem chama (a matrícula e o cadastro rápido usam o mesmo caminho). {@code confirm}
     * recebe o que vai nascer antes de qualquer cobrança: a matrícula confere ali o número confirmado, e a grade soma o lote para conferir no fim.
     */
    Concluded concludeInside(AccountPrincipal who, UUID studentId, Request req, List<Enrollments.ModalityInput> inputs, String ip, String[] mail, Students.Detail[] seen,
            boolean newStudent, Consumer<ChargeForecast> confirm) {
        UUID org = who.organizationId();
        enrollments.requireUnits(who, inputs);
        jdbc.sql("select id from student where organization_id = :org and id = :id for update").param("org", org).param("id", studentId)
                .query(UUID.class).optional().orElseThrow(EnrollmentConclusion::missing);
        Students.Detail student = students.inOrganization(org, studentId);
        students.requireNotAnonymized(org, studentId);
        Facts facts = facts(org, studentId);
        Enrollments.Added added = enrollments.addLocked(who, studentId, inputs, req.paidUntil(), ip);
        Computed computed = compute(who, req, facts, student.birthDate());
        Preview summary = computed.preview();
        confirm.accept(summary.forecast()); // RN-MAT-26: a recusa desfaz a transação inteira
        Map<UUID, UnitRow> unitRows = new HashMap<>();
        for (int i = 0; i < req.modalities().size(); i++) {
            ModalityRequest m = req.modalities().get(i);
            UnitRow unit = unitRows.computeIfAbsent(m.unitId(), id -> unit(org, id));
            if (m.benefit() != null) {
                BenefitInput b = m.benefit();
                benefits.grant(who, new BenefitWrite.Input(studentId, added.rowIds().get(i), b.type(), b.value(), b.reason(), b.reasonText(), b.validUntil()), ip);
            }
            if (m.origin() != null) registerOrigin(who, studentId, m, unit, ip, newStudent);
        }
        OffsetDateTime now = OffsetDateTime.now(clock);
        Map<UUID, FirstCharges.UnitTerms> terms = new LinkedHashMap<>();
        for (UnitSummary u : summary.units()) {
            UUID startId = startUnit(who, studentId, added.enrollmentId(), u, now, ip);
            terms.put(u.unitId(), new FirstCharges.UnitTerms(u.unitId(), startId, u.firstDueOn(), u.toleranceDays(), u.feeCents()));
        }
        List<FirstCharges.Charge> charges = firstCharges.create(who, studentId, added.rowIds(), computed.schedules(), terms, ip);
        drafts.deleteFor(org, student.cpf()); // RN-MAT-24: a matrícula concluída não tem mais rascunho
        StudentAccess.Invite invite = access.invite(who, student, ip); // RN-MAT-08, RN-ACE-28
        if (invite.code() != null) {
            mail[0] = student.email();
            mail[1] = invite.code();
        }
        seen[0] = student;
        boolean termPending = students.row(org, studentId).map(r -> r.seals().contains(StudentSeal.TERM_PENDING)).orElse(true); // mesmo cálculo do selo (RN-MAT-11)
        return new Concluded(studentId, enrollments.get(who, studentId), summary, termPending, invite.status(), charges);
    }

    private void requireUnit(UUID org, UUID unitId) {
        jdbc.sql("select id from unit where organization_id = :org and id = :id").param("org", org).param("id", unitId).query(UUID.class)
                .optional().orElseThrow(EnrollmentConclusion::missing);
    }

    private Facts facts(UUID org, UUID studentId) {
        Integer dueDay = jdbc.sql("select due_day from enrollment where organization_id = :org and student_id = :s").param("org", org).param("s", studentId)
                .query(Integer.class).optional().orElse(null);
        int active = jdbc.sql("select count(*) from enrollment_modality where organization_id = :org and student_id = :s and status <> 'ENDED'").param("org", org)
                .param("s", studentId).query(Integer.class).single();
        // R21: taxa já tratada = cobrança de taxa do aluno na unidade (qualquer situação), isenção registrada no início da matrícula dela ou a marca "Já treina
        // aqui" na matrícula (RN-MAT-26: quem já era aluno não paga taxa depois).
        Set<UUID> handled = new HashSet<>(jdbc.sql("select unit_id from charge where organization_id = :org and student_id = :s and type = 'ENROLLMENT_FEE' "
                + "union select es.unit_id from enrollment_start es join enrollment e on e.organization_id = es.organization_id and e.id = es.enrollment_id "
                + "where es.organization_id = :org and e.student_id = :s and es.fee_exempt_reason is not null "
                + "union select u.id from unit u join enrollment e on e.organization_id = u.organization_id "
                + "where u.organization_id = :org and e.student_id = :s and e.already_training").param("org", org).param("s", studentId)
                .query(UUID.class).list());
        return new Facts(studentId, dueDay, active, handled);
    }

    private UnitRow unit(UUID org, UUID id) {
        return jdbc.sql("select u.name, u.active, u.timezone, s.enrollment_fee_enabled, s.enrollment_fee_cents from unit u "
                + "join unit_settings s on s.unit_id = u.id where u.organization_id = :org and u.id = :id").param("org", org).param("id", id)
                .query((rs, n) -> new UnitRow(id, rs.getString(1), rs.getBoolean(2), ZoneId.of(rs.getString(3)),
                        rs.getBoolean(4), rs.getLong(5)))
                .optional().orElseThrow(EnrollmentConclusion::missing);
    }

    /** R1, R2, R3: valores e datas por modalidade e, por unidade, vencimento, taxa e próxima cobrança. Só lê. */
    private Computed compute(AccountPrincipal who, Request req, Facts facts, LocalDate birth) {
        UUID org = who.organizationId();
        Map<UUID, UnitRow> units = new LinkedHashMap<>();
        for (ModalityRequest m : req.modalities()) {
            if (!units.containsKey(m.unitId())) {
                UnitRow row = unit(org, m.unitId());
                requireManage(who, m.unitId());
                if (!row.active()) throw rule("unitId", "academia desativada");
                if (req.marked()) { // RN-MAT-26: "hoje" é o da academia; os planos de vários meses passam os meses deles (#1271)
                    NextDueRule.problem(req.nextDueOn(), LocalDate.ofInstant(clock.instant(), row.zone()), 1).ifPresent(problem -> {
                        throw rule("nextDueOn", problem);
                    });
                }
                units.put(m.unitId(), row);
            }
        }
        if (!req.marked() && req.nextDueOn() != null) throw rule("nextDueOn", "só vale com a marca \"Já treina aqui\"");
        LocalDate paidUntil = req.paidUntil();
        List<ChargeForecast.Item> forecast = new ArrayList<>();
        Map<UUID, UnitRequest> asked = new HashMap<>();
        if (req.units() != null) {
            for (UnitRequest u : req.units()) {
                if (u == null || u.unitId() == null) throw new ApiValidationException("units", "obrigatório");
                if (!units.containsKey(u.unitId()) || asked.put(u.unitId(), u) != null) throw rule("units", "academia fora do pedido ou repetida");
            }
        }
        List<ModalitySummary> modalities = new ArrayList<>();
        List<EnrollmentSchedule.Result> schedules = new ArrayList<>();
        List<ChargePricing.BenefitTerms> benefitTerms = new ArrayList<>();
        Map<UUID, Long> firstByUnit = new HashMap<>();
        Map<UUID, Integer> dayByUnit = new HashMap<>();
        for (ModalityRequest m : req.modalities()) {
            var plan = jdbc.sql("select name, value_cents, unit_id, modality_id, status from plan where organization_id = :org and id = :id").param("org", org)
                    .param("id", m.planId()).query((rs, n) -> new Object[] {rs.getString(1), rs.getLong(2), rs.getObject(3, UUID.class),
                            rs.getObject(4, UUID.class), rs.getString(5)}).optional().orElseThrow(EnrollmentConclusion::missing);
            if (!m.unitId().equals(plan[2]) || !m.modalityId().equals(plan[3]) || !"ACTIVE".equals(plan[4])) {
                throw rule("planId", "plano inativo ou de outra modalidade");
            }
            long planCents = (Long) plan[1], monthly = planCents;
            ChargePricing.BenefitTerms benefit = null;
            if (m.benefit() != null) {
                String type = BenefitWrite.type(m.benefit().type());
                long benefitValue = BenefitWrite.value(type, m.benefit().value());
                BenefitWrite.withinPlan(type, benefitValue, planCents);
                monthly = Benefits.monthlyValueCents(type, benefitValue, planCents);
                benefit = new ChargePricing.BenefitTerms(null, type, benefitValue, m.benefit().validUntil(), false);
            }
            LocalDate today = LocalDate.ofInstant(clock.instant(), units.get(m.unitId()).zone());
            // RN-COB-01: o dia do aluno é o da primeira matrícula (ou da volta); a modalidade a mais segue o dia que ele já tem. A matrícula não escolhe; só quem já
            // treina informa o próximo vencimento, que vira o dia dele (RN-MAT-26).
            boolean fresh = facts.activeCount() == 0;
            int day = fresh ? DueDates.dayOf(paidUntil != null ? paidUntil : today) : facts.dueDay();
            LocalDate covered = facts.studentId() == null ? null : monthlyCharges.coveredUntil(org, facts.studentId(), m.modalityId());
            EnrollmentSchedule.Result schedule = paidUntil != null ? EnrollmentSchedule.alreadyTraining(paidUntil, fresh ? null : day, covered)
                    : fresh ? EnrollmentSchedule.fresh(today, covered) : EnrollmentSchedule.added(today, day, covered);
            if (paidUntil != null) {
                forecast.add(ChargeForecast.later(m.unitId(), m.modalityId(), m.planId(), planCents, benefit, schedule, day, today));
            }
            long firstCents = 0;
            int proratedDays = 0;
            if (schedule.first() != null) {
                var month = ChargePricing.compose(m.planId(), planCents, benefit, today);
                firstCents = ChargePricing.charge(month, schedule.first().fullMonths(), schedule.first().days()).amountCents();
                proratedDays = schedule.first().days();
                forecast.add(new ChargeForecast.Item("MONTHLY", m.unitId(), m.modalityId(), today, null, proratedDays, firstCents));
            }
            modalities.add(new ModalitySummary(m.unitId(), m.modalityId(), m.planId(), (String) plan[0], planCents, planCents - monthly, monthly, firstCents,
                    proratedDays, schedule.nextDueOn()));
            schedules.add(schedule);
            benefitTerms.add(benefit);
            firstByUnit.merge(m.unitId(), firstCents, Long::sum);
            dayByUnit.put(m.unitId(), day);
        }
        List<UnitSummary> summaries = new ArrayList<>();
        for (UnitRow unit : units.values()) {
            LocalDate today = LocalDate.ofInstant(clock.instant(), unit.zone());
            long standard = paidUntil != null ? 0 : fee(unit.feeEnabled(), unit.feeCents(), facts.feeHandled().contains(unit.id()), facts.returning());
            UnitRequest ask = asked.get(unit.id());
            long charged = standard;
            Clean reason = null;
            if (ask != null && Boolean.TRUE.equals(ask.feeExempt())) {
                if (paidUntil != null) throw rule("feeExemptReason", "quem já treina aqui não paga taxa de matrícula");
                Clean why = feeReason(ask);
                if (!unit.feeEnabled()) throw rule("feeExemptReason", "a academia não cobra taxa de matrícula");
                if (standard > 0) {
                    charged = 0;
                    reason = why;
                }
            }
            LocalDate second = null;
            for (int i = 0; i < modalities.size(); i++) {
                LocalDate next = modalities.get(i).nextDueOn();
                if (modalities.get(i).unitId().equals(unit.id()) && (second == null || next.isBefore(second))) second = next;
            }
            long secondCents = 0;
            for (int i = 0; i < modalities.size(); i++) {
                ModalitySummary m = modalities.get(i);
                if (!m.unitId().equals(unit.id()) || !m.nextDueOn().equals(second)) continue;
                var slice = EnrollmentSchedule.regular(schedules.get(i).nextPeriodStart(), second, dayByUnit.get(unit.id()));
                // De quem já treina a mensalidade ainda não nasceu hoje: vale o benefício do dia em que a tarefa a cria, como na previsão.
                var born = MonthlyGeneration.bornOn(paidUntil != null ? today.plusDays(1) : today, second);
                var month = ChargePricing.compose(m.planId(), m.planCents(), benefitTerms.get(i), born);
                secondCents += ChargePricing.charge(month, slice.fullMonths(), slice.days()).amountCents();
            }
            if (charged > 0) forecast.add(new ChargeForecast.Item("ENROLLMENT_FEE", unit.id(), null, today, null, 0, charged));
            summaries.add(new UnitSummary(unit.id(), unit.name(), dayByUnit.get(unit.id()), today, TOLERANCE_DAYS, charged, reason != null,
                    reason == null ? null : reason.code(), reason == null ? null : reason.text(), firstByUnit.get(unit.id()) + charged, second, secondCents));
        }
        var debt = facts.studentId() == null ? new OpenDebt(0, 0) : jdbc.sql("select count(*), coalesce(sum(amount_cents), 0) from charge where organization_id = :org and student_id = :s and status = 'OPEN' "
                + "and unit_id in (:units)").param("org", org).param("s", facts.studentId()).param("units", units.keySet())
                .query((rs, n) -> new OpenDebt(rs.getInt(1), rs.getLong(2))).single();
        return new Computed(new Preview(modalities, summaries, debt, enrollments.ageWarnings(org, birth, inputs(req)), ChargeForecast.of(forecast)), schedules);
    }

    /** R6: valida e grava a graduação de origem da modalidade recém-criada. */
    private void registerOrigin(AccountPrincipal who, UUID studentId, ModalityRequest m, UnitRow unit, String ip, boolean newStudent) {
        UUID org = who.organizationId();
        OriginInput o = m.origin();
        var options = jdbc.sql("select graduation_enabled, require_origin_proof from organization_modality where organization_id = :org and modality_id = :m")
                .param("org", org).param("m", m.modalityId()).query((rs, n) -> new boolean[] {rs.getBoolean(1), rs.getBoolean(2)}).optional()
                .orElseThrow(EnrollmentConclusion::missing);
        if (!options[0]) throw rule("origin", "a modalidade não tem graduação ligada");
        if (o.levelId() == null) throw new ApiValidationException("origin.levelId", "obrigatório");
        var level = jdbc.sql("select modality_id, max_degree from graduation_level where organization_id = :org and id = :id").param("org", org)
                .param("id", o.levelId()).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getInt(2)}).optional()
                .orElseThrow(EnrollmentConclusion::missing);
        if (!m.modalityId().equals(level[0])) throw rule("origin.levelId", "nível de outra modalidade");
        if (o.degree() == null) throw new ApiValidationException("origin.degree", "obrigatório");
        if (o.degree() < 0 || o.degree() > (Integer) level[1]) throw rule("origin.degree", "de 0 a " + level[1]);
        if (o.achievedOn() != null && o.achievedOn().isAfter(LocalDate.ofInstant(clock.instant(), unit.zone()))) {
            throw rule("origin.achievedOn", "não pode ser no futuro");
        }
        String key = o.proofKey() == null || o.proofKey().isBlank() ? null : o.proofKey();
        if (key == null && options[1]) throw rule("origin.proofKey", "a modalidade exige o comprovante da graduação de origem");
        if (key != null && !proofs.valid(studentId, key, newStudent)) throw rule("origin.proofKey", "comprovante inválido");
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, proof_file, has_proof, "
                + "registered_by_account_id) values (:id, :org, :s, :m, :level, :degree, :on, true, :proof, :has, :by)").param("id", id).param("org", org)
                .param("s", studentId).param("m", m.modalityId()).param("level", o.levelId()).param("degree", o.degree()).param("on", o.achievedOn())
                .param("proof", key).param("has", key != null).param("by", who.accountId()).update();
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("modalityId", m.modalityId().toString());
        after.put("levelId", o.levelId().toString());
        after.put("degree", o.degree());
        after.put("achievedOn", o.achievedOn() == null ? null : o.achievedOn().toString());
        after.put("hasProof", key != null); // a chave do arquivo não vai para a auditoria
        audit.record(new AuditEntry(actor(who), "student.origin_graduation_registered", "student", studentId.toString(), m.unitId(), null, after, null, ip));
    }

    /** R5: guarda a taxa, a isenção e a segunda cobrança da unidade; devolve o id do início, a que a cobrança da taxa se liga. */
    private UUID startUnit(AccountPrincipal who, UUID studentId, UUID enrollmentId, UnitSummary u, OffsetDateTime now, String ip) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into enrollment_start (id, organization_id, enrollment_id, unit_id, concluded_at, fee_cents, fee_exempt_reason, fee_exempt_reason_code, second_due_on) "
                + "values (:id, :org, :e, :unit, :now, :fee, :reason, :code, :second)").param("id", id).param("org", who.organizationId())
                .param("e", enrollmentId).param("unit", u.unitId()).param("now", now).param("fee", u.feeCents()).param("reason", u.feeExemptReasonText()).param("code", u.feeExemptReason())
                .param("second", u.secondDueOn()).update();
        if (u.feeExempt()) {
            audit.record(AuditEntry.coded(actor(who), "enrollment.fee_exempted", "student", studentId.toString(), u.unitId(), null,
                    Map.of("unitId", u.unitId().toString(), "reasonCode", u.feeExemptReason()), new Clean(u.feeExemptReason(), u.feeExemptReasonText()), ip));
        }
        return id;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }
}
