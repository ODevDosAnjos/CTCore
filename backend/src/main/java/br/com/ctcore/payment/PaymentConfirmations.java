package br.com.ctcore.payment;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.student.PortalFinance;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-PAG-10, RN-PAG-11, RN-COB-15: aplica ao nosso registro o que o provedor diz de uma tentativa. O aviso e a conciliação só apontam a tentativa; o
 * estado vem da consulta ao provedor. Idempotente por estado: a transição acontece uma vez, sob a trava da linha da tentativa (D7).
 * ponytail: a consulta ao provedor fica dentro da transação (trava a tentativa); rever no adaptador real, que pode demorar.
 */
@Service
public class PaymentConfirmations {
    public enum Result { APPLIED, DUPLICATE, IGNORED }

    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    /** Estados de partida permitidos para cada estado novo. */
    private static final Map<String, Set<String>> FROM = Map.of(
            "APPROVED", Set.of("CREATED", "DISPUTED"), "REFUSED", Set.of("CREATED"), "EXPIRED", Set.of("CREATED"),
            "REFUNDED", Set.of("APPROVED"), "DISPUTED", Set.of("APPROVED"), "CHARGED_BACK", Set.of("DISPUTED"));

    private record Attempt(UUID id, UUID unitId, String status, long amountCents, String method) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PaymentGateway gateway;
    private final Payments payments;
    private final AuditService audit;
    private final Notifications notifications;
    private final Clock clock;
    private final ReceiptMailer mailer;
    private final Refunds refunds;

    public PaymentConfirmations(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PaymentGateway gateway, Payments payments, AuditService audit,
            Notifications notifications, Clock clock, ReceiptMailer mailer, Refunds refunds) {
        this.refunds = refunds;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.gateway = gateway;
        this.payments = payments;
        this.audit = audit;
        this.notifications = notifications;
        this.clock = clock;
        this.mailer = mailer;
    }

    /** Roda no escopo da organização (sem sessão: aviso e agendador), com o contexto aberto para a auditoria. */
    <T> T inOrganization(UUID org, Supplier<T> work) {
        if (OrganizationContext.permits(org)) return transactions.execute(work);
        try (var ignored = OrganizationContext.open(new OrganizationPrincipal() {
            @Override public UUID organizationId() { return org; }
            @Override public UUID unitId() { return null; }
            @Override public Set<UUID> authorizedUnitIds() { return Set.of(); }
        })) {
            return transactions.execute(work);
        }
    }

    /** Consulta o provedor e aplica o resultado à tentativa {@code providerId} da organização. Falha da consulta propaga e nada é gravado. */
    public Result apply(UUID org, String providerId) {
        List<Runnable> after = new ArrayList<>();
        Result result = inOrganization(org, () -> within(org, providerId, after));
        // RN-NOT-04: depois do commit; a notificação nunca desfaz o pagamento (falha engolida em publish).
        after.forEach(Runnable::run);
        return result;
    }

