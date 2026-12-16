package br.com.ctcore.integration;

/**
 * Transição inválida: IllegalStateException; cobrança inexistente: NoSuchElementException.
 * Desligada ({@code isEnabled()} falso), as operações lançam IllegalStateException: quem chama consulta antes.
 */
public interface PaymentGateway {
    default boolean isEnabled() { return true; }

    /** Idempotente: mesma chave devolve a mesma cobrança; mesma chave com outro valor lança IllegalArgumentException. */
    default PaymentCharge createCharge(String idempotencyKey, long amountCents, PaymentMethod method) {
        return createCharge(idempotencyKey, amountCents, method, null);
    }

    /**
     * RN-PAG-08: {@code cardToken} vem do formulário seguro do provedor, no navegador, e é de uso único; só nos cartões (nulo no Pix). Nunca é guardado
     * nem registrado. Com ele, a cobrança do cartão pode nascer aprovada ou recusada; quem chama confirma pela {@link #consult}.
     */
    PaymentCharge createCharge(String idempotencyKey, long amountCents, PaymentMethod method, String cardToken);

    /** Estado atual no provedor, sem alterá-lo (confirmação do aviso e conciliação, RN-PAG-10). */
    PaymentCharge consult(String id);

    PaymentCharge approve(String id);
    PaymentCharge refuse(String id);
    PaymentCharge expire(String id);
    /** Estorno feito no provedor, fora do sistema (o aviso vira alerta de divergência). */
    PaymentCharge refund(String id);
    PaymentCharge dispute(String id);

    /**
     * RN-PAG-14 (issue 104): devolve {@code amountCents} da cobrança aprovada, no todo ou em parte. Idempotente pela chave: a mesma chave não devolve de novo e
     * devolve o estado atual. Só fica REFUNDED quando o devolvido soma o valor da cobrança. Valor acima do que resta: IllegalArgumentException.
     */
    PaymentCharge refund(String id, long amountCents, String idempotencyKey);

    /** RN-PAG-16: decide a contestação; {@code payerWins} leva a CHARGED_BACK, senão volta a APPROVED. Só sai de DISPUTED. */
    PaymentCharge resolveDispute(String id, boolean payerWins);

    /** Liga a conta de recebimento da unidade (RN-PAG-01) e devolve a referência dela, que nunca sai do servidor. Cada chamada devolve uma referência nova. */
    String connectAccount(java.util.UUID unitId);

    /**
     * Issue 127 (RN-ASS-06): guarda o cartão do código do formulário do provedor e devolve a referência para as cobranças seguintes; a referência nunca sai do servidor
     * e não leva o número do cartão. Passada como {@code cardToken} de {@link #createCharge}, cobra o cartão guardado.
     */
    String saveCard(String cardToken);

    /** Repete o aviso do estado atual, sem alterá-lo. */
    PaymentCharge resendNotice(String id);
}
