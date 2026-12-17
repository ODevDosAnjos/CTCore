package br.com.ctcore.integration;

/** Cobrança e, ao mesmo tempo, o evento do aviso: id, estado e valor em centavos; no Pix, o código copia e cola (nulo nos outros meios). */
public record PaymentCharge(String id, long amountCents, PaymentStatus status, String pixCode) {
    public PaymentCharge(String id, long amountCents, PaymentStatus status) {
        this(id, amountCents, status, null);
    }
}
