package br.com.ctcore.benefit;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.plan.Plans;
import br.com.ctcore.reason.Reasons;
import br.com.ctcore.reason.Reasons.Clean;
import br.com.ctcore.reason.Reasons.Context;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-BEN-02 e RF-BEN-03: conceder, editar e encerrar benefício de uma modalidade da matrícula, e o resumo prévio. Organização, perfil e
 * alcance vêm da sessão; o lançador é a conta da sessão. A modalidade fica travada durante a concessão e, havendo benefício nela, a
 * concessão é recusada (RN-BEN-01: edita-se o atual). Vale a partir da próxima cobrança gerada.
 */
@Service
public class BenefitWrite {
    static final long MAX_AMOUNT = 99_999_999L;

    /** Os campos antigos de substituição e de professor, se vierem de cliente antigo, são ignorados (D11). */
    public record Input(UUID studentId, UUID modalityRowId, String type, BigDecimal value, String reason, String reasonText, LocalDate validUntil) {}

    /** RN-BEN-03: o que a edição muda; aluno e modalidade não mudam. */
    public record UpdateInput(String type, BigDecimal value, LocalDate validUntil, String reason, String reasonText) {}

    public record EndInput(String reason, String reasonText) {}

    public record PreviewInput(UUID studentId, UUID modalityRowId, String type, BigDecimal value) {}

    public record PlanRef(UUID id, String name, long valueCents) {}

    public record Preview(PlanRef plan, Benefits.Row current, long newMonthlyValueCents, String effectiveFrom) {}

    private record Target(UUID unitId, UUID planId, String planName, long planCents, ZoneId zone) {}

    private record Current(UUID unitId, String status, String type, long value, LocalDate validUntil, String reasonCode, long planCents, ZoneId zone) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Plans plans;
    private final Benefits benefits;
    private final AuditService audit;
    private final Clock clock;

