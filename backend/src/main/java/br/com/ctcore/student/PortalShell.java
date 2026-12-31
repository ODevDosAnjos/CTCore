package br.com.ctcore.student;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.organization.OrganizationProfile;
import br.com.ctcore.organization.UnitScope;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * RF-POR-01, RN-POR-08, RN-INA-08, RN-INA-09: moldura do portal. Marca da organização, se o portal é reduzido e o contador do sino (comunicados enviados e
 * avisos automáticos ainda não lidos). Considera só os alunos ligados à conta da sessão; {@link #reduced} é o ponto que as rotas de conteúdo reutilizam.
 */
@Service
public class PortalShell {
    /** {@code pausedUntil}: a primeira volta, só quando o portal é reduzido por pausa, sem modalidade bloqueada (RN-INA-08); senão nulo. */
    public record View(OrganizationProfile.Brand organization, boolean reduced, int unreadAnnouncements, Unit unit, List<UnitChoice> units, LocalDate pausedUntil) {}

    /** Unidade da barra do portal (issue 954): as da pessoa (alunos ligados ou, no Professor, onde ele dá aula); {@code coverUrl} é a URL assinada da capa, nula sem capa. */
    public record UnitChoice(UUID id, String name, String coverUrl) {}

    /** Unidade do rodapé (dado público da academia); campos nulos quando não cadastrados. */
    public record Unit(String name, String address, String phone, String email) {}

    /** Alunos ligados à conta (:acc) na organização (:org); alias {@code s}. Mesma ligação de {@link PortalStudents#cards}. */
    public static final String LINKED = "s.organization_id = :org and (s.account_id = :acc or exists (select 1 from student_guardian sg join guardian g "
            + "on g.organization_id = sg.organization_id and g.id = sg.guardian_id where sg.organization_id = s.organization_id "
            + "and sg.student_id = s.id and g.account_id = :acc))";

    private static final String ENROLLED = "exists (select 1 from student s join enrollment e on e.organization_id = s.organization_id and e.student_id = s.id where " + LINKED + ")";

    private static final String ACTIVE = "exists (select 1 from student s join enrollment_modality em on em.organization_id = s.organization_id and em.student_id = s.id "
            + "and em.status = 'ACTIVE' where " + LINKED + ")";

    /** Alcance do comunicado (alias {@code a}) sobre uma modalidade ativa (alias {@code em}): organização, unidade, modalidade, turma, turmas ou alunos selecionados. Reusada pelo Início. */
    static final String REACH = "(a.target_kind = 'ORGANIZATION' "
            + "or (a.target_kind = 'UNIT' and em.unit_id = a.unit_id) "
            + "or (a.target_kind = 'MODALITY' and em.modality_id = a.modality_id and (a.unit_id is null or em.unit_id = a.unit_id)) "
            + "or (a.target_kind = 'CLASS' and (em.primary_class_id = a.class_id or exists (select 1 from enrollment_modality_class x "
            + "where x.organization_id = em.organization_id and x.modality_row_id = em.id and x.class_id = a.class_id))) "
            + "or (a.target_kind = 'CLASSES' and exists (select 1 from announcement_class ac where ac.organization_id = a.organization_id "
            + "and ac.announcement_id = a.id and (ac.class_id = em.primary_class_id or exists (select 1 from enrollment_modality_class x "
            + "where x.organization_id = em.organization_id and x.modality_row_id = em.id and x.class_id = ac.class_id)))) "
            + "or (a.target_kind = 'STUDENTS' and em.unit_id = a.unit_id and exists (select 1 from announcement_student ast where ast.organization_id = a.organization_id "
            + "and ast.announcement_id = a.id and ast.student_id = em.student_id)))";

    /** Condição de "não lido" do aluno (expressão SQL, ex. {@code s.id} ou {@code :sid}) e da conta {@code :acc}: sem leitura do aluno e sem marca de "limpo" da conta. Única para sino, Início e lista. */
    static String unread(String student) {
        return "not exists (select 1 from announcement_read r where r.organization_id = a.organization_id and r.announcement_id = a.id and r.student_id = " + student + ") "
                + "and not exists (select 1 from announcement_dismissal d where d.organization_id = a.organization_id and d.announcement_id = a.id and d.account_id = :acc)";
    }

    // Comunicados enviados que alcançam um aluno ligado e ativo que ainda não o leu (um aviso conta uma vez, mesmo com dois filhos) e que a conta não limpou.
    static final String UNREAD_FROM = "from announcement a where a.organization_id = :org and a.sent_at is not null and exists ("
            + "select 1 from student s join enrollment_modality em on em.organization_id = s.organization_id and em.student_id = s.id and em.status = 'ACTIVE' "
            + "where " + LINKED + " and " + REACH + " and " + unread("s.id") + ")";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final OrganizationProfile organization;
    private final Notifications notifications;
    private final UnitScope unitScope;
    private final PortalNoticeReader reader;

    public PortalShell(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, OrganizationProfile organization, Notifications notifications, UnitScope unitScope,
            PortalNoticeReader reader) {
        this.reader = reader;
        this.unitScope = unitScope;
        this.notifications = notifications;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.organization = organization;
    }

    /** Quem chama já conferiu o perfil de portal e o aceite do termo. */
    public View view(AccountPrincipal who) {
        OrganizationProfile.Brand brand = organization.brand(who);
        return transactions.execute(() -> {
            boolean reduced = isReduced(who);
            int unread = reduced ? 0 : jdbc.sql("select count(*) " + UNREAD_FROM).param("org", who.organizationId()).param("acc", who.accountId()).query(Integer.class).single()
                    + reader.unreadCount(who.organizationId(), who.accountId());
            Map<UUID, Row> rows = unitRows(who, reduced);
            Row shown = rows.values().stream().findFirst().orElse(null);
            List<UnitChoice> units = rows.entrySet().stream().map(e -> new UnitChoice(e.getKey(), e.getValue().unit().name(), unitScope.coverUrl(e.getValue().cover()))).toList();
            return new View(brand, reduced, unread, shown == null ? null : shown.unit(), units, reduced ? pausedUntil(who) : null);
        });
    }

    // Dentro de uma transação da organização. Uma pausada e outra bloqueada é "Inativo".
    private LocalDate pausedUntil(AccountPrincipal who) {
        return jdbc.sql("select min(ep.returns_on) from enrollment_pause ep join student s on s.organization_id = ep.organization_id and s.id = ep.student_id "
                + "where ep.ended_on is null and " + LINKED + " and not exists (select 1 from student s join enrollment_modality em on em.organization_id = s.organization_id "
                + "and em.student_id = s.id and em.status in ('BLOCKED_OVERDUE', 'BLOCKED_MANAGEMENT') where " + LINKED + ")")
                .param("org", who.organizationId()).param("acc", who.accountId()).query((rs, n) -> rs.getObject(1, LocalDate.class)).list().get(0);
    }

    /** #789: moldura do Professor: marca da organização e contador de notificações não lidas do vínculo; sem portal reduzido nem unidade. */
    public View teacherView(AccountPrincipal who) {
        OrganizationProfile.Brand brand = organization.brand(who);
        List<UnitChoice> units = transactions.execute(() -> jdbc.sql("select u.id, u.name, u.cover_photo from teacher t join teacher_unit tu on tu.organization_id = t.organization_id and tu.teacher_id = t.id "
                + "join unit u on u.organization_id = tu.organization_id and u.id = tu.unit_id where t.organization_id = :org and t.account_id = :acc and u.active order by u.name, u.id")
                .param("org", who.organizationId()).param("acc", who.accountId())
                .query((rs, n) -> new UnitChoice(rs.getObject(1, UUID.class), rs.getString(2), unitScope.coverUrl(rs.getString(3)))).list());
        return new View(brand, false, (int) notifications.unreadCount(who), null, units, null);
    }

    // Reduzido: unidade de cadastro dos alunos ligados (a do contato de Minhas informações). Completo: unidades das modalidades ativas.
    // Em ordem de nome da unidade; a primeira é a do rodapé. Dentro de uma transação da organização.
    private record Row(Unit unit, String cover) {}

    private Map<UUID, Row> unitRows(AccountPrincipal who, boolean reduced) {
        String sql = reduced
                ? "select u.id, u.name, u.address, u.phone, u.email, u.cover_photo from student s join unit u on u.organization_id = s.organization_id and u.id = s.registered_unit_id where " + LINKED + " order by u.name, u.id"
                : "select u.id, u.name, u.address, u.phone, u.email, u.cover_photo from student s join enrollment_modality em on em.organization_id = s.organization_id and em.student_id = s.id "
                + "and em.status = 'ACTIVE' join unit u on u.organization_id = em.organization_id and u.id = em.unit_id where " + LINKED + " order by u.name, u.id";
        Map<UUID, Row> out = new LinkedHashMap<>();
        jdbc.sql(sql).param("org", who.organizationId()).param("acc", who.accountId()).query((rs, n) -> {
            UUID id = rs.getObject(1, UUID.class);
            out.putIfAbsent(id, new Row(new Unit(rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5)), rs.getString(6)));
            return id;
        }).list();
        return out;
    }

    /** RN-POR-08: a conta tem aluno matriculado e nenhum aluno ligado tem modalidade ativa. */
    public boolean reduced(AccountPrincipal who) {
        return transactions.execute(() -> isReduced(who));
    }

    // Dentro de uma transação da organização.
    private boolean isReduced(AccountPrincipal who) {
        return jdbc.sql("select " + ENROLLED + " and not " + ACTIVE).param("org", who.organizationId()).param("acc", who.accountId())
                .query(Boolean.class).single();
    }
}
