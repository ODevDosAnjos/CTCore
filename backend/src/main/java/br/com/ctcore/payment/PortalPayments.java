package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.student.PortalFinance;
import br.com.ctcore.student.PortalTerms;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-PAG-02 (RN-COB-14, RN-PAG-04a, RN-PAG-05, RN-PAG-17, RN-COB-21): pagamento online pelo portal. Quem paga ({@link PortalTerms#requirePayer}) consulta as
 * opções (total único, sem taxa) e inicia a tentativa ({@link PaymentAttempts}), que leva à página do provedor; o link dos e-mails mostra a situação da cobrança.
 */
@Service
public class PortalPayments {
    public record Unit(UUID id, String name) {}

    public record Item(UUID chargeId, UUID studentId, String studentName, String referenceLabel, LocalDate dueOn, long amountCents,
            boolean paymentUnderReview) {}

    /** {@code returns} (#1276): as modalidades bloqueadas que o pagamento traz de volta. {@code pendingBoleto}: já há boleto gerado e a vencer para alguma das cobranças (R9: avisar para não pagar duas vezes). */
    public record Options(boolean online, Unit unit, long totalCents, List<Item> charges, PortalFinance.Boleto pendingBoleto,
            List<br.com.ctcore.billing.ReturnCharges.ReturnLine> returns) {}

    /**
     * O que a tela mostra na volta da página do provedor (R14). Issue 1187, só no portal: {@code UNDER_REVIEW}, dinheiro que entrou e não deu baixa, no todo ou em parte
     * (RN-PAG-19); {@code REFUNDED}, dinheiro que voltou a quem pagou.
     */
    public enum Outcome { PAID, WAITING, NOT_COMPLETED, UNDER_REVIEW, REFUNDED }

    /**
     * {@code method}: o meio escolhido na página, só depois de confirmado ou recusado. {@code boleto}: só com boleto gerado e a vencer. {@code paidAt},
     * {@code timezone} (da unidade) e {@code receipts} (RF-PAG-06, issue 102): só com baixa confirmada da tentativa, com as cobranças baixadas por ela; nulos e lista
     * vazia nas demais.
     */
    public record Started(UUID id, String status, Outcome result, String method, long amountCents, String checkoutUrl, OffsetDateTime expiresAt,
            PortalFinance.Boleto boleto, OffsetDateTime paidAt, String timezone, List<Receipt> receipts) {
        private Started as(Outcome other) {
            return new Started(id, status, other, method, amountCents, checkoutUrl, expiresAt, boleto, paidAt, timezone, receipts);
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
    private final br.com.ctcore.deactivation.Reactivation reactivation;
    private final Clock clock;

    public PortalPayments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PortalTerms terms, PaymentAttempts attempts, PaymentGateway gateway,
            br.com.ctcore.deactivation.Reactivation reactivation, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.terms = terms;
        this.attempts = attempts;
        this.gateway = gateway;
        this.reactivation = reactivation;
        this.clock = clock;
    }

    public Options options(AccountPrincipal who, List<UUID> ids) {
        terms.requireAccepted(who);
        List<UUID> sorted = PaymentProofs.selection(ids, "ids");
        return transactions.execute(() -> {
            List<Charge> all = payable(who, sorted);
            UUID org = who.organizationId();
            return new Options(online(org, all.get(0).unitId()), new Unit(all.get(0).unitId(), all.get(0).unit()), all.stream().mapToLong(c -> c.item().amountCents()).sum(),
                    all.stream().map(Charge::item).toList(), pendingBoleto(org, sorted), reactivation.ifPaid(org, sorted));
        });
    }

    /**
     * A tentativa nasce só depois de conferido o pagador de cada cobrança; o valor é sempre recalculado no servidor (o corpo não traz valor). A resposta leva o
     * endereço da página do provedor ({@code checkoutUrl}); o id devolvido é o do link reaproveitado, quando há um válido.
     */
    public Started start(AccountPrincipal who, UUID id, List<UUID> chargeIds, String ip) {
        terms.requireAccepted(who);
        if (id == null) throw new ApiValidationException("id", "obrigatório");
        List<UUID> sorted = PaymentProofs.selection(chargeIds, "chargeIds");
        // O mesmo id repete a resposta, mesmo com as cobranças já pagas por ele. Sem o link gravado, segue para criá-lo.
        boolean done = transactions.execute(() -> jdbc.sql("select count(*) > 0 from payment_attempt where id = :id and organization_id = :org "
                + "and (provider_id is not null or status <> 'CREATED')").param("id", id).param("org", who.organizationId()).query(Boolean.class).single());
        if (done) return status(who, id);
        UUID unit = transactions.execute(() -> payable(who, sorted).get(0).unitId());
        var a = attempts.start(who.organizationId(), unit, sorted, id, new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), ip);
        return status(who, a.id());
    }

    /**
     * RF-PAG-03, RN-PAG-06, RN-PAG-10 (issue 99, D4): situação de uma tentativa para quem paga todas as cobranças dela. Só lê o nosso registro, atualizado pelo aviso e
     * pela conciliação; não chama o provedor nem audita. 404 para inexistente, de outra organização ou de aluno não ligado; 403 para quem não paga.
     */
    public Started status(AccountPrincipal who, UUID id) {
        terms.requireAccepted(who);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            OffsetDateTime now = OffsetDateTime.now(clock);
            Started s = jdbc.sql("select a.id, a.status, a.method, a.amount_cents, a.checkout_url, a.expires_at, "
                    + "exists (select 1 from provider_payment pp where pp.reference = a.id and pp.status = 'PENDING'), "
                    + "exists (select 1 from provider_payment pp where pp.reference = a.id and pp.status = 'REFUSED'), "
                    + "a.status = 'CREATED' and " + PortalFinance.outdated("a.id") + " "
                    + "from payment_attempt a where a.id = :id and a.organization_id = :org")
                    .param("id", id).param("org", org)
                    .query((rs, n) -> new Started(rs.getObject(1, UUID.class), rs.getString(2), outcome(rs.getString(2), rs.getBoolean(7), rs.getBoolean(8)), rs.getString(3),
                            rs.getLong(4), rs.getBoolean(9) ? null : rs.getString(5), rs.getObject(6, OffsetDateTime.class), null, null, null, List.of()))
                    .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            List<UUID> students = jdbc.sql("select distinct c.student_id from payment_attempt_charge pc join charge c on c.organization_id = pc.organization_id "
                    + "and c.id = pc.charge_id where pc.organization_id = :org and pc.attempt_id = :id").param("org", org).param("id", id).query(UUID.class).list();
            for (UUID student : students) terms.requirePayer(who, student);
            if ("CREATED".equals(s.status())) {
                PortalFinance.Boleto boleto = jdbc.sql("select pp.boleto_due_on, pp.boleto_url, " + PortalFinance.outdated("pp.reference") + " from provider_payment pp join unit u on u.id = pp.unit_id "
                        + "where pp.reference = :id and pp.organization_id = :org and pp.status = 'PENDING' "
                        + "and pp.boleto_due_on >= (cast(:now as timestamptz) at time zone u.timezone)::date order by pp.boleto_due_on desc, pp.provider_payment_id limit 1")
                        .param("id", id).param("org", org).param("now", now).query((rs, n) -> PortalFinance.Boleto.of(rs.getObject(1, LocalDate.class), rs.getString(2), rs.getBoolean(3)))
                        .optional().orElse(null);
                return new Started(s.id(), s.status(), result(org, s, false), s.method(), s.amountCents(), s.checkoutUrl(), s.expiresAt(), boleto, null, null, List.of());
            }
            if (!"APPROVED".equals(s.status()) && !"DISPUTED".equals(s.status())) return s.as(result(org, s, false));
            // RF-PAG-06 (issue 102, D5): só os pagamentos desta tentativa (external_id), então a cobrança paga por outro meio (duplicidade) não aparece.
            List<Paid> paid = jdbc.sql("select p.charge_id, " + PortalFinance.REFERENCE + ", r.number, r.code, p.paid_at, u.timezone, r.suffix from payment_attempt pa "
                    + "join payment_attempt_charge pc on pc.organization_id = pa.organization_id and pc.attempt_id = pa.id "
                    + "join provider_payment pp on pp.organization_id = pa.organization_id and pp.reference = pa.id "
                    + "join payment p on p.organization_id = pa.organization_id and p.charge_id = pc.charge_id and p.external_id = pp.provider_payment_id || ':' || pc.charge_id "
                    + "join payment_latest_receipt r on r.organization_id = p.organization_id and r.payment_id = p.id "
                    + "join charge c on c.organization_id = p.organization_id and c.id = p.charge_id" + PortalFinance.JOIN
                    + "join unit u on u.organization_id = pa.organization_id and u.id = pa.unit_id where pa.organization_id = :org and pa.id = :id and p.status = 'CONFIRMED' order by 2, r.number")
                    .param("org", org).param("id", id)
                    .query((rs, n) -> new Paid(new Receipt(rs.getObject(1, UUID.class), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(7)), rs.getObject(5, OffsetDateTime.class),
                            rs.getString(6))).list();
            if (paid.isEmpty()) return s.as(result(org, s, false));
            return new Started(s.id(), s.status(), result(org, s, true), s.method(), s.amountCents(), s.checkoutUrl(), s.expiresAt(), null, paid.get(0).paidAt(), paid.get(0).timezone(),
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

    /** Dentro da transação: 404 fora do vínculo, 403 sem direito de pagar, 409 fora de aberta. */
    private List<Charge> payable(AccountPrincipal who, List<UUID> sorted) {
        List<Charge> all = new ArrayList<>();
        for (UUID id : sorted) {
            Charge c = charge(who.organizationId(), id);
            terms.requirePayer(who, c.item().studentId());
            if (!"OPEN".equals(c.status())) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
            all.add(c);
        }
        return all;
    }

    private Charge charge(UUID org, UUID id) {
        return jdbc.sql("select c.id, c.student_id, s.name, " + PortalFinance.REFERENCE + ", c.due_on, c.amount_cents, c.unit_id, u.name, c.status, " + Charges.heldByPayment("c") + " from charge c "
                + "join student s on s.organization_id = c.organization_id and s.id = c.student_id join unit u on u.organization_id = c.organization_id and u.id = c.unit_id"
                + PortalFinance.JOIN + "where c.id = :id and c.organization_id = :org")
                .param("id", id).param("org", org)
                .query((rs, n) -> new Charge(new Item(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4), rs.getObject(5, LocalDate.class),
                        rs.getLong(6), rs.getBoolean(10)), rs.getObject(7, UUID.class), rs.getString(8), rs.getString(9)))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    /**
     * RF-PAG-04, RN-PAG-19 (issue 1187): aprovado pelo provedor não quer dizer baixado. O caso aberto vem primeiro, porque vale em qualquer estado da tentativa: a de valor
     * diferente e a da baixa que falhou nem chegam a aprovada. {@code settled}: há baixa confirmada desta tentativa.
     */
    private Outcome result(UUID org, Started s, boolean settled) {
        int[] cases = jdbc.sql("select count(*), count(*) filter (where status = 'OPEN'), count(*) filter (where status = 'REFUNDED') from payment_duplicate "
                + "where organization_id = :org and attempt_id = :id").param("org", org).param("id", s.id())
                .query((rs, n) -> new int[] {rs.getInt(1), rs.getInt(2), rs.getInt(3)}).single();
        if (cases[1] > 0) return Outcome.UNDER_REVIEW;
        if ("REFUNDED".equals(s.status()) || "CHARGED_BACK".equals(s.status())) return Outcome.REFUNDED;
        if (settled) return Outcome.PAID;
        if (cases[0] > 0) return cases[2] == cases[0] ? Outcome.REFUNDED : Outcome.UNDER_REVIEW;
        return "APPROVED".equals(s.status()) || "DISPUTED".equals(s.status()) ? Outcome.UNDER_REVIEW : s.result();
    }

    /** Sem dinheiro que entrou: o que se sabe só pela tentativa e pelos pagamentos dela. */
    private static Outcome outcome(String status, boolean pending, boolean refused) {
        return switch (status) {
            case "CREATED" -> refused && !pending ? Outcome.NOT_COMPLETED : Outcome.WAITING;
            default -> Outcome.NOT_COMPLETED;
        };
    }

    /** Dentro da transação da organização; também da página pública do link de pagamento (issue 1290). */
    PortalFinance.Boleto pendingBoleto(UUID org, List<UUID> charges) {
        return jdbc.sql("select b.due_on, b.url, b.outdated from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id " + PortalFinance.BOLETO_JOIN
                + "where c.organization_id = :org and c.id in (:ids) and b.due_on is not null order by b.outdated, b.due_on limit 1")
                .param("org", org).param("ids", charges).param("now", OffsetDateTime.now(clock))
                .query((rs, n) -> PortalFinance.Boleto.of(rs.getObject(1, LocalDate.class), rs.getString(2), rs.getBoolean(3))).optional().orElse(null);
    }

    /** RN-PAG-17: falso com o provedor desligado, a unidade não conectada ou nenhum meio ligado. */
    boolean online(UUID org, UUID unit) {
        return gateway.isEnabled() && jdbc.sql("select p.state = 'CONNECTED' and (s.online_pix_enabled or s.online_credit_card_enabled "
                + "or s.online_debit_card_enabled or s.online_bank_slip_enabled) from unit_settings s join unit_payment_account p on p.unit_id = s.unit_id "
                + "where s.unit_id = :u and s.organization_id = :org")
                .param("u", unit).param("org", org).query(Boolean.class).optional().orElse(false);
    }
}
