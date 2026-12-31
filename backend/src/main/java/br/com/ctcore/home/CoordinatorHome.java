package br.com.ctcore.home;

import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitScope;
import br.com.ctcore.payment.ReceivedMoney;
import br.com.ctcore.student.PortalShell;
import br.com.ctcore.student.Students;
import br.com.ctcore.trainingclass.TrainingClasses;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INI-01: resumo do Início do Coordenador (alunos, dinheiro do mês e o que pede ação, por unidade). Só leitura, sem dados próprios (RN-INI-01) e sem
 * auditoria. As situações das cobranças são as de {@link Charges}, para os números baterem com a tela de Cobranças (D5).
 */
@Service
public class CoordinatorHome {
    public record UnitView(UUID id, String name, long activeStudents, long receivedCents, long receivedPreviousCents, long overdueCents, long overdueCount,
            long dueTodayCount, long pendingProofs, long blockingSoonCount, long unpaidStudentsCount, long openRequests, long termPendingCount,
            long incompleteCount, long emailProblemCount, long classesWithoutHeadCount) {}

    public record StudentRef(UUID id, String name) {}

    /** RF-LGP-03: pedido de exclusão aberto da organização, com os alunos ligados à conta (sem expor a conta). */
    public record DeletionRequest(UUID id, Instant requestedAt, Instant dueAt, List<StudentRef> students) {}

    /** {@code receivedCents} e {@code receivedPreviousCents} já descontam o devolvido; {@code refundedCents} é o do mês corrente (issue 1265). */
    public record View(long activeStudents, long receivedCents, long receivedPreviousCents, long refundedCents, long monthDueCents, long studentsIn, long studentsOut,
            long overdueCents, long overdueCount, long termPendingCount, long incompleteCount, long emailProblemCount, List<UnitView> units,
            List<DeletionRequest> deletionRequests) {}

    private record Money(long monthDue, long overdue, long overdueCount, long dueToday, long blockingSoon) {}

    private record Flow(long in, long out) {}

    private static final String ACTIVE_ROWS = " from enrollment_modality where organization_id = :org and status = 'ACTIVE' and unit_id in (:units)";

    private static final Money NONE = new Money(0, 0, 0, 0, 0);

    private static final String MONTH_DUE = "(c.status not in ('CANCELED', 'RENEGOTIATED', 'REFUNDED') and date_trunc('month', c.due_on) = date_trunc('month', "
            + Charges.today("u") + "))";

    /**
     * Issue 112: só as cobranças que entram em algum dos números (aberta ou de vencimento perto de hoje), com folga de fuso; sem isso a situação de cada
     * cobrança já feita seria calculada a cada visita. O recebido não sai daqui: é de {@link ReceivedMoney}.
     */
    private static final String MONEY_ROWS = "(c.status = 'OPEN' or c.due_on between cast(:now as date) - 32 and cast(:now as date) + 32)";

    private static final String MONTH_START = "(date_trunc('month', cast(:now as timestamptz) at time zone u.timezone) at time zone u.timezone)";

    /**
     * D6: quem estava ativo no início do mês contra quem está agora, por aluno distinto. A modalidade bloqueada ou pausada hoje fica fora dos dois lados (não há histórico
     * de quando parou), para "início + entradas - saídas = ativos" fechar. Quem entrou com "Já treina aqui" já era aluno: não é entrada (RN-MAT-26).
     */
    private static final String FLOW = "select count(*) filter (where is_now and not was), count(*) filter (where was and not is_now) from ("
            + "select bool_or(em.status = 'ACTIVE') as is_now, bool_or((em.started_at < " + MONTH_START + " or e.already_training) and (em.ended_at is null or em.ended_at >= "
            + MONTH_START + ")) as was from enrollment_modality em join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
            + "join enrollment e on e.organization_id = em.organization_id and e.id = em.enrollment_id "
            + "where em.organization_id = :org and em.unit_id in (:units) and em.status in ('ACTIVE', 'ENDED') group by em.student_id) flow";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final UnitScope scope;
    private final Students students;
    private final TrainingClasses classes;
    private final ReceivedMoney received;
    private final Clock clock;

