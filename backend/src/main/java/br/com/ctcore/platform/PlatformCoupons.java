package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RF-PNL-12: os cupons do cadastro, escritos só pelo Dono. A auditoria não tem organização. */
@Service
public class PlatformCoupons {
    public record Organization(UUID id, String name) {}

    public record Coupon(UUID id, String code, String kind, long value, Integer cyclesTotal, LocalDate validUntil, Integer maxUses, String status, boolean locked,
            List<Organization> organizations) {}

    public record Input(String code, String kind, Long value, Integer cyclesTotal, LocalDate validUntil, Integer maxUses) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final AuditService audit;
    private final Clock clock;
    private final ObjectMapper json;

    public PlatformCoupons(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, AuditService audit, Clock clock, ObjectMapper json) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.audit = audit;
        this.clock = clock;
        this.json = json;
    }

    private static final String SELECT = "select id, code, kind, value, cycles_total, valid_until, max_uses, active, locked, organizations::text from platform_coupons() ";

    private Coupon map(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        List<Organization> organizations;
        try {
            organizations = json.readValue(rs.getString(10), new TypeReference<List<Organization>>() {});
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        LocalDate validUntil = rs.getObject(6, LocalDate.class);
        Integer maxUses = (Integer) rs.getObject(7);
        // Mesma ordem de coupon_check (RN-CAD-08).
        String status = !rs.getBoolean(8) ? "INACTIVE" : validUntil != null && validUntil.isBefore(PlatformNotices.today(clock)) ? "EXPIRED"
                : maxUses != null && maxUses <= organizations.size() ? "EXHAUSTED" : "ACTIVE";
        return new Coupon(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getLong(4), (Integer) rs.getObject(5), validUntil, maxUses, status, rs.getBoolean(9),
                organizations);
    }

    public List<Coupon> list(AccountPrincipal who) {
        staff.requireOwner(who);
        return jdbc.sql(SELECT + "order by created_at desc, id").query(this::map).list();
    }

    /** {@code was} null na criação: a validade vencida só passa quando já era a do cupom. */
    private Input clean(Input in, Coupon was) {
        if (in.code() == null || !in.code().matches("[A-Za-z0-9]{3,30}")) throw new ApiValidationException("code", "de 3 a 30 letras e números");
        if (!"PERCENT".equals(in.kind()) && !"FIXED".equals(in.kind())) throw new ApiValidationException("kind", "valor inválido");
        if (in.value() == null || in.value() < 1) throw new ApiValidationException("value", "deve ser maior que zero");
        if ("PERCENT".equals(in.kind()) && in.value() > 100) throw new ApiValidationException("value", "de 1 a 100");
        if (in.cyclesTotal() != null && (in.cyclesTotal() < 1 || in.cyclesTotal() > 120)) throw new ApiValidationException("cyclesTotal", "de 1 a 120");
        if (in.maxUses() != null && in.maxUses() < 1) throw new ApiValidationException("maxUses", "no mínimo 1");
        if (in.validUntil() != null && in.validUntil().isBefore(PlatformNotices.today(clock)) && (was == null || !in.validUntil().equals(was.validUntil()))) {
            throw new ApiValidationException("validUntil", "não pode ser anterior a hoje");
        }
        return new Input(in.code().toUpperCase(Locale.ROOT), in.kind(), in.value(), in.cyclesTotal(), in.validUntil(), in.maxUses());
    }

    private static Map<String, Object> facts(Input c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", c.code());
        m.put("kind", c.kind());
        m.put("value", c.value());
        m.put("cyclesTotal", c.cyclesTotal());
        m.put("validUntil", c.validUntil() == null ? null : c.validUntil().toString());
        m.put("maxUses", c.maxUses());
        return m;
    }

    private static Input input(Coupon c) {
        return new Input(c.code(), c.kind(), c.value(), c.cyclesTotal(), c.validUntil(), c.maxUses());
    }

    /** A linha travada até o fim: um cadastro novo com o cupom (chave estrangeira) espera, e a leitura seguinte já vê os que entraram antes. */
    private Coupon locked(UUID id) {
        jdbc.sql("select id from coupon where id = :id for update").param("id", id).query(UUID.class).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        return jdbc.sql(SELECT + "where id = :id").param("id", id).query(this::map).single();
    }

    /** O índice único (sem diferença de caixa) decide o código repetido, também entre duas gravações ao mesmo tempo. */
    private <T> T write(Supplier<T> work) {
        try {
            return transactions.provision(null, work);
        } catch (DuplicateKeyException e) {
            throw new ApiValidationException("code", "já existe um cupom com este código");
        }
    }

    public UUID create(AccountPrincipal who, Input input) {
        staff.requireOwner(who);
        Input c = clean(input, null);
        return write(() -> {
            UUID id = jdbc.sql("insert into coupon (code, kind, value, cycles_total, valid_until, max_uses) values (:c, :k, :v, :n, :u, :m) returning id").param("c", c.code())
                    .param("k", c.kind()).param("v", c.value()).param("n", c.cyclesTotal()).param("u", c.validUntil()).param("m", c.maxUses()).query(UUID.class).single();
            audit.record(new AuditEntry(staff.actor(who), "coupon.created", "coupon", id.toString(), null, null, facts(c), null, null));
            return id;
        });
    }

    public void update(AccountPrincipal who, UUID id, Input input) {
        staff.requireOwner(who);
        write(() -> {
            Coupon was = locked(id);
            Input c = clean(input, was);
            if (was.locked()) {
                frozen("code", was.code(), c.code());
                frozen("kind", was.kind(), c.kind());
                frozen("value", was.value(), c.value());
                frozen("cyclesTotal", was.cyclesTotal(), c.cyclesTotal());
            }
            jdbc.sql("update coupon set code = :c, kind = :k, value = :v, cycles_total = :n, valid_until = :u, max_uses = :m where id = :id").param("c", c.code())
                    .param("k", c.kind()).param("v", c.value()).param("n", c.cyclesTotal()).param("u", c.validUntil()).param("m", c.maxUses()).param("id", id).update();
            audit.record(new AuditEntry(staff.actor(who), "coupon.updated", "coupon", id.toString(), null, facts(input(was)), facts(c), null, null));
            return null;
        });
    }

    private static void frozen(String field, Object was, Object now) {
        if (!Objects.equals(was, now)) throw new ApiValidationException(field, "não muda depois que um cadastro usou o cupom");
    }

    /** Sem reativação (D3); desativar de novo não grava nada. */
    public void deactivate(AccountPrincipal who, UUID id) {
        staff.requireOwner(who);
        transactions.provision(null, () -> {
            Coupon was = locked(id);
            if (jdbc.sql("update coupon set active = false where id = :id and active").param("id", id).update() == 1) {
                audit.record(new AuditEntry(staff.actor(who), "coupon.deactivated", "coupon", id.toString(), null, null, facts(input(was)), null, null));
            }
            return null;
        });
    }
}
