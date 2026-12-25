package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-PAG-10, RN-PAG-11 (D5): aviso do provedor, sem sessão. O corpo traz o id do pagamento; a consulta ao provedor devolve a nossa referência, e a função
 * {@code payment_reference_owner} diz de quem ela é. Cada aviso é gravado com o resultado (só o identificador, nunca o corpo bruto); desconhecido responde como
 * conhecido e não é gravado (D9).
 */
@Service
public class PaymentNotices {
    private static final Logger LOG = LoggerFactory.getLogger(PaymentNotices.class);
    static final int MAX_ID = 100;

    private final JdbcClient jdbc;
    private final PaymentConfirmations confirmations;
    private final PaymentGateway gateway;
    private final Clock clock;

    public PaymentNotices(@Lazy JdbcClient jdbc, PaymentConfirmations confirmations, PaymentGateway gateway, Clock clock) {
        this.gateway = gateway;
        this.jdbc = jdbc;
        this.confirmations = confirmations;
        this.clock = clock;
    }

    /** Falha ao processar propaga (o provedor repete, e a conciliação recupera) depois de gravar o aviso como FAILED e abrir o alerta. */
    public void receive(String providerId) {
        if (providerId == null || providerId.isBlank() || providerId.length() > MAX_ID) throw new ApiValidationException("id", "valor inválido");
        if (!gateway.isEnabled()) return;
        PaymentCharge payment;
        UUID reference;
        try {
            payment = gateway.consult(providerId);
            reference = UUID.fromString(String.valueOf(payment.reference()));
        } catch (NoSuchElementException | IllegalArgumentException e) {
            return;
        }
        UUID org = jdbc.sql("select organization_id from payment_reference_owner(:r)").param("r", reference).query(UUID.class).optional().orElse(null);
        if (org == null) return;
        PaymentConfirmations.Result result;
        try {
            result = confirmations.apply(org, reference);
        } catch (RuntimeException e) {
            LOG.error("payment notice failed org={} cause={}", org, e.getClass().getSimpleName());
            confirmations.inOrganization(org, () -> {
                record(org, providerId, "FAILED");
                UUID unit = jdbc.sql("select unit_id from payment_attempt where id = :id and organization_id = :org").param("id", reference).param("org", org)
                        .query(UUID.class).single();
                confirmations.alert(org, reference, unit, "WEBHOOK_FAILURE", "falha ao processar o aviso do provedor: " + e.getClass().getSimpleName());
                return null;
            });
            throw e;
        }
        confirmations.inOrganization(org, () -> {
            record(org, providerId, result.name());
            return null;
        });
    }

    private void record(UUID org, String providerId, String result) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        jdbc.sql("insert into payment_notice (id, organization_id, provider_id, content, received_at, processed_at, result) "
                + "values (:id, :org, :p, jsonb_build_object('id', cast(:p as text)), :now, :now, :result)")
                .param("id", UUID.randomUUID()).param("org", org).param("p", providerId).param("now", now).param("result", result).update();
    }
}
