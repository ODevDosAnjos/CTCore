package br.com.ctcore.payment;

import java.util.UUID;

/**
 * Quem, além da cobrança, paga pela página do provedor: a fatura da assinatura e a primeira fatura do cadastro. O aviso e a conciliação apontam a referência
 * (o id da tentativa); o pacote {@code payment} não depende deles.
 */
public interface PaymentOwner {
    /** O tipo que {@code payment_reference_owner} devolve. */
    String kind();

    /** Consulta o provedor e aplica os pagamentos da referência; {@code organizationId} é nulo no cadastro. */
    PaymentConfirmations.Result apply(UUID organizationId, UUID reference);

    /** Conciliação de hora em hora: tudo o que ainda espera o provedor. */
    void reconcile();
}
