package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.ChargeLocks;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.deactivation.Reactivation;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.student.PortalFinance;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RN-COB-12, RN-MAT-06: pagamento no balcão do valor total da cobrança em aberto, com recibo de número sequencial por unidade (RN-COB-16). */
@Service
public class Payments {
    static final Set<String> METHODS = Set.of("CASH", "PIX_KEY", "CARD_MACHINE", "TRANSFER");
    static final int MAX_OBSERVATION = 200;

    public record Input(String method, OffsetDateTime paidAt, String observation, Long amountCents, Boolean sendReceipt) {}

    public record Receipt(int number, String code) {}

    public record Registered(UUID id, UUID chargeId, long amountCents, String method, OffsetDateTime paidAt, UUID registeredBy, String observation,
            Receipt receipt, String receiptEmail) {}

    record Done(Registered registered, String email, UUID unitId, String studentName, List<Reactivation.Line> reactivated) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Clock clock;
    private final ReceiptMailer mailer;
    private final Notifications notifications;
    private final Reactivation reactivation;
    private final PortalNotices portalNotices;

    public Payments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Clock clock, ReceiptMailer mailer,
            Notifications notifications, Reactivation reactivation, PortalNotices portalNotices) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.clock = clock;
        this.mailer = mailer;
        this.notifications = notifications;
        this.reactivation = reactivation;
        this.portalNotices = portalNotices;
    }

    public Registered register(AccountPrincipal who, UUID chargeId, Input in, String ip) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        if (in.method() == null || !METHODS.contains(in.method())) throw new ApiValidationException("method", "valor inválido");
        OffsetDateTime now = OffsetDateTime.now(clock);
        if (in.paidAt() != null && in.paidAt().isAfter(now)) throw new ApiValidationException("paidAt", "não pode ser futuro");
        String observation = in.observation() == null || in.observation().isBlank() ? null : in.observation().strip();
        if (observation != null && observation.length() > MAX_OBSERVATION) throw new ApiValidationException("observation", "até 200 caracteres");
        OffsetDateTime paidAt = in.paidAt() == null ? now : in.paidAt();
        boolean send = Boolean.TRUE.equals(in.sendReceipt());
        Done done = transactions.execute(() -> settle(who, chargeId, "OPEN", in.method(), "MANAGEMENT", paidAt, observation, in.amountCents(), send, ip));
        return finish(who, done, send);
    }

    /**
     * Miolo do pagamento (balcão e confirmação de comprovante), dentro da transação da organização: trava a cobrança, confere o alcance e a situação de
     * partida ({@code from}: OPEN no balcão, IN_REVIEW na confirmação), grava pagamento, recibo e PAID, e a auditoria.
     */
    Done settle(AccountPrincipal who, UUID chargeId, String from, String method, String origin, OffsetDateTime paidAt, String observation, Long expectedCents, boolean send,
            String ip) {
        ChargeLocks.lock(jdbc, who.organizationId(), List.of(chargeId));
        // A trava da linha faz a segunda chamada esperar e ver a cobrança já paga (RNF-12).
        var charge = jdbc.sql("select unit_id, student_id, amount_cents, status from charge where id = :id and organization_id = :org for update")
                .param("id", chargeId).param("org", who.organizationId())
                .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getLong(3), rs.getString(4)})
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        UUID unit = (UUID) charge[0];
        if (permissions.grant(who, Permission.COLLECTIONS, unit) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        if (!from.equals(charge[3])) throw new ApiStatusException(ErrorCode.CHARGE_NOT_PAYABLE);
        long amount = (Long) charge[2];
        if (expectedCents != null && expectedCents != amount) throw new ApiStatusException(ErrorCode.UNPROCESSABLE);
        return recordConfirmed(who.organizationId(), chargeId, unit, (UUID) charge[1], amount, method, origin, paidAt, observation, who.accountId(), null,
                null, new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), send, ip);
    }

    /**
     * Gravação do pagamento sem pessoa: pagamento, recibo de número sequencial da unidade, cobrança PAID e auditoria. A cobrança já está travada e conferida
     * por quem chama (balcão, comprovante ou confirmação online). {@code by} e {@code externalId} são nulos quando não há pessoa nem id do provedor;
     * {@code startedBy} é a conta que iniciou o pagamento no portal (nula no balcão e no comprovante) e recebe o aviso no lugar de quem paga.
     */
    Done recordConfirmed(UUID org, UUID chargeId, UUID unit, UUID student, long amount, String method, String origin, OffsetDateTime paidAt, String observation,
            UUID by, String externalId, UUID startedBy, AuditActor actor, boolean send, String ip) {
        UUID paymentId = UUID.randomUUID();
        jdbc.sql("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at, registered_by_account_id, observation, external_id) "
                + "values (:id, :org, :charge, :student, :unit, :amount, :method, :origin, :paidAt, :by, :obs, :ext)")
                .param("id", paymentId).param("org", org).param("charge", chargeId).param("student", student).param("unit", unit)
                .param("amount", amount).param("method", method).param("origin", origin).param("paidAt", paidAt).param("by", by).param("obs", observation).param("ext", externalId).update();
        // A linha do contador trava até o fim da transação: números consecutivos, sem repetir e sem lacuna se algo falhar depois.
        int number = jdbc.sql("insert into receipt_counter (unit_id, organization_id, last_number) values (:unit, :org, 1) "
                + "on conflict (unit_id) do update set last_number = receipt_counter.last_number + 1 returning last_number")
                .param("unit", unit).param("org", org).query(Integer.class).single();
        String code = ReceiptCodes.next();
        jdbc.sql("insert into receipt (id, organization_id, payment_id, unit_id, number, code) values (:id, :org, :payment, :unit, :number, :code)")
                .param("id", UUID.randomUUID()).param("org", org).param("payment", paymentId).param("unit", unit)
                .param("number", number).param("code", code).update();
        // RN-COB-16: o pagador da data da baixa fica gravado; o recibo não muda se o responsável for trocado ou desligado depois.
        jdbc.sql("update charge c set status = 'PAID', payer_guardian_id = " + Charges.payerGuardian("c", "s") + " from student s where s.id = c.student_id and c.id = :id")
                .param("now", OffsetDateTime.now(clock)).param("id", chargeId).update();
        audit.record(new AuditEntry(actor, "payment.registered", "payment",
                paymentId.toString(), unit, Map.of(), Map.of("chargeId", chargeId.toString(), "amountCents", amount, "method", method, "receiptNumber", number, "receiptRequested", send),
                null, ip));
        publishConfirmed(org, chargeId, student, startedBy, amount, method, paidAt, number);
        // O endereço vem do cadastro (nunca do cliente); o envio só sai depois do commit (D7).
        String to = !send ? null : jdbc.sql("select " + Charges.payerEmail("c", "s", "ga") + " from charge c join student s on s.id = c.student_id "
                + "left join guardian g on g.id = " + Charges.payerGuardian("c", "s") + " left join account ga on ga.id = g.account_id where c.id = :id")
                .param("now", OffsetDateTime.now(clock)).param("id", chargeId).query(String.class).optional().orElse(null);
        return new Done(new Registered(paymentId, chargeId, amount, method, paidAt, by, observation, new Receipt(number, code), "NOT_REQUESTED"), to, unit,
                jdbc.sql("select name from student where id = :id").param("id", student).query(String.class).single(),
                // RN-INA-05: ponto único dos três caminhos (balcão, comprovante e online); roda na transação do pagamento, com a cobrança já paga.
                reactivation.apply(org, student, chargeId, actor));
    }

    /** RF-POR-06 (#1288): "Pagamento confirmado" sempre entra no portal, com ou sem o envio do recibo; a quem iniciou, senão a quem paga. */
    private void publishConfirmed(UUID org, UUID chargeId, UUID student, UUID startedBy, long amount, String method, OffsetDateTime paidAt, int number) {
        var row = jdbc.sql("select " + PortalFinance.REFERENCE + " as reference, u.timezone from charge c join unit u on u.organization_id = c.organization_id "
                + "and u.id = c.unit_id" + PortalFinance.JOIN + "where c.id = :id").param("id", chargeId).query().singleRow();
        var text = portalNotices.text(PortalNoticeType.PAYMENT_CONFIRMED, ReceiptPdf.money(amount), ReceiptPdf.method(method),
                ReceiptPdf.when(paidAt, (String) row.get("timezone")), row.get("reference"), String.valueOf(number));
        if (!portalNotices.toAccount(org, startedBy, List.of(student), PortalNoticeType.PAYMENT_CONFIRMED, text, portalNotices.ofCharge(org, chargeId))) {
            portalNotices.toPayer(org, PortalNoticeType.PAYMENT_CONFIRMED, text, chargeId);
        }
    }

    /** Depois do commit: avisos da reativação (RN-INA-05, 10). */
    void notifyReactivated(UUID org, Done done) {
        reactivation.notify(org, done.reactivated());
    }

    /** Depois do commit: notificação (nunca desfaz o pagamento) e, se pedido, o e-mail do recibo. */
    Registered finish(AccountPrincipal who, Done done, boolean send) {
        Registered r = done.registered();
        // RN-NOT-04: depois do commit; a notificação nunca desfaz o pagamento (falha engolida em publish).
        notifications.publish(who.organizationId(), done.unitId(), NotificationType.PAYMENT_RECEIVED, "charge", r.chargeId(),
                Map.of("studentName", done.studentName(), "amountCents", r.amountCents()));
        notifyReactivated(who.organizationId(), done);
        if (!send) return r;
        String status = mailer.send(who.organizationId(), done.email(), r.receipt().code());
        return new Registered(r.id(), r.chargeId(), r.amountCents(), r.method(), r.paidAt(), r.registeredBy(), r.observation(), r.receipt(), status);
    }
}
