package br.com.ctcore.payment;

import br.com.ctcore.billing.Charges;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-COB-08, RF-CPG-03, RF-INI-01, RF-INI-02 (issue 1265): a conta única do dinheiro recebido, para os números baterem entre as telas. Entrou: todo
 * pagamento, confirmado ou estornado, no dia de {@code paid_at}; devolvido: toda linha de {@code payment_refund}, no dia de {@code refunded_at}; os dias no
 * fuso de cada unidade. Recebido = entrou menos devolvido (pode ser negativo). A quantidade é a dos pagamentos que entraram: devolver não a diminui.
 *
 * <p>Só lê, sem transação nem permissão próprias: roda dentro da {@code OrganizationTransactions} de quem chama, que já conferiu o alcance. A
 * organização é filtrada aqui e a RLS vale por baixo.
 */
@Component
public class ReceivedMoney {
    public record Sum(int count, long grossCents, long refundedCents) {
        public static final Sum NONE = new Sum(0, 0, 0);

        public long netCents() {
            return grossCents - refundedCents;
        }
    }

    /** Os períodos relativos a hoje, no fuso de cada unidade (D4 do item 923 para o mês anterior: 31/03 corta em 28/02). */
    public enum Window {
        TODAY(Charges.today("u"), Charges.today("u")),
        MONTH("date_trunc('month', " + Charges.today("u") + ")::date", Charges.today("u")),
        PREVIOUS_MONTH_TO_DATE("(date_trunc('month', " + Charges.today("u") + ") - interval '1 month')::date",
                "(" + Charges.today("u") + " - interval '1 month')::date");

        private final String from;
        private final String to;

        Window(String from, String to) {
            this.from = from;
            this.to = to;
        }
    }

    /** Uma soma por lançador e meio. {@code by} nulo: pagamento sem lançador (portal) ou linha só de devolução ({@code count} zero). */
    public record Line(UUID by, String byName, String method, Sum sum) {}

    private static final String SUMS = "coalesce(sum(m.entries), 0), coalesce(sum(m.gross), 0), coalesce(sum(m.refunded), 0)";

    private final JdbcClient jdbc;

    public ReceivedMoney(@Lazy JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** O período de {@code from} a {@code to}, os dois dias inclusos, somado nas unidades. */
    public Sum between(UUID org, List<UUID> units, LocalDate from, LocalDate to) {
        return jdbc.sql("select " + SUMS + " from (" + movements(":from", ":to") + ") m")
                .param("org", org).param("units", units).param("from", from).param("to", to).query((rs, n) -> sum(rs, 1)).single();
    }

    /** O período em cada unidade; unidade sem movimento não vem no mapa. */
    public Map<UUID, Sum> perUnit(UUID org, List<UUID> units, Window window, Instant now) {
        Map<UUID, Sum> out = new HashMap<>();
        jdbc.sql("select m.unit_id, " + SUMS + " from (" + movements(window.from, window.to) + ") m group by m.unit_id")
                .param("org", org).param("units", units).param("now", OffsetDateTime.ofInstant(now, ZoneOffset.UTC))
                .query((rs, n) -> out.put(rs.getObject(1, UUID.class), sum(rs, 2))).list();
        return out;
    }

    /** O período de uma unidade por lançador e meio, na ordem do pagamento mais recente de cada par; as linhas só de devolução vão ao fim. */
    public List<Line> lines(UUID org, UUID unit, LocalDate from, LocalDate to) {
        return jdbc.sql("select m.by_id, coalesce(nullif(btrim(a.name), ''), a.email), m.method, " + SUMS + " from (" + movements(":from", ":to") + ") m "
                + "left join account a on a.id = m.by_id group by m.by_id, a.name, a.email, m.method "
                + "order by max(m.moved_at) filter (where m.entries = 1) desc nulls last, m.method")
                .param("org", org).param("units", List.of(unit)).param("from", from).param("to", to)
                .query((rs, n) -> new Line(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), sum(rs, 4))).list();
    }

    /**
     * As entradas e as saídas do período, uma linha por pagamento e por devolução. {@code from} e {@code to} são expressões SQL fixas desta classe, nunca texto
     * de fora. A devolução segue o meio do pagamento original e não é de nenhum lançador (D2).
     */
    private static String movements(String from, String to) {
        return "select p.unit_id, p.registered_by_account_id as by_id, p.method, p.paid_at as moved_at, 1 as entries, p.amount_cents as gross, 0 as refunded "
                + "from payment p join unit u on u.organization_id = p.organization_id and u.id = p.unit_id "
                + "where p.organization_id = :org and p.unit_id in (:units) and (p.paid_at at time zone u.timezone)::date between " + from + " and " + to
                + " union all select f.unit_id, cast(null as uuid), p.method, f.refunded_at, 0, 0, f.amount_cents "
                + "from payment_refund f join payment p on p.organization_id = f.organization_id and p.id = f.payment_id "
                + "join unit u on u.organization_id = f.organization_id and u.id = f.unit_id "
                + "where f.organization_id = :org and f.unit_id in (:units) and (f.refunded_at at time zone u.timezone)::date between " + from + " and " + to;
    }

    private static Sum sum(ResultSet rs, int first) throws SQLException {
        return new Sum(rs.getInt(first), rs.getLong(first + 1), rs.getLong(first + 2));
    }
}
