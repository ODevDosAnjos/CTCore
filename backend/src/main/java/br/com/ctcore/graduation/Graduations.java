package br.com.ctcore.graduation;

import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.plan.Plans;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-GRA-01: lista das graduações registradas, só leitura. A anterior vem do histórico único do aluno na modalidade, pela data da
 * graduação (RN-GRA-04); unidade e turma são as da matrícula atual (ativa, senão a mais nova). A graduação de origem não é linha.
 */
@Service
public class Graduations {
    public record Ref(UUID id, String name) {}

    public record Belt(String name, String color, String secondaryColor, int degree) {}

    public record Row(UUID id, Ref student, Ref unit, Ref modality, Ref trainingClass, Belt previous, Belt current, LocalDate achievedOn,
            String registeredBy) {}

    public record Summary(long graduations, long degrees, long beltChanges) {}

    public record GraduationList(List<Row> items, int page, int size, long total, Summary summary) {}

    public record Filter(String q, List<UUID> modalityId, List<UUID> classId, List<UUID> levelId, List<UUID> unitId, String from, String to) {}

    public record ModalityOption(UUID id, String name, List<Ref> levels) {}

    public record ClassOption(UUID id, String name, UUID modalityId) {}

    public record Options(List<ModalityOption> modalities, List<ClassOption> classes) {}

    // ponytail: a janela percorre o histórico inteiro da organização a cada consulta; se pesar, gravar a anterior no registro.
    private static final String WITH = "with g as (select sg.id, sg.student_id, sg.modality_id, sg.level_id, sg.degree, sg.achieved_on, sg.origin, "
            + "sg.created_at, sg.registered_by_account_id, lag(sg.level_id) over w as prev_level, lag(sg.degree) over w as prev_degree "
            + "from student_graduation sg where sg.organization_id = :org and not sg.corrected "
            + "window w as (partition by sg.student_id, sg.modality_id order by sg.achieved_on nulls first, sg.origin desc, sg.created_at, sg.id)) ";
    private static final String FROM = " from g "
            + "join organization_modality om on om.organization_id = :org and om.modality_id = g.modality_id and om.graduation_enabled "
            + "join student s on s.id = g.student_id join modality m on m.id = g.modality_id join account a on a.id = g.registered_by_account_id "
            + "join graduation_level cl on cl.id = g.level_id left join graduation_level pl on pl.id = g.prev_level "
            + "left join lateral (select em.unit_id, em.primary_class_id from enrollment_modality em where em.organization_id = :org "
            + "and em.student_id = g.student_id and em.modality_id = g.modality_id order by (em.status = 'ACTIVE') desc, em.created_at desc, em.id desc limit 1) e on true "
            + "left join unit u on u.id = e.unit_id left join training_class c on c.id = e.primary_class_id";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Plans plans;