    private Result within(UUID org, String providerId, List<Runnable> after) {
        Attempt a = jdbc.sql("select id, unit_id, status, amount_cents, method from payment_attempt where provider_id = :p and organization_id = :org for update")
                .param("p", providerId).param("org", org)
                .query((rs, n) -> new Attempt(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getLong(4), rs.getString(5))).single();
        PaymentCharge seen = gateway.consult(providerId);
        if (seen.amountCents() != a.amountCents()) {
            alert(org, a.id(), a.unitId(), "DIVERGENCE", "valor do provedor diferente do da tentativa");
            return Result.IGNORED;
        }
        String target = seen.status() == PaymentStatus.PENDING ? "CREATED" : seen.status().name();
        if (target.equals(a.status())) return "CREATED".equals(target) ? Result.IGNORED : Result.DUPLICATE;
        if (!FROM.getOrDefault(target, Set.of()).contains(a.status())) {
            alert(org, a.id(), a.unitId(), "DIVERGENCE", "provedor diz " + target + ", mas a tentativa está " + a.status());
            return Result.IGNORED;
        }
        jdbc.sql("update payment_attempt set status = :s, resolved_at = :now, provider_response = jsonb_build_object('id', cast(:id as text), 'status', cast(:s as text), "
                + "'amountCents', cast(:amount as bigint)) where id = :attempt").param("s", target).param("now", OffsetDateTime.now(clock)).param("id", providerId)
                .param("amount", seen.amountCents()).param("attempt", a.id()).update();
        audit.record(new AuditEntry(SYSTEM, "payment_attempt." + target.toLowerCase(Locale.ROOT), "payment_attempt", a.id().toString(), a.unitId(),
                Map.of("status", a.status()), Map.of("status", target, "amountCents", a.amountCents(), "method", a.method()), null, null));
        switch (target) {
            // RN-PAG-16 (issue 104, D8): o banco deu razão à academia; a contestação acaba e nada mais muda.
            case "APPROVED" -> {
                if ("DISPUTED".equals(a.status())) resolveDispute(a.id());
                else settle(org, a, providerId, after);
            }
            case "REFUSED" -> refuse(org, a, after);
            // D11 da issue 96: estorno feito no provedor, fora do sistema, não mexe na cobrança, mas avisa na hora.
            case "REFUNDED" -> alert(org, a.id(), a.unitId(), "DIVERGENCE", "provedor mudou para REFUNDED; a cobrança continua paga");
            // RN-PAG-16 (D8): contestação aberta: alerta e aviso no sino; a cobrança continua paga até o banco decidir.
            case "DISPUTED" -> {
                alert(org, a.id(), a.unitId(), "DISPUTE", "contestação aberta no cartão; a cobrança continua paga até o banco decidir");
                String student = studentOf(a.id());
                after.add(() -> notifications.publish(org, a.unitId(), NotificationType.PAYMENT_DISPUTED, "payment_attempt", a.id(),
                        Map.of("studentName", student, "amountCents", a.amountCents())));
            }
            // RN-PAG-16 (D8): o banco deu razão a quem pagou: estorno de sistema e a cobrança volta a ficar em aberto.
            case "CHARGED_BACK" -> {
                refunds.chargeBack(org, a.id(), providerId);
                resolveDispute(a.id());
            }
            default -> { }
        }
        return Result.APPLIED;
    }

