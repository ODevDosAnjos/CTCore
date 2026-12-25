package br.com.ctcore.integration;

import java.time.LocalDate;

/**
 * Um pagamento do provedor e, ao mesmo tempo, o evento do aviso: id, estado, valor em centavos, a referência externa do link, o meio escolhido na página,
 * o devolvido e, no boleto, o vencimento e o endereço dele.
 */
public record PaymentCharge(String id, long amountCents, PaymentStatus status, String reference, PaymentMethod method, long refundedCents,
        LocalDate boletoDueOn, String boletoUrl) {
    public PaymentCharge(String id, long amountCents, PaymentStatus status) {
        this(id, amountCents, status, null, null, 0, null, null);
    }

    public PaymentCharge with(PaymentStatus newStatus, long refunded) {
        return new PaymentCharge(id, amountCents, newStatus, reference, method, refunded, boletoDueOn, boletoUrl);
    }
}
