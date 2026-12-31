package br.com.ctcore.billing;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.subscription.OrganizationsInService;
import java.sql.Types;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-05 e RN-PLA-10 (#1276): a cobrança da volta. {@link #quote} só lê e serve às prévias; {@link #create} grava o que a conta disse. A conta nunca lança
 * por dado do cadastro: ela roda dentro da transação do pagamento, e um pagamento não pode ser desfeito por causa dela.
 */
@Component
public class ReturnCharges {
    /** A cobrança da volta vence no dia dela e só conta como atraso depois destes dias, como a primeira da matrícula (RN-MAT-05). */
    public static final int TOLERANCE_DAYS = 5;

    private static final Logger LOG = LoggerFactory.getLogger(ReturnCharges.class);

    /** {@code CHARGED}: nasce cobrança; {@code COVERED}: os dias já estão cobrados; {@code FREE}: valor zero; {@code NOT_CHARGED}: os dias não são cobrados. */
    public enum Outcome { CHARGED, COVERED, FREE, NOT_CHARGED }

    /** O que a tela mostra antes de confirmar. {@code until}: o primeiro dia que a conta já não cobre; {@code dueOn} e {@code amountCents} só em CHARGED. */
    public record ReturnLine(UUID modalityRowId, String studentName, String modality, Outcome outcome, boolean fullMonth, int days, LocalDate until,
            long amountCents, LocalDate dueOn, LocalDate nextDueOn) {
        /** A mesma volta sem cobrança. */
        public ReturnLine notCharged() {
            return new ReturnLine(modalityRowId, studentName, modality, Outcome.NOT_CHARGED, false, 0, until, 0, null, nextDueOn);
        }
    }

    public record Quote(UUID unit, UUID student, ReturnLine line, EnrollmentSchedule.Result schedule, ChargePricing.Composition value, UUID payer) {}

    /**
     * O que a prévia faz de conta que já aconteceu com uma linha (RN-INA-13): as cobranças que a pausa cancela ({@code voiding}), os períodos que ela gera
     * a mais ({@code extra}) e até onde a modalidade fica cobrada ({@code nextPeriodStart}, nulo: o de hoje).
     */
    public record Adjust(Set<UUID> voiding, List<EnrollmentSchedule.Period> extra, LocalDate nextPeriodStart) {
        static final Adjust NONE = new Adjust(Set.of(), List.of(), null);
    }

    private record Row(UUID id, UUID unit, UUID student, String studentName, UUID modality, String modalityName, LocalDate nextPeriodStart, int dueDay, UUID planId,
            long planCents, ChargePricing.BenefitTerms benefit, UUID guardian, boolean minor, boolean closing, LocalDate today) {}

    private final JdbcClient jdbc;
    private final MonthlyCharges charges;
    private final OrganizationsInService organizations;
    private final AuditService audit;
    private final PauseCharges pauses;
    private final Clock clock;

    public ReturnCharges(@Lazy JdbcClient jdbc, MonthlyCharges charges, OrganizationsInService organizations, AuditService audit, PauseCharges pauses,
            Clock clock) {
        this.jdbc = jdbc;
        this.charges = charges;
        this.organizations = organizations;
        this.audit = audit;
        this.pauses = pauses;
        this.clock = clock;
    }

    /**
     * O que a volta das linhas {@code rows} faz no dia {@code day} (nulo: hoje, no fuso da unidade de cada uma), sem gravar. Dentro da transação da
     * organização. O plano é o da troca agendada, quando há; o benefício é o válido no dia.
     */
    public List<Quote> quote(UUID org, List<UUID> rows, LocalDate day) {
        return quote(org, rows, day, Map.of());
    }

    /** A mesma conta com o que ainda não foi gravado, por linha. */
    public List<Quote> quote(UUID org, List<UUID> rows, LocalDate day, Map<UUID, Adjust> adjust) {
        if (rows.isEmpty()) return List.of();
        String today = "coalesce(cast(:day as date), " + Charges.today("u") + ")";
        List<Row> found = jdbc.sql("select em.id, em.unit_id, em.student_id, s.name, em.modality_id, m.name, em.next_period_start, e.due_day, p.id, p.value_cents, "
                + "b.id, b.type, coalesce(b.value, 0), b.valid_until, sg.guardian_id, (s.birth_date + interval '18 years')::date > " + today + ", "
                + Charges.closing("em") + ", " + today + " from enrollment_modality em "
                + "join enrollment e on e.organization_id = em.organization_id and e.id = em.enrollment_id "
                + "join student s on s.organization_id = em.organization_id and s.id = em.student_id "
                + "join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
                + "join modality m on m.id = em.modality_id join plan p on p.id = coalesce(em.next_plan_id, em.plan_id) "
                + "left join benefit b on b.enrollment_modality_id = em.id and b.status = 'ACTIVE' "
                + "left join student_guardian sg on sg.organization_id = em.organization_id and sg.student_id = em.student_id and sg.financial "
                + "where em.organization_id = :org and em.id in (:rows) order by em.id")
                .param("org", org).param("rows", rows).param("day", day, Types.DATE).param("now", now())
                .query((rs, n) -> {
                    UUID benefit = rs.getObject(11, UUID.class);
                    return new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getString(4), rs.getObject(5, UUID.class),
                            rs.getString(6), rs.getObject(7, LocalDate.class), rs.getInt(8), rs.getObject(9, UUID.class), rs.getLong(10),
                            benefit == null ? null : new ChargePricing.BenefitTerms(benefit, rs.getString(12), rs.getLong(13), rs.getObject(14, LocalDate.class), false),
                            rs.getObject(15, UUID.class), rs.getBoolean(16), rs.getBoolean(17), rs.getObject(18, LocalDate.class));
                }).list();
        boolean inService = organizations.inService(org);
        return found.stream().map(row -> quote(org, row, inService, adjust.getOrDefault(row.id(), Adjust.NONE))).toList();
    }

    private Quote quote(UUID org, Row row, boolean inService, Adjust adjust) {
        record Charged(UUID id, EnrollmentSchedule.Period period, boolean voided) {}
        // Só o período que ainda não acabou decide: o passado não cobre hoje nem adiante. Vale qualquer matrícula do aluno na modalidade.
        List<Charged> periods = jdbc.sql("select c.id, c.period_start, c.period_end, c.status in ('CANCELED', 'REFUNDED') from charge c join enrollment_modality em "
                + "on em.organization_id = c.organization_id and em.id = c.enrollment_modality_id where c.organization_id = :org and c.student_id = :student "
                + "and em.modality_id = :modality and c.type = 'MONTHLY' and c.period_end > :today")
                .param("org", org).param("student", row.student()).param("modality", row.modality()).param("today", row.today())
                .query((rs, n) -> new Charged(rs.getObject(1, UUID.class),
                        new EnrollmentSchedule.Period(rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class)), rs.getBoolean(4)))
                .list();
        List<EnrollmentSchedule.Period> live = new ArrayList<>(adjust.extra()), voided = new ArrayList<>();
        for (Charged c : periods) (c.voided() || adjust.voiding().contains(c.id()) ? voided : live).add(c.period());
        // RN-INA-13: os dias que uma pausa sem cobrança empurrou no período pago continuam cobertos.
        live.addAll(pauses.paidCoverage(org, row.id(), null));
        var schedule = EnrollmentSchedule.onReturn(row.today(), row.dueDay(), adjust.nextPeriodStart() == null ? row.nextPeriodStart() : adjust.nextPeriodStart(),
                live, voided);
        var slice = schedule.first();
        ChargePricing.Composition value = slice == null ? null
                : ChargePricing.charge(ChargePricing.compose(row.planId(), row.planCents(), row.benefit(), row.today()), slice.fullMonths(), slice.days());
        Outcome outcome;
        if (slice == null) {
            outcome = Outcome.COVERED;
        } else if (row.closing()) {
            // RN-COB-04: com encerramento pedido nada nasce; se o pedido for recusado, os dias de hoje em diante entram na próxima.
            outcome = Outcome.NOT_CHARGED;
            schedule = new EnrollmentSchedule.Result(slice, row.today(), DueDates.firstOnOrAfter(row.today(), row.dueDay()));
        } else if (!inService) {
            outcome = Outcome.NOT_CHARGED; // RN-ASS-27: sem acesso pela assinatura, os dias não nascem.
        } else {
            outcome = value.amountCents() == 0 ? Outcome.FREE : Outcome.CHARGED;
        }
        boolean charged = outcome == Outcome.CHARGED;
        var line = new ReturnLine(row.id(), row.studentName(), row.modalityName(), outcome, charged && slice.fullMonths() > 0, charged ? slice.days() : 0,
                slice == null || !charged ? schedule.nextPeriodStart() : slice.periodEnd(), charged ? value.amountCents() : 0, charged ? slice.dueOn() : null,
                schedule.nextDueOn());
        // RN-RSP-02: no menor paga o financeiro; sem ele a cobrança nasce sem pagador gravado, e quem paga sai na leitura.
        return new Quote(row.unit(), row.student(), line, schedule, value, row.minor() ? row.guardian() : null);
    }

    /**
     * Grava o que a conta disse: a cobrança (quando há), as datas da modalidade e a troca de plano agendada. Com o aluno e a linha travados por quem chama.
     * Devolve o id da cobrança por linha; a que o banco recusa por período já cobrado não derruba a volta.
     */
    public Map<UUID, UUID> create(UUID org, List<Quote> quotes, UUID by, AuditActor actor, String ip) {
        Map<UUID, UUID> created = new LinkedHashMap<>();
        for (Quote q : quotes) {
            UUID row = q.line().modalityRowId();
            var schedule = q.schedule();
            if (q.line().outcome() == Outcome.CHARGED) insert(org, q, by, actor, ip).ifPresent(id -> created.put(row, id));
            boolean promote = q.line().outcome() == Outcome.CHARGED || q.line().outcome() == Outcome.FREE;
            jdbc.sql("update enrollment_modality set next_period_start = :start, next_due_on = :due"
                    + (promote ? ", plan_id = coalesce(next_plan_id, plan_id), next_plan_id = null" : "") + " where organization_id = :org and id = :id")
                    .param("start", schedule.nextPeriodStart()).param("due", schedule.nextDueOn()).param("org", org).param("id", row).update();
        }
        return created;
    }

    private java.util.Optional<UUID> insert(UUID org, Quote q, UUID by, AuditActor actor, String ip) {
        var slice = q.schedule().first();
        var id = charges.insert(org, new MonthlyCharges.NewCharge(q.unit(), q.student(), q.payer(), q.line().modalityRowId(), null, q.value(), slice,
                TOLERANCE_DAYS, null, "REACTIVATION", by));
        if (id.isEmpty()) {
            LOG.warn("return charge already covered org={} modality={} dueOn={}", org, q.line().modalityRowId(), slice.dueOn());
            return id;
        }
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("type", "MONTHLY");
        after.put("origin", "REACTIVATION");
        after.put("amountCents", q.value().amountCents());
        after.put("dueOn", slice.dueOn().toString());
        after.put("referenceMonth", slice.dueOn().withDayOfMonth(1).toString());
        after.put("periodStart", slice.periodStart().toString());
        after.put("periodEnd", slice.periodEnd().toString());
        after.put("proratedDays", slice.days());
        audit.record(new AuditEntry(actor, "charge.created", "charge", id.get().toString(), q.unit(), null, after, null, ip));
        return id;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