    private void settle(UUID org, Attempt a, String providerId, List<Runnable> after) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        String method = "PIX".equals(a.method()) ? "PIX_MP" : a.method();
        // RN-RSP-02 (issue 102, D1): o recibo vai para a conta que iniciou o pagamento; tentativa sem conta usa o pagador da cobrança, como no balcão.
        String payer = jdbc.sql("select acc.email from payment_attempt pa join account acc on acc.id = pa.created_by_account_id where pa.id = :a")
                .param("a", a.id()).query(String.class).optional().orElse(null);
        for (var link : jdbc.sql("select charge_id, amount_cents from payment_attempt_charge where attempt_id = :a order by charge_id")
                .param("a", a.id()).query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getLong(2))).list()) {
            UUID chargeId = link.getKey();
            var charge = jdbc.sql("select student_id, amount_cents, status from charge where id = :id and organization_id = :org for update")
                    .param("id", chargeId).param("org", org)
                    .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3)}).single();
            String status = (String) charge[2];
            if ("OPEN".equals(status) && !link.getValue().equals(charge[1])) {
                // A cobrança mudou de valor depois da tentativa (reajuste): o recebido não é o devido, então uma pessoa decide.
                alert(org, a.id(), a.unitId(), "DIVERGENCE", "provedor aprovou, mas o valor da cobrança mudou depois da tentativa");
            } else if ("OPEN".equals(status)) {
                var done = payments.recordConfirmed(org, chargeId, a.unitId(), (UUID) charge[0], link.getValue(), method, "PORTAL", now, null, null,
                        providerId + ":" + chargeId, SYSTEM, true, null);
                after.add(() -> notifications.publish(org, a.unitId(), NotificationType.PAYMENT_RECEIVED, "charge", chargeId,
                        Map.of("studentName", done.studentName(), "amountCents", done.registered().amountCents())));
                // RF-PAG-06 (issue 102, D2): um e-mail por recibo, depois do commit; falha vira FAILED no ReceiptMailer e nunca desfaz o pagamento.
                String to = payer != null ? payer : done.email();
                after.add(() -> mailer.send(org, to, done.registered().receipt().code()));
            } else if ("PAID".equals(status)) {
                jdbc.sql("insert into payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id, detected_at) "
                        + "values (:id, :org, :charge, :attempt, :unit, :amount, :method, :provider, :now) on conflict (attempt_id, charge_id) do nothing")
                        .param("id", UUID.randomUUID()).param("org", org).param("charge", chargeId).param("attempt", a.id()).param("unit", a.unitId())
                        .param("amount", link.getValue()).param("method", a.method()).param("provider", providerId).param("now", now).update();
                audit.record(new AuditEntry(SYSTEM, "payment_duplicate.detected", "charge", chargeId.toString(), a.unitId(), Map.of(),
                        Map.of("attemptId", a.id().toString(), "amountCents", link.getValue(), "method", a.method()), null, null));
            } else {
                alert(org, a.id(), a.unitId(), "DIVERGENCE", "provedor aprovou, mas a cobrança está " + status + " e não pode receber a baixa");
            }
        }
    }

    private void refuse(UUID org, Attempt a, List<Runnable> after) {
        String student = studentOf(a.id());
        after.add(() -> notifications.publish(org, a.unitId(), NotificationType.PAYMENT_REFUSED, "payment_attempt", a.id(),
                Map.of("studentName", student, "amountCents", a.amountCents())));
        // RN-COM-11 (issue 885, D1 a D3): um e-mail por tentativa à conta que iniciou (senão, ao pagador da primeira cobrança), depois do commit.
        String to = jdbc.sql("select coalesce((select acc.email from payment_attempt pa join account acc on acc.id = pa.created_by_account_id where pa.id = :a), "
                + "(select coalesce(ga.email, s.email) from charge c join student s on s.id = c.student_id left join guardian g on g.id = c.payer_guardian_id "
                + "left join account ga on ga.id = g.account_id where c.id = (select charge_id from payment_attempt_charge where attempt_id = :a order by charge_id limit 1)))")
                .param("a", a.id()).query(String.class).optional().orElse(null);
        String references = jdbc.sql("select string_agg(" + PortalFinance.REFERENCE + ", ', ' order by c.reference_month nulls last, c.id) "
                + "from payment_attempt_charge pc join charge c on c.id = pc.charge_id" + PortalFinance.JOIN + "where pc.attempt_id = :a")
                .param("a", a.id()).query(String.class).single();
        String method = "PIX".equals(a.method()) ? "PIX_MP" : a.method();
        after.add(() -> mailer.refused(org, to, a.amountCents(), method, references));
    }

    private String studentOf(UUID attempt) {
        return jdbc.sql("select min(s.name) from payment_attempt_charge pc join charge c on c.id = pc.charge_id join student s on s.id = c.student_id "
                + "where pc.attempt_id = :a").param("a", attempt).query(String.class).single();
    }

    private void resolveDispute(UUID attempt) {
        jdbc.sql("update payment_alert set resolved_at = :now where attempt_id = :a and kind = 'DISPUTE' and resolved_at is null")
                .param("now", OffsetDateTime.now(clock)).param("a", attempt).update();
    }

    /** RN-PAG-12 (D13): um alerta em aberto não se repete para a mesma tentativa e tipo. */
    void alert(UUID org, UUID attempt, UUID unit, String kind, String detail) {
        jdbc.sql("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at) values (:id, :org, :unit, :attempt, :kind, :detail, :now) "
                + "on conflict (attempt_id, kind) where resolved_at is null do nothing")
                .param("id", UUID.randomUUID()).param("org", org).param("unit", unit).param("attempt", attempt).param("kind", kind).param("detail", detail)
                .param("now", OffsetDateTime.now(clock)).update();
    }
}
