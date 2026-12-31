package br.com.ctcore.plan;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.PayLinks;
import br.com.ctcore.billing.Repricing;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailContent;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.student.PayerEmail;
import br.com.ctcore.student.PortalFinance;
import br.com.ctcore.modality.Modalities;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.HashMap;
import java.util.stream.Collectors;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PLA-03: criar, editar, desativar e ativar plano, opções da janela e impacto da mudança de valor. Organização, perfil e alcance vêm
 * da sessão. Unidade e modalidade não mudam depois de criado (D2); plano nunca é excluído (RN-PLA-06). Nada aqui controla aulas feitas (RN-PLA-02).
 */
@Service
public class PlanWrite {
    private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(PlanWrite.class);
    private static final long MAX_CENTS = 99_999_999L;
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MM/yyyy");

    public record Input(UUID unitId, UUID modalityId, UUID ageRangeId, BigDecimal valueCents, Integer weeklyFrequency,
            String unpaidCharges) {}

    public record ModalityOption(UUID id, String name, int classDays) {}

    public record UnitOption(UUID id, String name, List<ModalityOption> modalities) {}

    public record AgeRangeOption(UUID id, String name) {}

    public record Options(List<UnitOption> units, List<AgeRangeOption> ageRanges) {}

    public record ValueImpact(int studentsAffected, String effectiveFrom, int unpaidCharges) {}

    private record Clean(UUID unitId, UUID modalityId, UUID ageRangeId, long valueCents, Integer weeklyFrequency,
            String unpaidCharges) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Plans plans;
    private final AuditService audit;
    private final Clock clock;
    private final PayerEmail payers;
    private final EmailService email;
    private final MessageSource messages;
    private final PortalNotices notices;
    private final PayLinks payLinks;

