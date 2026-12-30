package br.com.ctcore.payable;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-CPG-01 (RN-CPG-01, RN-CPG-04): leitura das contas a pagar. Coordenador vê todas as unidades; Administrador, as do alcance dele; os demais perfis têm 403.
 * "Vencida" nunca é gravada: sai da data da unidade na hora da leitura. A chave do comprovante nunca sai; só a URL assinada.
 */
@Service
public class Payables {
    private static final Logger LOG = LoggerFactory.getLogger(Payables.class);
    private static final Set<String> STATUSES = Set.of("PAYABLE", "OVERDUE", "PAID", "CANCELED");
    static final String TODAY = "(cast(:now as timestamptz) at time zone u.timezone)::date";

    public record Payable(UUID id, UUID unitId, String unitName, String description, String category, String categoryText, UUID teacherId, String teacherName, Long amountCents,
            Long referenceAmountCents, LocalDate dueOn, String status, String kind, String observation, UUID recurrenceId, boolean recurrenceActive, UUID sourcePayableId,
            LocalDate paidOn, String method, String receiptUrl, String paidBy, Instant paidAt, String cancelReason, String cancelReasonText, String canceledBy,
            Instant canceledAt, String createdBy, Instant createdAt) {}

    /** RN-CPG-07: um pagamento desfeito, como era quando foi registrado. */
    public record UndonePayment(UUID id, long amountCents, LocalDate paidOn, String method, String receiptUrl, String paidBy, Instant paidAt, String reason, String reasonText,
            String undoneBy, Instant undoneAt) {}

    /** O detalhe: a conta e os pagamentos desfeitos dela, do mais novo para o mais antigo. */
    public record PayableDetail(@JsonUnwrapped Payable payable, List<UndonePayment> undonePayments) {}

    public record Counts(long payable, long overdue, long paidThisMonth, long all) {}

    public record PayableList(List<Payable> items, int page, int size, long total, Counts counts, long totalCents) {}

    private static final String JOIN = "from payable p join unit u on u.organization_id = p.organization_id and u.id = p.unit_id ";
    private static final String SELECT = "select p.id, p.unit_id, u.name, p.description, p.category, p.category_text, p.teacher_id, t.name, p.amount_cents, p.reference_amount_cents, p.due_on, "
            + "case when p.status = 'PAYABLE' and p.due_on < " + TODAY + " then 'OVERDUE' else p.status end, p.kind, p.observation, p.recurrence_id, p.recurrence_active, "
            + "p.source_payable_id, p.paid_on, p.payment_method, p.receipt_file_key, pa.name, p.paid_at, p.cancel_reason, p.cancel_reason_text, ca.name, p.canceled_at, cr.name, p.created_at "
            + "from payable p join unit u on u.organization_id = p.organization_id and u.id = p.unit_id "
            + "left join teacher t on t.organization_id = p.organization_id and t.id = p.teacher_id "
            + "left join account pa on pa.id = p.paid_by_account_id left join account ca on ca.id = p.canceled_by_account_id left join account cr on cr.id = p.created_by_account_id ";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final FileStorage storage;
    private final Clock clock;

    public Payables(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, FileStorage storage, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.storage = storage;
        this.clock = clock;
    }

