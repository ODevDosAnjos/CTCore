package br.com.ctcore.integration;

/** Meios que o provedor aceita (RN-PAG-04); {@code MP_BALANCE} é o saldo da conta do provedor, sem interruptor na unidade. */
public enum PaymentMethod { PIX, CREDIT_CARD, DEBIT_CARD, BOLETO, MP_BALANCE }
