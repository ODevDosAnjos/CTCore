package br.com.ctcore.billing;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.student.Students;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-COB-01: lista de cobranças. A situação (Pendente, Vence hoje, Em atraso, Paga com atraso) é calculada em SQL pela data do fuso da unidade da cobrança, nunca
 * gravada (D1, D2); o valor devolvido é sempre o gravado, sem juros nem multa (RN-COB-07). Só leitura, sem auditoria.
 */
@Service
public class Charges {
    public record StudentRef(UUID id, String name, String photoUrl) {}

    public record Named(UUID id, String name) {}

    public record PaymentRef(String method, OffsetDateTime paidAt, long amountCents) {}

    /** {@code daysLate}: dias entre o vencimento e hoje (data do fuso da unidade); nulo fora de OVERDUE. */
    public record Row(UUID id, StudentRef student, Named unit, String type, Named modality, LocalDate referenceMonth, String description, long amountCents,
            LocalDate dueOn, String status, PaymentRef payment, Integer daysLate, Named createdBy) {}

    public record Counts(long overdue, long dueToday, long inReview, long paidMonth, long all) {}

    /** {@code paidCents}: só PAID e PAID_LATE; {@code openCents}: PENDING, DUE_TODAY, OVERDUE e IN_REVIEW (cancelada, renegociada e estornada não somam). */
    /** {@code amountCents} e {@code paidCents} nulos para o Administrador sem a chave de faturamento, fora da consulta por aluno (RN-ACE-32). */
    public record Totals(long count, Long amountCents, Long paidCents, long openCents, long overdueCents) {}

    public record Sum(long count, long cents) {}

    /** {@code days}: o maior atraso; {@code oldestDueOn}: o vencimento mais antigo em atraso. */
    public record OverdueSum(long count, long cents, int days, LocalDate oldestDueOn) {}

    public record PaidSum(long count, long cents, String year) {}

    public record DueSum(LocalDate dueOn, long count, long cents) {}

    /** Issue 112: resumo de todas as cobranças do aluno, não só da página; as mesmas regras de {@code studentFinancialSummary.ts} no front. */
    public record StudentSummary(Sum open, OverdueSum overdue, PaidSum paid, DueSum nextDue) {}

    /** {@code studentSummary}: só com {@code studentId}. */
    public record ChargeList(List<Row> items, int page, int size, long total, Counts counts, Totals totals, @JsonInclude(JsonInclude.Include.NON_NULL) StudentSummary studentSummary) {}

    /** R5: filtros; {@code from} e {@code to} chegam como texto para a data inválida virar 400 com o nome do campo. */
    public record Filter(String q, String quick, String from, String to, List<String> status, List<String> type, List<UUID> modalityId,
            List<UUID> classId, UUID studentId) {
        /** Um valor por filtro (uso interno e testes). */
        public Filter(String q, String quick, String from, String to, String status, String type, UUID modalityId, UUID classId) {
            this(q, quick, from, to, one(status), one(type), one(modalityId), one(classId), null);
        }

        private static <T> List<T> one(T v) {
            return v == null ? null : List.of(v);
        }
    }

    private static final Set<String> QUICK = Set.of("OVERDUE", "DUE_TODAY", "IN_REVIEW", "PAID_MONTH");
    private static final Set<String> STATUSES = Set.of("PENDING", "DUE_TODAY", "OVERDUE", "IN_REVIEW", "PAID", "PAID_LATE", "CANCELED", "RENEGOTIATED", "REFUNDED");
    /** {@code READJUSTMENT_DIFF} é só leitura: cobrança antiga, que nada mais cria (RN-PLA-05). */
    private static final Set<String> TYPES = Set.of("MONTHLY", "ENROLLMENT_FEE", "ONE_OFF", "INSTALLMENT", "READJUSTMENT_DIFF");
    private static final Map<String, String> SORTS = Map.of("dueOn", "c.due_on", "amount", "c.amount_cents", "student", "s.name_key", "createdAt", "c.created_at");
    public static final Set<String> SORT_FIELDS = SORTS.keySet();

