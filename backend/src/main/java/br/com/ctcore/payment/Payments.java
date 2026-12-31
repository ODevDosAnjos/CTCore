package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.BatchIds;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.batch.BatchRequests;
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
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Objects;
import java.util.TreeMap;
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

    /** RF-COB-04, RNF-63: uma cobrança do lote, com o valor que a pessoa confirmou. */
    public record BatchItem(UUID chargeId, Long amountCents) {}

    public record BatchInput(UUID requestId, String method, OffsetDateTime paidAt, String observation, Boolean sendReceipt, List<BatchItem> items) {}

    /** Recibos que entraram na fila de e-mail e os de pagador sem endereço (ou com o endereço "Com problema"). */
    public record BatchReceipts(int queued, int withoutAddress) {}

    public record BatchPaid(int paid, long totalCents, BatchReceipts receipts) {}

    /** {@code created} falso quando é a repetição de um pedido já atendido (resposta 200). */
    public record BatchResult(BatchPaid body, boolean created) {}

    private record Payable(UUID id, UUID unit, long amountCents, String status, String studentName) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final Clock clock;
    private final ReceiptMailer mailer;
    private final Notifications notifications;
    private final Reactivation reactivation;
    private final PortalNotices portalNotices;
    private final BatchRequests batches;

    public Payments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, Clock clock, ReceiptMailer mailer,
            Notifications notifications, Reactivation reactivation, PortalNotices portalNotices, BatchRequests batches) {
        this.batches = batches;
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
        OffsetDateTime now = OffsetDateTime.now(clock);
        String observation = validated(in.method(), in.paidAt(), in.observation(), now);
        OffsetDateTime paidAt = in.paidAt() == null ? now : in.paidAt();
        boolean send = Boolean.TRUE.equals(in.sendReceipt());
        Done done = transactions.execute(() -> settle(who, chargeId, "OPEN", in.method(), "MANAGEMENT", paidAt, observation, in.amountCents(), send, ip));
        return finish(who, done, send);
    }

    /**
     * RF-COB-04, RNF-13, RNF-63: o mesmo pagamento de {@link #settle}, cobrança a cobrança, numa transação só: ou todas são pagas, ou nenhuma. Ordem das travas:
     * o pedido, os alunos por id, as cobranças por id e o contador de recibo de cada unidade, na ordem das unidades. Os e-mails vão para a fila.
     */
    public BatchResult registerBatch(AccountPrincipal who, BatchInput in, String ip) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        if (in == null || in.requestId() == null) throw new ApiValidationException("requestId", "obrigatório");
        OffsetDateTime now = OffsetDateTime.now(clock);
        String observation = validated(in.method(), in.paidAt(), in.observation(), now);
        List<UUID> ids = BatchIds.require("items", in.items() == null ? null : in.items().stream().map(i -> i == null ? null : i.chargeId()).toList());
        List<BatchItem> items = in.items();
        if (items.stream().anyMatch(i -> i.amountCents() == null)) throw new ApiValidationException("items", "informe o valor de cada cobrança");
        boolean send = Boolean.TRUE.equals(in.sendReceipt());
        OffsetDateTime paidAt = in.paidAt() == null ? now : in.paidAt();
        // O que o cliente mandou, e não o "agora": o mesmo pedido reenviado tem o mesmo hash. A observação entra só no hash, nunca em texto.
        String hash = batches.hash(BatchRequests.Action.PAYMENTS, who.accountId(), in.method(), in.paidAt() == null ? null : in.paidAt().toInstant().toString(), observation,
                send, items.stream().map(i -> i.chargeId() + ":" + i.amountCents()).sorted().toList());
        UUID org = who.organizationId(), request = in.requestId();
        List<Done> done = new ArrayList<>();
        BatchResult result = transactions.execute(() -> {
            var repeated = batches.begin(org, request, BatchRequests.Action.PAYMENTS, hash, who.accountId(), BatchPaid.class);
            if (repeated.isPresent()) return new BatchResult(repeated.get(), false);
            ChargeLocks.lock(jdbc, org, ids);
            int queued = 0, withoutAddress = 0;
            long total = 0;
            Map<String, List<String>> receipts = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
            for (Payable charge : payable(who, ids, items)) {
                Done paid = settle(who, charge.id(), "OPEN", in.method(), "MANAGEMENT", paidAt, observation, charge.amountCents(), send, ip);
                done.add(paid);
                total += charge.amountCents();
                if (send) receipts.computeIfAbsent(Objects.toString(paid.email(), ""), k -> new ArrayList<>()).add(paid.registered().receipt().code());
            }
            // Issue 1289: um e-mail por pessoa, com os recibos dela; a contagem continua sendo de recibos.
            for (var to : receipts.entrySet()) {
                if (mailer.queue(org, to.getKey(), to.getValue())) queued += to.getValue().size();
                else withoutAddress += to.getValue().size();
            }
            BatchPaid body = new BatchPaid(done.size(), total, new BatchReceipts(queued, withoutAddress));
            batches.finish(org, request, body);
            return new BatchResult(body, true);
        });
        done.forEach(d -> publish(who, d));
        reactivation.notify(org, done.stream().flatMap(d -> d.reactivated().stream()).toList());
        return result;
    }

    /**
     * As cobranças do lote, já travadas, na ordem em que são baixadas (unidade, depois id, a do banco). Cobrança que não existe nesta organização ou de unidade fora
     * do alcance é 404 do lote, antes de qualquer outra recusa, para nenhum nome sair; as que não podem ser pagas vêm todas juntas em {@code items[n]}.
     */
    private List<Payable> payable(AccountPrincipal who, List<UUID> ids, List<BatchItem> items) {
        List<Payable> charges = jdbc.sql("select c.id, c.unit_id, c.amount_cents, c.status, s.name from charge c join student s on s.organization_id = c.organization_id "
                + "and s.id = c.student_id where c.organization_id = :org and c.id in (:ids) order by c.unit_id, c.id")
                .param("org", who.organizationId()).param("ids", ids)
                .query((rs, n) -> new Payable(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getLong(3), rs.getString(4), rs.getString(5))).list();
        if (charges.size() != ids.size()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        for (Payable c : charges) {
            if (permissions.grant(who, Permission.COLLECTIONS, c.unit()) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        }
        List<ApiError.Field> failures = new ArrayList<>();
        boolean notOpen = false;
        for (Payable c : charges.stream().sorted(Comparator.comparingInt((Payable c) -> ids.indexOf(c.id()))).toList()) {
            int n = ids.indexOf(c.id());
            String at = "items[" + n + "]";
            if (!"OPEN".equals(c.status())) {
                failures.add(new ApiError.Field(at, c.studentName() + ": a cobrança não está mais em aberto"));
                notOpen = true;
            } else if (c.amountCents() != items.get(n).amountCents()) {
                failures.add(new ApiError.Field(at, c.studentName() + ": o valor mudou"));
            }
        }
        if (!failures.isEmpty()) throw new ApiStatusException(notOpen ? ErrorCode.CHARGE_NOT_PAYABLE : ErrorCode.CONFLICT, failures);
        return charges;
    }

    private static String validated(String method, OffsetDateTime paidAt, String observation, OffsetDateTime now) {
        if (method == null || !METHODS.contains(method)) throw new ApiValidationException("method", "valor inválido");
        if (paidAt != null && paidAt.isAfter(now)) throw new ApiValidationException("paidAt", "não pode ser futuro");
        String clean = observation == null || observation.isBlank() ? null : observation.strip();
        if (clean != null && clean.length() > MAX_OBSERVATION) throw new ApiValidationException("observation", "até 200 caracteres");
        return clean;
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

    public record ReturnPreview(List<br.com.ctcore.billing.ReturnCharges.ReturnLine> returns) {}

    /** RN-INA-05: só lê. Quem vê é quem registraria o pagamento: Cobranças completo na unidade de cada cobrança. */
    public ReturnPreview returnPreview(AccountPrincipal who, List<UUID> ids) {
        if (permissions.effective(who).get(Permission.COLLECTIONS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        List<UUID> wanted = BatchIds.require("ids", ids);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            List<UUID> units = jdbc.sql("select unit_id from charge where organization_id = :org and id in (:ids)").param("org", org).param("ids", wanted)
                    .query(UUID.class).list();
            if (units.size() != wanted.size() || units.stream().anyMatch(u -> permissions.grant(who, Permission.COLLECTIONS, u) != Access.FULL)) {
                throw new ApiStatusException(ErrorCode.NOT_FOUND);
            }
            return new ReturnPreview(reactivation.ifPaid(org, wanted));
        });
    }

    /** Depois do commit: avisos da reativação (RN-INA-05, 10), um só no sino por aluno mesmo com várias cobranças. */
    void notifyReactivated(UUID org, List<Done> done) {
        reactivation.notify(org, done.stream().flatMap(d -> d.reactivated().stream()).toList());
    }

    private void publish(AccountPrincipal who, Done done) {
        // RN-NOT-04: depois do commit; a notificação nunca desfaz o pagamento (falha engolida em publish).
        notifications.publish(who.organizationId(), done.unitId(), NotificationType.PAYMENT_RECEIVED, "charge", done.registered().chargeId(),
                Map.of("studentName", done.studentName(), "amountCents", done.registered().amountCents()));
    }

    /** Depois do commit: notificação (nunca desfaz o pagamento) e, se pedido, o e-mail do recibo. */
    Registered finish(AccountPrincipal who, Done done, boolean send) {
        Registered r = done.registered();
        publish(who, done);
        notifyReactivated(who.organizationId(), List.of(done));
        if (!send) return r;
        String status = mailer.send(who.organizationId(), done.email(), List.of(r.receipt().code()));
        return new Registered(r.id(), r.chargeId(), r.amountCents(), r.method(), r.paidAt(), r.registeredBy(), r.observation(), r.receipt(), status);
    }
}
