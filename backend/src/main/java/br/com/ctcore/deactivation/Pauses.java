package br.com.ctcore.deactivation;

import br.com.ctcore.api.Dates;
import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.ChargePricing;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.billing.EnrollmentSchedule;
import br.com.ctcore.billing.PauseCharges;
import br.com.ctcore.billing.ReturnCharges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.student.Students;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-INA-13 (#1277): a gestão pausa modalidades ativas, de um aluno ou de vários marcados, e muda a data da volta. Quem vence na pausa a gestão mantém ou
 * cancela. Cada pedido é uma transação, tudo ou nada, com os alunos travados como no bloqueio. A volta é a da reativação ({@link Reactivation}).
 */
@Service
public class Pauses {
    /** RN-INA-13: a data de volta vai de amanhã até tantos meses a partir do dia do lançamento ou da mudança (D6). */
    static final int MAX_MONTHS = 6;

    /** O que fazer com uma mensalidade que vence na pausa: {@code KEEP} ou {@code CANCEL}. */
    public record Decision(UUID chargeId, String action) {}

    public record PreviewInput(List<UUID> studentIds, List<UUID> modalityRowIds, String returnsOn, String mode, Long amountCents) {}

    /** {@code modalityRowIds}: só com um aluno; sem ele, todas as ativas. {@code charges}: uma decisão para cada mensalidade da prévia. */
    public record Input(List<UUID> studentIds, List<UUID> modalityRowIds, String reason, String reasonText, String returnsOn, String mode, Long amountCents,
            List<Decision> charges) {}

    public record ChangeInput(String returnsOn, List<Decision> charges) {}

    public record Modality(UUID modalityRowId, String modality, long monthlyCents) {}

    /** {@code blocker}: por que este aluno não é pausado (NOT_ACTIVE, CLOSURE_REQUEST ou AMOUNT_NOT_LOWER), ou nulo. */
    public record Student(UUID studentId, String name, String blocker, List<Modality> modalities, List<PauseCharges.Due> charges,
            List<ReturnCharges.ReturnLine> returns) {}

    /** {@code canCancel}: quem chama pode cancelar as mensalidades da lista (RN-ACE-32). */
    public record Preview(List<Student> students, boolean canCancel) {}

    public record ChangePreview(List<PauseCharges.Due> charges, boolean canCancel, ReturnCharges.ReturnLine back) {}

    private record Row(UUID id, UUID student, UUID unit, String status, String modality, ZoneId zone, UUID planId, long planCents,
            ChargePricing.BenefitTerms benefit, int dueDay, LocalDate nextPeriodStart, LocalDate nextDueOn, boolean closing) {}

    private record Open(UUID id, LocalDate startsOn, LocalDate returnsOn, boolean reduced) {}

    private record Terms(LocalDate returnsOn, boolean reduced, Long amountCents) {}

    private static final String ROWS = "select em.id, em.student_id, em.unit_id, em.status, m.name, u.timezone, p.id, p.value_cents, b.id, b.type, "
            + "coalesce(b.value, 0), b.valid_until, e.due_day, em.next_period_start, em.next_due_on, " + Charges.closing("em") + " from enrollment_modality em "
            + "join enrollment e on e.organization_id = em.organization_id and e.id = em.enrollment_id "
            + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id join modality m on m.id = em.modality_id "
            + "join plan p on p.id = em.plan_id left join benefit b on b.enrollment_modality_id = em.id and b.status = 'ACTIVE' "
            + "where em.organization_id = :org and em.student_id = :s order by m.name, em.id";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final Permissions permissions;
    private final AuditService audit;
    private final SituationNotice notice;
    private final PauseCharges charges;
    private final ReturnCharges returns;
    private final Clock clock;

    public Pauses(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, Permissions permissions, AuditService audit,
            SituationNotice notice, PauseCharges charges, ReturnCharges returns, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.permissions = permissions;
        this.audit = audit;
        this.notice = notice;
        this.charges = charges;
        this.returns = returns;
        this.clock = clock;
    }

    /** O que a pausa faria, sem gravar: quem não pode, o que vence na pausa e a conta prevista da volta, supondo tudo cancelado. */
    public Preview preview(AccountPrincipal who, PreviewInput in) {
        students.requireAccess(who);
        if (in == null) throw new ApiValidationException("studentIds", "obrigatório");
        List<UUID> ids = BatchIds.require("studentIds", in.studentIds());
        List<UUID> rowIds = rowIds(ids, in.modalityRowIds());
        LocalDate returnsOn = date(in.returnsOn());
        boolean reduced = reduced(in.mode());
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            List<Student> found = new ArrayList<>();
            Set<UUID> units = new HashSet<>();
            for (int i = 0; i < ids.size(); i++) {
                UUID student = ids.get(i);
                if (students.detail(who, student).anonymizedAt() != null) throw new ApiValidationException("studentIds[" + i + "]", "cadastro anonimizado");
                List<Row> rows = pausable(who, student, rowIds);
                rows.forEach(r -> requireRange(r, returnsOn));
                List<PauseCharges.Due> due = charges.dueDuring(org, rows.stream().map(Row::id).toList(), returnsOn, null);
                if (!due.isEmpty()) rows.forEach(r -> units.add(r.unit()));
                List<Modality> modalities = rows.stream().map(r -> new Modality(r.id(), r.modality(), monthly(r))).toList();
                found.add(new Student(student, name(org, student), blocker(rows, reduced, in.amountCents()), modalities, due,
                        forecast(org, rows, due, new Terms(returnsOn, reduced, in.amountCents()))));
            }
            return new Preview(found, canCancel(who, units));
        });
    }

    /** Pausa as ativas pedidas (um aluno) ou todas as ativas de cada marcado; marcado sem nenhuma conta como sem mudança, e repetir não duplica. */
    public ManualDeactivation.BatchResult pause(AccountPrincipal who, Input in, String ip) {
        students.requireAccess(who);
        if (in == null) throw new ApiValidationException("studentIds", "obrigatório");
        List<UUID> ids = BatchIds.require("studentIds", in.studentIds());
        List<UUID> rowIds = rowIds(ids, in.modalityRowIds());
        Clean reason = Reasons.validate(Reasons.Context.PAUSE, in.reason(), in.reasonText());
        LocalDate returnsOn = date(in.returnsOn());
        boolean reduced = reduced(in.mode());
        if (reduced && (in.amountCents() == null || in.amountCents() <= 0)) throw new ApiValidationException("amountCents", "informe um valor maior que zero");
        if (!reduced && in.amountCents() != null) throw new ApiValidationException("amountCents", "só no valor menor");
        Terms terms = new Terms(returnsOn, reduced, in.amountCents());
        List<Row> done = transactions.execute(() -> {
            UUID org = who.organizationId();
            lock(org, ids);
            List<Row> rows = new ArrayList<>();
            for (int i = 0; i < ids.size(); i++) {
                String at = "studentIds[" + i + "]";
                if (students.detail(who, ids.get(i)).anonymizedAt() != null) throw new ApiValidationException(at, "cadastro anonimizado");
                List<Row> mine = pausable(who, ids.get(i), rowIds);
                mine.forEach(r -> requireRange(r, returnsOn));
                String blocker = blocker(mine, reduced, in.amountCents());
                if ("CLOSURE_REQUEST".equals(blocker)) throw refused(at, "responda ao pedido de encerramento antes de pausar");
                if ("AMOUNT_NOT_LOWER".equals(blocker)) throw refused(at, "já paga esse valor ou menos por mensalidade");
                rows.addAll(mine);
            }
            List<PauseCharges.Due> due = charges.dueDuring(org, rows.stream().map(Row::id).toList(), returnsOn, null);
            Set<UUID> cancel = decide(who, rows, due, in.charges());
            for (Row r : rows) start(who, r, terms, reason, due, cancel, ip);
            return rows;
        });
        notice.paused(who.organizationId(), done.stream().map(r -> new SituationNotice.Pause(r.student(), r.id(), returnsOn, reduced ? terms.amountCents() : null)).toList());
        int changed = (int) done.stream().map(Row::student).distinct().count();
        return new ManualDeactivation.BatchResult(changed, ids.size() - changed);
    }

    /** O que mudar a data de volta faria: as mensalidades que passam a vencer na pausa e a conta prevista da volta. */
    public ChangePreview previewChange(AccountPrincipal who, UUID studentId, UUID rowId, String returnsOn) {
        students.requireAccess(who);
        LocalDate day = date(returnsOn);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            students.detail(who, studentId);
            students.requireNotAnonymized(org, studentId);
            Row row = paused(who, studentId, rowId);
            requireRange(row, day);
            Open open = open(org, rowId);
            List<PauseCharges.Due> due = entering(org, open, rowId, day);
            List<PauseCharges.Due> gone = new ArrayList<>(due);
            if (open.reduced()) gone.addAll(charges.reducedAhead(org, rowId, open.id(), day));
            Long amount = open.reduced() ? 0L : null;
            ReturnCharges.ReturnLine back = forecast(org, List.of(row), gone, new Terms(day, open.reduced(), amount), open.startsOn()).get(0);
            return new ChangePreview(due, canCancel(who, due.isEmpty() ? Set.of() : Set.of(row.unit())), back);
        });
    }

    /** Antecipa ou adia a volta. Voltar hoje é "Reativar". */
    public void changeDate(AccountPrincipal who, UUID studentId, UUID rowId, ChangeInput in, String ip) {
        students.requireAccess(who);
        LocalDate day = date(in == null ? null : in.returnsOn());
        transactions.execute(() -> {
            UUID org = who.organizationId();
            lock(org, List.of(studentId));
            students.detail(who, studentId);
            students.requireNotAnonymized(org, studentId);
            Row row = paused(who, studentId, rowId);
            requireRange(row, day);
            Open open = open(org, rowId);
            if (day.equals(open.returnsOn())) throw refused("returnsOn", "a volta já é nesse dia");
            List<PauseCharges.Due> due = entering(org, open, rowId, day);
            Set<UUID> cancel = decide(who, List.of(row), due, in.charges());
            AuditActor actor = actor(who);
            charges.replace(org, rowId, due.stream().filter(d -> cancel.contains(d.chargeId())).toList(), actor, ip);
            // A menor que ainda não começou e passou a vencer depois da volta sai: a geração cria a cheia.
            if (open.reduced()) charges.replace(org, rowId, charges.reducedAhead(org, rowId, open.id(), day), actor, ip);
            jdbc.sql("update enrollment_pause set returns_on = :day where organization_id = :org and id = :id").param("day", day).param("org", org)
                    .param("id", open.id()).update();
            audit.record(new AuditEntry(actor, "student.modality_pause_changed", "student", studentId.toString(), row.unit(),
                    Map.of("modalityRowId", rowId.toString(), "returnsOn", open.returnsOn().toString()),
                    Map.of("modalityRowId", rowId.toString(), "returnsOn", day.toString()), null, ip));
            notice.recordPause(org, studentId, rowId, SituationNotice.Change.PAUSE_CHANGED, day);
            return null;
        });
    }

    private void start(AccountPrincipal who, Row r, Terms terms, Clean reason, List<PauseCharges.Due> due, Set<UUID> cancel, String ip) {
        UUID org = who.organizationId();
        LocalDate today = today(r);
        jdbc.sql("insert into enrollment_pause (id, organization_id, enrollment_modality_id, student_id, reason, reason_text, starts_on, returns_on, mode, "
                + "amount_cents, created_by_account_id, created_at) values (:id, :org, :row, :s, :reason, :text, :starts, :returns, :mode, :amount, :by, :now)")
                .param("id", UUID.randomUUID()).param("org", org).param("row", r.id()).param("s", r.student()).param("reason", reason.code())
                .param("text", reason.text()).param("starts", today).param("returns", terms.returnsOn()).param("mode", terms.reduced() ? "REDUCED" : "NO_CHARGE")
                .param("amount", terms.amountCents(), java.sql.Types.BIGINT).param("by", who.accountId()).param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
                .update();
        jdbc.sql("update enrollment_modality set status = 'PAUSED' where organization_id = :org and id = :id").param("org", org).param("id", r.id()).update();
        charges.replace(org, r.id(), due.stream().filter(d -> d.modalityRowId().equals(r.id()) && cancel.contains(d.chargeId())).toList(), actor(who), ip);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("status", "PAUSED");
        after.put("modalityRowId", r.id().toString());
        after.put("returnsOn", terms.returnsOn().toString());
        after.put("mode", terms.reduced() ? "REDUCED" : "NO_CHARGE");
        if (terms.reduced()) after.put("amountCents", terms.amountCents());
        // O motivo pode ser dado de saúde: fica só na pausa, que a anonimização apaga, e não na trilha de auditoria.
        audit.record(new AuditEntry(actor(who), "student.modality_paused", "student", r.student().toString(), r.unit(),
                Map.of("status", "ACTIVE", "modalityRowId", r.id().toString()), after, null, ip));
        notice.recordPause(org, r.student(), r.id(), SituationNotice.Change.PAUSED, terms.returnsOn());
    }

    private List<ReturnCharges.ReturnLine> forecast(UUID org, List<Row> rows, List<PauseCharges.Due> gone, Terms terms) {
        return forecast(org, rows, gone, terms, null);
    }

    /** A conta da volta no dia {@code terms.returnsOn()} sem as mensalidades {@code gone}; no valor menor, com os períodos que a geração criaria até lá. */
    private List<ReturnCharges.ReturnLine> forecast(UUID org, List<Row> rows, List<PauseCharges.Due> gone, Terms terms, LocalDate pausedOn) {
        Map<UUID, ReturnCharges.Adjust> adjust = new LinkedHashMap<>();
        for (Row r : rows) {
            List<PauseCharges.Due> mine = gone.stream().filter(d -> d.modalityRowId().equals(r.id())).sorted((a, b) -> a.periodStart().compareTo(b.periodStart())).toList();
            LocalDate start = r.nextPeriodStart(), due = r.nextDueOn();
            if (!mine.isEmpty() && mine.get(0).periodStart().isBefore(start)) {
                start = mine.get(0).periodStart();
                due = mine.get(0).dueOn();
            }
            List<EnrollmentSchedule.Period> generated = new ArrayList<>();
            if (terms.reduced()) {
                while (due.isBefore(terms.returnsOn())) {
                    LocalDate end = EnrollmentSchedule.regular(start, due, r.dueDay()).periodEnd();
                    generated.add(new EnrollmentSchedule.Period(start, end));
                    start = end;
                    due = end;
                }
            } else {
                LocalDate since = pausedOn == null ? today(r) : pausedOn;
                generated.addAll(charges.paidCoverage(org, r.id(), new EnrollmentSchedule.Period(since, terms.returnsOn())));
                LocalDate extended = charges.extendedEnd(org, r.id(), since, terms.returnsOn());
                if (extended != null && extended.isAfter(start)) start = extended;
            }
            adjust.put(r.id(), new ReturnCharges.Adjust(mine.stream().map(PauseCharges.Due::chargeId).collect(Collectors.toSet()), generated, start));
        }
        return returns.quote(org, rows.stream().map(Row::id).toList(), terms.returnsOn(), adjust).stream().map(ReturnCharges.Quote::line).toList();
    }

    /** As que passam a vencer na pausa ao mudar a data para {@code day}: as de antes da volta antiga já foram decididas. */
    private List<PauseCharges.Due> entering(UUID org, Open open, UUID rowId, LocalDate day) {
        return charges.dueDuring(org, List.of(rowId), day, open.id()).stream().filter(d -> !d.dueOn().isBefore(open.returnsOn())).toList();
    }

    /** Uma decisão por mensalidade da lista, nem mais nem menos; cancelar pede a chave em cada unidade (RN-ACE-32). Devolve as que se cancelam. */
    private Set<UUID> decide(AccountPrincipal who, List<Row> rows, List<PauseCharges.Due> due, List<Decision> decisions) {
        Set<UUID> seen = new HashSet<>(), cancel = new HashSet<>();
        for (Decision d : decisions == null ? List.<Decision>of() : decisions) {
            if (d == null || d.chargeId() == null || !seen.add(d.chargeId()) || !("KEEP".equals(d.action()) || "CANCEL".equals(d.action()))) {
                throw new ApiValidationException("charges", "cada mensalidade uma vez, com ação KEEP ou CANCEL");
            }
            if ("CANCEL".equals(d.action())) cancel.add(d.chargeId());
        }
        if (!seen.equals(due.stream().map(PauseCharges.Due::chargeId).collect(Collectors.toSet()))) {
            throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("charges", "as cobranças mudaram; confira a lista de novo")));
        }
        Map<UUID, UUID> unitOf = rows.stream().collect(Collectors.toMap(Row::id, Row::unit));
        due.stream().filter(d -> cancel.contains(d.chargeId())).map(d -> unitOf.get(d.modalityRowId())).distinct()
                .forEach(unit -> permissions.require(who, Permission.CHARGE_CANCEL, unit));
        return cancel;
    }

    private boolean canCancel(AccountPrincipal who, Set<UUID> units) {
        return units.stream().allMatch(unit -> permissions.grant(who, Permission.CHARGE_CANCEL, unit) != Access.NONE);
    }

    /** As ativas que a pausa alcança: as pedidas (404, 403 e 409 como no bloqueio) ou todas as ativas nas unidades que o chamador gerencia. */
    private List<Row> pausable(AccountPrincipal who, UUID studentId, List<UUID> rowIds) {
        List<Row> rows = rows(who.organizationId(), studentId);
        if (rowIds == null) return rows.stream().filter(r -> r.status().equals("ACTIVE") && manages(who, r.unit())).toList();
        List<Row> found = rows.stream().filter(r -> rowIds.contains(r.id())).toList();
        if (found.size() != rowIds.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        requireManages(who, found);
        if (!found.stream().allMatch(r -> r.status().equals("ACTIVE"))) throw changed();
        return found;
    }

    private Row paused(AccountPrincipal who, UUID studentId, UUID rowId) {
        Row row = rows(who.organizationId(), studentId).stream().filter(r -> r.id().equals(rowId)).findFirst()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        requireManages(who, List.of(row));
        if (!row.status().equals("PAUSED")) throw changed();
        return row;
    }

    private void requireManages(AccountPrincipal who, List<Row> rows) {
        for (Row r : rows) {
            if (!manages(who, r.unit())) throw new AccessDeniedException("Permission denied");
        }
    }

    private static ApiStatusException changed() {
        return new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("modalityRowIds", "a situação da modalidade mudou")));
    }

    private static ApiStatusException refused(String field, String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field(field, message)));
    }

    private boolean manages(AccountPrincipal who, UUID unit) {
        return permissions.grant(who, Permission.STUDENT_MANAGE, unit) != Access.NONE;
    }

    private String blocker(List<Row> rows, boolean reduced, Long amountCents) {
        if (rows.isEmpty()) return "NOT_ACTIVE";
        if (rows.stream().anyMatch(Row::closing)) return "CLOSURE_REQUEST";
        // D3: o valor menor tem de ser menor que o de cada modalidade, hoje.
        if (reduced && amountCents != null && rows.stream().anyMatch(r -> amountCents >= monthly(r))) return "AMOUNT_NOT_LOWER";
        return null;
    }

    /** A mensalidade de hoje, já com o benefício. */
    private long monthly(Row r) {
        return ChargePricing.compose(r.planId(), r.planCents(), r.benefit(), today(r)).amountCents();
    }

    private List<Row> rows(UUID org, UUID studentId) {
        return jdbc.sql(ROWS).param("org", org).param("s", studentId).query((rs, n) -> {
            UUID benefit = rs.getObject(9, UUID.class);
            return new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getString(4), rs.getString(5),
                    ZoneId.of(rs.getString(6)), rs.getObject(7, UUID.class), rs.getLong(8),
                    benefit == null ? null : new ChargePricing.BenefitTerms(benefit, rs.getString(10), rs.getLong(11), rs.getObject(12, LocalDate.class), false),
                    rs.getInt(13), rs.getObject(14, LocalDate.class), rs.getObject(15, LocalDate.class), rs.getBoolean(16));
        }).list();
    }

    private Open open(UUID org, UUID rowId) {
        return jdbc.sql("select id, starts_on, returns_on, mode = 'REDUCED' from enrollment_pause where organization_id = :org and enrollment_modality_id = :row "
                + "and ended_on is null").param("org", org).param("row", rowId)
                .query((rs, n) -> new Open(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class), rs.getBoolean(4))).single();
    }

    private String name(UUID org, UUID studentId) {
        return jdbc.sql("select name from student where organization_id = :org and id = :id").param("org", org).param("id", studentId).query(String.class).single();
    }

    private void lock(UUID org, List<UUID> ids) {
        jdbc.sql("select id from student where organization_id = :org and id in (:ids) order by id for no key update").param("org", org).param("ids", ids)
                .query(UUID.class).list();
    }

    private LocalDate today(Row r) {
        return LocalDate.ofInstant(clock.instant(), r.zone());
    }

    private void requireRange(Row r, LocalDate returnsOn) {
        LocalDate today = today(r);
        if (!returnsOn.isAfter(today) || returnsOn.isAfter(today.plusMonths(MAX_MONTHS))) {
            throw new ApiValidationException("returnsOn", "de amanhã até " + MAX_MONTHS + " meses");
        }
    }

    private static List<UUID> rowIds(List<UUID> students, List<UUID> rowIds) {
        if (rowIds == null) return null;
        if (students.size() != 1) throw new ApiValidationException("modalityRowIds", "só com um aluno");
        return BatchIds.require("modalityRowIds", rowIds);
    }

    private static LocalDate date(String text) {
        if (text == null || text.isBlank()) throw new ApiValidationException("returnsOn", "obrigatório");
        try {
            return Dates.parse(text);
        } catch (DateTimeParseException e) {
            throw new ApiValidationException("returnsOn", "data inválida");
        }
    }

    private static boolean reduced(String mode) {
        if ("NO_CHARGE".equals(mode)) return false;
        if ("REDUCED".equals(mode)) return true;
        throw new ApiValidationException("mode", "NO_CHARGE ou REDUCED");
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }
}