    /**
     * RN-INA-02, D5 e RN-INA-06: a data em que o atraso bloqueia. Vencimento (ou {@code block_from}, na reativação) mais o prazo da academia, nunca antes do
     * piso da academia ({@code block_starts_on}, #1275) nem do da cobrança ({@code block_not_before}); os dias em conferência somam por fora, para o
     * comprovante recusado continuar de onde parou. Aliases {@code c} e {@code os}.
     */
    public static final String BLOCK_DATE = "(greatest(greatest(c.due_on, c.block_from) + os.deactivation_days, os.block_starts_on, c.block_not_before) "
            + "+ c.block_pause_days)";

    /** #1275: a data de bloqueio é segurada pelo piso da academia; só bloqueia depois de avisada. Aliases {@code c} e {@code os}. */
    public static final String HELD_BY_FLOOR = "coalesce(greatest(c.due_on, c.block_from) + os.deactivation_days <= os.block_starts_on, false)";

    /**
     * #1275: há aviso de bloqueio desde o piso cuja data anunciada já vale. Um aviso com data mais distante que a de hoje não serve: ninguém é bloqueado
     * antes do dia que leu. Aliases {@code c} e {@code os}.
     */
    public static final String WARNED_SINCE_FLOOR = "exists (select 1 from charge_reminder bw where bw.organization_id = c.organization_id and bw.charge_id = c.id "
            + "and bw.kind = 'BLOCK_WARNING' and bw.block_on between os.block_starts_on and " + BLOCK_DATE + ")";

    /** RN-PLA-10: quanto do valor da cobrança de alias {@code c} é dos dias cobrados à parte: o valor menos o mês inteiro, quando há um. */
    public static final String PRORATED_CENTS = "(case when c.prorated_days > 0 then c.amount_cents - case when c.full_months > 0 then c.plan_cents - c.benefit_cents "
            + "else 0 end else 0 end)";

    /** A data de hoje no fuso da unidade de alias {@code unit}; o parâmetro {@code :now} é o instante atual. */
    public static String today(String unit) {
        return "(cast(:now as timestamptz) at time zone " + unit + ".timezone)::date";
    }

    /** RN-COB-18: o aluno de alias {@code student} tem menos de 18 anos em {@code :now}, no fuso da unidade da cobrança de alias {@code charge}. */
    public static String minor(String charge, String student) {
        return "(" + student + ".birth_date + interval '18 years' > (select " + today("mu") + " from unit mu where mu.id = " + charge + ".unit_id))";
    }

    /**
     * RN-RSP-02, 05: id do responsável que paga a cobrança, sempre o financeiro de hoje (nulo sem ele). No menor, mesmo que a cobrança guarde outro ou nenhum; no
     * adulto, só se for o gravado na cobrança (senão nulo: paga o próprio aluno).
     */
    public static String payerGuardian(String charge, String student) {
        return "(select fin.guardian_id from student_guardian fin where fin.organization_id = " + charge + ".organization_id and fin.student_id = " + student
                + ".id and fin.financial and (fin.guardian_id = " + charge + ".payer_guardian_id or " + minor(charge, student) + ") limit 1)";
    }

    /** RN-COB-18: e-mail do pagador; {@code account} é a conta do responsável de {@link #payerGuardian}. O do aluno menor nunca é usado. */
    public static String payerEmail(String charge, String student, String account) {
        return "(case when " + minor(charge, student) + " then " + account + ".email else coalesce(" + account + ".email, " + student + ".email) end)";
    }

    /** A conta do portal de quem paga, pela mesma regra de {@link #payerEmail}; {@code guardian} é o responsável de {@link #payerGuardian}. */
    public static String payerAccount(String charge, String student, String guardian) {
        return "(case when " + minor(charge, student) + " then " + guardian + ".account_id else coalesce(" + guardian + ".account_id, " + student + ".account_id) end)";
    }

