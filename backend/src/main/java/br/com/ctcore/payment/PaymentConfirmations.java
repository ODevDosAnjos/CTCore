package br.com.ctcore.payment;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.ChargeLocks;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.billing.PayLinks;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.student.PortalFinance;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-PAG-10, RN-PAG-11, RN-COB-15: aplica ao nosso registro os pagamentos que o provedor tem para a referência de uma tentativa. O aviso e a conciliação só
 * apontam a tentativa; o estado vem da consulta ao provedor. Cada pagamento é uma linha de {@code provider_payment}, e a transição dele acontece uma vez, sob a
 * trava da linha da tentativa (D7). Recusa não encerra a tentativa: ela só fecha quando o link vence (R6).
 * RN-PAG-19 (issue 922): dinheiro aprovado que não virou baixa abre um caso em {@code payment_duplicate}, um por pagamento do provedor e cobrança.
 * ponytail: a consulta ao provedor fica dentro da transação (trava a tentativa); rever no adaptador real, que pode demorar.
 */
@Service
public class PaymentConfirmations {
    public enum Result { APPLIED, DUPLICATE, IGNORED }

    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    /** Estados de partida permitidos para cada estado novo de um pagamento já conhecido. O dinheiro que voltou vale mesmo se o aviso do meio falhou (issue 1173). */
    private static final Map<String, Set<String>> FROM = Map.of(
            "APPROVED", Set.of("PENDING", "DISPUTED"), "REFUSED", Set.of("PENDING"), "EXPIRED", Set.of("PENDING"),
            "REFUNDED", Set.of("APPROVED", "DISPUTED"), "DISPUTED", Set.of("APPROVED"), "CHARGED_BACK", Set.of("APPROVED", "DISPUTED"));

    private record Attempt(UUID id, UUID unitId, String status, long amountCents, OffsetDateTime expiresAt, OffsetDateTime createdAt) {}

    private record Starter(UUID account, String email) {}

    private static final Logger LOG = LoggerFactory.getLogger(PaymentConfirmations.class);

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PaymentGateway gateway;
    private final Payments payments;
    private final AuditService audit;
    private final Notifications notifications;
    private final Clock clock;
    private final ReceiptMailer mailer;
    private final Refunds refunds;
    private final ProviderPayments provider;
    private final PortalNotices portalNotices;
    private final PayLinks payLinks;

