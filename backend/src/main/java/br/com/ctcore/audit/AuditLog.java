package br.com.ctcore.audit;

import br.com.ctcore.api.error.ApiError;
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
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-AUD-01 (issue 114): leitura de {@code audit_log}. O Coordenador vê a organização; o Administrador, só registros das unidades dele
 * (RN-AUD-05; registro sem unidade fica de fora). A lista não leva antes/depois, IP nem motivo;
 * o painel (RF-AUD-02) leva antes/depois e motivo, nunca o IP. Os dias do período usam o fuso de São Paulo.
 * A exportação (RF-AUD-03) devolve o filtro inteiro e é a única que grava: o próprio registro {@code audit.exported}.
 */
@Service
public class AuditLog {
    /** D5: acima disso a exportação é recusada, em vez de cortar o arquivo. */
    static final int MAX_EXPORT = 50_000;
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    /** Só estes atores têm pessoa: de Sistema, Site e plataforma não sai nome. */
    private static final String PEOPLE = "a.actor_type in ('ACCOUNT', 'PORTAL')";

    public record Ref(UUID id, String name) {}

    public record Item(UUID id, OffsetDateTime at, String actorType, String actorName, String actorProfile, String action, String subject, Ref unit,
            String area) {}

    public record Export(List<Item> items) {}

    public record Options(List<Ref> people, List<Ref> units) {}

    public record Change(String field, JsonNode before, JsonNode after) {}

    public record Target(String type, String id) {}

    public record Detail(@JsonUnwrapped Item item, List<Change> changes, String reasonCode, String reason, boolean anonymized, Target target) {}

    private record Stored(String entityType, String entityId, String before, String after, String reason, String reasonCode) {}

    public record Filter(String from, String to, UUID actorId, UUID unitId, String area, Integer page, Integer size) {}

    private record Query(PageRequest page, LocalDate from, LocalDate to, UUID actor, UUID unit, AuditArea area) {}