    /** O telefone, pela mesma regra de {@link #payerEmail}; {@code guardian} é o de {@link #payerGuardian}. */
    public static String payerPhone(String charge, String student, String guardian) {
        return "(case when " + minor(charge, student) + " or " + guardian + ".id is not null then " + guardian + ".phone else " + student + ".phone end)";
    }

    /** RN-PAG-19 (issue 922): há pagamento aprovado sem baixa, ainda em aberto, para a cobrança de alias {@code charge}. */
    public static String heldByPayment(String charge) {
        return "exists (select 1 from payment_duplicate held where held.charge_id = " + charge + ".id and held.kind = 'UNMATCHED' and held.status = 'OPEN')";
    }

    /** RN-COB-07: aberta e passada do vencimento mais a tolerância (sem juros nem multa), sem pagamento recebido por resolver. Aliases da cobrança e da unidade dela. */
    public static String overdue(String charge, String unit) {
        return "(" + charge + ".status = 'OPEN' and " + charge + ".due_on + " + charge + ".tolerance_days < " + today(unit)
                + " and not " + heldByPayment(charge) + ")";
    }

    /**
     * RN-INA-01, 02 e RN-PAG-18: a unidade deixa bloquear por atraso se a academia ligou o bloqueio em Funções (#1275) e a conta dela está conectada ou ela
     * não usa pagamento online. Alias de unit_settings. Todo cálculo de bloqueio passa por aqui.
     */
    public static String canBlock(String settings) {
        return "(" + AcademyFunctions.onSql(AcademyFunction.OVERDUE_BLOCK, settings + ".organization_id") + " and exists (select 1 from unit_payment_account upa "
                + "where upa.unit_id = " + settings + ".unit_id and upa.state in ('CONNECTED', 'NOT_USED')))";
    }

    /** RN-INA-01, 02: tipos que contam para o bloqueio, presos a uma modalidade; a parcela de avulsa ou de taxa não tem modalidade e não conta. Alias {@code c}. */
    public static final String BLOCKING_TYPE = "(c.type in ('MONTHLY', 'INSTALLMENT') and c.enrollment_modality_id is not null)";

    /**
     * RN-INA-03 (issue 1198): a modalidade da cobrança está ativa. Só ela pode ser bloqueada: a já bloqueada e a encerrada não recebem aviso nem entram na
     * lista dos próximos bloqueios. Alias {@code c}.
     */
    public static final String MODALITY_ACTIVE = "exists (select 1 from enrollment_modality bm where bm.organization_id = c.organization_id "
            + "and bm.id = c.enrollment_modality_id and bm.status = 'ACTIVE')";

    /**
     * RN-INA-05 (issue 1198): a cobrança não segura a volta do aluno. É a avulsa, ou a parcela de renegociação só de avulsas, mesmo renegociada de novo. A
     * parcela que tem uma taxa de matrícula entre as originais segura. As originais de uma parcela são as do grupo da cobrança de origem: o grupo da própria
     * parcela muda quando ela é renegociada. Alias {@code c}.
     */
    public static final String ONE_OFF = "(c.type = 'ONE_OFF' or (c.type = 'INSTALLMENT' and c.enrollment_modality_id is null and c.origin_charge_id is not null "
            + "and not exists (with recursive original (id, type, origin_charge_id) as ("
            + originals("where h.organization_id = c.organization_id and h.id = c.origin_charge_id")
            + " union " + originals("join original i on i.origin_charge_id = h.id where h.organization_id = c.organization_id and i.type = 'INSTALLMENT'")
            + ") select 1 from original where type <> 'ONE_OFF' and (type <> 'INSTALLMENT' or origin_charge_id is null))))";

    /** As cobranças renegociadas junto com a de alias {@code h}, ela inclusive. */
    private static String originals(String from) {
        return "select o.id, o.type, o.origin_charge_id from charge h join charge o on o.organization_id = h.organization_id "
                + "and (o.id = h.id or (o.renegotiation_id = h.renegotiation_id and o.status = 'RENEGOTIATED')) " + from;
    }

