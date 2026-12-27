package br.com.ctcore.integration;

/** {@code CHARGED_BACK}: a contestação foi decidida a favor de quem pagou (RN-PAG-16); o dinheiro voltou a ele. */
public enum PaymentStatus { PENDING, APPROVED, REFUSED, EXPIRED, REFUNDED, DISPUTED, CHARGED_BACK }