    public CoordinatorHome(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, UnitScope scope, Students students,
            TrainingClasses classes, ReceivedMoney received, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.scope = scope;
        this.students = students;
        this.classes = classes;
        this.received = received;
        this.clock = clock;
    }

    public View read(AccountPrincipal who) {
        // D1: só o Coordenador.
        if (who == null || who.role() != Role.COORDINATOR) throw new AccessDeniedException("Permission denied");
        List<UnitScope.Reachable> units = scope.reachable(who);
        if (units.isEmpty()) return new View(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, List.of(), transactions.execute(() -> deletionRequests(who.organizationId())));
        Map<String, Object> params = params(who, units);
        PerUnit per = perUnit(who, units);
        return transactions.execute(() -> {
            long distinct = jdbc.sql("select count(distinct student_id)" + ACTIVE_ROWS).params(params).query(Long.class).single();
            Flow flow = jdbc.sql(FLOW).params(params).query((rs, i) -> new Flow(rs.getLong(1), rs.getLong(2))).single();
            List<UnitView> rows = per.units();
            return new View(distinct, rows.stream().mapToLong(UnitView::receivedCents).sum(), rows.stream().mapToLong(UnitView::receivedPreviousCents).sum(),
                    per.refundedCents(), per.monthDueCents(), flow.in(), flow.out(), rows.stream().mapToLong(UnitView::overdueCents).sum(),
                    rows.stream().mapToLong(UnitView::overdueCount).sum(), per.seals()[0], per.seals()[1], per.seals()[2], rows, deletionRequests(who.organizationId()));
        });
    }

    /** Os números de cada unidade, na ordem recebida, e o devolvido e o previsto do mês somados. */
    record PerUnit(List<UnitView> units, long refundedCents, long monthDueCents, long[] seals) {}

    private static final long[] NO_SEALS = new long[3];