    public PlanWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Plans plans, AuditService audit, Clock clock,
            PayerEmail payers, EmailService email, MessageSource messages, PortalNotices notices, PayLinks payLinks) {
        this.notices = notices;
        this.payLinks = payLinks;
        this.payers = payers;
        this.email = email;
        this.messages = messages;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.plans = plans;
        this.audit = audit;
        this.clock = clock;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static long cents(BigDecimal raw) {
        if (raw == null) throw new ApiValidationException("valueCents", "obrigatório");
        if (raw.stripTrailingZeros().scale() > 0 || raw.compareTo(BigDecimal.ONE) < 0 || raw.compareTo(BigDecimal.valueOf(MAX_CENTS)) > 0) {
            throw new ApiValidationException("valueCents", "inteiro de 1 a 99999999 centavos");
        }
        return raw.longValueExact();
    }

    private static Clean clean(Input in) {
        if (in == null) throw new ApiValidationException("valueCents", "obrigatório");
        long value = cents(in.valueCents());
        if (in.weeklyFrequency() != null && (in.weeklyFrequency() < 1 || in.weeklyFrequency() > 6)) {
            throw new ApiValidationException("weeklyFrequency", "de 1 a 6 ou vazio (livre)");
        }
        String unpaid = in.unpaidCharges() == null ? "KEEP" : in.unpaidCharges();
        if (!unpaid.equals("KEEP") && !unpaid.equals("ADJUST")) throw new ApiValidationException("unpaidCharges", "KEEP ou ADJUST");
        return new Clean(in.unitId(), in.modalityId(), in.ageRangeId(), value, in.weeklyFrequency(), unpaid);
    }

    public Plans.Row create(AccountPrincipal who, Input input, String ip) {
        plans.requireAccess(who);
        Clean c = clean(input);
        if (c.unitId() == null) throw new ApiValidationException("unitId", "obrigatório");
        if (c.modalityId() == null) throw new ApiValidationException("modalityId", "obrigatório");
        return transactions.execute(() -> {
            if (who.role() == Role.ADMINISTRATOR && (who.units() == null || !who.units().contains(c.unitId()))) {
                throw new AccessDeniedException("Unit out of reach");
            }
            int unit = jdbc.sql("select count(*) from unit where organization_id = :org and active and id = :id")
                    .param("org", who.organizationId()).param("id", c.unitId()).query(Integer.class).single();
            if (unit == 0) throw new ApiValidationException("unitId", "escolha uma academia ativa");
            int offered = jdbc.sql("select count(*) from organization_modality o join unit_modality um on um.modality_id = o.modality_id "
                    + "and um.unit_id = :unit and um.offered where o.organization_id = :org and o.modality_id = :m and o.active")
                    .param("org", who.organizationId()).param("unit", c.unitId()).param("m", c.modalityId()).query(Integer.class).single();
            if (offered == 0) throw new ApiValidationException("modalityId", "escolha uma modalidade ativa oferecida pela academia");
            requireFrequencyFits(who, c.unitId(), c.modalityId(), c.weeklyFrequency());
            UUID id = UUID.randomUUID();
            String name = generatedName(who, c.modalityId(), c.weeklyFrequency(), c.ageRangeId());
            try {
                jdbc.sql("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, weekly_frequency) "
                        + "values (:id, :org, :unit, :modality, :age, :name, :key, :value, :freq)")
                        .param("id", id).param("org", who.organizationId()).param("unit", c.unitId()).param("modality", c.modalityId())
                        .param("age", c.ageRangeId()).param("name", name).param("key", Modalities.normalize(name)).param("value", c.valueCents())
                        .param("freq", c.weeklyFrequency()).update();
            } catch (DuplicateKeyException e) {
                throw offerTaken();
            }
            history(who, id, c.unitId(), c.valueCents());
            audit.record(new AuditEntry(actor(who), "plan.created", "plan", id.toString(), c.unitId(), null,
                    snapshot(c.modalityId().toString(), c.ageRangeId(), name, c.valueCents(), c.weeklyFrequency(), "ACTIVE"), null, ip));
            return plans.get(who, id);
        });
    }

    public Plans.Row update(AccountPrincipal who, UUID id, Input input, String ip) {
        plans.requireAccess(who);
        Clean c = clean(input);
        Set<UUID> affected = new LinkedHashSet<>();
        List<Repricing.Change> changed = new ArrayList<>();
        Set<UUID> oldBoleto = new LinkedHashSet<>();
        Plans.Row row = transactions.execute(() -> {
            Plans.Row before = plans.get(who, id); // permissão, alcance e 404
            lock(who, id);
            if (c.unitId() != null && !c.unitId().equals(before.unit().id())) throw new ApiValidationException("unitId", "a academia não muda");
            if (c.modalityId() != null && !c.modalityId().equals(before.modality().id())) {
                throw new ApiValidationException("modalityId", "a modalidade não muda");
            }
            if (before.status().equals("INACTIVE")) throw new ApiStatusException(ErrorCode.CONFLICT);
            // RN-PLA-02: plano antigo acima do limite vale até a frequência mudar.
            if (c.weeklyFrequency() != null && !c.weeklyFrequency().equals(before.weeklyFrequency())) {
                requireFrequencyFits(who, before.unit().id(), before.modality().id(), c.weeklyFrequency());
            }
            String name = generatedName(who, before.modality().id(), c.weeklyFrequency(), c.ageRangeId());
            try {
                jdbc.sql("update plan set age_range_id = :age, name = :name, name_key = :key, value_cents = :value, weekly_frequency = :freq "
                        + "where id = :id and organization_id = :org")
                        .param("age", c.ageRangeId()).param("name", name).param("key", Modalities.normalize(name)).param("value", c.valueCents())
                        .param("freq", c.weeklyFrequency()).param("id", id).param("org", who.organizationId()).update();
            } catch (DuplicateKeyException e) {
                throw offerTaken();
            }
            Map<String, Object> next = snapshot(before.modality().id().toString(), c.ageRangeId(), name, c.valueCents(), c.weeklyFrequency(), "ACTIVE");
            if (c.valueCents() != before.valueCents()) {
                history(who, id, before.unit().id(), c.valueCents());
                affected.addAll(plans.nextStudents(who.organizationId(), id));
                var done = plans.applyRepricing(who.organizationId(), before.unit().id(), id, c.valueCents(), c.unpaidCharges().equals("ADJUST"), actor(who), ip);
                Stream.of(done.adjusted(), done.canceled()).flatMap(List::stream).filter(change -> change.before() != change.after()).forEach(changed::add);
                oldBoleto.addAll(withOldBoleto(who.organizationId(), changed));
                next.put("unpaidCharges", c.unpaidCharges());
                next.put("adjustedCharges", done.adjusted().size());
                next.put("canceledCharges", done.canceled().size());
                audit.record(new AuditEntry(actor(who), "plan.repriced", "plan", id.toString(), before.unit().id(), Map.of("valueCents", before.valueCents()),
                        Map.of("valueCents", c.valueCents(), "adjustedCharges", ids(done.adjusted()), "canceledCharges", ids(done.canceled())), null, ip));
                publishRate(who.organizationId(), name, c.valueCents(), affected, changed, oldBoleto,
                        PortalNotices.About.at(before.unit().id(), before.modality().id()));
            }
            audit.record(new AuditEntry(actor(who), "plan.updated", "plan", id.toString(), before.unit().id(),
                    snapshot(before.modality().id().toString(), before.ageRange() == null ? null : before.ageRange().id(), before.name(),before.valueCents(), before.weeklyFrequency(),
                            before.status()), next, null, ip));
            return plans.get(who, id);
        });
        notifyRate(who.organizationId(), id, row.name(), c.valueCents(), affected, changed, oldBoleto);
        return row;
    }

    /** RN-PAG-07 (issue 1187): das cobranças que o reajuste mudou, as que têm boleto a vencer, que não vale mais. */
    private List<UUID> withOldBoleto(UUID org, List<Repricing.Change> changed) {
        if (changed.isEmpty()) return List.of();
        return jdbc.sql("select c.id from charge c join unit u on u.organization_id = c.organization_id and u.id = c.unit_id" + PortalFinance.BOLETO_JOIN
                + "where c.organization_id = :org and c.id in (:ids) and b.outdated").param("org", org).param("ids", changed.stream().map(Repricing.Change::charge).toList())
                .param("now", OffsetDateTime.now(clock)).query(UUID.class).list();
    }

    private static List<String> ids(List<Repricing.Change> changes) {
        return changes.stream().map(c -> c.charge().toString()).toList();
    }

    /** RN-PLA-02: dias distintos (segunda a sábado) com turma ativa da modalidade na unidade. */
    private int classDays(AccountPrincipal who, UUID unitId, UUID modalityId) {
        return jdbc.sql("select count(distinct s.weekday) from training_class c join training_class_schedule s on s.class_id = c.id "
                + "and s.organization_id = c.organization_id where c.organization_id = :org and c.unit_id = :unit and c.modality_id = :m "
                + "and c.status = 'ACTIVE' and s.weekday between 1 and 6")
                .param("org", who.organizationId()).param("unit", unitId).param("m", modalityId).query(Integer.class).single();
    }

    private void requireFrequencyFits(AccountPrincipal who, UUID unitId, UUID modalityId, Integer freq) {
        if (freq != null && freq > classDays(who, unitId, modalityId)) {
            throw new ApiValidationException("weeklyFrequency", "maior que os dias da semana com turma da modalidade na academia");
        }
    }

    /**
     * RN-PLA-04: depois do commit, um e-mail por endereço de quem paga, com o que mudou para os alunos dele. {@code affected} são os que estarão no
     * plano na próxima mensalidade; {@code changed}, as mensalidades em aberto que mudaram, também as de quem está de saída; {@code oldBoleto}, as que têm boleto
     * com o valor antigo.
     */
    private void notifyRate(UUID org, UUID planId, String plan, long cents, Set<UUID> affected, List<Repricing.Change> changed, Set<UUID> oldBoleto) {
        Set<UUID> students = new LinkedHashSet<>(affected);
        changed.forEach(c -> students.add(c.student()));
        Map<String, List<UUID>> byPayer = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for (UUID student : students) {
            quietly(org, () -> payers.forStudent(org, student).ifPresent(to -> byPayer.computeIfAbsent(to.strip(), k -> new ArrayList<>()).add(student)));
        }
        Map<UUID, Next> next = new HashMap<>();
        quietly(org, () -> next.putAll(nextCharges(org, planId, students)));
        var button = new EmailContent.Button(messages.getMessage("mail.button.financial", null, PT_BR), payLinks.portal());
        byPayer.forEach((to, own) -> quietly(org, () -> email.sendContent(org, to, EmailTemplate.PLAN_RATE_ADJUSTED, text("subject"),
                EmailContent.of(rateText(plan, cents, own, affected, changed, oldBoleto, next), button))));
    }

    /** O vencimento da próxima mensalidade ainda não gerada de cada aluno no plano, para o e-mail dizer a partir de quando o valor vale. */
    private record Next(String name, LocalDate dueOn) {}

    private Map<UUID, Next> nextCharges(UUID org, UUID planId, Set<UUID> students) {
        if (students.isEmpty()) return Map.of();
        return transactions.execute(() -> jdbc.sql("select s.id, s.name, min(em.next_due_on) from enrollment_modality em join student s on s.organization_id = em.organization_id "
                + "and s.id = em.student_id where em.organization_id = :org and coalesce(em.next_plan_id, em.plan_id) = :plan and em.status = 'ACTIVE' "
                + "and em.next_due_on is not null and s.id in (:students) group by s.id, s.name")
                .param("org", org).param("plan", planId).param("students", students)
                .query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), new Next(rs.getString(2), rs.getObject(3, LocalDate.class))))
                .list().stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue)));
    }

    /**
     * RF-POR-06 (#1288): o aviso do portal a quem paga cada aluno, na transação do reajuste, com o mesmo conteúdo do e-mail e sem o nome do aluno. Textos
     * iguais saem num aviso só.
     */
    private void publishRate(UUID org, String plan, long cents, Set<UUID> affected, List<Repricing.Change> changed, Set<UUID> oldBoleto, PortalNotices.About about) {
        Set<UUID> students = new LinkedHashSet<>(affected);
        changed.forEach(c -> students.add(c.student()));
        PortalNotices.Text head = notices.text(PortalNoticeType.PLAN_PRICE_CHANGED, plan, money(cents));
        Map<String, List<UUID>> byBody = new LinkedHashMap<>();
        for (UUID student : students) {
            var mine = changed.stream().filter(c -> c.student().equals(student)).sorted(Comparator.comparing(Repricing.Change::dueOn)).toList();
            List<String> parts = new ArrayList<>(List.of(head.body()));
            for (var c : mine) {
                String month = MONTH.format(Objects.requireNonNullElse(c.reference(), c.dueOn())), due = DATE.format(c.dueOn());
                parts.add(c.after() == 0 ? portalText("canceled", month, due) : portalText("adjusted", month, due, money(c.before()), money(c.after())));
            }
            if (mine.stream().anyMatch(c -> oldBoleto.contains(c.charge()))) parts.add(text("boleto"));
            if (mine.isEmpty()) parts.add(text("next"));
            else if (affected.contains(student)) parts.add(text("upcoming"));
            byBody.computeIfAbsent(String.join("\n\n", parts), k -> new ArrayList<>()).add(student);
        }
        byBody.forEach((body, own) -> notices.toStudentPayers(org, own, PortalNoticeType.PLAN_PRICE_CHANGED, new PortalNotices.Text(head.title(), body), about));
    }

    private String portalText(String part, Object... args) {
        return messages.getMessage("portal-notice.PLAN_PRICE_CHANGED." + part, args, PT_BR);
    }

    /** Falha de um aviso vai ao log só com a classe do erro: não desfaz a alteração nem cala os outros. */
    private static void quietly(UUID org, Runnable step) {
        try {
            step.run();
        } catch (RuntimeException e) {
            LOG.error("plan rate notice failed org={} cause={}", org, e.getClass().getSimpleName());
        }
    }

    /** O valor novo, cada mensalidade em aberto que mudou e, para quem continua no plano, desde quando ele vale. */
    private String rateText(String plan, long cents, List<UUID> own, Set<UUID> affected, List<Repricing.Change> changed, Set<UUID> oldBoleto, Map<UUID, Next> next) {
        var mine = changed.stream().filter(c -> own.contains(c.student()))
                .sorted(Comparator.comparing(Repricing.Change::dueOn).thenComparing(Repricing.Change::studentName)).toList();
        List<String> parts = new ArrayList<>(List.of(text("body", plan, money(cents))));
        for (var c : mine) {
            String month = MONTH.format(c.reference()), due = DATE.format(c.dueOn());
            parts.add(c.after() == 0 ? text("canceled", month, c.studentName(), due)
                    : text("adjusted", month, c.studentName(), due, money(c.before()), money(c.after())));
        }
        if (mine.stream().anyMatch(c -> oldBoleto.contains(c.charge()))) parts.add(text("boleto"));
        if (mine.isEmpty()) {
            var from = own.stream().map(next::get).filter(Objects::nonNull).map(n -> text("from", n.name(), DATE.format(n.dueOn()))).sorted().toList();
            if (from.isEmpty()) parts.add(text("next"));
            else parts.addAll(from);
        } else if (own.stream().anyMatch(affected::contains)) parts.add(text("upcoming"));
        return String.join("\n\n", parts);
    }

    private String text(String part, Object... args) {
        return messages.getMessage("mail.plan-rate-adjusted." + part, args, PT_BR);
    }

    private static String money(long cents) {
        return NumberFormat.getCurrencyInstance(PT_BR).format(cents / 100.0);
    }

    /** RN-PLA-06: repetir a chamada responde igual, sem mudar nem auditar. */
    public Plans.Row setActive(AccountPrincipal who, UUID id, boolean active, String ip) {
        plans.requireAccess(who);
        String target = active ? "ACTIVE" : "INACTIVE";
        return transactions.execute(() -> {
            Plans.Row before = plans.get(who, id);
            lock(who, id);
            if (before.status().equals(target)) return before;
            try {
                jdbc.sql("update plan set status = :status where id = :id and organization_id = :org")
                        .param("status", target).param("id", id).param("org", who.organizationId()).update();
            } catch (DuplicateKeyException e) {
                throw offerTaken(); // reativar com a mesma combinação já ativa
            }
            audit.record(new AuditEntry(actor(who), active ? "plan.activated" : "plan.deactivated", "plan", id.toString(), before.unit().id(),
                    Map.of("status", before.status()), Map.of("status", target), null, ip));
            return plans.get(who, id);
        });
    }

    /** RN-ORG-13: unidades ativas do alcance com as modalidades ativas oferecidas. */
    public Options options(AccountPrincipal who) {
        plans.requireAccess(who);
        boolean admin = who.role() == Role.ADMINISTRATOR;
        Set<UUID> reach = who.units() == null ? Set.of() : who.units();
        return transactions.execute(() -> {
            List<AgeRangeOption> ages = jdbc.sql("select id, name from age_range where organization_id = :org order by min_age, name, id")
                    .param("org", who.organizationId()).query((rs, n) -> new AgeRangeOption(rs.getObject(1, UUID.class), rs.getString(2))).list();
            if (admin && reach.isEmpty()) return new Options(List.of(), ages);
            var units = jdbc.sql("select id, name from unit where organization_id = :org and active" + (admin ? " and id in (:reach)" : "")
                    + " order by name, id").param("org", who.organizationId());
            if (admin) units = units.param("reach", reach);
            return new Options(units.query((rs, n) -> new UnitOption(rs.getObject(1, UUID.class), rs.getString(2), null)).list().stream()
                    .map(u -> new UnitOption(u.id(), u.name(),
                            jdbc.sql("select m.id, m.name from modality m join organization_modality o on o.modality_id = m.id and o.organization_id = :org and o.active "
                                    + "join unit_modality um on um.modality_id = m.id and um.unit_id = :unit and um.offered order by m.name, m.id")
                                    .param("org", who.organizationId()).param("unit", u.id())
                                    .query((rs, n) -> new ModalityOption(rs.getObject(1, UUID.class), rs.getString(2), 0)).list().stream()
                                    .map(m -> new ModalityOption(m.id(), m.name(), classDays(who, u.id(), m.id()))).toList()))
                    .toList(), ages);
        });
    }

    /** RN-PLA-04: quantos alunos o novo valor atinge e desde quando (próxima cobrança gerada). */
    public ValueImpact impact(AccountPrincipal who, UUID id, String valueCents) {
        plans.requireAccess(who);
        try {
            cents(valueCents == null ? null : new BigDecimal(valueCents.strip()));
        } catch (NumberFormatException e) {
            throw new ApiValidationException("valueCents", "inteiro de 1 a 99999999 centavos");
        }
        return transactions.execute(() -> {
            var plan = plans.get(who, id);
            var counts = plans.chargeCounts(plan.unit().id(), id);
            return new ValueImpact(plans.nextStudents(who.organizationId(), id).size(), "NEXT_CHARGE", counts.unpaid());
        });
    }

    private void lock(AccountPrincipal who, UUID id) {
        jdbc.sql("select id from plan where id = :id and organization_id = :org for update").param("id", id).param("org", who.organizationId())
                .query(UUID.class).single();
    }

    /** D7: a linha começa hoje, no fuso da unidade. */
    private void history(AccountPrincipal who, UUID planId, UUID unitId, long cents) {
        ZoneId zone = ZoneId.of(jdbc.sql("select timezone from unit where id = :id and organization_id = :org")
                .param("id", unitId).param("org", who.organizationId()).query(String.class).single());
        jdbc.sql("insert into plan_value_history (organization_id, plan_id, value_cents, starts_on, created_by) values (:org, :plan, :value, :on, :by)")
                .param("org", who.organizationId()).param("plan", planId).param("value", cents)
                .param("on", LocalDate.ofInstant(clock.instant(), zone)).param("by", who.accountId()).update();
    }

    /** RN-PLA-07: nome gerado da modalidade, frequência e faixa etária; a faixa tem de ser da organização da sessão. */
    private String generatedName(AccountPrincipal who, UUID modalityId, Integer freq, UUID ageRangeId) {
        String modality = jdbc.sql("select name from modality where id = :id").param("id", modalityId).query(String.class).single();
        String age = ageRangeId == null ? null : jdbc.sql("select name from age_range where organization_id = :org and id = :id")
                .param("org", who.organizationId()).param("id", ageRangeId).query(String.class).optional()
                .orElseThrow(() -> new ApiValidationException("ageRangeId", "escolha uma faixa etária da academia"));
        return Plans.planName(modality, freq, age);
    }

    /** RN-PLA-07 (D8): a colisão é da combinação, não de um campo só. */
    private static ApiStatusException offerTaken() {
        return new ApiStatusException(ErrorCode.CONFLICT);
    }

    private static Map<String, Object> snapshot(String modalityId, UUID ageRangeId, String name, long cents, Integer freq, String status) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("modalityId", modalityId);
        m.put("ageRangeId", ageRangeId == null ? null : ageRangeId.toString());
        m.put("name", name);
        m.put("valueCents", cents);
        m.put("weeklyFrequency", freq);
        m.put("status", status);
        return m;
    }
}
