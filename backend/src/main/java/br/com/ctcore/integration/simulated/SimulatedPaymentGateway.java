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
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Simulador (RNF-40). Em memória; tudo sincronizado, pois é ambiente de teste. */
public class SimulatedPaymentGateway implements PaymentGateway {

    private final Map<String, PaymentCharge> byId = new HashMap<>();
    private final Map<String, Long> refundedById = new HashMap<>();
    private final Map<String, String> refundIdByKey = new HashMap<>();
    private final Map<String, Link> linkById = new HashMap<>();
    private final Map<String, Link> linkByReference = new HashMap<>();
    private final Map<String, List<String>> paymentIdsByReference = new HashMap<>();
    private final Clock clock;

    /** O link da página simulada. */
    private static final class Link {
        String id;
        UUID accountId;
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
    public synchronized Checkout createCheckout(Account account, String reference, long amountCents, Set<PaymentMethod> methods, Instant expiresAt) {
        if (reference == null || reference.isBlank()) throw new IllegalArgumentException("reference is required");
        if (amountCents <= 0) throw new IllegalArgumentException("amountCents must be positive");
        if (methods == null || methods.isEmpty()) throw new IllegalArgumentException("methods are required");
        Link link = linkByReference.get(reference);
        if (link == null) {
            link = new Link();
            link.id = UUID.randomUUID().toString();
            link.accountId = account.id();
            link.reference = reference;
            link.amountCents = amountCents;
            link.methods = Set.copyOf(methods);
            link.expiresAt = expiresAt;
            linkById.put(link.id, link);
            linkByReference.put(reference, link);
        } else if (!link.accountId.equals(account.id())) {
            throw new IllegalArgumentException("reference reused in another account");
        } else if (link.amountCents != amountCents) {
            throw new IllegalArgumentException("reference reused with another amount");
        }
        return new Checkout(link.id, "/simulador/pagamento/" + link.id);
    }

    @Override
    public synchronized void cancelCheckout(Account account, String checkoutId) {
        Link link = link(checkoutId);
        if (!link.accountId.equals(account.id())) throw new NoSuchElementException("checkout not found");
        link.canceled = true;
    }

    /** O link como a página simulada o mostra. */
    public record CheckoutState(UUID accountId, String reference, long amountCents, Set<PaymentMethod> methods, boolean open) {}

    public synchronized CheckoutState checkout(String checkoutId) {
        Link link = link(checkoutId);
        return new CheckoutState(link.accountId, link.reference, link.amountCents, link.methods, !link.canceled && (link.expiresAt == null || clock.instant().isBefore(link.expiresAt)));
    }

    /** A conta do link em que o pagamento foi feito: o que o provedor real põe no endereço do aviso. Vazio se não há o pagamento. */
    public synchronized Optional<UUID> accountOf(String paymentId) {
        return Optional.ofNullable(byId.get(paymentId)).map(c -> linkByReference.get(c.reference()).accountId);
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
        PaymentCharge c = new PaymentCharge(id, link.amountCents, outcome, link.reference, method, 0, boleto ? boletoDueOn() : null,
                boleto ? "/simulador/pagamento/" + checkoutId + "?boleto=" + id : null, outcome == PaymentStatus.APPROVED ? clock.instant() : null);
        byId.put(id, c);
        paymentIdsByReference.computeIfAbsent(link.reference, r -> new ArrayList<>()).add(id);
        return c;
    }

    @Override
    public synchronized List<PaymentCharge> paymentsOf(Account account, String reference) {
        Link link = linkByReference.get(reference);
        return link != null && link.accountId.equals(account.id()) ? paymentsOf(reference) : List.of();
    }

    /** Controle do lado do provedor (página simulada e testes), sem conta. */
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
    public synchronized PaymentCharge approve(String id) {
        PaymentCharge c = move(id, PaymentStatus.PENDING, PaymentStatus.APPROVED);
        PaymentCharge n = new PaymentCharge(c.id(), c.amountCents(), c.status(), c.reference(), c.method(), c.refundedCents(), c.boletoDueOn(), c.boletoUrl(), clock.instant());
        byId.put(id, n);
        return n;
    }

    @Override public PaymentCharge refuse(String id) { return move(id, PaymentStatus.PENDING, PaymentStatus.REFUSED); }
    @Override public PaymentCharge expire(String id) { return move(id, PaymentStatus.PENDING, PaymentStatus.EXPIRED); }
    @Override public PaymentCharge refund(String id) { return move(id, PaymentStatus.APPROVED, PaymentStatus.REFUNDED); }
    @Override public PaymentCharge dispute(String id) { return move(id, PaymentStatus.APPROVED, PaymentStatus.DISPUTED); }

    @Override
    public PaymentCharge resolveDispute(String id, boolean payerWins) {
        return move(id, PaymentStatus.DISPUTED, payerWins ? PaymentStatus.CHARGED_BACK : PaymentStatus.APPROVED);
    }

    /** Estorno parcial feito no provedor (controle do simulador, RN-PAG-14); idempotente pela chave; REFUNDED só quando o devolvido soma o valor. */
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

    @Override
    public String connectAccount(UUID accountId) {
        if (accountId == null) throw new IllegalArgumentException("accountId is required");
        return "sim-account-" + UUID.randomUUID();
    }

    @Override
    public synchronized PaymentCharge consult(Account account, String id) {
        PaymentCharge c = get(id);
        if (!linkByReference.get(c.reference()).accountId.equals(account.id())) throw new NoSuchElementException("charge not found");
        return c;
    }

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