    /** RN-CPG-01: Coordenador e Administrador (cobranças na unidade); Professor, Aluno e Responsável: 403. */
    void requireManager(AccountPrincipal who) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
    }

    /** A data de hoje no fuso da unidade. */
    LocalDate today(UUID org, UUID unit) {
        return jdbc.sql("select " + TODAY + " from unit u where u.organization_id = :org and u.id = :unit").param("now", now()).param("org", org).param("unit", unit)
                .query(LocalDate.class).single();
    }

    OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** URL assinada do comprovante; nula sem comprovante ou se o arquivo sumiu. */
    private String receiptUrl(String key) {
        try {
            return key == null ? null : storage.readUrl(key);
        } catch (FileStorage.NotFound e) {
            LOG.warn("Payable receipt file is missing from storage");
            return null;
        }
    }

    private Payable map(ResultSet rs) throws SQLException {
        String receipt = receiptUrl(rs.getString(20));
        return new Payable(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getObject(7, UUID.class),
                rs.getString(8), rs.getObject(9, Long.class), rs.getObject(10, Long.class), rs.getObject(11, LocalDate.class), rs.getString(12), rs.getString(13), rs.getString(14),
                rs.getObject(15, UUID.class), rs.getBoolean(16), rs.getObject(17, UUID.class), rs.getObject(18, LocalDate.class), rs.getString(19), receipt, rs.getString(21),
                instant(rs, 22), rs.getString(23), rs.getString(24), rs.getString(25), instant(rs, 26), rs.getString(27), instant(rs, 28));
    }

    static Instant instant(ResultSet rs, int column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    private static void periodClause(Map<String, Object> params, StringBuilder where, String column, String name, LocalDate from, LocalDate to) {
        if (from != null) {
            where.append(" and ").append(column).append(" >= :").append(name).append("From");
            params.put(name + "From", from);
        }
        if (to != null) {
            where.append(" and ").append(column).append(" <= :").append(name).append("To");
            params.put(name + "To", to);
        }
    }

    /** Todas as contas do filtro, das mais recentes (cadastro) para as mais antigas, com as contagens por aba e o total em centavos. */
    public PayableList list(AccountPrincipal who, UUID unitId, List<String> categories, String status, String dueFrom, String dueTo, String paidFrom, String paidTo, PageRequest page) {
        requireManager(who);
        List<String> category = MultiFilter.of("category", categories);
        if (category != null && !PayableRules.CATEGORIES.containsAll(category)) throw new ApiValidationException("category", "categoria inválida");
        if (status != null && !STATUSES.contains(status)) throw new ApiValidationException("status", "situação inválida");
        LocalDate dueA = MultiFilter.date("dueFrom", dueFrom), dueB = MultiFilter.date("dueTo", dueTo), paidA = MultiFilter.date("paidFrom", paidFrom), paidB = MultiFilter.date("paidTo", paidTo);
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        // RN-CPG-01: unidade fora do alcance do Administrador some do resultado, sem erro.
        if (admin && (reach.isEmpty() || unitId != null && !reach.contains(unitId))) return new PayableList(List.of(), page.page(), page.size(), 0, new Counts(0, 0, 0, 0), 0);
        return transactions.execute(() -> {
            Map<String, Object> params = new HashMap<>();
            params.put("org", who.organizationId());
            params.put("now", now());
            StringBuilder where = new StringBuilder("where p.organization_id = :org");
            if (admin) {
                where.append(" and p.unit_id in (:reach)");
                params.put("reach", reach);
            }
            if (unitId != null) {
                where.append(" and p.unit_id = :unit");
                params.put("unit", unitId);
            }
            if (category != null) {
                where.append(" and p.category in (:category)");
                params.put("category", category);
            }
            periodClause(params, where, "p.due_on", "due", dueA, dueB);
            periodClause(params, where, "p.paid_on", "paid", paidA, paidB);
            // As contagens das abas ignoram a aba escolhida (situação); a lista e o total a respeitam.
            Counts counts = jdbc.sql("select count(*) filter (where p.status = 'PAYABLE' and p.due_on >= " + TODAY + "), count(*) filter (where p.status = 'PAYABLE' and p.due_on < " + TODAY
                    + "), count(*) filter (where p.status = 'PAID' and date_trunc('month', p.paid_on) = date_trunc('month', " + TODAY + ")), count(*) " + JOIN + where)
                    .params(params).query((rs, n) -> new Counts(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4))).single();
            if (status != null) {
                where.append(switch (status) {
                    case "PAYABLE" -> " and p.status = 'PAYABLE' and p.due_on >= " + TODAY;
                    case "OVERDUE" -> " and p.status = 'PAYABLE' and p.due_on < " + TODAY;
                    default -> " and p.status = '" + status + "'";
                });
            }
            long[] sums = jdbc.sql("select count(*), coalesce(sum(p.amount_cents), 0) " + JOIN + where).params(params).query((rs, n) -> new long[] {rs.getLong(1), rs.getLong(2)}).single();
            params.put("limit", page.size());
            params.put("offset", page.offset());
            List<Payable> items = jdbc.sql(SELECT + where + " order by p.created_at desc, p.id desc limit :limit offset :offset").params(params).query((rs, n) -> map(rs)).list();
            return new PayableList(items, page.page(), page.size(), sums[0], counts, sums[1]);
        });
    }

    /** Dentro da transação: 404 se a conta não existe na organização ou fica fora do alcance de quem pede. */
    Payable one(AccountPrincipal who, UUID id) {
        Payable found = jdbc.sql(SELECT + "where p.organization_id = :org and p.id = :id").param("now", now()).param("org", who.organizationId()).param("id", id)
                .query((rs, n) -> map(rs)).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (permissions.grant(who, Permission.COLLECTIONS, found.unitId()) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        return found;
    }

    public PayableDetail get(AccountPrincipal who, UUID id) {
        requireManager(who);
        return transactions.execute(() -> new PayableDetail(one(who, id), undone(who.organizationId(), id)));
    }

    /** O alcance já foi conferido na conta ({@link #one}). */
    private List<UndonePayment> undone(UUID org, UUID payableId) {
        return jdbc.sql("select x.id, x.amount_cents, x.paid_on, x.payment_method, x.receipt_file_key, pa.name, x.paid_at, x.reason, x.reason_text, ub.name, x.undone_at "
                + "from payable_undone_payment x left join account pa on pa.id = x.paid_by_account_id left join account ub on ub.id = x.undone_by_account_id "
                + "where x.organization_id = :org and x.payable_id = :id order by x.undone_at desc, x.id")
                .param("org", org).param("id", payableId)
                .query((rs, n) -> new UndonePayment(rs.getObject(1, UUID.class), rs.getLong(2), rs.getObject(3, LocalDate.class), rs.getString(4), receiptUrl(rs.getString(5)),
                        rs.getString(6), instant(rs, 7), rs.getString(8), rs.getString(9), rs.getString(10), instant(rs, 11)))
                .list();
    }
}
