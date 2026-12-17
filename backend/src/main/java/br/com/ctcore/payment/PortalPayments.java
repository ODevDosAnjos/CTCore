package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.student.PortalFinance;
import br.com.ctcore.student.PortalTerms;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-PAG-02 (RN-COB-14, RN-PAG-04a, RN-PAG-05, RN-PAG-17, RN-COB-21): pagamento online pelo portal. Quem paga ({@link PortalTerms#requirePayer}) consulta as
 * opções (total único, sem taxa, e os meios da 1.0 ligados na unidade) e inicia a tentativa ({@link PaymentAttempts}); o link dos e-mails mostra a situação da cobrança.
 */
@Service
public class PortalPayments {
    /** Meios da 1.0 oferecidos no portal, nesta ordem; boleto e débito automático ficam de fora (RNF-57). */
    private static final List<String> METHODS = List.of("PIX", "CREDIT_CARD", "DEBIT_CARD");
    private static final Logger LOG = LoggerFactory.getLogger(PortalPayments.class);
    /** RN-PAG-08: tamanho máximo do código de uso único do cartão. */
    private static final int CARD_TOKEN_MAX = 200;

    public record Unit(UUID id, String name) {}

    public record Item(UUID chargeId, UUID studentId, String studentName, String referenceLabel, LocalDate dueOn, long amountCents) {}

    public record Options(boolean online, Unit unit, long totalCents, List<String> methods, List<Item> charges) {}

    /**
     * {@code pixCode} e {@code expiresAt}: só no Pix (RN-PAG-06); nulos no cartão. {@code paidAt}, {@code timezone} (da unidade) e {@code receipts} (RF-PAG-06,
     * issue 102): só na tentativa aprovada, com as cobranças baixadas por ela; nulos e lista vazia nas demais.
     */
    public record Started(UUID id, String status, String method, long amountCents, String pixCode, OffsetDateTime expiresAt, OffsetDateTime paidAt, String timezone,
            List<Receipt> receipts) {
        static Started of(PaymentAttempts.Attempt a) {
            return new Started(a.id(), a.status(), a.method(), a.amountCents(), a.pixCode(), a.expiresAt(), null, null, List.of());
        }
    }

    public record Receipt(UUID chargeId, String reference, int number, String code, String suffix) {}

    private record Paid(Receipt receipt, OffsetDateTime paidAt, String timezone) {}

    public record Link(UUID id, UUID studentId, String status, boolean canPay, PortalFinance.Receipt receipt) {}

    private record Charge(Item item, UUID unitId, String unit, String status) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PortalTerms terms;
    private final PaymentAttempts attempts;
    private final PaymentGateway gateway;
    private final PaymentConfirmations confirmations;

    public PortalPayments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PortalTerms terms, PaymentAttempts attempts, PaymentGateway gateway,
            PaymentConfirmations confirmations) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.terms = terms;
        this.attempts = attempts;
        this.gateway = gateway;
        this.confirmations = confirmations;
    }

    public Options options(AccountPrincipal who, List<UUID> ids) {
        terms.requireAccepted(who);
        List<UUID> sorted = PaymentProofs.selection(ids, "ids");
        return transactions.execute(() -> {
            List<Charge> all = payable(who, sorted, "ids");
            List<String> methods = methods(who.organizationId(), all.get(0).unitId());
            return new Options(!methods.isEmpty(), new Unit(all.get(0).unitId(), all.get(0).unit()), all.stream().mapToLong(c -> c.item().amountCents()).sum(), methods,
                    all.stream().map(Charge::item).toList());
        });
    }

    /**
     * A tentativa nasce só depois de conferido o pagador de cada cobrança; o valor é sempre recalculado no servidor (o corpo não traz valor). Cartão (RF-PAG-04,
     * issue 100, D3 e D4): exige {@code cardToken}, que só vai ao provedor; logo depois de criar, consulta o provedor e aplica a resposta, como o aviso. Se a
     * consulta falhar, a tentativa fica Criada para o aviso ou a conciliação.
     */
    public Started start(AccountPrincipal who, UUID id, List<UUID> chargeIds, String method, String cardToken, String ip) {
        terms.requireAccepted(who);
        if (id == null) throw new ApiValidationException("id", "obrigatório");
        if (method == null || !METHODS.contains(method)) throw new ApiValidationException("method", "valor inválido");
        boolean card = !"PIX".equals(method);
        if (card && (cardToken == null || cardToken.isBlank() || cardToken.length() > CARD_TOKEN_MAX)) throw new ApiValidationException("cardToken", "valor inválido");
        if (!card && cardToken != null) throw new ApiValidationException("cardToken", "só no cartão");
        List<UUID> sorted = PaymentProofs.selection(chargeIds, "chargeIds");
        // O mesmo id repete a resposta, mesmo com as cobranças já pagas por ele (cartão aprovado na hora).
        boolean exists = transactions.execute(() -> jdbc.sql("select count(*) > 0 from payment_attempt where id = :id and organization_id = :org")
                .param("id", id).param("org", who.organizationId()).query(Boolean.class).single());
        if (exists) return status(who, id);
        UUID unit = transactions.execute(() -> payable(who, sorted, "chargeIds").get(0).unitId());
        var a = attempts.start(who.organizationId(), unit, sorted, method, id, new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), ip, cardToken);
        if (!card || !"CREATED".equals(a.status())) return Started.of(a);
        try {
            confirmations.apply(who.organizationId(), a.providerId());
        } catch (RuntimeException e) {
            // Sem o código do cartão no log (RN-PAG-08).
            LOG.warn("card payment consult failed org={} attempt={} cause={}", who.organizationId(), a.id(), e.getClass().getSimpleName());
        }
        return status(who, id);
    }

    /**
     * RF-PAG-03, RN-PAG-06, RN-PAG-10 (issue 99, D4): situação de uma tentativa para quem paga todas as cobranças dela. Só lê o nosso registro, atualizado pelo aviso e
     * pela conciliação; não chama o provedor nem audita. 404 para inexistente, de outra organização ou de aluno não ligado; 403 para quem não paga.
     */
    public Started status(AccountPrincipal who, UUID id) {
        terms.requireAccepted(who);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Started s = jdbc.sql("select id, status, method, amount_cents, pix_code, expires_at from payment_attempt where id = :id and organization_id = :org")
                    .param("id", id).param("org", org)
                    .query((rs, n) -> new Started(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getLong(4), rs.getString(5),
                            rs.getObject(6, OffsetDateTime.class), null, null, List.of()))
                    .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            List<UUID> students = jdbc.sql("select distinct c.student_id from payment_attempt_charge pc join charge c on c.organization_id = pc.organization_id "
                    + "and c.id = pc.charge_id where pc.organization_id = :org and pc.attempt_id = :id").param("org", org).param("id", id).query(UUID.class).list();
            for (UUID student : students) terms.requirePayer(who, student);
            if (!"APPROVED".equals(s.status())) return s;
            // RF-PAG-06 (issue 102, D5): só os pagamentos desta tentativa (external_id), então a cobrança paga por outro meio (duplicidade) não aparece.
            List<Paid> paid = jdbc.sql("select p.charge_id, " + PortalFinance.REFERENCE + ", r.number, r.code, p.paid_at, u.timezone, r.suffix from payment_attempt pa "
                    + "join payment_attempt_charge pc on pc.organization_id = pa.organization_id and pc.attempt_id = pa.id "
                    + "join payment p on p.organization_id = pa.organization_id and p.charge_id = pc.charge_id and p.external_id = pa.provider_id || ':' || pc.charge_id "
                    + "join payment_latest_receipt r on r.organization_id = p.organization_id and r.payment_id = p.id "
                    + "join charge c on c.organization_id = p.organization_id and c.id = p.charge_id" + PortalFinance.JOIN
                    + "join unit u on u.organization_id = pa.organization_id and u.id = pa.unit_id where pa.organization_id = :org and pa.id = :id order by 2, r.number")
                    .param("org", org).param("id", id)
                    .query((rs, n) -> new Paid(new Receipt(rs.getObject(1, UUID.class), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(7)), rs.getObject(5, OffsetDateTime.class),
                            rs.getString(6))).list();
            if (paid.isEmpty()) return s;
            return new Started(s.id(), s.status(), s.method(), s.amountCents(), s.pixCode(), s.expiresAt(), paid.get(0).paidAt(), paid.get(0).timezone(),
                    paid.stream().map(Paid::receipt).toList());
        });
    }

    /** RN-COB-21: situação da cobrança do link do e-mail, para qualquer conta ligada ao aluno; 404 fora do vínculo (igual a inexistente). */
    public Link link(AccountPrincipal who, UUID chargeId) {
        terms.requireAccepted(who);
        return transactions.execute(() -> {
            Charge c = charge(who.organizationId(), chargeId);
            UUID student = c.item().studentId();
            if (!terms.linked(who, student)) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            String status = switch (c.status()) {
                case "OPEN", "IN_REVIEW", "PAID" -> c.status();
                default -> "CLOSED";
            };
            PortalFinance.Receipt receipt = "PAID".equals(status) ? jdbc.sql("select r.number, r.code, r.suffix from payment p join payment_latest_receipt r on r.organization_id = p.organization_id "
                    + "and r.payment_id = p.id where p.organization_id = :org and p.charge_id = :id order by (p.status = 'CONFIRMED') desc, p.paid_at desc limit 1")
                    .param("org", who.organizationId()).param("id", chargeId).query((rs, n) -> new PortalFinance.Receipt(rs.getInt(1), rs.getString(2), rs.getString(3))).optional().orElse(null)
                    : null;
            return new Link(chargeId, student, status, "OPEN".equals(status) && terms.pays(who, student), receipt);
        });
    }

    /** Dentro da transação: 404 fora do vínculo, 403 sem direito de pagar, 409 fora de aberta, 422 em {@code field} se de unidades diferentes. */
    private List<Charge> payable(AccountPrincipal who, List<UUID> sorted, String field) {
        List<Charge> all = new ArrayList<>();
        for (UUID id : sorted) {
            Charge c = charge(who.organizationId(), id);
            terms.requirePayer(who, c.item().studentId());
            if (!"OPEN".equals(c.status())) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
            all.add(c);
        }
        if (all.stream().map(Charge::unitId).distinct().count() > 1) {
            throw new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field(field, "cobranças de unidades diferentes")));
        }
        return all;
    }

    private Charge charge(UUID org, UUID id) {
        return jdbc.sql("select c.id, c.student_id, s.name, " + PortalFinance.REFERENCE + ", c.due_on, c.amount_cents, c.unit_id, u.name, c.status from charge c "
                + "join student s on s.organization_id = c.organization_id and s.id = c.student_id join unit u on u.organization_id = c.organization_id and u.id = c.unit_id"
                + PortalFinance.JOIN + "where c.id = :id and c.organization_id = :org")
                .param("id", id).param("org", org)
                .query((rs, n) -> new Charge(new Item(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4), rs.getObject(5, LocalDate.class),
                        rs.getLong(6)), rs.getObject(7, UUID.class), rs.getString(8), rs.getString(9)))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    /** RN-PAG-17, RN-PAG-04a (D5): vazio com o provedor desligado, a unidade não conectada ou nenhum meio da 1.0 ligado. */
    private List<String> methods(UUID org, UUID unit) {
        if (!gateway.isEnabled()) return List.of();
        return jdbc.sql("select coalesce(btrim(payment_account_reference), '') <> '', online_pix_enabled, online_credit_card_enabled, online_debit_card_enabled "
                + "from unit_settings where unit_id = :u and organization_id = :org").param("u", unit).param("org", org)
                .query((rs, n) -> {
                    List<String> on = new ArrayList<>();
                    if (!rs.getBoolean(1)) return on;
                    for (int i = 0; i < METHODS.size(); i++) if (rs.getBoolean(i + 2)) on.add(METHODS.get(i));
                    return on;
                }).optional().orElse(List.of());
    }
}
