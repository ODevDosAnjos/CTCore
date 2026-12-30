package br.com.ctcore.payable;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.payable.PayableRules.Input;
import br.com.ctcore.payable.Payables.Payable;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.reason.Reasons.Context;
import br.com.ctcore.storage.FileKind;
import br.com.ctcore.storage.FileStorage;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-CPG-01 (RN-CPG-01 a 07): escritas da conta a pagar (lançar, editar, confirmar o valor, pagar, desfazer o pagamento, cancelar e parar a recorrência). A unidade da
 * escrita vem do corpo (lançar) ou da conta, e é conferida no servidor; quem fez é sempre a pessoa da sessão. Cada gravação audita, sem a chave do comprovante. Só conta
 * em aberto muda; a paga só volta atrás por {@link #undoPayment}.
 */
@Service
public class PayableWrite {
    static final String PREFIX = "payable-receipt-";
    private static final String SNAPSHOT = "select description, category, category_text as \"categoryText\", teacher_id as \"teacherId\", amount_cents as \"amountCents\", "
            + "reference_amount_cents as \"referenceAmountCents\", due_on as \"dueOn\", kind, observation, status, paid_on as \"paidOn\", payment_method as \"method\", "
            + "receipt_file_key is not null as \"hasReceipt\", cancel_reason as \"cancelReason\", recurrence_active as \"recurrenceActive\" from payable where id = :id";

    private record Row(UUID unitId, String status, String kind, Long amountCents, boolean recurrenceActive, Instant paidAt) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Payables payables;
    private final FileStorage storage;
    private final AuditService audit;
    private final TeacherPay teacherPay;

    public PayableWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Payables payables, FileStorage storage, AuditService audit, TeacherPay teacherPay) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.payables = payables;
        this.storage = storage;
        this.audit = audit;
        this.teacherPay = teacherPay;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    static Map<String, Object> snapshot(JdbcClient jdbc, UUID id) {
        Map<String, Object> out = new LinkedHashMap<>();
        jdbc.sql(SNAPSHOT).param("id", id).query().singleRow().forEach((k, v) -> out.put(k, v == null || v instanceof Number || v instanceof Boolean ? v : v.toString()));
        return out;
    }

    /** Dentro da transação: trava a conta; 404 se não existe na organização ou fora do alcance de quem pede. */
    private Row lock(AccountPrincipal who, UUID id) {
        Row row = jdbc.sql("select unit_id, status, kind, amount_cents, recurrence_active, paid_at from payable where id = :id and organization_id = :org for update")
                .param("id", id).param("org", who.organizationId())
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, Long.class), rs.getBoolean(5), Payables.instant(rs, 6)))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        if (permissions.grant(who, Permission.COLLECTIONS, row.unitId()) != Access.FULL) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        return row;
    }

    /** Só conta em aberto (a pagar ou vencida) muda; as demais dão 409. */
    private Row open(AccountPrincipal who, UUID id) {
        Row row = lock(who, id);
        if (!"PAYABLE".equals(row.status())) throw new ApiStatusException(ErrorCode.PAYABLE_NOT_OPEN);
        return row;
    }

    /** RN-CPG-02: professor ativo da unidade (a organização sai da RLS e do filtro). */
    private void requireTeacher(AccountPrincipal who, UUID unitId, UUID teacherId) {
        if (teacherId == null) return;
        int found = jdbc.sql("select count(*) from teacher t join teacher_unit tu on tu.organization_id = t.organization_id and tu.teacher_id = t.id "
                + "where t.organization_id = :org and t.id = :teacher and tu.unit_id = :unit and t.status = 'ACTIVE'")
                .param("org", who.organizationId()).param("teacher", teacherId).param("unit", unitId).query(Integer.class).single();
        if (found == 0) throw PayableRules.rule("teacherId", "professor ativo da unidade");
    }

    public Payable create(AccountPrincipal who, Input input, String ip) {
        payables.requireManager(who);
        if (input.unitId() == null) throw PayableRules.rule("unitId", "escolha uma unidade");
        Input in = PayableRules.clean(input);
        return transactions.execute(() -> {
            // 404 para unidade de outra organização; 403 para unidade fora do alcance do Administrador.
            jdbc.sql("select 1 from unit where id = :id and organization_id = :org").param("id", in.unitId()).param("org", who.organizationId()).query(Integer.class)
                    .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            permissions.require(who, Permission.COLLECTIONS, in.unitId());
            requireTeacher(who, in.unitId(), in.teacherId());
            UUID id = UUID.randomUUID();
            boolean recurring = !"ONE_TIME".equals(in.kind());
            jdbc.sql("insert into payable (id, organization_id, unit_id, description, category, category_text, teacher_id, amount_cents, due_on, due_day, kind, observation, "
                    + "recurrence_id, recurrence_active, created_by_account_id) values (:id, :org, :unit, :description, :category, :categoryText, :teacher, :amount, :due, :day, :kind, "
                    + ":observation, :recurrence, :active, :by)")
                    .param("id", id).param("org", who.organizationId()).param("unit", in.unitId()).param("description", in.description()).param("category", in.category())
                    .param("categoryText", in.categoryText()).param("teacher", in.teacherId()).param("amount", in.amountCents()).param("due", in.dueOn())
                    .param("day", in.dueOn().getDayOfMonth()).param("kind", in.kind()).param("observation", in.observation())
                    .param("recurrence", recurring ? UUID.randomUUID() : null).param("active", recurring).param("by", who.accountId()).update();
            audit.record(new AuditEntry(actor(who), "payable.created", "payable", id.toString(), in.unitId(), null, snapshot(jdbc, id), null, ip));
            return payables.one(who, id);
        });
    }

    public Payable update(AccountPrincipal who, UUID id, Input input, String ip) {
        payables.requireManager(who);
        Input in = PayableRules.clean(input);
        return transactions.execute(() -> {
            Row row = open(who, id);
            if (!row.kind().equals(in.kind())) throw PayableRules.rule("kind", "o tipo não muda depois do lançamento");
            // A variável ainda sem valor só ganha valor pela rota de confirmar; com valor, não volta a ficar sem.
            if ((row.amountCents() == null) != (in.amountCents() == null)) throw PayableRules.rule("amountCents", "use a confirmação do valor");
            requireTeacher(who, row.unitId(), in.teacherId());
            Map<String, Object> before = snapshot(jdbc, id);
            // RN-CPG-03 (issue 1198): sem mudar a data, o dia da recorrência fica; a conta do dia 31 que caiu em 28/02 volta ao 31.
            jdbc.sql("update payable set description = :description, category = :category, category_text = :categoryText, teacher_id = :teacher, amount_cents = :amount, "
                    + "due_on = :due, due_day = case when due_on = :due then due_day else :day end, observation = :observation, updated_at = now() where id = :id")
                    .param("description", in.description()).param("category", in.category()).param("categoryText", in.categoryText()).param("teacher", in.teacherId())
                    .param("amount", in.amountCents()).param("due", in.dueOn()).param("day", in.dueOn().getDayOfMonth()).param("observation", in.observation()).param("id", id).update();
            audit.record(new AuditEntry(actor(who), "payable.updated", "payable", id.toString(), row.unitId(), before, snapshot(jdbc, id), null, ip));
            return payables.one(who, id);
        });
    }

    /** RN-CPG-03: o valor da variável ainda sem valor; as demais contas dão 409. */
    public Payable confirmAmount(AccountPrincipal who, UUID id, Long amountCents, String ip) {
        payables.requireManager(who);
        long amount = PayableRules.cents("amountCents", amountCents);
        return transactions.execute(() -> {
            Row row = open(who, id);
            if (!"VARIABLE".equals(row.kind()) || row.amountCents() != null) throw new ApiStatusException(ErrorCode.CONFLICT);
            Map<String, Object> before = snapshot(jdbc, id);
            jdbc.sql("update payable set amount_cents = :amount, updated_at = now() where id = :id").param("amount", amount).param("id", id).update();
            audit.record(new AuditEntry(actor(who), "payable.amount_confirmed", "payable", id.toString(), row.unitId(), before, snapshot(jdbc, id), null, ip));
            return payables.one(who, id);
        });
    }

    /** RN-CPG-05: paga o valor da conta (sem juros, multa nem parcial) na data e no meio informados, com comprovante opcional guardado na organização. */
    public Payable pay(AccountPrincipal who, UUID id, LocalDate paidOn, String method, byte[] receipt, String ip) {
        payables.requireManager(who);
        if (paidOn == null) throw PayableRules.rule("paidOn", "obrigatório");
        String how = PayableRules.method(method);
        FileKind kind = PayableRules.receipt(receipt);
        return transactions.execute(() -> {
            Row row = open(who, id);
            if (row.amountCents() == null) throw new ApiStatusException(ErrorCode.PAYABLE_AMOUNT_NOT_CONFIRMED);
            if (paidOn.isAfter(payables.today(who.organizationId(), row.unitId()))) throw PayableRules.rule("paidOn", "não pode ser no futuro");
            Map<String, Object> before = snapshot(jdbc, id);
            String key = kind == null ? null : PREFIX + id + "-" + UUID.randomUUID() + "." + kind.extension();
            if (key != null) storage.put(key, receipt, kind.contentType());
            jdbc.sql("update payable set status = 'PAID', paid_on = :paidOn, payment_method = :method, receipt_file_key = :key, paid_by_account_id = :by, paid_at = :at, "
                    + "updated_at = now() where id = :id")
                    .param("paidOn", paidOn).param("method", how).param("key", key).param("by", who.accountId()).param("at", payables.now()).param("id", id).update();
            audit.record(new AuditEntry(actor(who), "payable.paid", "payable", id.toString(), row.unitId(), before, snapshot(jdbc, id), null, ip));
            return payables.one(who, id);
        });
    }

    /** RNF-47: motivo da lista mais "Outro" com texto; inválido é 422 nestas rotas. */
    private static Clean reason(Context context, String code, String text) {
        try {
            return Reasons.validate(context, code, text);
        } catch (ApiValidationException e) {
            throw new ApiStatusException(ErrorCode.UNPROCESSABLE, e.fields);
        }
    }

    /**
     * RN-CPG-07: copia o pagamento para o histórico e reabre a conta, na mesma transação. {@code paidAt} é o do pagamento que a pessoa viu: outro (ou nenhum) dá 409,
     * para não desfazer o que foi pago de novo. Não mexe em recorrência, valor, vencimento nem arquivo.
     */
    public Payable undoPayment(AccountPrincipal who, UUID id, Instant paidAt, String reason, String reasonText, String ip) {
        payables.requireManager(who);
        Clean why = reason(Context.UNDO_PAYABLE_PAYMENT, reason, reasonText);
        return transactions.execute(() -> {
            Row row = lock(who, id);
            if (!"PAID".equals(row.status()) || !Objects.equals(row.paidAt(), paidAt)) throw new ApiStatusException(ErrorCode.PAYABLE_PAYMENT_CHANGED);
            Map<String, Object> before = snapshot(jdbc, id);
            jdbc.sql("insert into payable_undone_payment (organization_id, payable_id, amount_cents, paid_on, payment_method, receipt_file_key, paid_by_account_id, paid_at, "
                    + "reason, reason_text, undone_by_account_id, undone_at) select organization_id, id, amount_cents, paid_on, payment_method, receipt_file_key, paid_by_account_id, "
                    + "paid_at, :code, :text, :by, :at from payable where id = :id and organization_id = :org")
                    .param("code", why.code()).param("text", why.text()).param("by", who.accountId()).param("at", payables.now()).param("id", id)
                    .param("org", who.organizationId()).update();
            jdbc.sql("update payable set status = 'PAYABLE', paid_on = null, payment_method = null, receipt_file_key = null, paid_by_account_id = null, paid_at = null, "
                    + "updated_at = now() where id = :id").param("id", id).update();
            audit.record(AuditEntry.coded(actor(who), "payable.payment_undone", "payable", id.toString(), row.unitId(), before, snapshot(jdbc, id), why, ip));
            return payables.one(who, id);
        });
    }

    /** RN-CPG-05 e RNF-47: motivo da lista mais "Outro" com texto. */
    public Payable cancel(AccountPrincipal who, UUID id, String reason, String reasonText, String ip) {
        payables.requireManager(who);
        Clean why = reason(Context.CANCEL_PAYABLE, reason, reasonText);
        return transactions.execute(() -> {
            Row row = open(who, id);
            Map<String, Object> before = snapshot(jdbc, id);
            jdbc.sql("update payable set status = 'CANCELED', cancel_reason = :code, cancel_reason_text = :text, canceled_by_account_id = :by, canceled_at = :at, updated_at = now() "
                    + "where id = :id").param("code", why.code()).param("text", why.text()).param("by", who.accountId()).param("at", payables.now()).param("id", id).update();
            audit.record(AuditEntry.coded(actor(who), "payable.canceled", "payable", id.toString(), row.unitId(), before, snapshot(jdbc, id), why, ip));
            return payables.one(who, id);
        });
    }

    /** RN-CPG-03: para a cadeia (as contas já criadas ficam). Conta única ou cadeia já parada: 409. */
    public Payable stopRecurrence(AccountPrincipal who, UUID id, String ip) {
        payables.requireManager(who);
        return transactions.execute(() -> {
            Row row = lock(who, id);
            if (!row.recurrenceActive()) throw new ApiStatusException(ErrorCode.RECURRENCE_NOT_ACTIVE);
            Map<String, Object> before = snapshot(jdbc, id);
            jdbc.sql("update payable set recurrence_active = false, updated_at = now() where organization_id = :org and recurrence_id = (select recurrence_id from payable where id = :id)")
                    .param("org", who.organizationId()).param("id", id).update();
            audit.record(new AuditEntry(actor(who), "payable.recurrence_stopped", "payable", id.toString(), row.unitId(), before, snapshot(jdbc, id), null, ip));
            // RN-PRO-10: parar a cadeia da remuneração deixa o professor em "Não recebe".
            jdbc.sql("select t.id from teacher t join payable p on p.organization_id = t.organization_id and p.recurrence_id = t.pay_recurrence_id where t.organization_id = :org and p.id = :id")
                    .param("org", who.organizationId()).param("id", id).query(UUID.class).optional().ifPresent(teacher -> teacherPay.stop(who, teacher, ip));
            return payables.one(who, id);
        });
    }
}