    private static final Pattern SHAPE = Pattern.compile("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    private static final Pattern UUIDS = Pattern.compile(SHAPE.pattern(), Pattern.CASE_INSENSITIVE);
    /** Tabelas da organização, com coluna `name`, onde um identificador ganha nome (D3). */
    private static final List<String> NAMED = List.of("student", "teacher", "training_class", "plan", "age_range", "graduation_level", "guardian");
    /** Tipos com tela ou aba própria no atalho (D5); o nome é o da tabela. */
    private static final Set<String> LINKABLE = Set.of("student", "charge", "teacher", "training_class", "lesson", "agenda_event", "unit", "no_class_day",
            "modality", "age_range", "plan", "benefit", "payable");

    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;

    public AuditLog(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit,
            ObjectMapper json) {
        this.json = json;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
    }

    public PageResponse<Item> list(AccountPrincipal who, Filter filter) {
        require(who);
        Query query = parse(filter);
        Map<String, Object> params = new HashMap<>();
        String where = where(who, query, params);
        return transactions.execute(() -> {
            long total = count(where, params);
            params.put("limit", query.page().size());
            params.put("offset", query.page().offset());
            return PageResponse.of(items(where, " limit :limit offset :offset", params), query.page(), total);
        });
    }

    /** RF-AUD-03: todos os registros do filtro, sem página. O registro da exportação é gravado depois da consulta e não entra no arquivo. */
    public Export export(AccountPrincipal who, Filter filter, String ip) {
        require(who);
        if (permissions.effective(who).get(Permission.EXPORT_LISTS) == Access.NONE) throw new AccessDeniedException("Permission denied");
        Query query = parse(filter);
        Map<String, Object> params = new HashMap<>();
        String where = where(who, query, params);
        return transactions.execute(() -> {
            if (count(where, params) > MAX_EXPORT) {
                throw new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field("from", "período grande demais")));
            }
            List<Item> items = items(where, "", params);
            Map<String, Object> used = new HashMap<>();
            if (query.from() != null) used.put("from", query.from().toString());
            if (query.to() != null) used.put("to", query.to().toString());
            if (query.actor() != null) used.put("actorId", query.actor().toString());
            if (query.unit() != null) used.put("unitId", query.unit().toString());
            if (query.area() != null) used.put("area", query.area().name());
            used.put("rows", items.size());
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "audit.exported", "audit",
                    who.organizationId().toString(), exportUnit(who, query.unit()), null, used, null, ip));
            return new Export(items);
        });
    }

    /** D6: a unidade filtrada, se estiver no alcance; senão, a única do Administrador; senão, nenhuma. */
    private UUID exportUnit(AccountPrincipal who, UUID filtered) {
        if (who.role() == Role.COORDINATOR) {
            if (filtered == null) return null;
            return jdbc.sql("select id from unit where id = :unit and organization_id = :org").param("unit", filtered)
                    .param("org", who.organizationId()).query(UUID.class).optional().orElse(null);
        }
        Set<UUID> units = who.units() == null ? Set.of() : who.units();
        if (filtered != null && units.contains(filtered)) return filtered;
        return units.size() == 1 ? units.iterator().next() : null;
    }

    private String where(AccountPrincipal who, Query query, Map<String, Object> params) {
        StringBuilder where = new StringBuilder(scope(who, params));
        if (query.from() != null) {
            where.append(" and a.occurred_at >= :from");
            params.put("from", query.from().atStartOfDay(ZONE).toOffsetDateTime());
        }
        if (query.to() != null) {
            where.append(" and a.occurred_at < :to");
            params.put("to", query.to().plusDays(1).atStartOfDay(ZONE).toOffsetDateTime());
        }
        if (query.actor() != null) {
            where.append(" and a.actor_id = :actor and ").append(PEOPLE);
            params.put("actor", query.actor());
        }
        if (query.unit() != null) {
            where.append(" and a.unit_id = :unit");
            params.put("unit", query.unit());
        }
        if (query.area() != null) where.append(area(query.area(), params));
        return where.toString();
    }

    private long count(String where, Map<String, Object> params) {
        return jdbc.sql("select count(*) from audit_log a where " + where).params(params).query(Long.class).single();
    }

    private List<Item> items(String where, String limit, Map<String, Object> params) {
        // entity_id é texto livre: a conversão para uuid fica dentro do case, só quando tem a forma.
        String id = "(case when p.entity_id ~ '^[0-9a-f-]{36}$' then p.entity_id::uuid end)";
        return jdbc.sql("with p as (select a.id, a.organization_id, a.occurred_at, a.actor_type, a.actor_id, a.actor_profile, a.action, "
                + "a.entity_type, a.entity_id, a.unit_id from audit_log a where " + where
                + " order by a.occurred_at desc, a.id desc" + limit + ") "
                + "select p.id, p.occurred_at, p.actor_type, "
                + "case when p.actor_type in ('ACCOUNT', 'PORTAL') then (select coalesce(nullif(btrim(c.name), ''), c.email) from account c where c.id = p.actor_id) end, "
                + "p.actor_profile, p.action, case p.entity_type "
                + "when 'student' then (select s.name from student s where s.organization_id = p.organization_id and s.id = " + id + ") "
                + "when 'charge' then (select s.name from charge c join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                + "where c.organization_id = p.organization_id and c.id = " + id + ") "
                + "when 'teacher' then (select t.name from teacher t where t.organization_id = p.organization_id and t.id = " + id + ") "
                + "when 'training_class' then (select t.name from training_class t where t.organization_id = p.organization_id and t.id = " + id + ") "
                + "when 'plan' then (select l.name from plan l where l.organization_id = p.organization_id and l.id = " + id + ") "
                + "when 'account' then (select coalesce(nullif(btrim(c.name), ''), c.email) from account c where c.id = " + id + ") end, "
                + "u.id, u.name from p left join unit u on u.organization_id = p.organization_id and u.id = p.unit_id "
                + "order by p.occurred_at desc, p.id desc")
                .params(params)
                .query((rs, n) -> {
                    UUID unit = rs.getObject(8, UUID.class);
                    String action = rs.getString(6);
                    return new Item(rs.getObject(1, UUID.class), rs.getObject(2, OffsetDateTime.class), rs.getString(3), rs.getString(4),
                            rs.getString(5), action, rs.getString(7), unit == null ? null : new Ref(unit, rs.getString(9)),
                            AuditArea.of(action).name());
                }).list();
    }

    /** RF-AUD-02: um registro do alcance, campo a campo. Fora dele ou de outra organização é como se não existisse (RN-AUD-05). */
    public Detail detail(AccountPrincipal who, UUID id) {
        require(who);
        Map<String, Object> params = new HashMap<>();
        String where = scope(who, params) + " and a.id = :id";
        params.put("id", id);
        return transactions.execute(() -> {
            Item item = items(where, "", params).stream().findFirst().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            Stored row = jdbc.sql("select a.entity_type, a.entity_id, a.before_data::text, a.after_data::text, a.reason, a.reason_code from audit_log a where " + where)
                    .params(params)
                    .query((rs, n) -> new Stored(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6)))
                    .single();
            UUID entity = SHAPE.matcher(row.entityId()).matches() ? UUID.fromString(row.entityId()) : null;
            Target target = exists(who.organizationId(), row.entityType(), entity) ? new Target(row.entityType(), row.entityId()) : null;
            // D4 (RN-LGP-06): a auditoria não é apagada (RN-AUD-01) e guardaria o nome antigo do aluno anonimizado.
            if (entity != null && anonymized(who.organizationId(), row.entityType(), entity)) {
                return new Detail(item, List.of(), null, null, true, target);
            }
            return new Detail(item, changes(who, row, entity), row.reasonCode(), row.reason(), false, target);
        });
    }

    private boolean anonymized(UUID org, String type, UUID id) {
        String sql = switch (type) {
            case "student" -> "select count(*) from student s where s.organization_id = :org and s.id = :id and s.anonymized_at is not null";
            case "charge" -> "select count(*) from charge c join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                    + "where c.organization_id = :org and c.id = :id and s.anonymized_at is not null";
            default -> null;
        };
        return sql != null && jdbc.sql(sql).param("org", org).param("id", id).query(Long.class).single() > 0;
    }

    /** Se o item alterado ainda existe, para o atalho; tipos sem tela ficam sem atalho. */
    private boolean exists(UUID org, String type, UUID id) {
        if ("organization".equals(type) || "terms_version".equals(type)) return true;
        if (id == null || !LINKABLE.contains(type)) return false;
        // modality é o catálogo da plataforma, sem organização. O nome da tabela sai da lista fixa acima.
        String own = "modality".equals(type) ? "" : " and organization_id = :org";
        return jdbc.sql("select count(*) from " + type + " where id = :id" + own).param("id", id).param("org", org).query(Long.class).single() > 0;
    }

    private List<Change> changes(AccountPrincipal who, Stored row, UUID entity) {
        ObjectNode before = object(row.before()), after = object(row.after());
        Set<String> fields = new LinkedHashSet<>();
        before.fieldNames().forEachRemaining(fields::add);
        after.fieldNames().forEachRemaining(fields::add);
        // O valor do benefício é percentual ou centavos: sem o tipo, não dá para escrever.
        if (entity != null && "benefit".equals(row.entityType()) && fields.contains("value") && !fields.contains("type")) {
            jdbc.sql("select type from benefit where organization_id = :org and id = :id").param("org", who.organizationId()).param("id", entity)
                    .query(String.class).optional().ifPresent(type -> {
                        fields.add("type");
                        before.put("type", type);
                        after.put("type", type);
                    });
        }
        Map<String, String> names = names(who, before + " " + after);
        return fields.stream().map(f -> new Change(f, named(before.get(f), names), named(after.get(f), names))).toList();
    }

    private ObjectNode object(String text) {
        try {
            return text == null ? json.createObjectNode() : (ObjectNode) json.readTree(text);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Invalid audit data", e);
        }
    }

    /** D3: nomes, na organização, dos identificadores que aparecem nos valores. */
    private Map<String, String> names(AccountPrincipal who, String values) {
        Set<UUID> ids = UUIDS.matcher(values).results().map(m -> UUID.fromString(m.group())).collect(Collectors.toSet());
        Map<String, String> names = new HashMap<>();
        if (ids.isEmpty()) return names;
        Map<String, Object> params = new HashMap<>();
        params.put("ids", ids);
        params.put("org", who.organizationId());
        StringBuilder sql = new StringBuilder("select id, name from unit where organization_id = :org and id in (:ids)");
        // O Administrador não recebe nome de unidade fora do alcance dele.
        if (who.role() != Role.COORDINATOR) {
            sql.append(" and id in (:reach)");
            scope(who, params);
        }
        for (String table : NAMED) sql.append(" union all select id, name from " + table + " where organization_id = :org and id in (:ids)");
        sql.append(" union all select id, name from modality where id in (:ids)");
        sql.append(" union all select c.id, coalesce(nullif(btrim(c.name), ''), c.email) from account c where c.id in (:ids) "
                + "and exists (select 1 from account_link l where l.account_id = c.id and l.organization_id = :org)");
        jdbc.sql(sql.toString()).params(params).query(rs -> {
            names.put(rs.getString(1), rs.getString(2));
        });
        return names;
    }

    /** Troca cada identificador pelo nome, em qualquer profundidade; o que não for achado vira nulo (nunca sai identificador). */
    private JsonNode named(JsonNode value, Map<String, String> names) {
        if (value == null || value.isNull()) return json.nullNode();
        if (value.isArray()) {
            ArrayNode out = json.createArrayNode();
            value.forEach(v -> out.add(named(v, names)));
            return out;
        }
        if (value.isObject()) {
            ObjectNode out = json.createObjectNode();
            value.fields().forEachRemaining(e -> out.set(e.getKey(), named(e.getValue(), names)));
            return out;
        }
        if (!value.isTextual() || !UUIDS.matcher(value.asText()).find()) return value;
        // Texto composto ("modalidade:nível:grau"): cada parte vira o nome e as não achadas saem.
        String[] parts = value.asText().split(":");
        // "CLASS:<id>" (destino do comunicado): o código continua antes dos dois-pontos, para o front traduzir.
        String code = parts[0].matches("[A-Z_]+") ? parts[0] : "";
        String found = Stream.of(parts).skip(code.isEmpty() ? 0 : 1)
                .map(part -> UUIDS.matcher(part).replaceAll(m -> Matcher.quoteReplacement(names.getOrDefault(m.group(), ""))).trim())
                .filter(part -> !part.isEmpty())
                .collect(Collectors.joining(" · "));
        String text = code.isEmpty() || found.isEmpty() ? code + found : code + ":" + found;
        return text.isEmpty() ? json.nullNode() : json.getNodeFactory().textNode(text);
    }

    /** Opções dos filtros Pessoa e Unidade, só com o que está no alcance. */
    public Options filters(AccountPrincipal who) {
        require(who);
        Map<String, Object> params = new HashMap<>();
        String where = scope(who, params);
        String units = who.role() == Role.COORDINATOR ? "" : " and u.id in (:reach)";
        return transactions.execute(() -> new Options(
                refs("select c.id, coalesce(nullif(btrim(c.name), ''), c.email) as label from account c where c.id in (select a.actor_id from audit_log a where "
                        + where + " and " + PEOPLE + ") order by lower(coalesce(nullif(btrim(c.name), ''), c.email)), c.id", params),
                refs("select u.id, u.name from unit u where u.organization_id = :org" + units + " order by lower(u.name), u.id", params)));
    }

    private List<Ref> refs(String sql, Map<String, Object> params) {
        return jdbc.sql(sql).params(params).query((rs, n) -> new Ref(rs.getObject(1, UUID.class), rs.getString(2))).list();
    }

    private void require(AccountPrincipal who) {
        if (who == null || (who.role() != Role.COORDINATOR && who.role() != Role.ADMINISTRATOR)
                || permissions.effective(who).get(Permission.AUDIT) == Access.NONE) {
            throw new AccessDeniedException("Permission denied");
        }
    }

    private static String scope(AccountPrincipal who, Map<String, Object> params) {
        params.put("org", who.organizationId());
        if (who.role() == Role.COORDINATOR) return "a.organization_id = :org";
        Set<UUID> reach = who.units() == null || who.units().isEmpty() ? Set.of(new UUID(0, 0)) : who.units();
        params.put("reach", reach);
        return "a.organization_id = :org and a.unit_id in (:reach)";
    }

    /** Espelha {@link AuditArea#of}: Configurações é o que sobra. */
    private static String area(AuditArea area, Map<String, Object> params) {
        String prefix = "split_part(a.action, '.', 1)";
        params.put("exceptions", AuditArea.ACCESS_EXCEPTIONS);
        if (area == AuditArea.SETTINGS) {
            List<String> others = new ArrayList<>();
            Stream.of(AuditArea.values()).filter(a -> a != AuditArea.SETTINGS).forEach(a -> others.addAll(a.prefixes()));
            params.put("prefixes", others);
            return " and a.action not in (:exceptions) and " + prefix + " not in (:prefixes)";
        }
        params.put("prefixes", area.prefixes());
        String own = prefix + " in (:prefixes) and a.action not in (:exceptions)";
        return area == AuditArea.ACCESS ? " and (" + own + " or a.action in (:exceptions))" : " and " + own;
    }

    /** CA4: filtro ou página inválidos são 422 com o campo. */
    private static Query parse(Filter f) {
        try {
            AuditArea area = null;
            if (f.area() != null) {
                area = Stream.of(AuditArea.values()).filter(a -> a.name().equals(f.area())).findFirst()
                        .orElseThrow(() -> new ApiValidationException("area", "inválido"));
            }
            LocalDate from = MultiFilter.date("from", f.from()), to = MultiFilter.date("to", f.to());
            if (from != null && to != null && from.isAfter(to)) throw new ApiValidationException("to", "antes de from");
            return new Query(PageRequest.of(f.page(), f.size(), null, Set.of()), from, to, f.actorId(), f.unitId(), area);
        } catch (ApiValidationException e) {
            throw new ApiStatusException(ErrorCode.UNPROCESSABLE, e.fields);
        }
    }
}
