package br.com.ctcore.payable;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-PRO-10: a remuneração do professor e a conta a pagar dela. O cadastro é a fonte: mudança vale para a conta em aberto ainda não vencida e para as seguintes,
 * que o gerador de {@link RecurringPayables} cria. Sem conferência de permissão: quem chama confere e abre a transação da organização.
 */
@Service
public class TeacherPay {
    public record Remuneration(String kind, Long amountCents, Integer dueDay, UUID unitId) {}

    public static final Remuneration NONE = new Remuneration("NONE", null, null, null);

    private record Stored(Remuneration pay, UUID chain, String name, String status) {}

    private record Last(UUID id, LocalDate dueOn, String status, String kind, Long amountCents) {}

    private final JdbcClient jdbc;
    private final Payables payables;
    private final AuditService audit;

    public TeacherPay(@Lazy JdbcClient jdbc, Payables payables, AuditService audit) {
        this.jdbc = jdbc;
        this.payables = payables;
        this.audit = audit;
    }

    private Stored stored(UUID org, UUID teacher) {
        return jdbc.sql("select pay_kind, pay_amount_cents, pay_due_day, pay_unit_id, pay_recurrence_id, name, status from teacher where organization_id = :org and id = :id for update")
                .param("org", org).param("id", teacher)
                .query((rs, n) -> new Stored(new Remuneration(rs.getString(1), rs.getObject(2, Long.class), rs.getObject(3, Integer.class), rs.getObject(4, UUID.class)),
                        rs.getObject(5, UUID.class), rs.getString(6), rs.getString(7)))
                .single();
    }

    /** A remuneração gravada, para o detalhe do professor. */
    public Remuneration read(UUID org, UUID teacher) {
        return jdbc.sql("select pay_kind, pay_amount_cents, pay_due_day, pay_unit_id from teacher where organization_id = :org and id = :id").param("org", org).param("id", teacher)
                .query((rs, n) -> new Remuneration(rs.getString(1), rs.getObject(2, Long.class), rs.getObject(3, Integer.class), rs.getObject(4, UUID.class))).single();
    }

    /** A unidade que paga; nulo para quem não recebe. */
    public UUID payingUnit(UUID org, UUID teacher) {
        return read(org, teacher).unitId();
    }

    /** RN-PRO-10: encerra a geração; as contas já criadas ficam. */
    public void stop(AccountPrincipal who, UUID teacher, String ip) {
        save(who, teacher, NONE, ip);
    }

    /** Grava a remuneração e acerta a conta do mês. Igual à gravada, não faz nada. */
    public void save(AccountPrincipal who, UUID teacher, Remuneration asked, String ip) {
        UUID org = who.organizationId();
        Stored old = stored(org, teacher);
        Remuneration next = validate(org, teacher, old.status(), asked);
        if (next.equals(old.pay())) return;
        boolean pays = !"NONE".equals(next.kind());
        UUID chain = old.chain() == null && pays ? UUID.randomUUID() : old.chain();
        jdbc.sql("update teacher set pay_kind = :kind, pay_amount_cents = :amount, pay_due_day = :day, pay_unit_id = :unit, pay_recurrence_id = :chain "
                + "where organization_id = :org and id = :id")
                .param("kind", next.kind()).param("amount", next.amountCents()).param("day", next.dueDay()).param("unit", next.unitId()).param("chain", chain)
                .param("org", org).param("id", teacher).update();
        audit.record(new AuditEntry(actor(who), "teacher.remuneration_changed", "teacher", teacher.toString(), null, fields(old.pay()), fields(next), null, ip));
        if (chain == null) return;
        jdbc.sql("update payable set recurrence_active = :active, updated_at = now() where organization_id = :org and recurrence_id = :chain")
                .param("active", pays).param("org", org).param("chain", chain).update();
        if (pays) charge(who, teacher, old.name(), chain, next, ip);
    }

