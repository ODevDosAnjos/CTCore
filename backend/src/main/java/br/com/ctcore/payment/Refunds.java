package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PAG-08, RN-PAG-14, RN-PAG-15, RN-PAG-16 (issues 104 e 1005): estorno total ou parcial do pagamento confirmado de uma cobrança paga. O ctcore só registra o
 * dos meios de fora; o online se estorna no provedor, e aqui só é refletido. Cada estorno cancela o recibo vigente; o parcial emite o próximo
 * sufixo (D2, D6). A cobrança fica travada ({@code for update}) do começo ao fim, então dois pedidos nunca devolvem além do líquido.
 */
@Service
public class Refunds {
    public record Input(UUID key, String kind, Long amountCents, String reason, String reasonText) {}

    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private record Paid(UUID id, long amountCents, String method, String providerId, long refundedCents, UUID receipt, int number, String suffix) {
        long net() {
            return amountCents - refundedCents;
        }
    }

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Clock clock;

    public Refunds(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.clock = clock;
    }

    /** R2 a R8: 400 no campo, 403 sem cobranças ou sem a chave de estorno, 404 fora do alcance, 409 na situação, no pagamento online, no total diferente do líquido ou na chave de outra cobrança. */
    public void refund(AccountPrincipal who, UUID chargeId, Input in, String ip) {
        if (who == null || who.role() == null || permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        if (in == null || in.key() == null) throw new ApiValidationException("key", "obrigatório");
        if (!"TOTAL".equals(in.kind()) && !"PARTIAL".equals(in.kind())) throw new ApiValidationException("kind", "TOTAL ou PARTIAL");
        if (in.amountCents() == null || in.amountCents() <= 0) throw new ApiValidationException("amountCents", "maior que zero");
        Clean why = Reasons.validate(Reasons.Context.REFUND, in.reason(), in.reasonText());
        UUID org = who.organizationId();
        try {
            transactions.execute(() -> within(who, org, chargeId, in, why, ip));
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw new ApiStatusException(ErrorCode.CONFLICT); // a chave já é de um estorno que esta sessão não vê
        }
    }

    private Void within(AccountPrincipal who, UUID org, UUID chargeId, Input in, Clean why, String ip) {
        var charge = jdbc.sql("select unit_id, status from charge where id = :id and organization_id = :org for update").param("id", chargeId).param("org", org)
                .query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        UUID unit = charge.getKey();
        if (permissions.grant(who, Permission.COLLECTIONS, unit) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        permissions.require(who, Permission.REFUND, unit); // RN-ACE-32: fora do alcance é 404; sem a chave, 403 e nada é gravado.
        // D4: a chave já usada devolve o painel sem novo estorno; em outra cobrança é conflito.
        var used = jdbc.sql("select charge_id from payment_refund where id = :key").param("key", in.key()).query(UUID.class).optional();
        if (used.isPresent()) {
            if (!used.get().equals(chargeId)) throw new ApiStatusException(ErrorCode.CONFLICT);
            return null;
        }
        if (!"PAID".equals(charge.getValue())) throw new ApiStatusException(ErrorCode.CONFLICT);
        Paid p = paid(org, chargeId).orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
        // RN-PAG-14 (issue 1005): o pagamento online só se estorna no provedor.
        if (p.providerId() != null) throw new ApiStatusException(ErrorCode.CONFLICT);
        long amount = in.amountCents();
        boolean total = "TOTAL".equals(in.kind());
        // D11: no total o valor tem de ser o líquido do momento; no parcial, de 1 centavo até o líquido menos 1.
        if (total && amount != p.net()) throw new ApiStatusException(ErrorCode.CONFLICT);
        if (!total && amount >= p.net()) throw new ApiValidationException("amountCents", "menor que " + p.net());
        if (!total && "Z".equals(p.suffix())) throw new ApiStatusException(ErrorCode.CONFLICT); // ponytail: 26 estornos parciais por pagamento; depois, só o total
        apply(org, chargeId, unit, p, amount, total, "MANAGEMENT", in.key(), why, who.accountId(),
                new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "payment.refunded", ip, null);
        return null;
    }

    /**
     * RN-PAG-16 (D8): o banco deu razão a quem pagou. Dentro da transação do aviso, com a tentativa travada: cada cobrança da tentativa com pagamento
     * confirmado dela devolve o líquido (origem CHARGEBACK, ator sistema) e volta a OPEN; a situação (Pendente, Vence hoje, Em atraso) sai da data.
     */
    void chargeBack(UUID org, UUID attemptId, String providerId) {
        for (UUID chargeId : jdbc.sql("select charge_id from payment_attempt_charge where attempt_id = :a order by charge_id").param("a", attemptId).query(UUID.class).list()) {
            record Charged(UUID unit, LocalDate today) {}
            Charged charged = jdbc.sql("select c.unit_id, (cast(:now as timestamptz) at time zone u.timezone)::date from charge c "
                    + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id where c.id = :id and c.organization_id = :org for update of c")
                    .param("id", chargeId).param("org", org).param("now", OffsetDateTime.now(clock))
                    .query((rs, n) -> new Charged(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class))).single();
            var p = paid(org, chargeId).filter(x -> providerId.equals(x.providerId()) && x.net() > 0);
            if (p.isEmpty()) continue;
            apply(org, chargeId, charged.unit(), p.get(), p.get().net(), true, "CHARGEBACK", UUID.randomUUID(), null, null, SYSTEM, "payment.charged_back", null,
                    charged.today());
            // RN-PAG-16 (#1276, D2): o prazo do bloqueio recomeça hoje; a data que um aviso atrasado tinha empurrado não vale, e o bloqueio volta a pedir aviso (#1275).
            jdbc.sql("update charge set status = 'OPEN', block_from = :today, block_pause_days = 0, block_not_before = null where id = :id")
                    .param("today", charged.today()).param("id", chargeId).update();
        }
    }

    /**
     * RN-PAG-14 (D8 da issue 1005): o provedor devolveu {@code delta} centavos do pagamento, fora o que saiu dos casos dele (issue 1173). Dentro da transação do aviso, com a
     * tentativa travada: abate o líquido das cobranças dele em ordem de vencimento. Total deixa a cobrança Estornada; parcial mantém Paga com recibo novo no líquido.
     */
    void reflect(UUID org, UUID attemptId, String providerPaymentId, long delta) {
        for (UUID chargeId : jdbc.sql("select c.id from payment_attempt_charge pc join charge c on c.id = pc.charge_id where pc.attempt_id = :a order by c.due_on, c.id")
                .param("a", attemptId).query(UUID.class).list()) {
            if (delta <= 0) return;
            UUID unit = jdbc.sql("select unit_id from charge where id = :id and organization_id = :org for update").param("id", chargeId).param("org", org)
                    .query(UUID.class).single();
            var p = paid(org, chargeId).filter(x -> providerPaymentId.equals(x.providerId())).orElse(null);
            if (p == null || p.net() == 0) continue; // a cobrança de valor zero não tem o que devolver
            long amount = Math.min(delta, p.net());
            boolean total = amount == p.net();
            if (!total && "Z".equals(p.suffix())) continue; // ponytail: 26 estornos parciais por pagamento, como na gestão
            apply(org, chargeId, unit, p, amount, total, "PROVIDER", UUID.randomUUID(), null, null, SYSTEM, "payment.refunded", null, null);
            delta -= amount;
        }
    }

    /** O pagamento confirmado da cobrança, o já devolvido, o recibo vigente e o id do provedor quando ele é online (external_id = provedor:cobrança). */
    private java.util.Optional<Paid> paid(UUID org, UUID chargeId) {
        return jdbc.sql("select p.id, p.amount_cents, p.method, pp.provider_payment_id, "
                + "coalesce((select sum(f.amount_cents) from payment_refund f where f.organization_id = p.organization_id and f.payment_id = p.id), 0), r.receipt_id, r.number, r.suffix "
                + "from payment p join payment_latest_receipt r on r.payment_id = p.id "
                + "left join provider_payment pp on pp.organization_id = p.organization_id and p.external_id = pp.provider_payment_id || ':' || p.charge_id "
                + "where p.organization_id = :org and p.charge_id = :id and p.status = 'CONFIRMED'").param("org", org).param("id", chargeId)
                .query((rs, n) -> new Paid(rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3), rs.getString(4), rs.getLong(5), rs.getObject(6, UUID.class),
                        rs.getInt(7), rs.getString(8))).optional();
    }

    private void apply(UUID org, UUID chargeId, UUID unit, Paid p, long amount, boolean total, String origin, UUID id, Clean why, UUID by, AuditActor actor,
            String action, String ip, LocalDate blockFrom) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        UUID created = null;
        String newNumber = null;
        if (!total) {
            String suffix = p.suffix().isEmpty() ? "A" : String.valueOf((char) (p.suffix().charAt(0) + 1));
            String zone = jdbc.sql("select timezone from unit where id = :u").param("u", unit).query(String.class).single();
            String note = "Estorno parcial de " + ReceiptPdf.money(amount) + " em " + DAY.format(now.atZoneSameInstant(ZoneId.of(zone)));
            created = UUID.randomUUID();
            jdbc.sql("insert into receipt (id, organization_id, payment_id, unit_id, number, code, suffix, amount_cents, note) "
                    + "values (:id, :org, :payment, :unit, :number, :code, :suffix, :amount, :note)")
                    .param("id", created).param("org", org).param("payment", p.id()).param("unit", unit).param("number", p.number()).param("code", ReceiptCodes.next())
                    .param("suffix", suffix).param("amount", p.net() - amount).param("note", note).update();
            newNumber = p.number() + "-" + suffix;
        }
        jdbc.sql("insert into payment_refund (id, organization_id, payment_id, charge_id, unit_id, amount_cents, kind, origin, reason_code, reason, refunded_by_account_id, "
                + "refunded_at, canceled_receipt_id, new_receipt_id) values (:id, :org, :payment, :charge, :unit, :amount, :kind, :origin, :code, :reason, :by, :now, :canceled, :created)")
                .param("id", id).param("org", org).param("payment", p.id()).param("charge", chargeId).param("unit", unit).param("amount", amount)
                .param("kind", total ? "TOTAL" : "PARTIAL").param("origin", origin).param("code", why == null ? null : why.code())
                .param("reason", why == null ? null : why.text()).param("by", by, java.sql.Types.OTHER).param("now", now).param("canceled", p.receipt())
                .param("created", created, java.sql.Types.OTHER).update();
        if (total) {
            jdbc.sql("update payment set status = 'REFUNDED' where id = :id").param("id", p.id()).update();
            jdbc.sql("update charge set status = 'REFUNDED' where id = :id").param("id", chargeId).update();
        }
        String canceledNumber = p.suffix().isEmpty() ? String.valueOf(p.number()) : p.number() + "-" + p.suffix();
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("chargeId", chargeId.toString());
        after.put("amountCents", amount);
        after.put("kind", total ? "TOTAL" : "PARTIAL");
        after.put("method", p.method());
        after.put("canceledReceipt", canceledNumber);
        if (newNumber != null) after.put("newReceipt", newNumber);
        if (blockFrom != null) after.put("blockFrom", blockFrom.toString());
        audit.record(AuditEntry.coded(actor, action, "payment", p.id().toString(), unit, Map.of("status", "CONFIRMED", "netCents", p.net()), after, why, ip));
    }
}
