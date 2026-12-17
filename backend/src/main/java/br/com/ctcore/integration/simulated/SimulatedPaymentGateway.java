package br.com.ctcore.integration.simulated;

import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import java.util.HashMap;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

/** Simulador (RNF-40). Em memória; tudo sincronizado, pois é ambiente de teste. */
public class SimulatedPaymentGateway implements PaymentGateway {

    private final Map<String, PaymentCharge> byId = new HashMap<>();
    private final Map<String, String> idByKey = new HashMap<>();
    private final Map<String, Long> refundedById = new HashMap<>();
    private final Map<String, String> refundIdByKey = new HashMap<>();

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
        if (refunded < c.amountCents()) return c;
        PaymentCharge n = new PaymentCharge(c.id(), c.amountCents(), PaymentStatus.REFUNDED, c.pixCode());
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
        PaymentCharge n = new PaymentCharge(c.id(), c.amountCents(), to, c.pixCode());
        byId.put(id, n);
        return n;
    }

    private PaymentCharge get(String id) {
        PaymentCharge c = byId.get(id);
        if (c == null) throw new NoSuchElementException("charge not found");
        return c;
    }
}
