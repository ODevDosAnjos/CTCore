package br.com.ctcore.notification;

import br.com.ctcore.billing.Charges;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-POR-06, RN-COM-11, RN-RSP-02 (#1288): grava o aviso automático do portal. Chamar sempre dentro da transação da organização que grava o fato: o que
 * desfaz o fato desfaz o aviso. Só inserção, sem envio nem serviço externo; sem destinatário com vínculo de aluno ou responsável (ativo ou com convite
 * pendente), nada é gravado. O texto nunca leva o nome do aluno: a lista já é a dele.
 */
@Component
public class PortalNotices {
    public record Text(String title, String body) {}

    /** Onde o fato aconteceu (unidade e modalidade da linha) e o que a ação abre; tudo pode ser nulo. */
    public record About(UUID unitId, UUID modalityId, String refType, UUID refId, LocalDate refDate) {
        public static About at(UUID unitId, UUID modalityId) {
            return new About(unitId, modalityId, null, null, null);
        }
    }

    private record Recipient(UUID account, UUID student) {}

    private static final Locale PT_BR = Locale.of("pt", "BR");

    /** Os pares (conta, aluno) de {@code p} cuja conta entra no portal da organização. */
    private static final String LINKED = "exists (select 1 from account_link l where l.organization_id = :org and l.account_id = p.account_id "
            + "and l.role in ('STUDENT', 'GUARDIAN') and l.status in ('PENDING', 'ACTIVE'))";

    /** Aluno {@code s} e a unidade de cadastro {@code u}: maior de idade no fuso dela. */
    private static final String ADULT = "s.birth_date + interval '18 years' <= (cast(:now as timestamptz) at time zone u.timezone)::date";

    private static final String STUDENTS = " from student s join unit u on u.organization_id = s.organization_id and u.id = s.registered_unit_id "
            + "where s.organization_id = :org and s.id in (:students)";

    private static final String GUARDIANS = "student_guardian sg join guardian g on g.organization_id = sg.organization_id and g.id = sg.guardian_id";

    private final JdbcClient jdbc;
    private final MessageSource messages;
    private final Clock clock;

    public PortalNotices(@Lazy JdbcClient jdbc, MessageSource messages, Clock clock) {
        this.jdbc = jdbc;
        this.messages = messages;
        this.clock = clock;
    }

    /** Título e texto da plataforma ({@code portal-notice.<TIPO>.title} e {@code .body}). */
    public Text text(PortalNoticeType type, Object... args) {
        String key = "portal-notice." + type.name();
        return new Text(messages.getMessage(key + ".title", null, PT_BR), messages.getMessage(key + ".body", args, PT_BR));
    }

    /** A unidade e a modalidade da cobrança, que a ação abre. */
    public About ofCharge(UUID org, UUID chargeId) {
        return jdbc.sql("select c.unit_id, em.modality_id from charge c left join enrollment_modality em on em.organization_id = c.organization_id "
                + "and em.id = c.enrollment_modality_id where c.organization_id = :org and c.id = :id").param("org", org).param("id", chargeId)
                .query((rs, n) -> new About(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), "charge", chargeId, null)).single();
    }

    /** RN-COB-18: a conta de quem paga a cobrança hoje, ou nula. */
    public UUID payerOf(UUID org, UUID chargeId) {
        return charge(org, chargeId).stream().map(Recipient::account).findFirst().orElse(null);
    }

    /** A quem paga a cobrança. */
    public void toPayer(UUID org, PortalNoticeType type, Text text, UUID chargeId) {
        write(org, type, text, ofCharge(org, chargeId), charge(org, chargeId));
    }

    private List<Recipient> charge(UUID org, UUID chargeId) {
        return find("select p.account_id, p.student_id from (select " + Charges.payerAccount("c", "s", "g") + " as account_id, c.student_id from charge c "
                + "join student s on s.organization_id = c.organization_id and s.id = c.student_id left join guardian g on g.organization_id = c.organization_id "
                + "and g.id = " + Charges.payerGuardian("c", "s") + " where c.organization_id = :org and c.id = :charge) p where " + LINKED,
                q -> q.param("org", org).param("charge", chargeId).param("now", now()));
    }

    /** Sem cobrança: no menor, o responsável financeiro; no adulto, o próprio aluno. */
    public void toStudentPayers(UUID org, Collection<UUID> students, PortalNoticeType type, Text text, About about) {
        if (students.isEmpty()) return;
        write(org, type, text, about, find("select p.account_id, p.student_id from (select s.id as student_id, case when " + ADULT + " then s.account_id else "
                + "(select g.account_id from " + GUARDIANS + " where sg.organization_id = s.organization_id and sg.student_id = s.id and sg.financial limit 1) end "
                + "as account_id" + STUDENTS + ") p where " + LINKED, q -> q.param("org", org).param("students", students).param("now", now())));
    }

    /** Quem acompanha o aluno: o adulto com conta, só ele; o menor, ou o adulto ainda sem conta, os responsáveis ligados. */
    public void toFollowers(UUID org, Collection<UUID> students, PortalNoticeType type, Text text, About about) {
        if (students.isEmpty()) return;
        write(org, type, text, about, find("with own as (select p.account_id, p.student_id from (select s.id as student_id, s.account_id" + STUDENTS
                + " and " + ADULT + ") p where " + LINKED + ") select account_id, student_id from own union select p.account_id, p.student_id from "
                + "(select g.account_id, sg.student_id from " + GUARDIANS + " where sg.organization_id = :org and sg.student_id in (:students) "
                + "and sg.student_id not in (select student_id from own)) p where " + LINKED,
                q -> q.param("org", org).param("students", students).param("now", now())));
    }

    /** A quem fez a ação, pelos alunos dele entre os citados; falso se a conta não entra mais no portal por nenhum. */
    public boolean toAccount(UUID org, UUID account, Collection<UUID> students, PortalNoticeType type, Text text, About about) {
        if (account == null || students.isEmpty()) return false;
        return write(org, type, text, about, find("select p.account_id, p.student_id from (select cast(:acc as uuid) as account_id, s.id as student_id "
                + "from student s where s.organization_id = :org and s.id in (:students) and (s.account_id = :acc or exists (select 1 from " + GUARDIANS
                + " where sg.organization_id = s.organization_id and sg.student_id = s.id and g.account_id = :acc))) p where " + LINKED,
                q -> q.param("org", org).param("acc", account).param("students", students)));
    }

    /** A todos os responsáveis ligados ao aluno. */
    public void toGuardians(UUID org, UUID student, PortalNoticeType type, Text text, About about) {
        write(org, type, text, about, find("select p.account_id, p.student_id from (select g.account_id, sg.student_id from " + GUARDIANS
                + " where sg.organization_id = :org and sg.student_id = :student) p where " + LINKED, q -> q.param("org", org).param("student", student)));
    }

    private List<Recipient> find(String sql, java.util.function.UnaryOperator<JdbcClient.StatementSpec> params) {
        return params.apply(jdbc.sql(sql)).query((rs, n) -> new Recipient(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).list();
    }

    private boolean write(UUID org, PortalNoticeType type, Text text, About about, List<Recipient> to) {
        if (to.isEmpty()) return false;
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into portal_notice (id, organization_id, unit_id, modality_id, type, category, title, body, ref_type, ref_id, ref_date, created_at) "
                + "values (:id, :org, :unit, :modality, :type, :category, :title, :body, :refType, :refId, :refDate, :now)").param("id", id).param("org", org)
                .param("unit", about.unitId(), java.sql.Types.OTHER).param("modality", about.modalityId(), java.sql.Types.OTHER).param("type", type.name())
                .param("category", type.category().name()).param("title", text.title()).param("body", text.body()).param("refType", about.refType(), java.sql.Types.VARCHAR)
                .param("refId", about.refId(), java.sql.Types.OTHER).param("refDate", about.refDate(), java.sql.Types.DATE).param("now", now()).update();
        for (Recipient r : to) {
            jdbc.sql("insert into portal_notice_recipient (organization_id, notice_id, account_id, student_id) values (:org, :id, :acc, :sid) on conflict do nothing")
                    .param("org", org).param("id", id).param("acc", r.account()).param("sid", r.student()).update();
        }
        return true;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