    public PaymentConfirmations(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PaymentGateway gateway, Payments payments, AuditService audit,
            Notifications notifications, Clock clock, ReceiptMailer mailer, Refunds refunds, ProviderPayments provider, PortalNotices portalNotices,
            PayLinks payLinks) {
        this.portalNotices = portalNotices;
        this.payLinks = payLinks;
        this.provider = provider;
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

    /** Consulta o provedor e aplica à tentativa {@code reference} da organização. Falha da consulta propaga e nada é gravado. */
    public Result apply(UUID org, UUID reference) {
        List<Runnable> after = new ArrayList<>();
        List<PaymentCharge> seen = new ArrayList<>();
        Result result;
        try {
            result = inOrganization(org, () -> within(org, reference, seen, after));
        } catch (RuntimeException e) {
            // RN-PAG-19: o provedor aprovou e a gravação falhou; o caso entra em transação nova e o erro segue como antes.
            if (seen.stream().anyMatch(p -> p.status() == PaymentStatus.APPROVED)) openAfterFailure(org, reference, seen);
            throw e;
        }
        // RN-NOT-04: depois do commit; a notificação nunca desfaz o pagamento (falha engolida em publish).
        after.forEach(Runnable::run);
        return result;
    }

    /** Issue 1006 (R7): a conta em que a tentativa foi criada, que não muda quando a unidade troca de conta. Dentro da transação. */
    PaymentGateway.Account accountOfAttempt(UUID org, UUID attempt) {
        return jdbc.sql("select a.payment_account_id, p.reference from payment_attempt a left join payment_account p on p.id = a.payment_account_id "
                + "where a.id = :id and a.organization_id = :org").param("id", attempt).param("org", org)
                .query((rs, n) -> new PaymentGateway.Account(rs.getObject(1, UUID.class), rs.getString(2))).single();
    }

    private Attempt locked(UUID org, UUID reference) {
        return jdbc.sql("select id, unit_id, status, amount_cents, expires_at, created_at from payment_attempt where id = :id and organization_id = :org for update")
                .param("id", reference).param("org", org)
                .query((rs, n) -> new Attempt(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getLong(4), rs.getObject(5, OffsetDateTime.class),
                        rs.getObject(6, OffsetDateTime.class)))
                .single();
    }

    private Result within(UUID org, UUID reference, List<PaymentCharge> seen, List<Runnable> after) {
        Attempt a = locked(org, reference);
        seen.addAll(gateway.paymentsOf(accountOfAttempt(org, reference), reference.toString()));
        // Issue 1173: todas as cobranças juntas, antes do contador de recibo; e só depois da consulta, para o balcão não esperar o provedor.
        if (!seen.isEmpty()) {
            ChargeLocks.lock(jdbc, org, jdbc.sql("select charge_id from payment_attempt_charge where attempt_id = :a").param("a", reference).query(UUID.class).list());
        }
        Result result = Result.IGNORED;
        List<String> divergences = new ArrayList<>();
        for (PaymentCharge p : seen) {
            Result one = one(org, locked(org, reference), p, divergences, after);
            if (one == Result.APPLIED || result == Result.IGNORED) result = one;
        }
        alerts(org, a, divergences);
        return close(org, locked(org, reference), after) ? Result.APPLIED : result;
    }

    /**
     * RN-PNL-05 (issue 1191): a consulta e a gravação deram certo, então a falha do aviso acabou. A divergência fica enquanto há caso aberto; sem caso, até a consulta
     * bater. Tentativa em que a gestão já fechou todos os casos não alerta de novo, mesmo que o provedor continue dizendo o mesmo.
     */
    private void alerts(UUID org, Attempt a, List<String> divergences) {
        resolveAlerts(jdbc, a.id(), OffsetDateTime.now(clock), "WEBHOOK_FAILURE");
        var cases = jdbc.sql("select count(*), count(*) filter (where status = 'OPEN') from payment_duplicate where attempt_id = :a").param("a", a.id())
                .query((rs, n) -> Map.entry(rs.getInt(1), rs.getInt(2))).single();
        boolean open = cases.getValue() > 0;
        boolean decided = cases.getKey() > 0 && !open;
        if (!divergences.isEmpty() && !decided) alert(org, a.id(), a.unitId(), "DIVERGENCE", divergences.get(0));
        else if (!open) resolveAlerts(jdbc, a.id(), OffsetDateTime.now(clock), "DIVERGENCE");
    }

    /** Um pagamento do provedor: grava a transição e faz o que ela pede. */
    private Result one(UUID org, Attempt a, PaymentCharge p, List<String> divergences, List<Runnable> after) {
        // RN-PAG-19: o provedor devolveu o dinheiro; não há mais o que a gestão resolver.
        if (p.status() == PaymentStatus.REFUNDED || p.status() == PaymentStatus.CHARGED_BACK) consumeCases(org, a, p.id(), Long.MAX_VALUE);
        if (p.amountCents() != a.amountCents()) {
            // Recusado, vencido ou devolvido não deixa dinheiro a resolver.
            if (Set.of(PaymentStatus.PENDING, PaymentStatus.APPROVED, PaymentStatus.DISPUTED).contains(p.status())) divergences.add("valor do provedor diferente do da tentativa");
            if (p.status() == PaymentStatus.APPROVED) openUnsettled(org, a, p, after);
            return Result.IGNORED;
        }
        String target = p.status().name();
        var before = jdbc.sql("select status, refunded_cents from provider_payment where provider_payment_id = :p").param("p", p.id())
                .query((rs, n) -> Map.entry(rs.getString(1), rs.getLong(2))).optional().orElse(null);
        String known = before == null ? null : before.getKey();
        // RN-PAG-14: o que o provedor devolveu desde a última consulta.
        long refunded = p.refundedCents() - (before == null ? 0 : before.getValue());
        if (target.equals(known)) {
            // Issue 1173: também durante a contestação; o aviso da devolução pode ter falhado antes dela.
            if (refunded > 0 && ("APPROVED".equals(target) || "DISPUTED".equals(target))) {
                provider.save(org, a.unitId(), a.id(), p);
                giveBack(org, a, p, refunded);
                return Result.APPLIED;
            }
            return "PENDING".equals(target) ? Result.IGNORED : Result.DUPLICATE;
        }
        if (known != null && !FROM.getOrDefault(target, Set.of()).contains(known)) {
            divergences.add("provedor diz " + target + ", mas o pagamento está " + known);
            if ("APPROVED".equals(target) && ("REFUSED".equals(known) || "EXPIRED".equals(known))) openUnsettled(org, a, p, after);
            return Result.IGNORED;
        }
        provider.save(org, a.unitId(), a.id(), p);
        switch (target) {
            case "APPROVED" -> {
                // RN-PAG-16 (issue 104, D8): o banco deu razão à academia; a contestação acaba e nada mais muda.
                if ("DISPUTED".equals(known)) {
                    move(a, "APPROVED", p);
                    resolveDispute(a.id());
                } else {
                    // Dinheiro que chega num link já aprovado não muda a tentativa: vira duplicidade na baixa.
                    if (!"APPROVED".equals(a.status())) move(a, "APPROVED", p);
                    settle(org, a, p, divergences, after);
                }
                if (refunded > 0) giveBack(org, a, p, refunded);
            }
            // RN-PAG-14: estorno total feito no provedor: a cobrança fica Estornada, sem alerta de divergência.
            case "REFUNDED" -> {
                if (known == null) return Result.APPLIED;
                // Voltou tudo: não depende do acumulado nem do que os casos já consumiram.
                refunds.reflect(org, a.id(), p.id(), p.amountCents());
                if ("DISPUTED".equals(known)) resolveDispute(a.id());
                // A tentativa só muda se o devolvido é o pagamento que a aprovou (um segundo pagamento devolvido não a desfaz).
                if (jdbc.sql("select count(*) > 0 from payment_attempt where id = :a and provider_response ->> 'id' = :p").param("a", a.id()).param("p", p.id())
                        .query(Boolean.class).single()) {
                    move(a, "REFUNDED", p);
                }
            }
            // RN-PAG-16 (D8): contestação aberta: alerta e aviso no sino; a cobrança continua paga até o banco decidir.
            case "DISPUTED" -> {
                if (refunded > 0) giveBack(org, a, p, refunded);
                move(a, "DISPUTED", p);
                alert(org, a.id(), a.unitId(), "DISPUTE", "contestação aberta no cartão; a cobrança continua paga até o banco decidir");
                String student = studentOf(a.id());
                after.add(() -> notifications.publish(org, a.unitId(), NotificationType.PAYMENT_DISPUTED, "payment_attempt", a.id(),
                        Map.of("studentName", student, "amountCents", a.amountCents())));
            }
            // RN-PAG-16 (D8): o banco deu razão a quem pagou: estorno de sistema e a cobrança volta a ficar em aberto.
            case "CHARGED_BACK" -> {
                move(a, "CHARGED_BACK", p);
                refunds.chargeBack(org, a.id(), p.id());
                resolveDispute(a.id());
            }
            // A recusa não encerra a tentativa (R6); fica só na auditoria.
            case "REFUSED" -> audit.record(new AuditEntry(SYSTEM, "payment_attempt.payment_refused", "payment_attempt", a.id().toString(), a.unitId(), Map.of(),
                    Map.of("amountCents", p.amountCents(), "method", p.method().name()), null, null));
            default -> { }
        }
        return "PENDING".equals(target) && known == null ? Result.IGNORED : Result.APPLIED;
    }

    /** A situação da tentativa acompanha o dinheiro que entrou por ela; o meio é o do pagamento que a mudou. */
    private void move(Attempt a, String target, PaymentCharge p) {
        jdbc.sql("update payment_attempt set status = :s, method = :m, resolved_at = :now, provider_response = jsonb_build_object('id', cast(:id as text), "
                + "'status', cast(:s as text), 'amountCents', cast(:amount as bigint)) where id = :attempt")
                .param("s", target).param("m", p.method().name()).param("now", OffsetDateTime.now(clock)).param("id", p.id()).param("amount", p.amountCents())
                .param("attempt", a.id()).update();
        audit.record(new AuditEntry(SYSTEM, "payment_attempt." + target.toLowerCase(Locale.ROOT), "payment_attempt", a.id().toString(), a.unitId(),
                Map.of("status", a.status()), Map.of("status", target, "amountCents", a.amountCents(), "method", p.method().name()), null, null));
    }

    /**
     * R6, R9: link vencido sem aprovação e sem boleto a vencer fecha a tentativa. Com recusa fica REFUSED, com um aviso e um e-mail; sem ela, EXPIRED e nada se
     * avisa.
     */
    private boolean close(UUID org, Attempt a, List<Runnable> after) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        if (!"CREATED".equals(a.status()) || a.expiresAt() == null || a.expiresAt().isAfter(now)) return false;
        boolean waiting = jdbc.sql("select count(*) > 0 from provider_payment p join unit u on u.id = p.unit_id where p.reference = :a and p.status = 'PENDING' "
                + "and p.boleto_due_on >= (cast(:now as timestamptz) at time zone u.timezone)::date").param("a", a.id()).param("now", now).query(Boolean.class).single();
        if (waiting) return false;
        String refused = jdbc.sql("select method from provider_payment where reference = :a and status = 'REFUSED' order by updated_at desc limit 1")
                .param("a", a.id()).query(String.class).optional().orElse(null);
        String target = refused == null ? "EXPIRED" : "REFUSED";
        jdbc.sql("update payment_attempt set status = :s, method = :m, resolved_at = :now where id = :attempt").param("s", target)
                .param("m", refused, java.sql.Types.VARCHAR).param("now", now).param("attempt", a.id()).update();
        audit.record(new AuditEntry(SYSTEM, "payment_attempt." + target.toLowerCase(Locale.ROOT), "payment_attempt", a.id().toString(), a.unitId(),
                Map.of("status", a.status()), Map.of("status", target, "amountCents", a.amountCents()), null, null));
        if (refused != null) refuse(org, a, refused, after);
        return true;
    }