    public Graduations(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Plans plans) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.plans = plans;
    }

    public GraduationList list(AccountPrincipal who, Filter f, PageRequest page) {
        requireAccess(who);
        LocalDate[] period = MultiFilter.period(f.from(), f.to());
        List<UUID> modalities = MultiFilter.of("modalityId", f.modalityId());
        List<UUID> classes = MultiFilter.of("classId", f.classId());
        List<UUID> levels = MultiFilter.of("levelId", f.levelId());
        Set<UUID> reach = plans.reach(who, f.unitId());
        if (reach != null && reach.isEmpty()) return new GraduationList(List.of(), page.page(), page.size(), 0, new Summary(0, 0, 0));

        StringBuilder where = new StringBuilder(" where not g.origin");
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        if (f.q() != null && !f.q().isBlank()) {
            where.append(" and s.name_key like :q escape '\\'");
            params.put("q", "%" + Modalities.normalize(f.q()).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        }
        in(where, params, "g.modality_id", "modality", modalities);
        in(where, params, "e.primary_class_id", "class", classes);
        in(where, params, "g.level_id", "level", levels);
        in(where, params, "e.unit_id", "reach", reach);
        if (period[0] != null) {
            where.append(" and g.achieved_on >= :from");
            params.put("from", period[0]);
        }
        if (period[1] != null) {
            where.append(" and g.achieved_on <= :to");
            params.put("to", period[1]);
        }
        return transactions.execute(() -> {
            Summary summary = jdbc.sql(WITH + "select count(*), count(*) filter (where g.prev_level = g.level_id and g.degree > g.prev_degree), "
                    + "count(*) filter (where g.prev_level <> g.level_id)" + FROM + where)
                    .params(params).query((rs, n) -> new Summary(rs.getLong(1), rs.getLong(2), rs.getLong(3))).single();
            List<Row> rows = jdbc.sql(WITH + "select g.id, s.id, s.name, u.id, u.name, m.id, m.name, c.id, c.name, pl.name, pl.color, pl.secondary_color, "
                    + "g.prev_degree, cl.name, cl.color, cl.secondary_color, g.degree, g.achieved_on, a.name" + FROM + where
                    + " order by g.created_at desc, g.id desc limit :limit offset :offset")
                    .params(params).param("limit", page.size()).param("offset", page.offset()).query(Graduations::row).list();
            return new GraduationList(rows, page.page(), page.size(), summary.graduations(), summary);
        });
    }

    /** Opções dos filtros: modalidades com graduação ligada (com os níveis) e as turmas delas no alcance. */
    public Options options(AccountPrincipal who, UUID unitId) {
        requireAccess(who);
        Set<UUID> reach = plans.reach(who, unitId);
        return transactions.execute(() -> {
            Map<UUID, ModalityOption> modalities = new java.util.LinkedHashMap<>();
            jdbc.sql("select m.id, m.name, l.id, l.name from organization_modality om join modality m on m.id = om.modality_id "
                    + "left join graduation_level l on l.organization_id = om.organization_id and l.modality_id = om.modality_id "
                    + "where om.organization_id = :org and om.graduation_enabled order by m.name, l.position").param("org", who.organizationId())
                    .query(rs -> {
                        UUID id = rs.getObject(1, UUID.class);
                        var option = modalities.get(id);
                        if (option == null) modalities.put(id, option = new ModalityOption(id, rs.getString(2), new ArrayList<>()));
                        if (rs.getObject(3) != null) option.levels().add(new Ref(rs.getObject(3, UUID.class), rs.getString(4)));
                    });
            List<ClassOption> classes = List.of();
            if (reach == null || !reach.isEmpty()) {
                Map<String, Object> params = new HashMap<>();
                params.put("org", who.organizationId());
                StringBuilder where = new StringBuilder(" where c.organization_id = :org");
                in(where, params, "c.unit_id", "reach", reach);
                classes = jdbc.sql("select c.id, c.name, c.modality_id from training_class c join organization_modality om "
                        + "on om.organization_id = c.organization_id and om.modality_id = c.modality_id and om.graduation_enabled" + where
                        + " order by c.name_key, c.id").params(params)
                        .query((rs, n) -> new ClassOption(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class))).list();
            }
            return new Options(List.copyOf(modalities.values()), classes);
        });
    }

    /** RN-GRA-03: só a gestão (FULL); o Professor tem leitura em outras telas, não nesta lista. */
    private void requireAccess(AccountPrincipal who) {
        if (who.role() == null || permissions.effective(who).get(Permission.GRADUATION) != Access.FULL) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    private static void in(StringBuilder where, Map<String, Object> params, String column, String name, java.util.Collection<UUID> values) {
        if (values == null) return;
        where.append(" and ").append(column).append(" in (:").append(name).append(")");
        params.put(name, values);
    }

    private static Row row(ResultSet rs, int n) throws SQLException {
        Belt previous = rs.getString(10) == null ? null : new Belt(rs.getString(10), rs.getString(11), rs.getString(12), rs.getInt(13));
        return new Row(rs.getObject(1, UUID.class), ref(rs, 2), ref(rs, 4), ref(rs, 6), ref(rs, 8), previous,
                new Belt(rs.getString(14), rs.getString(15), rs.getString(16), rs.getInt(17)), rs.getObject(18, LocalDate.class), rs.getString(19));
    }

    private static Ref ref(ResultSet rs, int at) throws SQLException {
        UUID id = rs.getObject(at, UUID.class);
        return id == null ? null : new Ref(id, rs.getString(at + 1));
    }
}
