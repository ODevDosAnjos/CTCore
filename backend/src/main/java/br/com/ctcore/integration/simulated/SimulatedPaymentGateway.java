package br.com.ctcore.integration.simulated;

import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;

/** Simulador (RNF-40). Em memória; tudo sincronizado, pois é ambiente de teste. */
public class SimulatedPaymentGateway implements PaymentGateway {

    private final Map<String, PaymentCharge> byId = new HashMap<>();
    private final Map<String, String> idByKey = new HashMap<>();
    private final Map<String, Long> refundedById = new HashMap<>();
    private final Map<String, String> refundIdByKey = new HashMap<>();
    private final Map<String, Link> linkById = new HashMap<>();
    private final Map<String, Link> linkByReference = new HashMap<>();
    private final Map<String, List<String>> paymentIdsByReference = new HashMap<>();
    private final Clock clock;

    /** O link da página simulada. */
    private static final class Link {
        String id;
        String reference;
        long amountCents;
        Set<PaymentMethod> methods;
        Instant expiresAt;
        boolean canceled;
    }

    /** Boleto vence 3 dias úteis depois de gerado. ponytail: só pula sábado e domingo; o calendário de feriados é do provedor real. */
    private static final int BOLETO_BUSINESS_DAYS = 3;
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    public SimulatedPaymentGateway() {
        this(Clock.systemUTC());
    }

    public SimulatedPaymentGateway(Clock clock) {
        this.clock = clock;
    }

    @Override
    public synchronized Checkout createCheckout(String reference, long amountCents, Set<PaymentMethod> methods, Instant expiresAt) {
        if (reference == null || reference.isBlank()) throw new IllegalArgumentException("reference is required");
        if (amountCents <= 0) throw new IllegalArgumentException("amountCents must be positive");
        if (methods == null || methods.isEmpty()) throw new IllegalArgumentException("methods are required");
        Link link = linkByReference.get(reference);
        if (link == null) {
            link = new Link();
            link.id = UUID.randomUUID().toString();
            link.reference = reference;
            link.amountCents = amountCents;
            link.methods = Set.copyOf(methods);
            link.expiresAt = expiresAt;
            linkById.put(link.id, link);
            linkByReference.put(reference, link);
        } else if (link.amountCents != amountCents) {
            throw new IllegalArgumentException("reference reused with another amount");
        }
        return new Checkout(link.id, "/simulador/pagamento/" + link.id);
    }

    @Override
    public synchronized void cancelCheckout(String checkoutId) {
        link(checkoutId).canceled = true;
    }

    /** O link como a página simulada o mostra. */
    public record CheckoutState(String reference, long amountCents, Set<PaymentMethod> methods, boolean open) {}

    public synchronized CheckoutState checkout(String checkoutId) {
        Link link = link(checkoutId);
        return new CheckoutState(link.reference, link.amountCents, link.methods, !link.canceled && (link.expiresAt == null || clock.instant().isBefore(link.expiresAt)));
    }

    /** Os meios que o link oferece (conferência dos testes e da página do simulador). */
    public synchronized Set<PaymentMethod> checkoutMethods(String checkoutId) {
        return link(checkoutId).methods;
    }

    /**
     * Controle do lado do provedor: quem está na página paga o link. {@code outcome}: APPROVED, REFUSED (a página segue aberta) ou PENDING (boleto gerado).
     * Link cancelado ou vencido, ou meio que ele não oferece: IllegalStateException.
     */
    public synchronized PaymentCharge pay(String checkoutId, PaymentMethod method, PaymentStatus outcome) {
        Link link = link(checkoutId);
        if (link.canceled) throw new IllegalStateException("checkout canceled");
        if (link.expiresAt != null && !clock.instant().isBefore(link.expiresAt)) throw new IllegalStateException("checkout expired");
        if (!link.methods.contains(method)) throw new IllegalStateException("method not offered");
        if (outcome != PaymentStatus.APPROVED && outcome != PaymentStatus.REFUSED && outcome != PaymentStatus.PENDING) throw new IllegalArgumentException("invalid outcome");
        String id = UUID.randomUUID().toString();
        boolean boleto = method == PaymentMethod.BOLETO;
        PaymentCharge c = new PaymentCharge(id, link.amountCents, outcome, null, link.reference, method, 0, boleto ? boletoDueOn() : null,
                boleto ? "/simulador/pagamento/" + checkoutId + "?boleto=" + id : null);
        byId.put(id, c);
        paymentIdsByReference.computeIfAbsent(link.reference, r -> new ArrayList<>()).add(id);
        return c;
    }

    @Override
    public synchronized List<PaymentCharge> paymentsOf(String reference) {
        return paymentIdsByReference.getOrDefault(reference, List.of()).stream().map(byId::get).toList();
    }

    private LocalDate boletoDueOn() {
        LocalDate day = LocalDate.ofInstant(clock.instant(), ZONE);
        for (int left = BOLETO_BUSINESS_DAYS; left > 0;) {
            day = day.plusDays(1);
            if (day.getDayOfWeek() != DayOfWeek.SATURDAY && day.getDayOfWeek() != DayOfWeek.SUNDAY) left--;
        }
        return day;
    }

    private Link link(String checkoutId) {
        Link link = linkById.get(checkoutId);
        if (link == null) throw new NoSuchElementException("checkout not found");
        return link;
    }

