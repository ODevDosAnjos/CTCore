package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.communication.AnnouncementText;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.ToIntFunction;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-POR-06, RN-POR-01, RN-POR-02, RN-POR-06, RN-POR-08, RN-POR-09, RN-COM-08: aba Avisos do portal. Lista os comunicados enviados que alcançam o aluno
 * escolhido (mesma regra do Início e do sino) e os avisos automáticos da conta sobre ele (#1288), grava a leitura ao abrir e "Marcar todos como lidos"
 * (uma marca por conta, que não é leitura). Comunicado não traz dado financeiro; o automático só traz valor para quem paga. Sem contato do professor,
 * presença, frequência nem progresso; título e texto nunca vão para a auditoria.
 */
@Service
public class PortalAnnouncements {
    public enum Filter { ALL, UNREAD, MODALITY, ACADEMY, FINANCIAL }

    /** {@code unreadCount}: não lidos deste aluno para a conta, comunicados e automáticos. */
    public record Link(UUID id, String name, boolean self, int unreadCount) {}

    public record Destination(String kind, List<String> names) {}

    /** {@code origin}: ANNOUNCEMENT (comunicado) ou AUTOMATIC, que não tem autor, não fica fixado e é o único com {@code category}. */
    public record Item(UUID id, String title, String type, OffsetDateTime sentAt, boolean pinned, boolean unread, Destination destination, String author,
            LocalDate pinnedUntil, String summary, String modality, String unit, String origin, String category) {}

    /** {@code authorRole}: papel de gestão mais alto do autor na organização (nulo se não houver); {@code timeZone}: fuso da unidade do aviso (sem unidade, a da matrícula do aluno). */
    public record Detail(UUID id, String title, String type, OffsetDateTime sentAt, boolean pinned, boolean unread, Destination destination, String author,
            LocalDate pinnedUntil, String summary, String modality, String unit, String body, Role authorRole, String timeZone, String origin, String category,
            String situation, Action action) {}

    /** Botão do aviso automático, pela situação de agora; {@code studentId} é o aluno da tela de destino. */
    public record Action(String kind, UUID chargeId, LocalDate date, UUID studentId) {}

    public record ModalityCount(UUID id, String name, int count) {}

    public record View(boolean reduced, List<Link> students, UUID studentId, Filter filter, UUID modalityId, List<ModalityCount> modalities, int unreadCount, int allCount,
            int academyCount, int financialCount, List<Item> items, int page, int size, long total) {}

    public record Dismissed(int dismissed) {}

    private static final int DEFAULT_SIZE = 20;
    private static final int MAX_SIZE = 50;

    /** Fixado vale até o fim de pinned_until, no fuso da unidade do aviso (sem unidade, a da matrícula do aluno); como no Início. */
    private static final String PINNED = "coalesce(a.pinned_until >= (cast(:now as timestamptz) at time zone coalesce(ua.timezone, su.timezone))::date, false)";
    private static final String DESTINATION = "case when a.target_kind = 'CLASSES' then (select array_agg(k.name::text order by lower(k.name)) from announcement_class ac "
            + "join training_class k on k.organization_id = ac.organization_id and k.id = ac.class_id where ac.organization_id = a.organization_id and ac.announcement_id = a.id) "
            + "else array[coalesce(tc.name, md.name, ua.name)]::text[] end";
    private static final String FROM = " from announcement a join student st on st.organization_id = a.organization_id and st.id = :sid "
            + "join unit su on su.organization_id = st.organization_id and su.id = st.registered_unit_id "
            + "left join unit ua on ua.organization_id = a.organization_id and ua.id = a.unit_id "
            + "left join training_class tc on tc.organization_id = a.organization_id and tc.id = a.class_id left join modality md on md.id = a.modality_id "
            + "left join modality mc on mc.id = tc.modality_id "
            + "left join account au on au.id = a.author_account_id ";

    /** Campos novos da lista e do detalhe: fixado até, texto (o resumo sai dele, sem os sinais), modalidade e unidade do aviso. */
    private static final String EXTRA = "a.pinned_until, a.body, coalesce(md.name, mc.name), ua.name";
    private static final String AUTHOR_ROLE = "(select l.role from account_link l where l.organization_id = a.organization_id and l.account_id = a.author_account_id "
            + "and l.role in ('COORDINATOR', 'ADMINISTRATOR', 'TEACHER') order by case l.role when 'COORDINATOR' then 1 when 'ADMINISTRATOR' then 2 else 3 end limit 1)";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PortalStudents portal;
    private final PortalShell shell;
    private final PortalNoticeReader reader;
    private final AuditService audit;
    private final Clock clock;

    public PortalAnnouncements(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PortalStudents portal, PortalShell shell, PortalNoticeReader reader,
            AuditService audit, Clock clock) {
        this.reader = reader;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.portal = portal;
        this.shell = shell;
        this.audit = audit;
        this.clock = clock;
    }

    /** Quem chama já conferiu o aceite do termo. {@code studentId} nulo: o primeiro cartão; {@code size} é limitado a 50. */
    public View list(AccountPrincipal who, UUID studentId, String filter, UUID modalityId, Integer page, Integer size) {
        Filter chosen = parse(filter);
        List<PortalStudents.Card> cards = portal.cards(who);
        UUID selected = select(cards, studentId);
        int p = page == null ? 1 : Math.max(page, 1);
        int s = size == null ? DEFAULT_SIZE : Math.min(Math.max(size, 1), MAX_SIZE);
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            if (shell.reduced(who)) return new View(true, links(cards, c -> 0), selected, chosen, null, List.of(), 0, 0, 0, 0, List.of(), p, s, 0);
            List<PortalHome.Ref> owned = jdbc.sql("select distinct md.id, md.name from enrollment_modality em join modality md on md.id = em.modality_id where "
                    + PortalHome.ACTIVE_ROW + " order by md.name, md.id").param("org", org).param("sid", selected)
                    .query((rs, n) -> new PortalHome.Ref(rs.getObject(1, UUID.class), rs.getString(2))).list();
            if (chosen == Filter.MODALITY && (modalityId == null || owned.stream().noneMatch(m -> m.id().equals(modalityId)))) {
                throw new ApiValidationException("modalityId", "modalidade que o aluno não pratica");
            }
            UUID modality = chosen == Filter.MODALITY ? modalityId : null;
            // Comunicados: os dois não têm categoria financeira. Automáticos: nunca são "Da academia".
            String announcements = reach(modality == null ? "" : " and em.modality_id = :mod")
                    + (chosen == Filter.UNREAD ? " and " + PortalShell.unread(":sid") : "") + (chosen == Filter.FINANCIAL ? " and false" : "");
            String automatics = switch (chosen) {
                case ALL -> "";
                case UNREAD -> " and " + PortalNoticeReader.UNREAD;
                case MODALITY -> " and pn.modality_id = :mod";
                case ACADEMY -> " and false";
                case FINANCIAL -> " and pn.category = 'FINANCIAL'";
            };
            var params = new HashMap<String, Object>();
            params.put("org", org);
            params.put("sid", selected);
            params.put("acc", who.accountId());
            params.put("mod", modality);
            params.put("now", now);
            params.put("since", reader.since());
            params.put("limit", s);
            params.put("offset", (long) (p - 1) * s);
            long total = count(FROM + announcements, params) + count(automatic(automatics), params);
            List<Item> items = jdbc.sql("select * from (select a.id, a.title, a.type, a.sent_at, " + PINNED + " as pinned, " + PortalShell.unread(":sid") + " as unread, "
                    + "a.target_kind, " + DESTINATION + " as names, au.name as author, " + EXTRA + ", 'ANNOUNCEMENT' as origin, null::text as category" + FROM
                    + announcements + " union all select pn.id, pn.title, pn.type, pn.created_at, false, (" + PortalNoticeReader.UNREAD + "), 'STUDENTS', null::text[], "
                    + "null::text, null::date, pn.body, md.name::text, u.name::text, 'AUTOMATIC', pn.category" + automatic(automatics)
                    + ") x order by x.pinned desc, x.sent_at desc, x.id limit :limit offset :offset").params(params)
                    .query((rs, n) -> new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, OffsetDateTime.class), rs.getBoolean(5),
                            rs.getBoolean(6), destination(rs.getString(7), rs.getArray(8)), rs.getString(9), rs.getObject(10, LocalDate.class),
                            AnnouncementText.summary(rs.getString(11)), rs.getString(12), rs.getString(13), rs.getString(14), rs.getString(15))).list();
            // Contagens das pílulas: mesmo alcance, sem o filtro (a lista de modalidades é do aluno, poucas linhas).
            int academy = count(FROM + reach(""), params);
            int all = academy + count(automatic(""), params);
            int unread = unreadOf(params);
            int financial = count(automatic(" and pn.category = 'FINANCIAL'"), params);
            List<ModalityCount> modalities = new ArrayList<>();
            for (PortalHome.Ref m : owned) {
                params.put("mod", m.id());
                int n = count(FROM + reach(" and em.modality_id = :mod"), params) + count(automatic(" and pn.modality_id = :mod"), params);
                modalities.add(new ModalityCount(m.id(), m.name(), n));
            }
            List<Link> links = links(cards, card -> {
                params.put("sid", card);
                return unreadOf(params);
            });
            return new View(false, links, selected, chosen, modality, modalities, unread, all, academy, financial, items, p, s, total);
        });
    }

    private static String reach(String modality) {
        return " where a.organization_id = :org and a.sent_at is not null and exists (select 1 from enrollment_modality em where " + PortalHome.ACTIVE_ROW + modality
                + " and " + PortalShell.REACH + ")";
    }

    /** Os automáticos da conta sobre o aluno {@code :sid}. */
    private static String automatic(String filter) {
        return PortalNoticeReader.FROM + " left join modality md on md.id = pn.modality_id left join unit u on u.organization_id = pn.organization_id and u.id = pn.unit_id "
                + "where pn.organization_id = :org and pr.account_id = :acc and pr.student_id = :sid and pn.created_at > :since and " + PortalNoticeReader.SHOWN + filter;
    }

    private int count(String from, Map<String, Object> params) {
        return jdbc.sql("select count(*)" + from).params(params).query(Integer.class).single();
    }

    private int unreadOf(Map<String, Object> params) {
        return count(FROM + reach("") + " and " + PortalShell.unread(":sid"), params) + count(automatic(" and " + PortalNoticeReader.UNREAD), params);
    }

    private static List<Link> links(List<PortalStudents.Card> cards, ToIntFunction<UUID> unread) {
        return cards.stream().map(c -> new Link(c.id(), c.name(), c.self(), unread.applyAsInt(c.id()))).toList();
    }

    /**
     * RN-COM-08: abrir grava a leitura do aluno escolhido (repetir não muda nada). Aviso que o aluno não alcança, agendado ou de outra organização: 404. O
     * automático abre pela conta ({@link PortalNoticeReader#open}).
     */
    public Detail open(AccountPrincipal who, UUID id, UUID studentId, String ip) {
        List<PortalStudents.Card> cards = portal.cards(who);
        UUID selected = select(cards, studentId);
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            if (shell.reduced(who)) throw new ApiStatusException(ErrorCode.NOT_FOUND);
            Optional<Detail> announcement = jdbc.sql("select a.id, a.title, a.type, a.sent_at, " + PINNED + ", false, a.target_kind, " + DESTINATION + ", au.name, " + EXTRA + ", "
                    + AUTHOR_ROLE + ", coalesce(ua.timezone, su.timezone)" + FROM
                    + " where a.organization_id = :org and a.id = :id and a.sent_at is not null and exists (select 1 from enrollment_modality em where " + PortalHome.ACTIVE_ROW
                    + " and " + PortalShell.REACH + ")").param("org", org).param("sid", selected).param("id", id).param("now", now)
                    .query((rs, n) -> new Detail(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, OffsetDateTime.class), rs.getBoolean(5),
                            rs.getBoolean(6), destination(rs.getString(7), rs.getArray(8)), rs.getString(9), rs.getObject(10, LocalDate.class), AnnouncementText.summary(rs.getString(11)), rs.getString(12),
                            rs.getString(13), AnnouncementText.plain(rs.getString(11)), rs.getString(14) == null ? null : Role.valueOf(rs.getString(14)), rs.getString(15),
                            "ANNOUNCEMENT", null, null, null)).optional();
            if (announcement.isEmpty()) {
                return reader.open(who, id, studentId == null ? null : selected, cards.stream().map(PortalStudents.Card::id).toList(), actor(who), ip);
            }
            int inserted = jdbc.sql("insert into announcement_read (organization_id, announcement_id, student_id, account_id) values (:org, :id, :sid, :acc) on conflict do nothing")
                    .param("org", org).param("id", id).param("sid", selected).param("acc", who.accountId()).update();
            if (inserted > 0) {
                audit.record(new AuditEntry(actor(who), "portal_announcement.opened", "announcement", id.toString(), null, Map.of(), Map.of("studentId", selected), null, ip));
            }
            Detail found = announcement.get();
            return new Detail(found.id(), found.title(), found.type(), found.sentAt(), found.pinned(), false, found.destination(), found.author(), found.pinnedUntil(),
                    found.summary(), found.modality(), found.unit(), found.body(), found.authorRole(), found.timeZone(), found.origin(), null, null, null);
        });
    }

    /** D3: limpa, para a conta, os avisos não lidos de qualquer aluno ligado a ela; não grava leitura. Devolve quantos foram limpos. */
    public Dismissed readAll(AccountPrincipal who, String ip) {
        portal.cards(who);
        return transactions.execute(() -> {
            if (shell.reduced(who)) return new Dismissed(0);
            int done = jdbc.sql("insert into announcement_dismissal (organization_id, announcement_id, account_id) select a.organization_id, a.id, :acc " + PortalShell.UNREAD_FROM
                    + " on conflict do nothing").param("org", who.organizationId()).param("acc", who.accountId()).update()
                    + reader.dismissAll(who.organizationId(), who.accountId());
            if (done > 0) {
                audit.record(new AuditEntry(actor(who), "portal_announcement.read_all", "account", who.accountId().toString(), null, Map.of(), Map.of("count", done), null, ip));
            }
            return new Dismissed(done);
        });
    }

    private static UUID select(List<PortalStudents.Card> cards, UUID studentId) {
        if (cards.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        UUID selected = studentId != null ? studentId : cards.get(0).id();
        if (cards.stream().noneMatch(c -> c.id().equals(selected))) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        return selected;
    }

    private static Filter parse(String filter) {
        if (filter == null || filter.isBlank()) return Filter.ALL;
        try {
            return Filter.valueOf(filter);
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException("filter", "use ALL, UNREAD, MODALITY, ACADEMY ou FINANCIAL");
        }
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static Destination destination(String kind, java.sql.Array names) throws SQLException {
        String[] all = names == null ? new String[0] : (String[]) names.getArray();
        List<String> list = java.util.Arrays.stream(all).filter(java.util.Objects::nonNull).toList();
        return new Destination(kind, "ORGANIZATION".equals(kind) ? List.of() : list);
    }
}
