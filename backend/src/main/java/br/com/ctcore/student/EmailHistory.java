package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-COM-04 (issue 925): histórico dos e-mails da organização. "Enviado" é SENT; "Não entregue" é FAILED, BOUNCED ou pulado por endereço "Com
 * problema" (RN-COM-14); o resto não aparece. O registro não tem unidade: o Administrador só vê os endereços de alunos do alcance e dos
 * responsáveis deles. O período usa o fuso de São Paulo.
 */
@Service
public class EmailHistory {
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    public record Item(UUID id, String recipient, String subject, OffsetDateTime sentAt, String status, String kind, Boolean read, boolean emailProblem) {}

    public record Filter(String from, String to, String status, String kind, String q, Integer page, Integer size) {}

    private record Query(PageRequest page, LocalDate[] period, String status, String kind, String q) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Students students;
    private final Permissions permissions;

    public EmailHistory(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Students students, Permissions permissions) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.students = students;
        this.permissions = permissions;
    }

    /** Aba "Envios" de Comunicados: o Coordenador vê a organização; o Administrador, os alunos do alcance e os responsáveis. */
    public PageResponse<Item> organization(AccountPrincipal who, Filter filter) {
        requireManagement(who);
        if (permissions.effective(who).get(Permission.ANNOUNCEMENTS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        Query query = parse(filter);
        if (who.role() == Role.COORDINATOR) return transactions.execute(() -> list(who.organizationId(), "", Map.of(), query));
        Set<UUID> reach = who.units() == null || who.units().isEmpty() ? Set.of(new UUID(0, 0)) : who.units();
        String mine = "s.organization_id = :org and " + Students.inUnits(":reach");
        String addresses = " and lower(m.to_email) in (select lower(s.email) from student s where " + mine + " and s.email is not null "
                + "union select lower(a.email) from student s join student_guardian sg on sg.organization_id = s.organization_id and sg.student_id = s.id "
                + "join guardian g on g.organization_id = sg.organization_id and g.id = sg.guardian_id join account a on a.id = g.account_id where " + mine + ")";
        return transactions.execute(() -> list(who.organizationId(), addresses, Map.of("reach", reach), query));
    }

    /** Aba "Envios" da ficha: os endereços atuais do aluno e, se menor, dos responsáveis; fora do alcance, 404 como a ficha. */
    public PageResponse<Item> student(AccountPrincipal who, UUID id, Filter filter) {
        requireManagement(who);
        students.requireAccess(who);
        Query query = parse(filter);
        return transactions.execute(() -> {
            Students.Detail detail = students.detail(who, id);
            List<String> addresses = java.util.stream.Stream.concat(java.util.stream.Stream.ofNullable(detail.email()),
                    detail.minor() ? detail.guardians().stream().map(Students.GuardianRow::email) : java.util.stream.Stream.empty())
                    .map(e -> e.toLowerCase(Locale.ROOT)).toList();
            if (addresses.isEmpty()) return PageResponse.of(List.<Item>of(), query.page(), 0);
            return list(who.organizationId(), " and lower(m.to_email) in (:addresses)", Map.of("addresses", addresses), query);
        });
    }

    private static void requireManagement(AccountPrincipal who) {
        if (who == null || (who.role() != Role.COORDINATOR && who.role() != Role.ADMINISTRATOR)) throw new AccessDeniedException("Permission denied");
    }

    /** CA4: filtro ou página inválidos são 422 com o campo. */
    private static Query parse(Filter f) {
        try {
            if (f.status() != null && !Set.of("SENT", "NOT_DELIVERED").contains(f.status())) throw new ApiValidationException("status", "inválido");
            if (f.kind() != null && !Set.of("ANNOUNCEMENT", "AUTOMATIC").contains(f.kind())) throw new ApiValidationException("kind", "inválido");
            LocalDate from = MultiFilter.date("from", f.from()), to = MultiFilter.date("to", f.to());
            if (from != null && to != null && from.isAfter(to)) throw new ApiValidationException("to", "antes de from");
            return new Query(PageRequest.of(f.page(), f.size(), null, Set.of()), new LocalDate[] {from, to}, f.status(), f.kind(), f.q());
        } catch (ApiValidationException e) {
            throw new ApiStatusException(ErrorCode.UNPROCESSABLE, e.fields);
        }
    }

    /** Dentro da transação da organização. */
    private PageResponse<Item> list(UUID org, String addresses, Map<String, ?> extra, Query query) {
        Map<String, Object> params = new HashMap<>(extra);
        params.put("org", org);
        StringBuilder where = new StringBuilder("m.organization_id = :org and (m.status in ('SENT', 'FAILED', 'BOUNCED') "
                + "or (m.status = 'SKIPPED' and m.last_error = 'EMAIL_PROBLEM'))").append(addresses);
        LocalDate from = query.period()[0], to = query.period()[1];
        if (from != null) {
            where.append(" and m.created_at >= :from");
            params.put("from", from.atStartOfDay(ZONE).toOffsetDateTime());
        }
        if (to != null) {
            where.append(" and m.created_at < :to");
            params.put("to", to.plusDays(1).atStartOfDay(ZONE).toOffsetDateTime());
        }
        if (query.status() != null) where.append(query.status().equals("SENT") ? " and m.status = 'SENT'" : " and m.status <> 'SENT'");
        if (query.kind() != null) where.append(query.kind().equals("ANNOUNCEMENT") ? " and m.template = 'ANNOUNCEMENT'" : " and m.template <> 'ANNOUNCEMENT'");
        if (query.q() != null && !query.q().isBlank()) {
            where.append(" and position(lower(:q) in lower(m.to_email)) > 0");
            params.put("q", query.q().strip());
        }
        long total = jdbc.sql("select count(*) from email_message m where " + where).params(params).query(Long.class).single();
        params.put("limit", query.page().size());
        params.put("offset", query.page().offset());
        List<Item> items = jdbc.sql("select m.id, m.to_email, m.subject, coalesce(m.sent_at, m.created_at), "
                + "case when m.status = 'SENT' then 'SENT' else 'NOT_DELIVERED' end, "
                + "case when m.template = 'ANNOUNCEMENT' then 'ANNOUNCEMENT' else 'AUTOMATIC' end, "
                + "case when m.template = 'ANNOUNCEMENT' then exists (select 1 from announcement_read r join account a on a.id = r.account_id "
                + "where r.organization_id = m.organization_id and r.announcement_id = m.announcement_id and lower(a.email) = lower(m.to_email)) end, "
                + "exists (select 1 from student s where s.organization_id = m.organization_id and lower(s.email) = lower(m.to_email) and s.email_problem_at is not null) "
                + "or exists (select 1 from guardian g join account a on a.id = g.account_id where g.organization_id = m.organization_id "
                + "and g.email_problem_at is not null and lower(a.email) = lower(m.to_email)) "
                // Issue 112: pagina antes; no offset o PostgreSQL calcularia as subconsultas de cada linha pulada.
                + "from (select * from email_message m where " + where + " order by m.created_at desc, m.id desc limit :limit offset :offset) m "
                + "order by m.created_at desc, m.id desc")
                .params(params)
                .query((rs, n) -> new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, OffsetDateTime.class),
                        rs.getString(5), rs.getString(6), (Boolean) rs.getObject(7), rs.getBoolean(8)))
                .list();
        return PageResponse.of(items, query.page(), total);
    }
}