    /** A conta do mês: nasce se a cadeia não tem a do mês corrente; senão a última muda, se ainda em aberto e não vencida. */
    private void charge(AccountPrincipal who, UUID teacher, String name, UUID chain, Remuneration pay, String ip) {
        UUID org = who.organizationId();
        LocalDate today = payables.today(org, pay.unitId());
        Last last = jdbc.sql("select id, due_on, status, kind, amount_cents from payable where organization_id = :org and recurrence_id = :chain order by due_on desc, created_at desc limit 1")
                .param("org", org).param("chain", chain)
                .query((rs, n) -> new Last(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getObject(5, Long.class)))
                .optional().orElse(null);
        boolean fixed = "FIXED".equals(pay.kind());
        if (last == null || YearMonth.from(last.dueOn()).isBefore(YearMonth.from(today))) {
            UUID id = UUID.randomUUID();
            jdbc.sql("insert into payable (id, organization_id, unit_id, description, category, teacher_id, amount_cents, reference_amount_cents, due_on, due_day, kind, "
                    + "recurrence_id, recurrence_active, source_payable_id, created_by_account_id) values (:id, :org, :unit, :description, 'TEACHER_PAY', :teacher, :amount, "
                    + "case when :kind = 'VARIABLE' then (select coalesce(amount_cents, reference_amount_cents) from payable where id = :source) end, :due, :day, :kind, :chain, true, :source, :by)")
                    .param("id", id).param("org", org).param("unit", pay.unitId()).param("description", "Remuneração · " + name).param("teacher", teacher)
                    .param("amount", pay.amountCents()).param("kind", pay.kind()).param("due", nextDue(today, pay.dueDay())).param("day", pay.dueDay()).param("chain", chain)
                    .param("source", last == null ? null : last.id(), java.sql.Types.OTHER).param("by", who.accountId()).update();
            audit.record(new AuditEntry(actor(who), "payable.created", "payable", id.toString(), pay.unitId(), null, PayableWrite.snapshot(jdbc, id), null, ip));
            return;
        }
        if (!"PAYABLE".equals(last.status()) || last.dueOn().isBefore(today)) return;
        LocalDate due = day(YearMonth.from(last.dueOn()), pay.dueDay());
        Map<String, Object> before = PayableWrite.snapshot(jdbc, last.id());
        // A variável que continua variável mantém o valor confirmado; a fixa que vira variável fica sem valor, com o anterior de referência.
        String amount = fixed ? "amount_cents = :amount, reference_amount_cents = null"
                : "FIXED".equals(last.kind()) ? "amount_cents = null, reference_amount_cents = amount_cents" : "amount_cents = amount_cents";
        var update = jdbc.sql("update payable set unit_id = :unit, kind = :kind, " + amount + ", due_on = :due, due_day = :day, updated_at = now() where id = :id")
                .param("unit", pay.unitId()).param("kind", pay.kind()).param("due", due.isBefore(today) ? last.dueOn() : due).param("day", pay.dueDay()).param("id", last.id());
        if (fixed) update = update.param("amount", pay.amountCents());
        update.update();
        audit.record(new AuditEntry(actor(who), "payable.updated", "payable", last.id().toString(), pay.unitId(), before, PayableWrite.snapshot(jdbc, last.id()), null, ip));
    }

    private Remuneration validate(UUID org, UUID teacher, String status, Remuneration in) {
        String kind = in.kind();
        if ("NONE".equals(kind)) return NONE;
        if (!"FIXED".equals(kind) && !"VARIABLE".equals(kind)) throw new ApiValidationException("remuneration.kind", "tipo inválido");
        if (!"ACTIVE".equals(status)) throw new ApiValidationException("remuneration.kind", "professor inativo não recebe");
        boolean fixed = "FIXED".equals(kind);
        if (fixed && (in.amountCents() == null || in.amountCents() < 1 || in.amountCents() > PayableRules.MAX_CENTS)) {
            throw new ApiValidationException("remuneration.amountCents", "de 1 centavo a R$ 1.000.000,00");
        }
        if (!fixed && in.amountCents() != null) throw new ApiValidationException("remuneration.amountCents", "só no valor fixo");
        if (in.dueDay() == null || in.dueDay() < 1 || in.dueDay() > 31) throw new ApiValidationException("remuneration.dueDay", "de 1 a 31");
        int found = jdbc.sql("select count(*) from teacher_unit tu join unit u on u.organization_id = tu.organization_id and u.id = tu.unit_id "
                + "where tu.organization_id = :org and tu.teacher_id = :teacher and tu.unit_id = :unit and u.active")
                .param("org", org).param("teacher", teacher).param("unit", in.unitId(), java.sql.Types.OTHER).query(Integer.class).single();
        if (found == 0) throw new ApiValidationException("remuneration.unitId", "escolha uma unidade ativa do professor");
        return in;
    }

    /** O próximo dia escolhido a partir de hoje; em mês curto, o último dia. */
    static LocalDate nextDue(LocalDate today, int day) {
        LocalDate due = day(YearMonth.from(today), day);
        return due.isBefore(today) ? day(YearMonth.from(today).plusMonths(1), day) : due;
    }

    private static LocalDate day(YearMonth month, int day) {
        return month.atDay(Math.min(day, month.lengthOfMonth()));
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static Map<String, Object> fields(Remuneration pay) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", pay.kind());
        m.put("amountCents", pay.amountCents());
        m.put("dueDay", pay.dueDay());
        m.put("unitId", pay.unitId() == null ? null : pay.unitId().toString());
        return m;
    }
}
