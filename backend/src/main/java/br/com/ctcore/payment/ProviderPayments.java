package br.com.ctcore.payment;

import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.student.PortalFinance;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Os pagamentos do provedor ({@code provider_payment}) de uma referência. A RLS vale para quem chama: com a organização no contexto, os dela; sem contexto, os do
 * cadastro. O "hoje" do boleto e do link aqui é o de Brasília, o da plataforma (a cobrança da unidade usa o fuso dela, em {@link PaymentConfirmations}).
 */
@Component
public class ProviderPayments {
    private static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");

    private final JdbcClient jdbc;
    private final Clock clock;

    public ProviderPayments(@Lazy JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Grava ou atualiza o pagamento; devolve verdadeiro se algo mudou (novo, estado ou devolvido). */
    public boolean save(UUID org, UUID unitId, UUID reference, PaymentCharge p) {
        return jdbc.sql("insert into provider_payment (provider_payment_id, reference, organization_id, unit_id, method, status, amount_cents, refunded_cents, boleto_due_on, "
                + "boleto_url, created_at, updated_at) values (:p, :ref, :org, :unit, :method, :status, :amount, :refunded, :due, :url, :now, :now) "
                + "on conflict (provider_payment_id) do update set status = excluded.status, refunded_cents = excluded.refunded_cents, updated_at = excluded.updated_at "
                + "where provider_payment.status <> excluded.status or provider_payment.refunded_cents <> excluded.refunded_cents")
                .param("p", p.id()).param("ref", reference).param("org", org, java.sql.Types.OTHER).param("unit", unitId, java.sql.Types.OTHER)
                .param("method", p.method().name()).param("status", p.status().name()).param("amount", p.amountCents()).param("refunded", p.refundedCents())
                .param("due", p.boletoDueOn(), java.sql.Types.DATE).param("url", p.boletoUrl(), java.sql.Types.VARCHAR).param("now", OffsetDateTime.now(clock)).update() > 0;
    }

    /** Dinheiro a devolver (RN-PAG-19, D6): verdadeiro só na primeira vez. */
    public boolean markDuplicate(String providerPaymentId) {
        return jdbc.sql("update provider_payment set duplicate = true, updated_at = :now where provider_payment_id = :p and not duplicate")
                .param("now", OffsetDateTime.now(clock)).param("p", providerPaymentId).update() > 0;
    }

    /** Se o pagamento já foi marcado como dinheiro a devolver. */
    public boolean duplicate(String providerPaymentId) {
        return jdbc.sql("select count(*) > 0 from provider_payment where provider_payment_id = :p and duplicate").param("p", providerPaymentId).query(Boolean.class).single();
    }

    /** O boleto gerado e ainda a vencer da referência; nulo sem ele. */
    public PortalFinance.Boleto boleto(UUID reference) {
        return jdbc.sql("select boleto_due_on, boleto_url from provider_payment where reference = :r and status = 'PENDING' and boleto_due_on >= :today "
                + "order by boleto_due_on desc, provider_payment_id limit 1").param("r", reference).param("today", today())
                .query((rs, n) -> new PortalFinance.Boleto(rs.getObject(1, LocalDate.class), rs.getString(2))).optional().orElse(null);
    }

    /** R6, R9: o estado final do link vencido (REFUSED se houve recusa, senão EXPIRED); nulo enquanto ele vale ou há boleto a vencer. */
    public String closing(UUID reference, OffsetDateTime expiresAt) {
        if (expiresAt == null || expiresAt.isAfter(OffsetDateTime.now(clock)) || boleto(reference) != null) return null;
        return has(reference, "REFUSED") ? "REFUSED" : "EXPIRED";
    }

    /** RF do retorno (D5): o que a tela mostra enquanto a tentativa não foi aprovada; {@code open} diz se o link ainda está em aberto. */
    public PortalPayments.Outcome unpaid(UUID reference, boolean open) {
        return open && !(has(reference, "REFUSED") && !has(reference, "PENDING")) ? PortalPayments.Outcome.WAITING : PortalPayments.Outcome.NOT_COMPLETED;
    }

    private boolean has(UUID reference, String status) {
        return jdbc.sql("select count(*) > 0 from provider_payment where reference = :r and status = :s").param("r", reference).param("s", status)
                .query(Boolean.class).single();
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(BRASILIA));
    }
}
