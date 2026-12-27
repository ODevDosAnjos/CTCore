package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-ASS-11 (D4): registra o reembolso integral, só até 7 dias do primeiro pagamento maior que zero e uma vez por CNPJ ou CPF (guardado só como hash). O estorno é feito pela equipe
 * no provedor, fora do sistema; aqui a fatura vira REFUNDED e a assinatura, Cancelada (exportação por 30 dias). Serviço do painel da plataforma (Sprint 15).
 */
@Service
public class SubscriptionRefunds {
    static final int WINDOW_DAYS = 7;

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Subscriptions subscriptions;
    private final AuditService audit;
    private final Clock clock;

    public SubscriptionRefunds(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Subscriptions subscriptions, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.subscriptions = subscriptions;
        this.audit = audit;
        this.clock = clock;
    }

    /** Recusa (409) fora do prazo, sem pagamento ou com documento que já teve reembolso; sem documento na organização, 422. */
    public void register(UUID org, AuditActor actor) {
        Scope.run(transactions, org, () -> {
            subscriptions.load(org, true).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            var first = jdbc.sql("select id, (paid_at at time zone 'America/Sao_Paulo')::date from subscription_invoice where organization_id = :o and status = 'PAID' and total_cents > 0 "
                    + "order by cycle_start limit 1").param("o", org).query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class)}).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
            if (Subscriptions.today(clock).isAfter(((LocalDate) first[1]).plusDays(WINDOW_DAYS))) throw new ApiStatusException(ErrorCode.CONFLICT);
            String document = jdbc.sql("select holder_document from organization where id = :o").param("o", org).query(String.class).optional().orElse(null);
            if (document == null || document.isBlank()) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
            // #135 (RN-PNL-05): o telefone do Coordenador e o e-mail de cobrança, só como hash, para o painel achar quem volta a se cadastrar.
            String phone = jdbc.sql("select a.phone from account_link l join account a on a.id = l.account_id where l.organization_id = :o and l.role = 'COORDINATOR' and l.status = 'ACTIVE' and a.phone is not null limit 1")
                    .param("o", org).query(String.class).optional().orElse(null);
            String payer = jdbc.sql("select billing_email from organization where id = :o").param("o", org).query(String.class).optional().orElse(null);
            int inserted = jdbc.sql("insert into subscription_refund (organization_id, invoice_id, holder_document_hash, phone_hash, payer_hash, refunded_at, registered_by) values (:o, :i, :h, :ph, :yh, :now, :by) "
                    + "on conflict (holder_document_hash) do nothing").param("o", org).param("i", first[0]).param("h", hash(document)).param("ph", hashOrNull(phone == null ? null : phone.replaceAll("\\D", "")))
                    .param("yh", hashOrNull(payer == null ? null : payer.toLowerCase())).param("now", OffsetDateTime.now(clock))
                    .param("by", actor.accountId(), java.sql.Types.OTHER).update();
            if (inserted == 0) throw new ApiStatusException(ErrorCode.CONFLICT);
            jdbc.sql("update subscription_invoice set status = 'REFUNDED' where id = :i and organization_id = :o").param("i", first[0]).param("o", org).update();
            jdbc.sql("update subscription set canceled_at = :now where organization_id = :o").param("now", OffsetDateTime.now(clock)).param("o", org).update();
            audit.record(new AuditEntry(actor, "subscription.refund_registered", "subscription_invoice", first[0].toString(), null, Map.of("status", "PAID"),
                    Map.of("status", "REFUNDED"), null, null));
            subscriptions.refresh(org, actor, null);
            return null;
        });
    }

    static String hash(String document) {
        return Codes.hash(document.replaceAll("\\D", ""));
    }

    private static String hashOrNull(String text) {
        return text == null || text.isEmpty() ? null : Codes.hash(text);
    }
}
