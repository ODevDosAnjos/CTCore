package br.com.ctcore.payable;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.identity.ScopedAudit;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-CPG-03 (D3): garante, para uma unidade, a conta do mês corrente (data da unidade) de cada cadeia ativa de conta fixa ou variável. Nasce da última conta da cadeia:
 * a fixa com o mesmo valor, a variável sem valor e com o valor anterior de referência. Nunca cria mês futuro nem mês pulado. O índice único em
 * {@code source_payable_id} garante uma sucessora só, mesmo com duas execuções ao mesmo tempo. Roda dentro da transação da organização.
 */
@Service
public class RecurringPayables {
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    private record Last(UUID id, LocalDate dueOn, int dueDay, boolean active) {}

    private final JdbcClient jdbc;
    private final Payables payables;
    private final ScopedAudit audit;

    public RecurringPayables(@Lazy JdbcClient jdbc, Payables payables, ScopedAudit audit) {
        this.jdbc = jdbc;
        this.payables = payables;
        this.audit = audit;
    }

    /** Quantas contas nasceram nesta execução. */
    public int runUnit(UUID org, UUID unit) {
        YearMonth month = YearMonth.from(payables.today(org, unit));
        // A cadeia da remuneração (RN-PRO-10) segue o cadastro do professor, que pode ter mudado a unidade que paga e o dia.
        List<Last> lasts = jdbc.sql("select id, due_on, due_day, recurrence_active from (select distinct on (p.recurrence_id) p.id, p.due_on, coalesce(t.pay_due_day, p.due_day) as due_day, "
                + "p.recurrence_active, coalesce(t.pay_unit_id, p.unit_id) as unit_id from payable p left join teacher t on t.organization_id = p.organization_id and t.pay_recurrence_id = p.recurrence_id "
                + "where p.organization_id = :org and p.recurrence_id is not null order by p.recurrence_id, p.due_on desc, p.created_at desc) newest where unit_id = :unit")
                .param("org", org).param("unit", unit).query((rs, n) -> new Last(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getInt(3), rs.getBoolean(4))).list();
        int created = 0;
        for (Last last : lasts) {
            if (!last.active() || !YearMonth.from(last.dueOn()).isBefore(month)) continue;
            UUID id = UUID.randomUUID();
            LocalDate due = month.atDay(Math.min(last.dueDay(), month.lengthOfMonth()));
            int inserted = jdbc.sql("insert into payable (id, organization_id, unit_id, description, category, category_text, teacher_id, amount_cents, reference_amount_cents, due_on, due_day, "
                    + "kind, observation, recurrence_id, recurrence_active, source_payable_id) select :id, p.organization_id, coalesce(t.pay_unit_id, p.unit_id), p.description, p.category, p.category_text, p.teacher_id, "
                    + "case when coalesce(t.pay_kind, p.kind) = 'FIXED' then coalesce(t.pay_amount_cents, p.amount_cents) end, "
                    + "case when coalesce(t.pay_kind, p.kind) = 'VARIABLE' then coalesce(p.amount_cents, p.reference_amount_cents) end, :due, coalesce(t.pay_due_day, p.due_day), coalesce(t.pay_kind, p.kind), "
                    + "p.observation, p.recurrence_id, true, p.id from payable p left join teacher t on t.organization_id = p.organization_id and t.pay_recurrence_id = p.recurrence_id and t.pay_kind <> 'NONE' "
                    + "where p.id = :source on conflict (source_payable_id) where source_payable_id is not null do nothing")
                    .param("id", id).param("due", due).param("source", last.id()).update();
            if (inserted == 1) {
                audit.record(org, new AuditEntry(SYSTEM, "payable.generated", "payable", id.toString(), unit, null, Map.of("dueOn", due.toString(), "sourcePayableId", last.id().toString()), null, null));
                created++;
            }
        }
        return created;
    }
}
