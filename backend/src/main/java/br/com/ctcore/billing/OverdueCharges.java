package br.com.ctcore.billing;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.student.Students;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-COB-06: a lista de cobranças em atraso (mesma regra de "Em atraso" da lista, RN-COB-07, sem juros) e o envio manual de lembrete por e-mail. Só quem tem
 * cobranças completo na unidade (D5, igual a cancelar e renegociar). O envio trava as linhas ({@code for update}), é um pedido só (404 para tudo se alguma
 * cobrança estiver fora do alcance) e devolve o resultado de cada cobrança.
 */
@Service
public class OverdueCharges {
    public record LastReminder(OffsetDateTime at, String channel, String status, String reason) {}

    public record Payer(String name, String phone) {}

    public record Item(UUID id, Charges.StudentRef student, Charges.Named unit, Charges.Named modality, String type, LocalDate referenceMonth, String description,
            long amountCents, LocalDate dueOn, int daysLate, Integer daysToBlock, LastReminder lastReminder, Payer payer) {}

    public record Range(long count, long amountCents) {}

    /** R6: totais do filtro (unidade, busca e faixa); {@code students} conta alunos distintos. */
    public record Totals(long count, long amountCents, long students, Range upTo30, Range over30) {}

    public record OverdueList(List<Item> items, int page, int size, long total, long totalCents, Totals totals) {}

    /** {@code faixa}: UP_TO_30 (até 30 dias de atraso), OVER_30 (mais de 30) ou BLOCKING_SOON (bloqueia nos próximos 5 dias); outro valor é 400. */
    public record Filter(String q, List<UUID> unitId, String faixa) {}

    private static final Totals NO_TOTALS = new Totals(0, 0, 0, new Range(0, 0), new Range(0, 0));

    public record ReminderRequest(List<UUID> chargeIds) {}

    public record Outcome(UUID chargeId, String result) {}

    public record SendResults(List<Outcome> results) {}

    static final int MAX_IDS = 100;
    static final Duration MANUAL_INTERVAL = Duration.ofHours(24);
    /** Mais dias de atraso é vencimento mais antigo: a direção de {@code daysLate} é invertida na ordenação. */
    public static final Set<String> SORT_FIELDS = Set.of("daysLate", "amount", "student");

    /** Dias de atraso pela data do fuso da unidade (aliases {@code c} e {@code u}). */
    private static final String LATE = "(" + Charges.today("u") + " - c.due_on)";

    private static final Map<String, String> FAIXAS = Map.of("UP_TO_30", LATE + " <= 30", "OVER_30", LATE + " > 30", "BLOCKING_SOON", Charges.blockingSoon());

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Students students;
    private final ReminderSender sender;
    private final AuditService audit;
    private final Clock clock;

    public OverdueCharges(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Students students, ReminderSender sender,
            AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.students = students;
        this.sender = sender;
        this.audit = audit;
        this.clock = clock;
    }