    private void settle(UUID org, Attempt a, PaymentCharge p, List<String> divergences, List<Runnable> after) {
        OffsetDateTime paidAt = paidAt(a, p);
        String method = recordedMethod(p.method().name());
        // RN-RSP-02 (issue 102, D1): o recibo vai para a conta que iniciou o pagamento; tentativa sem conta, ou de login apagado (RN-LGP-05), usa o pagador da cobrança, como no balcão.
        Starter starter = starter(a.id());
        Map<String, List<String>> receipts = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        List<Payments.Done> settled = new ArrayList<>();
        after.add(() -> payments.notifyReactivated(org, settled));
        for (var link : jdbc.sql("select charge_id, amount_cents from payment_attempt_charge where attempt_id = :a order by charge_id")
                .param("a", a.id()).query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getLong(2))).list()) {
            UUID chargeId = link.getKey();
            var charge = jdbc.sql("select student_id, amount_cents, status from charge where id = :id and organization_id = :org for update")
                    .param("id", chargeId).param("org", org)
                    .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3)}).single();
            String status = (String) charge[2];
            if ("OPEN".equals(status) && !link.getValue().equals(charge[1])) {
                // A cobrança mudou de valor depois da tentativa (reajuste): o recebido não é o devido, então uma pessoa decide.
                divergences.add("provedor aprovou, mas o valor da cobrança mudou depois da tentativa");
                openCase(org, a, p, chargeId, link.getValue(), "UNMATCHED", after);
            } else if ("OPEN".equals(status)) {
                var done = payments.recordConfirmed(org, chargeId, a.unitId(), (UUID) charge[0], link.getValue(), method, "PORTAL", paidAt, null, null,
                        p.id() + ":" + chargeId, starter.account(), SYSTEM, true, null);
                closeCases(a, chargeId, "SETTLED");
                after.add(() -> notifications.publish(org, a.unitId(), NotificationType.PAYMENT_RECEIVED, "charge", chargeId,
                        Map.of("studentName", done.studentName(), "amountCents", done.registered().amountCents())));
                settled.add(done);
                String to = starter.email() != null ? starter.email() : done.email();
                receipts.computeIfAbsent(Objects.toString(to, ""), k -> new ArrayList<>()).add(done.registered().receipt().code());
            } else if ("PAID".equals(status)) {
                openCase(org, a, p, chargeId, link.getValue(), "DUPLICATE", after);
            } else {
                divergences.add("provedor aprovou, mas a cobrança está " + status + " e não pode receber a baixa");
                openCase(org, a, p, chargeId, link.getValue(), "UNMATCHED", after);
            }
        }
        // RF-PAG-06 (issues 102 e 1289): um e-mail por pessoa com os recibos do pagamento, depois do commit; falha vira FAILED no ReceiptMailer e nunca desfaz o pagamento.
        receipts.forEach((to, codes) -> after.add(() -> mailer.send(org, to, codes)));
    }

    /** RN-PAG-10 (issue 1173): a data que o provedor informa, entre a criação do link e agora; sem ela, ou no futuro, vale a hora da baixa. */
    private OffsetDateTime paidAt(Attempt a, PaymentCharge p) {
        return p.paidBetween(a.createdAt(), OffsetDateTime.now(clock));
    }

    /** O meio gravado na baixa: o Pix pela página é o do provedor, não o da chave. */
    private static String recordedMethod(String method) {
        return "PIX".equals(method) ? "PIX_MP" : method;
    }

    /** Abre um caso para cada cobrança da tentativa que não recebeu baixa deste pagamento: duplicidade se já está paga, sem baixa nos demais. */
    private void openUnsettled(UUID org, Attempt a, PaymentCharge p, List<Runnable> after) {
        for (var link : jdbc.sql("select pc.charge_id, pc.amount_cents, c.status from payment_attempt_charge pc join charge c on c.id = pc.charge_id "
                + "where pc.attempt_id = :a and not exists (select 1 from payment p where p.charge_id = pc.charge_id and p.external_id = :p || ':' || pc.charge_id) "
                + "order by pc.charge_id").param("a", a.id()).param("p", p.id())
                .query((rs, n) -> new Object[] {rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3)}).list()) {
            openCase(org, a, p, (UUID) link[0], (Long) link[1], "PAID".equals(link[2]) ? "DUPLICATE" : "UNMATCHED", after);
        }
    }

    private void openAfterFailure(UUID org, UUID reference, List<PaymentCharge> seen) {
        try {
            List<Runnable> after = new ArrayList<>();
            inOrganization(org, () -> {
                Attempt a = locked(org, reference);
                for (PaymentCharge p : seen) if (p.status() == PaymentStatus.APPROVED) openUnsettled(org, a, p, after);
                return null;
            });
            after.forEach(Runnable::run);
        } catch (RuntimeException e) {
            LOG.error("payment case not recorded attempt={} error={}", reference, e.getClass().getSimpleName());
        }
    }

    /** RN-PAG-19: um caso por pagamento do provedor e cobrança, que não reabre; só o que entrou audita e avisa a gestão (uma notificação por pagamento). */
    private void openCase(UUID org, Attempt a, PaymentCharge p, UUID chargeId, long cents, String kind, List<Runnable> after) {
        if (cents <= 0) return;
        int inserted = jdbc.sql("insert into payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id, detected_at, kind) "
                + "values (:id, :org, :charge, :attempt, :unit, :amount, :method, :provider, :now, :kind) on conflict (provider_id, charge_id) do nothing")
                .param("id", UUID.randomUUID()).param("org", org).param("charge", chargeId).param("attempt", a.id()).param("unit", a.unitId())
                .param("amount", cents).param("method", p.method().name()).param("provider", p.id()).param("now", OffsetDateTime.now(clock)).param("kind", kind).update();
        if (inserted == 0) return;
        boolean duplicate = "DUPLICATE".equals(kind);
        audit.record(new AuditEntry(SYSTEM, duplicate ? "payment_duplicate.detected" : "payment_unmatched.detected", "charge", chargeId.toString(), a.unitId(), Map.of(),
                Map.of("attemptId", a.id().toString(), "amountCents", cents, "method", p.method().name()), null, null));
        String student = jdbc.sql("select s.name from charge c join student s on s.id = c.student_id where c.id = :c").param("c", chargeId).query(String.class).single();
        after.add(() -> notifications.publish(org, a.unitId(), duplicate ? NotificationType.PAYMENT_DUPLICATE : NotificationType.PAYMENT_UNMATCHED,
                "payment_attempt", a.id(), Map.of("studentName", student, "amountCents", cents)));
    }

    /** Fecha sozinho o caso "sem baixa" da cobrança que acabou de receber a baixa. */
    private void closeCases(Attempt a, UUID charge, String status) {
        resolved(a, status, jdbc.sql("update payment_duplicate set status = :s, resolved_at = :now where attempt_id = :a and status = 'OPEN' "
                + "and charge_id = :charge and kind = 'UNMATCHED' returning id")
                .param("s", status).param("now", OffsetDateTime.now(clock)).param("a", a.id()).param("charge", charge).query(UUID.class).list());
    }

    /** RN-PAG-14 (issue 1173): o provedor devolveu {@code cents} do pagamento e não diz de qual cobrança: sai dos casos dele, e só o que sobrar é das cobranças quitadas. */
    private void giveBack(UUID org, Attempt a, PaymentCharge p, long cents) {
        refunds.reflect(org, a.id(), p.id(), consumeCases(org, a, p.id(), cents));
    }

    /**
     * RN-PAG-19 (issue 1173): abate {@code cents} dos casos do pagamento e devolve o que sobrou. Primeiro o caso de valor igual; depois os que a gestão marcou como devolvidos
     * antes do aviso; depois os abertos, por vencimento. O aberto que zera fecha. Cobrança que depois recebeu a baixa deste pagamento fica fora: o dinheiro está nela.
     */
    private long consumeCases(UUID org, Attempt a, String payment, long cents) {
        record Case(UUID id, String status, long refunded, long left) {}
        long left = cents;
        for (Case c : jdbc.sql("select d.id, d.status, d.refunded_cents, d.amount_cents - d.refunded_cents from payment_duplicate d join charge c on c.id = d.charge_id "
                + "where d.organization_id = :org and d.provider_id = :p and d.status in ('OPEN', 'REFUNDED') and d.refunded_cents < d.amount_cents "
                + "and not exists (select 1 from payment s where s.charge_id = d.charge_id and s.external_id = d.provider_id || ':' || d.charge_id) "
                + "order by (d.amount_cents - d.refunded_cents = :cents) desc, d.status = 'OPEN', c.due_on, c.id for update of d")
                .param("org", org).param("p", payment).param("cents", cents)
                .query((rs, n) -> new Case(rs.getObject(1, UUID.class), rs.getString(2), rs.getLong(3), rs.getLong(4))).list()) {
            if (left == 0) break;
            long taken = Math.min(left, c.left());
            left -= taken;
            String status = taken == c.left() ? "REFUNDED" : c.status();
            jdbc.sql("update payment_duplicate set refunded_cents = refunded_cents + :taken, status = :s, "
                    + "resolved_at = case when status = :s then resolved_at else :now end where id = :id")
                    .param("taken", taken).param("s", status).param("now", OffsetDateTime.now(clock)).param("id", c.id()).update();
            audit.record(new AuditEntry(SYSTEM, status.equals(c.status()) ? "payment_case.refunded" : "payment_case.resolved", "payment_duplicate", c.id().toString(), a.unitId(),
                    Map.of("status", c.status(), "refundedCents", c.refunded()), Map.of("status", status, "refundedCents", c.refunded() + taken), null, null));
        }
        return left;
    }

    private void resolved(Attempt a, String status, List<UUID> cases) {
        for (UUID closed : cases) {
            audit.record(new AuditEntry(SYSTEM, "payment_case.resolved", "payment_duplicate", closed.toString(), a.unitId(), Map.of("status", "OPEN"),
                    Map.of("status", status), null, null));
        }
    }

    private void refuse(UUID org, Attempt a, String refusedMethod, List<Runnable> after) {
        String student = studentOf(a.id());
        after.add(() -> notifications.publish(org, a.unitId(), NotificationType.PAYMENT_REFUSED, "payment_attempt", a.id(),
                Map.of("studentName", student, "amountCents", a.amountCents())));
        // RN-COM-11 (issue 885, D1 a D3): um e-mail por tentativa à conta que iniciou (senão, ao pagador da primeira cobrança), depois do commit.
        String to = jdbc.sql("select coalesce((select acc.email from payment_attempt pa join account acc on acc.id = pa.created_by_account_id and acc.status <> 'DEACTIVATED' where pa.id = :a), "
                + "(select " + Charges.payerEmail("c", "s", "ga") + " from charge c join student s on s.id = c.student_id left join guardian g on g.id = " + Charges.payerGuardian("c", "s") + " "
                + "left join account ga on ga.id = g.account_id where c.id = (select charge_id from payment_attempt_charge where attempt_id = :a order by charge_id limit 1)))")
                .param("now", OffsetDateTime.now(clock)).param("a", a.id()).query(String.class).optional().orElse(null);
        String references = jdbc.sql("select string_agg(" + PortalFinance.REFERENCE + ", ', ' order by c.reference_month nulls last, c.id) "
                + "from payment_attempt_charge pc join charge c on c.id = pc.charge_id" + PortalFinance.JOIN + "where pc.attempt_id = :a")
                .param("a", a.id()).query(String.class).single();
        String method = recordedMethod(refusedMethod);
        publishRefused(org, a, method, references);
        if (toldToday(a.id())) return;
        String link = payLinkWithoutAccount(org, a.id());
        after.add(() -> mailer.refused(org, to, link, a.amountCents(), method, references));
    }

    /**
     * RN-COM-11 (issue 1289): o e-mail de recusa vai uma vez por cobrança e dia (no fuso da unidade): se todas as cobranças desta tentativa já tiveram outra
     * recusada hoje, fica só o portal.
     */
    private boolean toldToday(UUID attempt) {
        return jdbc.sql("select not exists (select 1 from payment_attempt_charge mine join payment_attempt pa on pa.id = mine.attempt_id "
                + "join unit u on u.id = pa.unit_id where mine.attempt_id = :a and not exists (select 1 from payment_attempt_charge other "
                + "join payment_attempt o on o.id = other.attempt_id where other.charge_id = mine.charge_id and o.id <> :a and o.status = 'REFUSED' "
                + "and (o.resolved_at at time zone u.timezone)::date = (cast(:now as timestamptz) at time zone u.timezone)::date))")
                .param("a", attempt).param("now", OffsetDateTime.now(clock)).query(Boolean.class).single();
    }

    /** Issue 1290 (D8): quem pagou sem login recebe o link que não pede login; nulo quando há uma conta ativa por trás da tentativa (portal). */
    private String payLinkWithoutAccount(UUID org, UUID attempt) {
        boolean account = jdbc.sql("select exists (select 1 from payment_attempt pa join account acc on acc.id = pa.created_by_account_id and acc.status <> 'DEACTIVATED' where pa.id = :a)")
                .param("a", attempt).query(Boolean.class).single();
        if (account) return null;
        UUID charge = jdbc.sql("select charge_id from payment_attempt_charge where attempt_id = :a order by charge_id limit 1").param("a", attempt).query(UUID.class).single();
        return payLinks.issue(org, charge, OffsetDateTime.now(clock));
    }

    /** RF-POR-06 (#1288): um aviso por tentativa, com uma linha por aluno dela; a quem iniciou, senão a quem paga a primeira cobrança. */
    private void publishRefused(UUID org, Attempt a, String method, String references) {
        List<UUID> students = jdbc.sql("select distinct c.student_id from payment_attempt_charge pc join charge c on c.id = pc.charge_id where pc.attempt_id = :a")
                .param("a", a.id()).query(UUID.class).list();
        UUID first = jdbc.sql("select charge_id from payment_attempt_charge where attempt_id = :a order by charge_id limit 1").param("a", a.id()).query(UUID.class).single();
        var text = portalNotices.text(PortalNoticeType.PAYMENT_REFUSED, ReceiptPdf.money(a.amountCents()), ReceiptPdf.method(method), references);
        var about = new PortalNotices.About(a.unitId(), null, "payment_attempt", a.id(), null);
        if (!portalNotices.toAccount(org, starter(a.id()).account(), students, PortalNoticeType.PAYMENT_REFUSED, text, about)) {
            portalNotices.toAccount(org, portalNotices.payerOf(org, first), students, PortalNoticeType.PAYMENT_REFUSED, text, about);
        }
    }

    /** A conta que iniciou a tentativa; os dois nulos sem ela ou com o login apagado (RN-LGP-05). */
    private Starter starter(UUID attempt) {
        return jdbc.sql("select acc.id, acc.email from payment_attempt pa join account acc on acc.id = pa.created_by_account_id and acc.status <> 'DEACTIVATED' where pa.id = :a")
                .param("a", attempt).query((rs, n) -> new Starter(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElse(new Starter(null, null));
    }

    private String studentOf(UUID attempt) {
        return jdbc.sql("select min(s.name) from payment_attempt_charge pc join charge c on c.id = pc.charge_id join student s on s.id = c.student_id "
                + "where pc.attempt_id = :a").param("a", attempt).query(String.class).single();
    }

    private void resolveDispute(UUID attempt) {
        resolveAlerts(jdbc, attempt, OffsetDateTime.now(clock), "DISPUTE");
    }

    /** RN-PNL-05: tira do painel os alertas abertos destes tipos da tentativa. Dentro da organização. */
    static void resolveAlerts(JdbcClient jdbc, UUID attempt, OffsetDateTime now, String... kinds) {
        jdbc.sql("update payment_alert set resolved_at = :now where attempt_id = :a and kind in (:kinds) and resolved_at is null")
                .param("now", now).param("a", attempt).param("kinds", List.of(kinds)).update();
    }

    /** RN-PAG-12 (D13): um alerta em aberto não se repete para a mesma tentativa e tipo. */
    void alert(UUID org, UUID attempt, UUID unit, String kind, String detail) {
        jdbc.sql("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at) values (:id, :org, :unit, :attempt, :kind, :detail, :now) "
                + "on conflict (attempt_id, kind) where resolved_at is null do nothing")
                .param("id", UUID.randomUUID()).param("org", org).param("unit", unit).param("attempt", attempt).param("kind", kind).param("detail", detail)
                .param("now", OffsetDateTime.now(clock)).update();
    }
}
