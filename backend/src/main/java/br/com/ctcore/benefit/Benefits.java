package br.com.ctcore.benefit;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.plan.Plans;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-BEN-01: tabela de benefícios. Permissão e alcance são os de Planos (BENEFITS tem o mesmo perfil de acesso): Coordenador em todas as
 * unidades, Administrador nas dele (alcance = unidade da matrícula). A situação "vencido" é calculada na leitura, no fuso da unidade.
 */
@Service
public class Benefits {
    public record Ref(UUID id, String name) {}

    public record Row(UUID id, Ref student, Ref unit, Ref modality, Ref plan, UUID modalityRowId, String type, long value, String reason,
            String reasonText, String grantedBy, LocalDate validUntil, String status, long monthlyValueCents, long planValueCents, String nextChargeMonth) {}

    public record Counts(long active, long closed) {}

    public record BenefitList(List<Row> items, int page, int size, long total, Counts counts) {}

    public record Filter(String q, List<String> type, List<UUID> modalityId, List<UUID> unitId, String status, String from, String to, UUID studentId) {}

    /** Situação calculada: encerrado, vencido (validade anterior a hoje no fuso da unidade) ou ativo. */
    public static final String STATUS_SQL = "case when b.status = 'ENDED' then 'ENDED' when b.valid_until is not null "
            + "and b.valid_until < (now() at time zone u.timezone)::date then 'EXPIRED' else 'ACTIVE' end";
    public static final String FROM_SQL = "benefit b join enrollment_modality em on em.id = b.enrollment_modality_id join plan p on p.id = em.plan_id "
            + "join unit u on u.id = b.unit_id";
    private static final String FULL_FROM = FROM_SQL + " join student s on s.id = b.student_id join modality m on m.id = em.modality_id "
            + "join account a on a.id = b.granted_by_account_id";
    private static final String SELECT = "select b.id, s.id, s.name, u.id, u.name, m.id, m.name, b.type, b.value, b.reason_code, b.reason, a.name, b.valid_until, "
            + STATUS_SQL + ", p.id, p.name, em.id, p.value_cents, (now() at time zone u.timezone)::date";

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Plans plans;

    public Benefits(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Plans plans) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.plans = plans;
    }

    /** RN-BEN-07: valor do plano menos o benefício, nunca negativo; bolsa de 100% dá zero. */
    public static long monthlyValueCents(String type, long value, long planCents) {
        long discount = "PERCENT".equals(type) ? (planCents * value + 50) / 100 : value;
        return Math.max(0, planCents - discount);
    }

    public BenefitList list(AccountPrincipal who, Filter f, PageRequest page) {
        plans.requireAccess(who);
        List<String> types = MultiFilter.of("type", f.type());
        if (types != null && !Set.of("PERCENT", "AMOUNT").containsAll(types)) throw new ApiValidationException("type", "valor inválido");
        String status = enumValue("status", f.status(), Set.of("ACTIVE", "EXPIRED", "ENDED", "CLOSED"));
        LocalDate[] period = MultiFilter.period(f.from(), f.to());
        List<UUID> modalities = MultiFilter.of("modalityId", f.modalityId());
        Set<UUID> reach = plans.reach(who, f.unitId());
        if (reach != null && reach.isEmpty()) return new BenefitList(List.of(), page.page(), page.size(), 0, new Counts(0, 0));

        StringBuilder where = new StringBuilder("b.organization_id = :org");
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        if (f.q() != null && !f.q().isBlank()) {
            where.append(" and s.name_key like :q escape '\\'");
            params.put("q", "%" + Modalities.normalize(f.q()).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        }
        if (f.studentId() != null) {
            where.append(" and b.student_id = :student");
            params.put("student", f.studentId());
        }
        if (types != null) {
            where.append(" and b.type in (:type)");
            params.put("type", types);
        }
        if (modalities != null) {
            where.append(" and em.modality_id in (:modality)");
            params.put("modality", modalities);
        }
        // D9: o período do benefício é o início (a concessão), no fuso da unidade.
        if (period[0] != null) {
            where.append(" and (b.created_at at time zone u.timezone)::date >= :from");
            params.put("from", period[0]);
        }
        if (period[1] != null) {
            where.append(" and (b.created_at at time zone u.timezone)::date <= :to");
            params.put("to", period[1]);
        }
        if (reach != null) {
            where.append(" and b.unit_id in (:reach)");
            params.put("reach", reach);
        }
        String base = where.toString();
        if ("CLOSED".equals(status)) {
            where.append(" and ").append(STATUS_SQL).append(" <> 'ACTIVE'");
        } else if (status != null) {
            where.append(" and ").append(STATUS_SQL).append(" = :status");
            params.put("status", status);
        }
        return transactions.execute(() -> {
            // RF-BEN-01: contagem das abas com busca, tipo, modalidade e unidade, sem a situação.
            Counts counts = jdbc.sql("select count(*) filter (where " + STATUS_SQL + " = 'ACTIVE'), count(*) filter (where " + STATUS_SQL
                    + " <> 'ACTIVE') from " + FULL_FROM + " where " + base)
                    .params(params).query((rs, n) -> new Counts(rs.getLong(1), rs.getLong(2))).single();
            long total = jdbc.sql("select count(*) from " + FULL_FROM + " where " + where).params(params).query(Long.class).single();
            List<Row> rows = jdbc.sql(SELECT + " from " + FULL_FROM + " where " + where + " order by b.created_at desc, b.id desc limit :limit offset :offset")
                    .params(params).param("limit", page.size()).param("offset", page.offset()).query(Benefits::mapRow).list();
            return new BenefitList(rows, page.page(), page.size(), total, counts);
        });
    }

    /** Uma linha pelo id (dentro de uma transação da organização); vazio se não existe nela. */
    Optional<Row> find(UUID organizationId, UUID id) {
        return jdbc.sql(SELECT + " from " + FULL_FROM + " where b.organization_id = :org and b.id = :id").param("org", organizationId).param("id", id)
                .query(Benefits::mapRow).optional();
    }

    /** O benefício com status ACTIVE da modalidade da matrícula (o vencido não encerrado também ocupa o lugar). */
    Optional<Row> findActive(UUID organizationId, UUID modalityRowId) {
        return jdbc.sql(SELECT + " from " + FULL_FROM + " where b.organization_id = :org and b.enrollment_modality_id = :row and b.status = 'ACTIVE'")
                .param("org", organizationId).param("row", modalityRowId).query(Benefits::mapRow).optional();
    }

    private static Row mapRow(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Row(rs.getObject(1, UUID.class), new Ref(rs.getObject(2, UUID.class), rs.getString(3)),
                new Ref(rs.getObject(4, UUID.class), rs.getString(5)), new Ref(rs.getObject(6, UUID.class), rs.getString(7)),
                new Ref(rs.getObject(15, UUID.class), rs.getString(16)), rs.getObject(17, UUID.class),
                rs.getString(8), rs.getLong(9), rs.getString(10), rs.getString(11), rs.getString(12), rs.getObject(13, LocalDate.class),
                rs.getString(14), monthlyValueCents(rs.getString(8), rs.getLong(9), rs.getLong(18)), rs.getLong(18),
                BenefitWrite.effectiveFrom(rs.getObject(19, LocalDate.class)).toString());
    }

    private static String enumValue(String field, String raw, Set<String> allowed) {
        if (raw == null || raw.isBlank()) return null;
        String v = raw.strip().toUpperCase(Locale.ROOT);
        if (!allowed.contains(v)) throw new ApiValidationException(field, "valor inválido");
        return v;
    }
}