    private void requireCollections(AccountPrincipal who) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    public OverdueList list(AccountPrincipal who, Filter f, PageRequest page) {
        requireCollections(who);
        if (f.faixa() != null && !FAIXAS.containsKey(f.faixa())) throw new ApiValidationException("faixa", "inválido");
        List<UUID> wanted = MultiFilter.of("unitId", f.unitId());
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            if (wanted != null) {
                for (UUID id : wanted) {
                    jdbc.sql("select 1 from unit where organization_id = :org and id = :id").param("org", org).param("id", id).query(Integer.class).optional()
                            .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
                }
            }
            boolean admin = who.role() == Role.ADMINISTRATOR;
            Set<UUID> reach = who.units() == null ? Set.of() : who.units();
            // R3: unidade fora do alcance do Administrador some do resultado, sem erro.
            List<UUID> units = admin ? MultiFilter.within(wanted, reach) : wanted;
            if (admin && (reach.isEmpty() || units != null && units.isEmpty())) return new OverdueList(List.of(), page.page(), page.size(), 0, 0, NO_TOTALS);
            Map<String, Object> params = new HashMap<>();
            params.put("org", org);
            params.put("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
            StringBuilder where = new StringBuilder("c.organization_id = :org and " + Charges.overdue("c", "u"));
            if (admin) {
                where.append(" and c.unit_id in (:reach)");
                params.put("reach", reach);
            }
            if (units != null) {
                where.append(" and c.unit_id in (:unit)");
                params.put("unit", units);
            }
            if (f.q() != null && !f.q().isBlank()) {
                where.append(" and s.name_key like :q escape '\\'");
                params.put("q", "%" + Modalities.normalize(f.q()).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            }
            if (f.faixa() != null) where.append(" and ").append(FAIXAS.get(f.faixa()));
            String from = " from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id "
                    + "join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                    + "left join guardian g on g.organization_id = c.organization_id and g.id = " + Charges.payerGuardian("c", "s") + " "
                    + "join unit_settings us on us.organization_id = c.organization_id and us.unit_id = c.unit_id "
                    + "join organization_settings os on os.organization_id = c.organization_id "
                    + "left join enrollment_modality em on em.organization_id = c.organization_id and em.id = c.enrollment_modality_id "
                    + "left join modality md on md.id = em.modality_id "
                    + "left join lateral (select r.created_at, r.channel, r.status, r.reason from charge_reminder r where r.organization_id = c.organization_id "
                    + "and r.charge_id = c.id and r.kind <> 'CHARGE_CREATED' order by r.created_at desc, r.id limit 1) lr on true where " + where;
            Totals totals = jdbc.sql("select count(*), coalesce(sum(c.amount_cents), 0), count(distinct c.student_id), count(*) filter (where " + LATE + " <= 30), "
                    + "coalesce(sum(c.amount_cents) filter (where " + LATE + " <= 30), 0), count(*) filter (where " + LATE + " > 30), "
                    + "coalesce(sum(c.amount_cents) filter (where " + LATE + " > 30), 0)" + from).params(params)
                    .query((rs, n) -> new Totals(rs.getLong(1), rs.getLong(2), rs.getLong(3), new Range(rs.getLong(4), rs.getLong(5)), new Range(rs.getLong(6), rs.getLong(7)))).single();
            long total = totals.count(), totalCents = totals.amountCents();
            var sort = page.sort() == null ? new PageRequest.Sort("daysLate", true) : page.sort();
            String order = switch (sort.field()) {
                case "amount" -> "c.amount_cents" + (sort.desc() ? " desc" : " asc");
                case "student" -> "s.name_key" + (sort.desc() ? " desc" : " asc");
                default -> "c.due_on" + (sort.desc() ? " asc" : " desc");
            };
            params.put("limit", page.size());
            params.put("offset", page.offset());
            List<Item> items = jdbc.sql("select c.id, s.id, s.name, s.photo, u.id, u.name, md.id, md.name, c.type, c.reference_month, c.description, c.amount_cents, c.due_on, "
                    + Charges.today("u") + " - c.due_on, case when " + Charges.BLOCKING_TYPE + " and " + Charges.canBlock("us") + " "
                    + "then greatest(0, " + Charges.BLOCK_DATE + " - " + Charges.today("u") + ") end, lr.created_at, lr.channel, lr.status, lr.reason, coalesce(g.name, s.name), "
                    + Charges.payerPhone("c", "s", "g") + from + " order by " + order + ", c.id limit :limit offset :offset")
                    .params(params).query((rs, n) -> new Item(rs.getObject(1, UUID.class), new Charges.StudentRef(rs.getObject(2, UUID.class), rs.getString(3),
                            students.photoUrl(rs.getString(4))), new Charges.Named(rs.getObject(5, UUID.class), rs.getString(6)),
                            rs.getObject(7) == null ? null : new Charges.Named(rs.getObject(7, UUID.class), rs.getString(8)), rs.getString(9),
                            rs.getObject(10, LocalDate.class), rs.getString(11), rs.getLong(12), rs.getObject(13, LocalDate.class), rs.getInt(14),
                            rs.getObject(15) == null ? null : rs.getInt(15), rs.getObject(16) == null ? null : new LastReminder(rs.getObject(16, OffsetDateTime.class),
                            rs.getString(17), rs.getString(18), rs.getString(19)), new Payer(rs.getString(20), rs.getString(21)))).list();
            return new OverdueList(items, page.page(), page.size(), total, totalCents, totals);
        });
    }

    private record Locked(UUID id, UUID unit, String status, LocalDate dueOn, LocalDate today) {}

    /** R9: um pedido, tudo travado antes; 404 para o pedido inteiro se alguma cobrança não existe ou está fora do alcance. */
    public SendResults send(AccountPrincipal who, List<UUID> chargeIds, String ip) {
        requireCollections(who);
        if (chargeIds == null || chargeIds.isEmpty() || chargeIds.size() > MAX_IDS || chargeIds.contains(null) || new HashSet<>(chargeIds).size() != chargeIds.size()) {
            throw new ApiValidationException("chargeIds", "de 1 a " + MAX_IDS + " cobranças, sem repetir");
        }
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Map<UUID, Locked> found = new HashMap<>();
            jdbc.sql("select c.id, c.unit_id, c.status, c.due_on, " + Charges.today("u") + " from charge c join unit u on u.organization_id = c.organization_id "
                    + "and u.id = c.unit_id where c.organization_id = :org and c.id in (:ids) order by c.id for update of c").param("org", org).param("ids", chargeIds)
                    .param("now", now)
                    .query((rs, n) -> new Locked(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getObject(4, LocalDate.class),
                            rs.getObject(5, LocalDate.class))).list().forEach(l -> found.put(l.id(), l));
            if (found.size() != chargeIds.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            for (Locked l : found.values()) {
                if (permissions.grant(who, Permission.COLLECTIONS, l.unit()) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            }
            // RN-COB-17: consulta à parte, depois da trava, para ver o lembrete que outro pedido gravou enquanto este esperava.
            Set<UUID> recent = new HashSet<>(jdbc.sql("select charge_id from charge_reminder where organization_id = :org and charge_id in (:ids) and kind = 'MANUAL' "
                    + "and status = 'SENT' and created_at > :since").param("org", org).param("ids", chargeIds).param("since", now.minus(MANUAL_INTERVAL)).query(UUID.class).list());
            List<Outcome> results = new ArrayList<>();
            for (UUID id : chargeIds) {
                Locked l = found.get(id);
                if (!"OPEN".equals(l.status())) {
                    results.add(new Outcome(id, "NOT_OPEN"));
                } else if (recent.contains(id)) {
                    results.add(new Outcome(id, "RECENT"));
                } else {
                    var result = sender.send(org, id, "MANUAL", null, ReminderSender.template(l.today(), l.dueOn()), who.accountId(), null);
                    audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "charge.reminder_sent", "charge", id.toString(),
                            l.unit(), Map.of(), Map.of("channel", "EMAIL", "result", result.name()), null, ip));
                    results.add(new Outcome(id, result.name()));
                }
            }
            return new SendResults(results);
        });
    }
}
