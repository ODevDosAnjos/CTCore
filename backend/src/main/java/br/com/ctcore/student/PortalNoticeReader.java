package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.communication.AnnouncementText;
import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.AcademyFunctions;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.notification.NotificationRetentionJob;
import br.com.ctcore.notification.PortalNoticeType;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-POR-06, RN-RSP-02 (#1288): leitura dos avisos automáticos da conta, só os dos alunos ligados a ela e com menos de 12 meses. Serve o sino, o
 * Início e a aba Avisos; todos os métodos rodam dentro da transação da organização de quem chama.
 */
@Component
class PortalNoticeReader {
    static final String FROM = " from portal_notice pn join portal_notice_recipient pr on pr.organization_id = pn.organization_id and pr.notice_id = pn.id "
            + "join student s on s.organization_id = pr.organization_id and s.id = pr.student_id";
    /** RN-INA-03 (#1275): o aviso de bloqueio já enviado some do portal enquanto a academia não bloqueia por atraso, e volta se ela religar. */
    static final String SHOWN = "(pn.type <> 'BLOCK_WARNING' or " + AcademyFunctions.onSql(AcademyFunction.OVERDUE_BLOCK, "pn.organization_id") + ")";
    private static final String VISIBLE = " where pn.organization_id = :org and pr.account_id = :acc and pn.created_at > :since and " + SHOWN + " and ("
            + PortalShell.LINKED + ")";
    static final String UNREAD = "pr.read_at is null and pr.dismissed_at is null";

    private final JdbcClient jdbc;
    private final PortalTerms terms;
    private final AuditService audit;
    private final Clock clock;

    PortalNoticeReader(@Lazy JdbcClient jdbc, PortalTerms terms, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.terms = terms;
        this.audit = audit;
        this.clock = clock;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** O aviso criado neste instante ou antes já saiu do portal (a tarefa diária apaga depois). */
    OffsetDateTime since() {
        return now().minusMonths(NotificationRetentionJob.PORTAL_RETENTION_MONTHS);
    }

    /** Avisos não lidos da conta; o de dois filhos conta uma vez. */
    int unreadCount(UUID org, UUID account) {
        return jdbc.sql("select count(distinct pn.id)" + FROM + VISIBLE + " and " + UNREAD).param("org", org).param("acc", account).param("since", since())
                .query(Integer.class).single();
    }

    /** Não lidos de um aluno, para o Início. */
    List<PortalHome.Notice> unread(UUID org, UUID account, UUID student) {
        return jdbc.sql("select pn.id, pn.title, pn.created_at" + FROM + VISIBLE + " and pr.student_id = :sid and " + UNREAD).param("org", org).param("acc", account)
                .param("sid", student).param("since", since())
                .query((rs, n) -> new PortalHome.Notice(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, OffsetDateTime.class), false, true, null)).list();
    }

    /** "Marcar todos como lidos": limpa os não lidos da conta, sem gravar leitura. Devolve quantos avisos. */
    int dismissAll(UUID org, UUID account) {
        return (int) jdbc.sql("update portal_notice_recipient pr set dismissed_at = :now from portal_notice pn, student s where pr.organization_id = :org "
                + "and pr.account_id = :acc and pn.organization_id = pr.organization_id and pn.id = pr.notice_id and pn.created_at > :since "
                + "and s.organization_id = pr.organization_id and s.id = pr.student_id and " + SHOWN + " and (" + PortalShell.LINKED + ") and " + UNREAD
                + " returning pr.notice_id")
                .param("org", org).param("acc", account).param("since", since()).param("now", now()).query(UUID.class).list().stream().distinct().count();
    }

    private record Row(UUID student, String type, String title, String body, String category, OffsetDateTime sentAt, String modality, String unit, String zone,
            String refType, UUID refId, LocalDate refDate) {}

    private record Outcome(String situation, PortalAnnouncements.Action action) {}

    /**
     * Abre um aviso automático e grava a leitura em todas as linhas da conta nele. {@code only} nulo: vale qualquer aluno da conta, na ordem dos cartões
     * ({@code cards}). Aviso que a conta (ou o aluno escolhido) não alcança, com 12 meses ou mais ou de outra organização: 404.
     */
    PortalAnnouncements.Detail open(AccountPrincipal who, UUID id, UUID only, List<UUID> cards, AuditActor actor, String ip) {
        UUID org = who.organizationId();
        List<Row> rows = jdbc.sql("select pr.student_id, pn.type, pn.title, pn.body, pn.category, pn.created_at, md.name, u.name, coalesce(u.timezone, su.timezone), "
                + "pn.ref_type, pn.ref_id, pn.ref_date" + FROM + " join unit su on su.organization_id = s.organization_id and su.id = s.registered_unit_id "
                + "left join modality md on md.id = pn.modality_id left join unit u on u.organization_id = pn.organization_id and u.id = pn.unit_id"
                + VISIBLE + " and pn.id = :id").param("org", org).param("acc", who.accountId()).param("since", since()).param("id", id)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                        rs.getObject(6, OffsetDateTime.class), rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getObject(11, UUID.class),
                        rs.getObject(12, LocalDate.class))).list();
        Row row = rows.stream().filter(r -> only == null || r.student().equals(only)).min(Comparator.comparingInt((Row r) -> cards.indexOf(r.student())))
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        int read = jdbc.sql("update portal_notice_recipient set read_at = :now where organization_id = :org and notice_id = :id and account_id = :acc and read_at is null")
                .param("org", org).param("id", id).param("acc", who.accountId()).param("now", now()).update();
        if (read > 0) {
            audit.record(new AuditEntry(actor, "portal_announcement.opened", "portal_notice", id.toString(), null, Map.of(), Map.of("studentId", row.student()), null, ip));
        }
        Outcome outcome = outcome(who, row, rows.stream().map(Row::student).toList());
        return new PortalAnnouncements.Detail(id, row.title(), row.type(), row.sentAt(), false, false, new PortalAnnouncements.Destination("STUDENTS", List.of()), null,
                null, AnnouncementText.summary(row.body()), row.modality(), row.unit(), row.body(), null, row.zone(), "AUTOMATIC", row.category(), outcome.situation(),
                outcome.action());
    }

    /** O botão do aviso vale pela situação de agora, não pela de quando ele foi gravado. */
    private Outcome outcome(AccountPrincipal who, Row row, List<UUID> students) {
        if (row.refType() != null) return charges(who, row, students);
        String kind = switch (PortalNoticeType.valueOf(row.type())) {
            case PLAN_PRICE_CHANGED -> "FINANCE";
            case LESSON_CANCELED -> "LESSON";
            case CLASS_CHANGED, MODALITY_REACTIVATED -> "AGENDA";
            case REQUEST_APPROVED, REQUEST_REFUSED, REQUEST_EXPIRED, REQUEST_CLOSED -> "REQUESTS";
            case GRADUATION -> "GRADUATION";
            case MODALITY_BLOCKED -> terms.pays(who, row.student()) ? "FINANCE" : "CONTACT";
            default -> "CONTACT";
        };
        return new Outcome(null, new PortalAnnouncements.Action(kind, null, "LESSON".equals(kind) ? row.refDate() : null, row.student()));
    }

    private record Debt(UUID id, String status, UUID student) {}

    private Outcome charges(AccountPrincipal who, Row row, List<UUID> students) {
        String source = "payment_attempt".equals(row.refType())
                ? "payment_attempt_charge pc join charge c on c.organization_id = pc.organization_id and c.id = pc.charge_id where pc.attempt_id = :ref and "
                : "charge c where c.id = :ref and ";
        List<Debt> all = jdbc.sql("select c.id, c.status, c.student_id from " + source + "c.organization_id = :org and c.student_id in (:students) order by c.due_on, c.id")
                .param("org", who.organizationId()).param("ref", row.refId()).param("students", students)
                .query((rs, n) -> new Debt(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class))).list();
        List<Debt> open = all.stream().filter(d -> "OPEN".equals(d.status())).toList();
        if (!open.isEmpty()) {
            List<Debt> payable = new ArrayList<>(open);
            payable.removeIf(d -> !terms.pays(who, d.student()));
            if (payable.isEmpty()) return new Outcome("OPEN", null);
            Debt first = payable.get(0);
            return new Outcome("OPEN", new PortalAnnouncements.Action("PAY", payable.size() == 1 ? first.id() : null, null, first.student()));
        }
        return settled(all, "IN_REVIEW", "CHARGE").or(() -> settled(all, "PAID", "RECEIPT")).orElse(new Outcome("CLOSED", null));
    }

    private static java.util.Optional<Outcome> settled(List<Debt> all, String status, String kind) {
        return all.stream().filter(d -> status.equals(d.status())).findFirst()
                .map(d -> new Outcome(status, new PortalAnnouncements.Action(kind, d.id(), null, d.student())));
    }
}