    public BenefitWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Plans plans, Benefits benefits, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.plans = plans;
        this.benefits = benefits;
        this.audit = audit;
        this.clock = clock;
    }

    /** RN-BEN-04 (#651 D8): a próxima mensalidade a nascer é a do mês seguinte (a do mês corrente nasceu no dia 1º, RN-COB-02). */
    static YearMonth effectiveFrom(LocalDate today) {
        return YearMonth.from(today).plusMonths(1);
    }

    public static String type(String raw) {
        String t = raw == null ? "" : raw.strip().toUpperCase(java.util.Locale.ROOT);
        if (!t.equals("PERCENT") && !t.equals("AMOUNT")) throw new ApiValidationException("type", "PERCENT ou AMOUNT");
        return t;
    }

    public static long value(String type, BigDecimal raw) {
        long max = type.equals("PERCENT") ? 100 : MAX_AMOUNT;
        String message = type.equals("PERCENT") ? "inteiro de 1 a 100" : "inteiro de 1 a 99999999 centavos";
        if (raw == null) throw new ApiValidationException("value", "obrigatório");
        if (raw.stripTrailingZeros().scale() > 0 || raw.compareTo(BigDecimal.ONE) < 0 || raw.compareTo(BigDecimal.valueOf(max)) > 0) {
            throw new ApiValidationException("value", message);
        }
        return raw.longValueExact();
    }

    /** Issue 647: desconto em reais nunca passa do valor do plano (o valor do plano é o desconto integral). */
    public static void withinPlan(String type, long value, long planCents) {
        if (type.equals("AMOUNT") && value > planCents) throw new ApiValidationException("value", "até o valor do plano");
    }

    static String text(String field, String raw, int min, int max) {
        String t = raw == null ? "" : raw.strip();
        if (t.length() < min || t.length() > max) throw new ApiValidationException(field, "de " + min + " a " + max + " caracteres");
        return t;
    }

    private static ApiStatusException missing() {
        return new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private static void requireReach(AccountPrincipal who, UUID unit) {
        if (who.role() == Role.ADMINISTRATOR && (who.units() == null || !who.units().contains(unit))) throw new AccessDeniedException("Unit out of reach");
    }

    /** Modalidade ativa do aluno informado, na organização; alcance do Administrador (403 fora). */
    private Target target(AccountPrincipal who, UUID studentId, UUID rowId, boolean lock) {
        if (studentId == null) throw new ApiValidationException("studentId", "obrigatório");
        if (rowId == null) throw new ApiValidationException("modalityRowId", "obrigatório");
        Target t = jdbc.sql("select em.unit_id, p.id, p.name, p.value_cents, u.timezone from enrollment_modality em "
                + "join plan p on p.organization_id = em.organization_id and p.id = em.plan_id join unit u on u.organization_id = em.organization_id and u.id = em.unit_id "
                + "where em.organization_id = :org and em.id = :row and em.student_id = :student and em.status = 'ACTIVE'" + (lock ? " for update of em" : ""))
                .param("org", who.organizationId()).param("row", rowId).param("student", studentId)
                .query((rs, n) -> new Target(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getLong(4),
                        ZoneId.of(rs.getString(5))))
                .optional().orElseThrow(BenefitWrite::missing);
        requireReach(who, t.unitId());
        return t;
    }

    private LocalDate today(ZoneId zone) {
        return LocalDate.ofInstant(clock.instant(), zone);
    }

    private void requireFromToday(LocalDate validUntil, ZoneId zone) {
        if (validUntil != null && validUntil.isBefore(today(zone))) throw new ApiValidationException("validUntil", "de hoje em diante");
    }

    /** RF-BEN-02: o que a janela mostra antes de confirmar. Não grava nem audita. */
    public Preview preview(AccountPrincipal who, PreviewInput in) {
        plans.requireAccess(who);
        if (in == null) throw new ApiValidationException("type", "obrigatório");
        String type = type(in.type());
        long value = value(type, in.value());
        return transactions.execute(() -> {
            Target t = target(who, in.studentId(), in.modalityRowId(), false);
            withinPlan(type, value, t.planCents());
            var current = benefits.findActive(who.organizationId(), in.modalityRowId());
            return new Preview(new PlanRef(t.planId(), t.planName(), t.planCents()), current.orElse(null),
                    Benefits.monthlyValueCents(type, value, t.planCents()), effectiveFrom(today(t.zone())).toString());
        });
    }

    /** RF-BEN-02: concede; havendo benefício não encerrado na modalidade (vencido também), 409 e nada muda (RN-BEN-01). */
    public Benefits.Row grant(AccountPrincipal who, Input in, String ip) {
        plans.requireAccess(who);
        if (in == null) throw new ApiValidationException("type", "obrigatório");
        String type = type(in.type());
        long value = value(type, in.value());
        Clean why = Reasons.validate(Context.GRANT_BENEFIT, in.reason(), in.reasonText());
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Target t = target(who, in.studentId(), in.modalityRowId(), true);
            withinPlan(type, value, t.planCents());
            requireFromToday(in.validUntil(), t.zone());
            if (benefits.findActive(org, in.modalityRowId()).isPresent()) throw new ApiStatusException(ErrorCode.CONFLICT);
            UUID id = UUID.randomUUID();
            jdbc.sql("insert into benefit (id, organization_id, enrollment_modality_id, student_id, unit_id, type, value, reason, "
                    + "granted_by_account_id, valid_until, status, reason_code) values (:id, :org, :row, :student, :unit, :type, :value, :reason, :granted, :until, 'ACTIVE', :code)")
                    .param("id", id).param("org", org).param("row", in.modalityRowId()).param("student", in.studentId()).param("unit", t.unitId())
                    .param("type", type).param("value", value).param("reason", why.text()).param("code", why.code()).param("granted", who.accountId())
                    .param("until", in.validUntil()).update();
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("studentId", in.studentId().toString());
            after.put("modalityRowId", in.modalityRowId().toString());
            after.put("type", type);
            after.put("value", value);
            after.put("validUntil", in.validUntil() == null ? null : in.validUntil().toString());
            after.put("reasonCode", why.code());
            audit.record(AuditEntry.coded(actor(who), "benefit.granted", "benefit", id.toString(), t.unitId(), null, after, why, ip));
            return benefits.find(org, id).orElseThrow();
        });
    }

    /** RF-BEN-03 (RN-BEN-03): edita tipo, valor, validade e motivo de um benefício não encerrado; vale a partir da próxima cobrança gerada. */
    public Benefits.Row update(AccountPrincipal who, UUID id, UpdateInput in, String ip) {
        plans.requireAccess(who);
        if (in == null) throw new ApiValidationException("type", "obrigatório");
        String type = type(in.type());
        long value = value(type, in.value());
        Clean why = Reasons.validate(Context.GRANT_BENEFIT, in.reason(), in.reasonText());
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            Current c = jdbc.sql("select b.unit_id, b.status, b.type, b.value, b.valid_until, b.reason_code, p.value_cents, u.timezone from benefit b "
                    + "join enrollment_modality em on em.id = b.enrollment_modality_id join plan p on p.id = em.plan_id join unit u on u.id = b.unit_id "
                    + "where b.organization_id = :org and b.id = :id for update of b")
                    .param("org", org).param("id", id)
                    .query((rs, n) -> new Current(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getLong(4), rs.getObject(5, LocalDate.class),
                            rs.getString(6), rs.getLong(7), ZoneId.of(rs.getString(8))))
                    .optional().orElseThrow(BenefitWrite::missing);
            requireReach(who, c.unitId());
            if (!"ACTIVE".equals(c.status())) throw new ApiStatusException(ErrorCode.CONFLICT);
            withinPlan(type, value, c.planCents());
            requireFromToday(in.validUntil(), c.zone());
            jdbc.sql("update benefit set type = :type, value = :value, valid_until = :until, reason = :reason, reason_code = :code "
                    + "where organization_id = :org and id = :id")
                    .param("type", type).param("value", value).param("until", in.validUntil()).param("reason", why.text()).param("code", why.code())
                    .param("org", org).param("id", id).update();
            audit.record(AuditEntry.coded(actor(who), "benefit.updated", "benefit", id.toString(), c.unitId(),
                    snapshot(c.type(), c.value(), c.validUntil(), c.reasonCode()), snapshot(type, value, in.validUntil(), why.code()), why, ip));
            return benefits.find(org, id).orElseThrow();
        });
    }

    private static Map<String, Object> snapshot(String type, long value, LocalDate validUntil, String reasonCode) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        m.put("value", value);
        m.put("validUntil", validUntil == null ? null : validUntil.toString());
        m.put("reasonCode", reasonCode);
        return m;
    }

    /** RF-BEN-03: encerra o benefício (vencido também); vale a partir da próxima cobrança gerada (Sprint 08). */
    public Benefits.Row end(AccountPrincipal who, UUID id, EndInput in, String ip) {
        plans.requireAccess(who);
        Clean why = Reasons.validate(Context.END_BENEFIT, in == null ? null : in.reason(), in == null ? null : in.reasonText());
        return transactions.execute(() -> {
            UUID org = who.organizationId();
            UUID unit = jdbc.sql("select unit_id from benefit where organization_id = :org and id = :id for update").param("org", org).param("id", id)
                    .query(UUID.class).optional().orElseThrow(BenefitWrite::missing);
            requireReach(who, unit);
            endLocked(who, id, unit, why, ip);
            return benefits.find(org, id).orElseThrow();
        });
    }

    /** Dentro de uma transação da organização: encerra o benefício ativo da modalidade encerrada (RN-MAT-17, RN-BEN-01). */
    public void endModalityBenefits(AccountPrincipal who, UUID modalityRowId, String ip) {
        endModalityBenefits(who.organizationId(), actor(who), modalityRowId, ip);
    }

    /** Igual ao anterior, para o encerramento automático (ator sistema). */
    public void endModalityBenefits(UUID org, AuditActor actor, UUID modalityRowId, String ip) {
        for (var b : jdbc.sql("select id, unit_id from benefit where organization_id = :org and enrollment_modality_id = :row and status = 'ACTIVE' order by id for update")
                .param("org", org).param("row", modalityRowId).query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).list()) {
            endLocked(org, actor, b.getKey(), b.getValue(), new Clean(Reasons.OTHER, "Modalidade encerrada"), ip);
        }
    }

    private void endLocked(AccountPrincipal who, UUID id, UUID unit, Clean reason, String ip) {
        endLocked(who.organizationId(), actor(who), id, unit, reason, ip);
    }

    private void endLocked(UUID org, AuditActor actor, UUID id, UUID unit, Clean reason, String ip) {
        int n = jdbc.sql("update benefit set status = 'ENDED', ended_at = :now, end_reason = :why, end_reason_code = :code where organization_id = :org and id = :id and status = 'ACTIVE'")
                .param("now", OffsetDateTime.now(clock)).param("why", reason.text()).param("code", reason.code()).param("org", org).param("id", id).update();
        if (n == 0) throw new ApiStatusException(ErrorCode.CONFLICT);
        audit.record(AuditEntry.coded(actor, "benefit.ended", "benefit", id.toString(), unit, Map.of("status", "ACTIVE"),
                Map.of("status", "ENDED", "endReason", reason.code()), reason, ip));
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }
}
