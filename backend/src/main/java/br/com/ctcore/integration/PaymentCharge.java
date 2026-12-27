package br.com.ctcore.integration;

import java.time.Instant;
import java.time.LocalDate;

/**
 * Um pagamento do provedor e, ao mesmo tempo, o evento do aviso: id, estado, valor em centavos, a referência externa do link, o meio escolhido na página,
 * o devolvido e, no boleto, o vencimento e o endereço dele. {@code paidAt}: quando quem pagou pagou, segundo o provedor (a aprovação, se é só o que ele informa);
 * nulo enquanto não aprovado. Não é a hora do aviso nem a da consulta.
 */
public record PaymentCharge(String id, long amountCents, PaymentStatus status, String reference, PaymentMethod method, long refundedCents,
        LocalDate boletoDueOn, String boletoUrl, Instant paidAt) {
    public PaymentCharge(String id, long amountCents, PaymentStatus status) {
        this(id, amountCents, status, null, null, 0, null, null, null);
    }

    public PaymentCharge with(PaymentStatus newStatus, long refunded) {
        return new PaymentCharge(id, amountCents, newStatus, reference, method, refunded, boletoDueOn, boletoUrl, paidAt);
    }
}