    /**
     * RN-INA-01, 02: a cobrança conta para o bloqueio (tipo de {@link #BLOCKING_TYPE} em atraso, com meio de pagamento na unidade). Aliases
     * {@code c}, {@code u} e {@code us} (unit_settings).
     */
    public static String blocking() {
        return "(" + overdue("c", "u") + " and " + BLOCKING_TYPE + " and " + canBlock("us") + ")";
    }

    private static final String UNPAID_OF = "from charge uc join unit uu on uu.organization_id = uc.organization_id and uu.id = uc.unit_id "
            + "where uc.organization_id = m.organization_id and uc.enrollment_modality_id = m.id and ";

    /**
     * RN-INA-12 (#1275): a modalidade de alias {@code m} chegou a 2 mensalidades vencidas sem pagar. Conta a mensalidade de mês inteiro (a cobrança só de
     * dias não) e a parcela de renegociação dela; no plano de vários meses basta uma vencida há mais de 30 dias. Usa {@code :now}.
     */
    public static final String UNPAID_MONTHS = "((select count(*) " + UNPAID_OF + overdue("uc", "uu")
            + " and (uc.type = 'INSTALLMENT' or (uc.type = 'MONTHLY' and uc.full_months >= 1))) >= 2 or exists (select 1 " + UNPAID_OF + overdue("uc", "uu")
            + " and uc.type = 'MONTHLY' and uc.full_months > 1 and " + today("uu") + " - uc.due_on > 30))";

    /** RN-INA-12: o alerta vale para a modalidade ativa de academia que não bloqueia por atraso. Alias {@code m}. */
    public static final String IN_UNPAID_ALERT = "(m.status = 'ACTIVE' and not " + AcademyFunctions.onSql(AcademyFunction.OVERDUE_BLOCK, "m.organization_id")
            + " and " + UNPAID_MONTHS + ")";

    /**
     * RF-INI-01 (issue 923), RN-INA-03: em atraso, de modalidade ativa e com bloqueio entre hoje e hoje + 5. Aliases {@code c},
     * {@code u}, {@code us} (unit_settings) e {@code os} (organization_settings).
     */
    public static String blockingSoon() {
        return "(" + blocking() + " and " + MODALITY_ACTIVE + " and " + BLOCK_DATE + " between " + today("u") + " and " + today("u") + " + 5)";
    }

    /** Situação calculada (R2). Aliases {@code c} (cobrança), {@code u} (unidade dela) e {@code p} (pagamento confirmado). */
    public static final String SITUATION = "(case when c.status = 'OPEN' then case when " + overdue("c", "u") + " then 'OVERDUE' when c.due_on = " + today("u")
            + " then 'DUE_TODAY' else 'PENDING' end when c.status = 'PAID' then case when (p.paid_at at time zone u.timezone)::date > c.due_on + c.tolerance_days "
            + "then 'PAID_LATE' else 'PAID' end else c.status end)";

    /** D3: paga e com o pagamento no mês corrente do fuso da unidade. */
    public static final String PAID_MONTH = "(c.status = 'PAID' and to_char(p.paid_at at time zone u.timezone, 'YYYYMM') = to_char(" + today("u") + ", 'YYYYMM'))";

    public static final String FROM = " from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
            + "join student s on s.organization_id = c.organization_id and s.id = c.student_id "
            + "left join payment p on p.organization_id = c.organization_id and p.charge_id = c.id and p.status = 'CONFIRMED' "
            + "left join enrollment_modality em on em.organization_id = c.organization_id and em.id = c.enrollment_modality_id "
            + "left join modality md on md.id = em.modality_id left join account cb on cb.id = c.created_by_account_id ";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Students students;
    private final Clock clock;

    public Charges(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Students students, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.students = students;
        this.clock = clock;
    }

