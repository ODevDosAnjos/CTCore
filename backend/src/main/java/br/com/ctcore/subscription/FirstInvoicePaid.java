package br.com.ctcore.subscription;

import java.util.UUID;

/** A primeira fatura da organização foi paga (ou nasceu zerada, D9): a assinatura ficou Ativa. {@code couponId} é o cupom aplicado nela, ou nulo (RF-PNL-12 conta o uso). */
public record FirstInvoicePaid(UUID organizationId, UUID invoiceId, UUID couponId) {}
