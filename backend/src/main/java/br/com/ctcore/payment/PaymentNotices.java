package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.monitoring.OperationalMetrics;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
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

    private record Owner(String kind, UUID organization) {}

    private final JdbcClient jdbc;
    private final PaymentConfirmations confirmations;
    private final PaymentGateway gateway;
    private final Clock clock;

    private final List<PaymentOwner> owners;
    private final OperationalMetrics metrics;

    public PaymentNotices(@Lazy JdbcClient jdbc, PaymentConfirmations confirmations, PaymentGateway gateway, Clock clock, List<PaymentOwner> owners,
            OperationalMetrics metrics) {
        this.metrics = metrics;
        this.owners = owners;
        this.gateway = gateway;
        this.jdbc = jdbc;
        this.confirmations = confirmations;
        this.clock = clock;
    }

    /** Aviso da conta da plataforma (fatura e cadastro). */
    public void receive(String providerId) {
        receive(providerId, null);
    }

    /**
     * {@code accountId}: a conta da academia a que o aviso se refere (issue 1006, D9); nulo é a da plataforma. Conta desconhecida não encontra pagamento
     * e não faz nada. Falha ao processar conta na métrica e propaga (o provedor repete, e a conciliação recupera) depois de gravar o aviso como FAILED e, na
     * cobrança, abrir o alerta.
     */
    public void receive(String providerId, UUID accountId) {
        if (providerId == null || providerId.isBlank() || providerId.length() > MAX_ID) throw new ApiValidationException("id", "valor inválido");
        if (!gateway.isEnabled()) return;
        try {
            process(providerId, accountId);
        } catch (RuntimeException e) {
            metrics.webhookFailed();
            throw e;
        }
    }

    private void process(String providerId, UUID accountId) {
        PaymentCharge payment;
        UUID reference;
        try {
            PaymentGateway.Account account = accountId == null || accountId.equals(PaymentGateway.Account.PLATFORM.id()) ? PaymentGateway.Account.PLATFORM
                    : new PaymentGateway.Account(accountId, jdbc.sql("select payment_account_reference(:a)").param("a", accountId)
                            .query((rs, n) -> Optional.ofNullable(rs.getString(1))).single().orElse(null));
            payment = gateway.consult(account, providerId);
            reference = UUID.fromString(String.valueOf(payment.reference()));
        } catch (NoSuchElementException | IllegalArgumentException e) {
            return;
        }
        var owner = jdbc.sql("select kind, organization_id from payment_reference_owner(:r)").param("r", reference)
                .query((rs, n) -> new Owner(rs.getString(1), rs.getObject(2, UUID.class))).optional().orElse(null);
        if (owner == null) return;
        UUID org = owner.organization();
        if (!"CHARGE".equals(owner.kind())) {
            // Fatura e cadastro: a falha propaga, o provedor repete e a conciliação recupera. O cadastro não tem organização para gravar o aviso.
            PaymentConfirmations.Result result;
            try {
                result = owners.stream().filter(o -> o.kind().equals(owner.kind())).findFirst().orElseThrow().apply(org, reference);
            } catch (RuntimeException e) {
                if (org != null) recordIn(org, providerId, "FAILED");
                throw e;
            }
            if (org != null) recordIn(org, providerId, result.name());
            return;
        }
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
        recordIn(org, providerId, result.name());
    }

    private void recordIn(UUID org, String providerId, String result) {
        confirmations.inOrganization(org, () -> {
            record(org, providerId, result);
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