    public ChargeList list(AccountPrincipal who, Filter f, PageRequest page) {
        Map<Permission, Access> granted = who == null || who.role() == null ? Map.of() : permissions.effective(who);
        if (granted.getOrDefault(Permission.COLLECTIONS, Access.NONE) == Access.NONE) throw new AccessDeniedException("Permission denied");
        // D2 da issue 1287: sem a chave de faturamento, o total e o pago da lista não saem (nem por subtração); por aluno, saem.
        boolean hidden = f.studentId() == null && granted.get(Permission.REVENUE) == Access.NONE;
        if (f.quick() != null && !QUICK.contains(f.quick())) throw new ApiValidationException("quick", "inválido");
        List<String> statuses = MultiFilter.of("status", f.status()), types = MultiFilter.of("type", f.type());
        List<UUID> modalityIds = MultiFilter.of("modalityId", f.modalityId()), classIds = MultiFilter.of("classId", f.classId());
        if (statuses != null && !STATUSES.containsAll(statuses)) throw new ApiValidationException("status", "inválido");
        if (types != null && !TYPES.containsAll(types)) throw new ApiValidationException("type", "inválido");
        LocalDate[] period = MultiFilter.period(f.from(), f.to());
        LocalDate from = period[0], to = period[1];
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            if (modalityIds != null) {
                modalityIds.forEach(id -> jdbc.sql("select 1 from organization_modality where organization_id = :org and modality_id = :id").param("org", org).param("id", id)
                        .query(Integer.class).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND)));
            }
            if (classIds != null) classIds.forEach(id -> exists("training_class", org, id));
            if (f.studentId() != null) exists("student", org, f.studentId());
            boolean admin = who.role() == Role.ADMINISTRATOR;
            Set<UUID> reach = who.units() == null ? Set.of() : who.units();
            if (admin && reach.isEmpty()) {
                return new ChargeList(List.of(), page.page(), page.size(), 0, new Counts(0, 0, 0, 0, 0),
                        new Totals(0, hidden ? null : 0L, hidden ? null : 0L, 0, 0), null);
            }
            Map<String, Object> params = new HashMap<>();
            params.put("org", org);
            params.put("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
            StringBuilder scope = new StringBuilder("c.organization_id = :org");
            if (admin) {
                scope.append(" and c.unit_id in (:reach)");
                params.put("reach", reach);
            }
            // D4: as contagens dos atalhos valem só para o alcance.
            Counts counts = jdbc.sql("select count(*) filter (where " + SITUATION + " = 'OVERDUE'), count(*) filter (where " + SITUATION + " = 'DUE_TODAY'), "
                    + "count(*) filter (where c.status = 'IN_REVIEW'), count(*) filter (where " + PAID_MONTH + "), count(*)" + FROM + "where " + scope).params(params)
                    .query((rs, n) -> new Counts(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getLong(5))).single();

            StudentSummary summary = f.studentId() == null ? null : summary(scope + " and c.student_id = :student", params, f.studentId());

            StringBuilder where = new StringBuilder(scope);
            if (f.q() != null && !f.q().isBlank()) {
                where.append(" and s.name_key like :q escape '\\'");
                params.put("q", "%" + Modalities.normalize(f.q()).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            }
            if (f.quick() != null) where.append(" and ").append(quick(f.quick()));
            if (from != null) {
                where.append(" and c.due_on >= :from");
                params.put("from", from);
            }
            if (to != null) {
                where.append(" and c.due_on <= :to");
                params.put("to", to);
            }
            if (statuses != null) {
                where.append(" and ").append(SITUATION).append(" in (:status)");
                params.put("status", statuses);
            }
            if (types != null) {
                where.append(" and c.type in (:type)");
                params.put("type", types);
            }
            if (modalityIds != null) {
                where.append(" and em.modality_id in (:modality)");
                params.put("modality", modalityIds);
            }
            if (f.studentId() != null) {
                where.append(" and c.student_id = :student");
            }
            if (classIds != null) {
                where.append(" and (em.primary_class_id in (:class) or exists (select 1 from enrollment_modality_class o where o.organization_id = em.organization_id "
                        + "and o.modality_row_id = em.id and o.class_id in (:class)))");
                params.put("class", classIds);
            }

            Totals totals = jdbc.sql("select count(*), coalesce(sum(c.amount_cents), 0), "
                    + "coalesce(sum(c.amount_cents) filter (where " + SITUATION + " in ('PAID', 'PAID_LATE')), 0), "
                    + "coalesce(sum(c.amount_cents) filter (where " + SITUATION + " in ('PENDING', 'DUE_TODAY', 'OVERDUE', 'IN_REVIEW')), 0), "
                    + "coalesce(sum(c.amount_cents) filter (where " + SITUATION + " = 'OVERDUE'), 0)" + FROM + "where " + where)
                    .params(params).query((rs, n) -> new Totals(rs.getLong(1), hidden ? null : rs.getLong(2), hidden ? null : rs.getLong(3), rs.getLong(4),
                            rs.getLong(5))).single();
            var sort = page.sort() == null ? new PageRequest.Sort("createdAt", true) : page.sort();
            params.put("limit", page.size());
            params.put("offset", page.offset());
            String order = " order by " + SORTS.get(sort.field()) + (sort.desc() ? " desc" : " asc") + ", c.id";
            // Issue 112: pagina pelos ids; no offset o PostgreSQL calcularia as colunas (situação e subconsultas) de cada linha pulada.
            List<Row> rows = jdbc.sql("select " + COLUMNS + FROM + "where c.id in (select c.id" + FROM + "where " + where + order + " limit :limit offset :offset)"
                    + order).params(params).query(this::map).list();
            return new ChargeList(rows, page.page(), page.size(), totals.count(), counts, totals, summary);
        });
    }

    /** Preenche {@code :student} em {@code params}. O "ano" do pago é o de America/Sao_Paulo, o mesmo da tela. */
    private StudentSummary summary(String scope, Map<String, Object> params, UUID student) {
        params.put("student", student);
        String year = String.valueOf(clock.instant().atZone(ZoneId.of("America/Sao_Paulo")).getYear());
        params.put("year", year);
        return jdbc.sql("with x as (select c.amount_cents as cents, c.due_on, " + SITUATION + " as s, " + today("u") + " as today, "
                + "to_char(p.paid_at at time zone 'America/Sao_Paulo', 'YYYY') as paid_year" + FROM + "where " + scope + "), "
                + "n as (select min(due_on) as d from x where s in ('PENDING', 'DUE_TODAY', 'OVERDUE')) "
                + "select count(*) filter (where s in ('PENDING', 'DUE_TODAY', 'OVERDUE', 'IN_REVIEW')), "
                + "coalesce(sum(cents) filter (where s in ('PENDING', 'DUE_TODAY', 'OVERDUE', 'IN_REVIEW')), 0), "
                + "count(*) filter (where s = 'OVERDUE'), coalesce(sum(cents) filter (where s = 'OVERDUE'), 0), "
                + "coalesce(max(today - due_on) filter (where s = 'OVERDUE'), 0), min(due_on) filter (where s = 'OVERDUE'), "
                + "count(*) filter (where s in ('PAID', 'PAID_LATE') and paid_year = :year), coalesce(sum(cents) filter (where s in ('PAID', 'PAID_LATE') and paid_year = :year), 0), "
                + "n.d, count(*) filter (where due_on = n.d and s in ('PENDING', 'DUE_TODAY', 'OVERDUE')), "
                + "coalesce(sum(cents) filter (where due_on = n.d and s in ('PENDING', 'DUE_TODAY', 'OVERDUE')), 0) from x cross join n group by n.d")
                .params(params).query((rs, i) -> new StudentSummary(new Sum(rs.getLong(1), rs.getLong(2)),
                        new OverdueSum(rs.getLong(3), rs.getLong(4), rs.getInt(5), rs.getObject(6, LocalDate.class)), new PaidSum(rs.getLong(7), rs.getLong(8), year),
                        rs.getObject(9, LocalDate.class) == null ? null : new DueSum(rs.getObject(9, LocalDate.class), rs.getLong(10), rs.getLong(11))))
                .optional().orElse(new StudentSummary(new Sum(0, 0), new OverdueSum(0, 0, 0, null), new PaidSum(0, 0, year), null));
    }

    static final String COLUMNS = "c.id, s.id, s.name, s.photo, u.id, u.name, c.type, md.id, md.name, c.reference_month, c.description, c.amount_cents, c.due_on, "
            + SITUATION + ", p.method, p.paid_at, p.amount_cents, (case when " + SITUATION + " = 'OVERDUE' then " + today("u") + " - c.due_on end), cb.id, cb.name";

    private Row map(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        UUID modality = rs.getObject(8, UUID.class);
        String method = rs.getString(15);
        return new Row(rs.getObject(1, UUID.class), new StudentRef(rs.getObject(2, UUID.class), rs.getString(3), students.photoUrl(rs.getString(4))),
                new Named(rs.getObject(5, UUID.class), rs.getString(6)), rs.getString(7), modality == null ? null : new Named(modality, rs.getString(9)),
                rs.getObject(10, LocalDate.class), rs.getString(11), rs.getLong(12), rs.getObject(13, LocalDate.class), rs.getString(14),
                method == null ? null : new PaymentRef(method, rs.getObject(16, OffsetDateTime.class), rs.getLong(17)), rs.getObject(18, Integer.class),
                rs.getObject(19, UUID.class) == null ? null : new Named(rs.getObject(19, UUID.class), rs.getString(20)));
    }

    /** A linha da lista de uma cobrança (situação calculada hoje); chamar dentro da transação da organização. */
    Row one(UUID org, UUID id) {
        return jdbc.sql("select " + COLUMNS + FROM + "where c.organization_id = :org and c.id = :id").param("org", org).param("id", id)
                .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).query(this::map).single();
    }

    /** RN-MAT-18: a modalidade (alias dado) tem pedido de encerramento aberto; ela não gera mais cobrança. */
    public static String closing(String modality) {
        return "exists (select 1 from portal_request pr where pr.organization_id = " + modality + ".organization_id and pr.enrollment_modality_id = " + modality
                + ".id and pr.kind = 'CLOSURE' and pr.status = 'OPEN')";
    }

    /** RN-MAT-18 (D6): vencimento depois da data do pedido de encerramento aberto (data no fuso da unidade). Aliases {@code c} e {@code u}. */
    private static final String AFTER_REQUEST = "exists (select 1 from portal_request pr where pr.organization_id = c.organization_id and pr.enrollment_modality_id = "
            + "c.enrollment_modality_id and pr.kind = 'CLOSURE' and pr.status = 'OPEN' and c.due_on > (pr.created_at at time zone u.timezone)::date)";

    public record OpenCharge(UUID id, LocalDate referenceMonth, LocalDate dueOn, long amountCents, String status, boolean afterRequest) {}

    /** RN-MAT-17: cobranças em aberto da modalidade, com a situação calculada; chamar dentro da transação da organização. */
    public List<OpenCharge> openOfModality(UUID org, UUID modalityRow) {
        return jdbc.sql("select c.id, c.reference_month, c.due_on, c.amount_cents, " + SITUATION + ", " + AFTER_REQUEST + FROM + "where c.organization_id = :org and c.enrollment_modality_id = :row "
                + "and c.status = 'OPEN' order by c.due_on, c.reference_month, c.id").param("org", org).param("row", modalityRow).param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
                .query((rs, n) -> new OpenCharge(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class), rs.getLong(4), rs.getString(5), rs.getBoolean(6))).list();
    }

    private static String quick(String quick) {
        return switch (quick) {
            case "OVERDUE", "DUE_TODAY" -> SITUATION + " = '" + quick + "'";
            case "IN_REVIEW" -> "c.status = 'IN_REVIEW'";
            default -> PAID_MONTH;
        };
    }

    private void exists(String table, UUID org, UUID id) {
        jdbc.sql("select 1 from " + table + " where organization_id = :org and id = :id").param("org", org).param("id", id).query(Integer.class).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }
}
