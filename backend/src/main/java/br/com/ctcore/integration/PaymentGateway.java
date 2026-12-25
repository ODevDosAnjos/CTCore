package br.com.ctcore.integration;

import java.time.Instant;
import java.util.List;
import java.util.Set;

/**
 * Transição inválida: IllegalStateException; cobrança inexistente: NoSuchElementException.
 * Desligada ({@code isEnabled()} falso), as operações lançam IllegalStateException: quem chama consulta antes.
 */
public interface PaymentGateway {
    default boolean isEnabled() { return true; }

    /** O link da página do provedor. */
    record Checkout(String id, String url) {}

    /**
     * RN-PAG-06: cria o link da página do provedor, só com os meios dados, válido até {@code expiresAt}. Idempotente pela referência externa: a mesma referência
     * devolve o mesmo link; com outro valor, IllegalArgumentException.
     */
    Checkout createCheckout(String reference, long amountCents, Set<PaymentMethod> methods, Instant expiresAt);

    /** O link cancelado não aceita novo pagamento; o que já foi feito continua valendo. */
    void cancelCheckout(String checkoutId);

    /** Os pagamentos feitos no link da referência, do mais antigo ao mais novo; vazio se não há. */
    List<PaymentCharge> paymentsOf(String reference);

    /** Estado atual no provedor, sem alterá-lo (confirmação do aviso e conciliação, RN-PAG-10). */
    PaymentCharge consult(String id);

    PaymentCharge approve(String id);
    PaymentCharge refuse(String id);
    PaymentCharge expire(String id);
    /** Estorno feito no provedor, fora do sistema (o aviso vira alerta de divergência). */
    PaymentCharge refund(String id);
    PaymentCharge dispute(String id);

    /** RN-PAG-16: decide a contestação; {@code payerWins} leva a CHARGED_BACK, senão volta a APPROVED. Só sai de DISPUTED. */
    PaymentCharge resolveDispute(String id, boolean payerWins);

    /** Liga a conta de recebimento da unidade (RN-PAG-01) e devolve a referência dela, que nunca sai do servidor. Cada chamada devolve uma referência nova. */
    String connectAccount(java.util.UUID unitId);

    /** Repete o aviso do estado atual, sem alterá-lo. */
    PaymentCharge resendNotice(String id);
}
