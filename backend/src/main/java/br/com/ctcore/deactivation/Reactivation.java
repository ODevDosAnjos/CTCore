package br.com.ctcore.deactivation;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.billing.ReturnCharges;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.reason.Reasons.Clean;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-05 (#1276): a volta da modalidade bloqueada ou pausada (#1277), por um caminho só ({@link #bringBack}). Pelo pagamento, volta a modalidade da cobrança paga quando ela
 * não tem mais mensalidade nem parcela vencida; a bloqueada pela gestão, só quando o que se pagou estava vencido ou é uma parcela. A volta cobra os dias até o
 * próximo vencimento ({@link ReturnCharges}).
 */
@Component
public class Reactivation {
    /** Uma modalidade que voltou. {@code chargeId}: a cobrança dos dias, nula quando nada nasceu. {@code paused}: estava pausada, e a volta não manda e-mail. */
    public record Line(UUID unit, UUID student, UUID chargeId, ReturnCharges.ReturnLine back, boolean paused) {}

    /** A cobrança de alias {@code c} segura a volta da modalidade dela: mensalidade ou parcela vencida, inclusive a que está em conferência. */
    private static final String HOLDS = "(" + Charges.BLOCKING_TYPE + " and (" + Charges.overdue("c", "u")
            + " or (c.status = 'IN_REVIEW' and c.due_on + c.tolerance_days < " + Charges.today("u") + ")))";

    private static final String FROM_CHARGE = " from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id ";

    private final JdbcClient jdbc;
    private final AuditService audit;
    private final SituationNotice notice;
    private final Notifications notifications;
    private final ReturnCharges returns;
    private final PauseEnding pauses;
    private final Clock clock;

    public Reactivation(@Lazy JdbcClient jdbc, AuditService audit, SituationNotice notice, Notifications notifications, ReturnCharges returns, PauseEnding pauses,
            Clock clock) {
        this.pauses = pauses;
        this.jdbc = jdbc;
        this.audit = audit;
        this.notice = notice;
        this.notifications = notifications;
        this.returns = returns;
        this.clock = clock;
    }

    /** Dentro da transação do pagamento da cobrança {@code chargeId}. Devolve o que voltou, para {@link #notify} depois do commit. */
    public List<Line> apply(UUID org, UUID studentId, UUID chargeId, AuditActor actor) {
        // A trava da tarefa de bloqueio; as consultas seguintes já veem o que foi confirmado enquanto se esperava por ela.
        jdbc.sql("select id from student where organization_id = :org and id = :s for no key update").param("org", org).param("s", studentId)
                .query(UUID.class).single();
        record Paid(UUID row, boolean settlesManagement) {}
        // Taxa, avulsa e parcela delas não têm modalidade: não trazem ninguém de volta.
        var paid = jdbc.sql("select c.enrollment_modality_id, c.type = 'INSTALLMENT' or c.due_on + c.tolerance_days < " + Charges.today("u") + FROM_CHARGE
                + "where c.organization_id = :org and c.id = :charge and " + Charges.BLOCKING_TYPE)
                .param("org", org).param("charge", chargeId).param("now", now())
                .query((rs, n) -> new Paid(rs.getObject(1, UUID.class), rs.getBoolean(2))).optional().orElse(null);
        if (paid == null) return List.of();
        boolean blocked = jdbc.sql("select count(*) > 0 from enrollment_modality where organization_id = :org and id = :row and student_id = :s "
                + "and status in (:statuses)").param("org", org).param("row", paid.row()).param("s", studentId)
                .param("statuses", paid.settlesManagement() ? List.of("BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT") : List.of("BLOCKED_OVERDUE"))
                .query(Boolean.class).single();
        if (!blocked) return List.of();
        boolean owing = jdbc.sql("select count(*) > 0" + FROM_CHARGE + "where c.organization_id = :org and c.enrollment_modality_id = :row and " + HOLDS)
                .param("org", org).param("row", paid.row()).param("now", now()).query(Boolean.class).single();
        return owing ? List.of() : bringBack(org, List.of(paid.row()), actor.accountId(), actor, null, null);
    }

    /**
     * O núcleo único da volta (pagamento, reativação manual e a pausa), com o aluno já travado: as linhas bloqueadas ou pausadas voltam a Ativa, nasce a
     * cobrança dos dias, e cada uma é auditada e avisada no portal. Linha que já voltou fica de fora, então chamar de novo não repete nada.
     */
    public List<Line> bringBack(UUID org, List<UUID> rows, UUID by, AuditActor actor, Clean reason, String ip) {
        record Held(UUID row, UUID unit, UUID student, String status) {}
        List<Held> held = jdbc.sql("select id, unit_id, student_id, status from enrollment_modality where organization_id = :org and id in (:rows) "
                + "and status in ('BLOCKED_OVERDUE', 'BLOCKED_MANAGEMENT', 'PAUSED') order by id for update").param("org", org).param("rows", rows)
                .query((rs, n) -> new Held(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class), rs.getString(4))).list();
        if (held.isEmpty()) return List.of();
        List<UUID> ids = held.stream().map(Held::row).toList();
        // RN-INA-13: antes da conta, que já vê as cobranças e as datas acertadas.
        pauses.settle(org, held.stream().filter(h -> h.status().equals("PAUSED")).map(Held::row).toList(), by, actor, ip);
        Map<UUID, ReturnCharges.Quote> quotes = returns.quote(org, ids, null).stream()
                .collect(Collectors.toMap(q -> q.line().modalityRowId(), q -> q));
        jdbc.sql("update enrollment_modality set status = 'ACTIVE', blocked_at = null where organization_id = :org and id in (:rows)")
                .param("org", org).param("rows", ids).update();
        Map<UUID, UUID> created = returns.create(org, List.copyOf(quotes.values()), by, actor, ip);
        return held.stream().map(h -> {
            UUID charge = created.get(h.row());
            ReturnCharges.ReturnLine quoted = quotes.get(h.row()).line();
            // O banco recusou o período: nada nasceu, e é isso que os avisos têm de dizer.
            ReturnCharges.ReturnLine back = charge == null && quoted.outcome() == ReturnCharges.Outcome.CHARGED ? quoted.notCharged() : quoted;
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("status", "ACTIVE");
            after.put("modalityRowId", h.row().toString());
            if (charge != null) after.put("chargeId", charge.toString());
            boolean paused = h.status().equals("PAUSED");
            audit.record(AuditEntry.coded(actor, paused ? "student.modality_pause_ended" : "student.modality_reactivated", "student", h.student().toString(),
                    h.unit(), Map.of("status", h.status()), after, reason, ip));
            notice.record(org, h.student(), h.row(), paused ? SituationNotice.Change.PAUSE_ENDED : SituationNotice.Change.REACTIVATED, back);
            return new Line(h.unit(), h.student(), charge, back, paused);
        }).toList();
    }

    /** O que a volta destas linhas faria hoje, sem gravar. */
    public List<ReturnCharges.ReturnLine> quote(UUID org, List<UUID> rows) {
        return returns.quote(org, rows, null, pauses.forecast(org, rows)).stream().map(ReturnCharges.Quote::line).toList();
    }

    /** O que volta, e quanto nasce, se as cobranças {@code chargeIds} forem pagas agora. Só lê; dentro da transação da organização. */
    public List<ReturnCharges.ReturnLine> ifPaid(UUID org, List<UUID> chargeIds) {
        List<UUID> rows = jdbc.sql("select em.id" + FROM_CHARGE + "join enrollment_modality em on em.organization_id = c.organization_id "
                + "and em.id = c.enrollment_modality_id where c.organization_id = :org and c.id in (:ids) and c.status in ('OPEN', 'IN_REVIEW') and "
                + Charges.BLOCKING_TYPE + " and (em.status = 'BLOCKED_OVERDUE' or (em.status = 'BLOCKED_MANAGEMENT' and (c.type = 'INSTALLMENT' "
                + "or c.due_on + c.tolerance_days < " + Charges.today("u") + "))) group by em.id")
                .param("org", org).param("ids", chargeIds).param("now", now()).query(UUID.class).list();
        if (rows.isEmpty()) return List.of();
        List<UUID> owing = jdbc.sql("select distinct c.enrollment_modality_id" + FROM_CHARGE + "where c.organization_id = :org and c.enrollment_modality_id in (:rows) "
                + "and c.id not in (:ids) and " + HOLDS)
                .param("org", org).param("rows", rows).param("ids", chargeIds).param("now", now()).query(UUID.class).list();
        return quote(org, rows.stream().filter(row -> !owing.contains(row)).toList());
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** Depois do commit: e-mail ao pagador por modalidade e uma notificação no sino por aluno e unidade (D7). */
    public void notify(UUID org, List<Line> lines) {
        lines.forEach(l -> notice.send(org, l.student(), l.back().modalityRowId(), SituationNotice.Change.REACTIVATED, l.back()));
        ring(org, lines, NotificationType.MODALITY_REACTIVATED);
    }

    /** RN-NOT-04 (#1277): a volta sozinha da pausa avisa a gestão no sino; ao aluno fica o Aviso do portal. */
    public void notifyPauseEnded(UUID org, List<Line> lines) {
        ring(org, lines, NotificationType.PAUSE_ENDED);
    }

    /** Issue 1279: o mesmo depois de um lote de pagamentos, com os e-mails na fila. */
    public void notifyQueued(UUID org, List<Line> lines) {
        lines.forEach(l -> notice.queue(org, l.student(), l.back().modalityRowId(), SituationNotice.Change.REACTIVATED, l.back()));
        ring(org, lines, NotificationType.MODALITY_REACTIVATED);
    }

    private void ring(UUID org, List<Line> lines, NotificationType type) {
        record Who(UUID unit, UUID student, String name) {}
        lines.stream().collect(Collectors.groupingBy(l -> new Who(l.unit(), l.student(), l.back().studentName()), LinkedHashMap::new,
                Collectors.mapping(l -> l.back().modality(), Collectors.joining(", "))))
                .forEach((who, modalities) -> notifications.publish(org, who.unit(), type, "student", who.student(),
                        Map.of("studentName", who.name(), "modalities", modalities)));
    }
}