    /** Agregados por unidade, também usados pelo Início do Administrador (RF-INI-02). O alcance é conferido por quem chama. */
    PerUnit perUnit(AccountPrincipal who, List<UnitScope.Reachable> units) {
        Map<String, Object> params = params(who, units);
        // O aluno com modalidade em duas unidades é um só na lista: o total (chave nula) não é a soma das unidades.
        Map<UUID, long[]> seals = students.sealTotals(who, units.stream().map(UnitScope.Reachable::id).toList());
        return transactions.execute(() -> {
            Map<UUID, Long> active = counts("select unit_id, count(distinct student_id)" + ACTIVE_ROWS + " group by unit_id", params);
            Map<UUID, Long> requests = counts("select unit_id, count(*) from portal_request where organization_id = :org and status = 'OPEN' "
                    + "and unit_id in (:units) group by unit_id", params);
            // Um item por aluno e envio, como a tela de conferência (RN-COB-14).
            Map<UUID, Long> proofs = counts("select unit_id, count(distinct (student_id, sent_at)) from payment_proof where organization_id = :org "
                    + "and status = 'PENDING' and unit_id in (:units) group by unit_id", params);
            // RN-INA-12 (#1275): só há quem esteja no alerta em academia sem bloqueio por atraso.
            Map<UUID, Long> unpaid = counts("select m.unit_id, count(distinct m.student_id) from enrollment_modality m where m.organization_id = :org "
                    + "and m.unit_id in (:units) and " + Charges.IN_UNPAID_ALERT + " group by m.unit_id", params);
            Map<UUID, Long> withoutHead = classes.withoutActiveHeadByUnit(who.organizationId(), units.stream().map(UnitScope.Reachable::id).toList());
            List<UUID> ids = units.stream().map(UnitScope.Reachable::id).toList();
            Instant now = ((OffsetDateTime) params.get("now")).toInstant();
            Map<UUID, ReceivedMoney.Sum> month = received.perUnit(who.organizationId(), ids, ReceivedMoney.Window.MONTH, now);
            Map<UUID, ReceivedMoney.Sum> previous = received.perUnit(who.organizationId(), ids, ReceivedMoney.Window.PREVIOUS_MONTH_TO_DATE, now);
            Map<UUID, Money> money = new HashMap<>();
            jdbc.sql("select c.unit_id, coalesce(sum(c.amount_cents) filter (where " + MONTH_DUE + "), 0), "
                    + "coalesce(sum(c.amount_cents) filter (where " + Charges.SITUATION + " = 'OVERDUE'), 0), count(*) filter (where " + Charges.SITUATION + " = 'OVERDUE'), "
                    + "count(*) filter (where " + Charges.SITUATION + " = 'DUE_TODAY'), count(*) filter (where " + Charges.blockingSoon() + ")" + Charges.FROM
                    + "left join unit_settings us on us.organization_id = c.organization_id and us.unit_id = c.unit_id "
                    + "left join organization_settings os on os.organization_id = c.organization_id "
                    + "where c.organization_id = :org and c.unit_id in (:units) and " + MONEY_ROWS + " group by c.unit_id")
                    .params(params)
                    .query((rs, i) -> money.put(rs.getObject(1, UUID.class),
                            new Money(rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getLong(5), rs.getLong(6))))
                    .list();
            List<UnitView> rows = units.stream().map(u -> {
                Money m = money.getOrDefault(u.id(), NONE);
                long[] seal = seals.getOrDefault(u.id(), NO_SEALS);
                return new UnitView(u.id(), u.name(), active.getOrDefault(u.id(), 0L), month.getOrDefault(u.id(), ReceivedMoney.Sum.NONE).netCents(),
                        previous.getOrDefault(u.id(), ReceivedMoney.Sum.NONE).netCents(), m.overdue(), m.overdueCount(), m.dueToday(),
                        proofs.getOrDefault(u.id(), 0L), m.blockingSoon(), unpaid.getOrDefault(u.id(), 0L), requests.getOrDefault(u.id(), 0L), seal[0], seal[1], seal[2],
                        withoutHead.getOrDefault(u.id(), 0L));
            }).toList();
            return new PerUnit(rows, month.values().stream().mapToLong(ReceivedMoney.Sum::refundedCents).sum(), money.values().stream().mapToLong(Money::monthDue).sum(),
                    seals.getOrDefault(null, NO_SEALS));
        });
    }

    private Map<String, Object> params(AccountPrincipal who, List<UnitScope.Reachable> units) {
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        params.put("units", units.stream().map(UnitScope.Reachable::id).toList());
        params.put("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
        return params;
    }

    /** RF-LGP-03: não depende da unidade (o pedido é da organização); roda dentro da transação com RLS. */
    private List<DeletionRequest> deletionRequests(UUID org) {
        record Open(UUID id, UUID account, Instant requestedAt, Instant dueAt) {}
        List<Open> open = jdbc.sql("select id, account_id, requested_at, due_at from account_deletion_request where organization_id = :org and status = 'OPEN' order by due_at, id")
                .param("org", org)
                .query((rs, i) -> new Open(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getTimestamp(3).toInstant(), rs.getTimestamp(4).toInstant())).list();
        return open.stream().map(o -> new DeletionRequest(o.id(), o.requestedAt(), o.dueAt(),
                jdbc.sql("select s.id, s.name from student s where " + PortalShell.LINKED + " order by s.name, s.id").param("org", org).param("acc", o.account())
                        .query((rs, i) -> new StudentRef(rs.getObject(1, UUID.class), rs.getString(2))).list())).toList();
    }

    private Map<UUID, Long> counts(String sql, Map<String, Object> params) {
        Map<UUID, Long> out = new HashMap<>();
        jdbc.sql(sql).params(params).query((rs, i) -> out.put(rs.getObject(1, UUID.class), rs.getLong(2))).list();
        return out;
    }
}