    @Override
    public synchronized PaymentCharge createCharge(String idempotencyKey, long amountCents, PaymentMethod method, String cardToken) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new IllegalArgumentException("idempotencyKey is required");
        if (method == null) throw new IllegalArgumentException("method is required");
        if (amountCents <= 0) throw new IllegalArgumentException("amountCents must be positive");
        String existing = idByKey.get(idempotencyKey);
        if (existing != null) {
            PaymentCharge c = byId.get(existing);
            if (c.amountCents() != amountCents) throw new IllegalArgumentException("idempotency key reused with another amount");
            return c;
        }
        String id = UUID.randomUUID().toString();
        // issue 99 (D6): lê como QR Code, mas não é um Pix válido em banco nenhum, de propósito; não leva o id do provedor, que não sai para o portal.
        PaymentCharge c = new PaymentCharge(id, amountCents, cardStatus(method, cardToken), method == PaymentMethod.PIX ? "SIMULADOR-PIX-" + UUID.randomUUID() : null);
        byId.put(c.id(), c);
        idByKey.put(idempotencyKey, c.id());
        return c;
    }

    /**
     * Issue 100 (D2): cartão com código responde na hora; o do formulário simulado ({@code sim-card-<4 últimos>-<uuid>}) de final 0002 é recusado, como o
     * cartão de teste. Sem código (ou no Pix), fica pendente.
     */
    private static PaymentStatus cardStatus(PaymentMethod method, String cardToken) {
        if (cardToken == null || (method != PaymentMethod.CREDIT_CARD && method != PaymentMethod.DEBIT_CARD)) return PaymentStatus.PENDING;
        return cardToken.matches("sim-(card|saved)-0002-.*") ? PaymentStatus.REFUSED : PaymentStatus.APPROVED;
    }

    @Override public PaymentCharge approve(String id) { return move(id, PaymentStatus.PENDING, PaymentStatus.APPROVED); }
    @Override public PaymentCharge refuse(String id) { return move(id, PaymentStatus.PENDING, PaymentStatus.REFUSED); }
    @Override public PaymentCharge expire(String id) { return move(id, PaymentStatus.PENDING, PaymentStatus.EXPIRED); }
    @Override public PaymentCharge refund(String id) { return move(id, PaymentStatus.APPROVED, PaymentStatus.REFUNDED); }
    @Override public PaymentCharge dispute(String id) { return move(id, PaymentStatus.APPROVED, PaymentStatus.DISPUTED); }

    @Override
    public PaymentCharge resolveDispute(String id, boolean payerWins) {
        return move(id, PaymentStatus.DISPUTED, payerWins ? PaymentStatus.CHARGED_BACK : PaymentStatus.APPROVED);
    }

    /** Issue 104 (D9): estorno parcial e idempotente pela chave; REFUNDED só quando o devolvido soma o valor. */
    @Override
    public synchronized PaymentCharge refund(String id, long amountCents, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new IllegalArgumentException("idempotencyKey is required");
        PaymentCharge c = get(id);
        String done = refundIdByKey.get(idempotencyKey);
        if (done != null) {
            if (!done.equals(id)) throw new IllegalArgumentException("idempotency key reused with another charge");
            return c;
        }
        if (amountCents <= 0) throw new IllegalArgumentException("amountCents must be positive");
        if (c.status() != PaymentStatus.APPROVED) throw new IllegalStateException("cannot refund charge in " + c.status());
        long refunded = refundedById.getOrDefault(id, 0L) + amountCents;
        if (refunded > c.amountCents()) throw new IllegalArgumentException("amountCents above what is left");
        refundedById.put(id, refunded);
        refundIdByKey.put(idempotencyKey, id);
        PaymentCharge n = c.with(refunded < c.amountCents() ? PaymentStatus.APPROVED : PaymentStatus.REFUNDED, refunded);
        byId.put(id, n);
        return n;
    }

    /** Quanto já foi devolvido pelo {@link #refund(String, long, String)} (conferência dos testes e da tela do simulador). */
    public synchronized long refundedCents(String id) {
        get(id);
        return refundedById.getOrDefault(id, 0L);
    }

    @Override
    public synchronized PaymentCharge resendNotice(String id) { return get(id); }

    /** Issue 127: a referência do cartão guardado ({@code sim-saved-<4 últimos>-<uuid>}) é cobrada como cartão aprovado, salvo o de final 0002. */
    @Override
    public String saveCard(String cardToken) {
        if (cardToken == null || cardToken.isBlank()) throw new IllegalArgumentException("cardToken is required");
        String last4 = cardToken.matches("sim-card-\\d{4}-.*") ? cardToken.substring(9, 13) : "0000";
        return "sim-saved-" + last4 + "-" + UUID.randomUUID();
    }

    @Override
    public String connectAccount(UUID unitId) {
        if (unitId == null) throw new IllegalArgumentException("unitId is required");
        return "sim-account-" + UUID.randomUUID();
    }

    @Override
    public synchronized PaymentCharge consult(String id) { return get(id); }

    private synchronized PaymentCharge move(String id, PaymentStatus from, PaymentStatus to) {
        PaymentCharge c = get(id);
        if (c.status() != from) throw new IllegalStateException("cannot move charge from " + c.status() + " to " + to);
        PaymentCharge n = c.with(to, to == PaymentStatus.REFUNDED ? c.amountCents() : c.refundedCents());
        byId.put(id, n);
        return n;
    }

    private PaymentCharge get(String id) {
        PaymentCharge c = byId.get(id);
        if (c == null) throw new NoSuchElementException("charge not found");
        return c;
    }
}
