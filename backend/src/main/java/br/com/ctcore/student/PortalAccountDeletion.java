package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AccountTransactions;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.identity.TwoFactorService;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-LGP-02 (RN-LGP-05): o Aluno ou o Responsável pede a exclusão dos próprios dados. O pedido vira uma solicitação por organização ligada à conta, com prazo de 15 dias;
 * ele não anonimiza, não apaga o login e não mexe em matrícula nem cobrança (isso é do #120). A rota vale para a conta da sessão e abre o escopo de cada organização
 * na mesma transação, por isso tudo grava ou nada grava.
 */
@Service
public class PortalAccountDeletion {
    static final String CONFIRMATION = "EXCLUIR";
    static final int DEADLINE_DAYS = 15;

    /** Situação da conta numa organização: se tem modalidade ativa, quanto tem em aberto (centavos) e o pedido já aberto, se houver. */
    public record Organization(UUID organizationId, String name, boolean activeModalities, long openDebtCents, Open request) {}

    public record Open(Instant requestedAt, Instant dueAt) {}

    public record Preview(List<Organization> organizations) {}

    public record Input(String confirmation, String password, String code) {}

    public record Requested(UUID organizationId, String name, Instant requestedAt, Instant dueAt) {}

    public record Result(List<Requested> requests) {}

    private record Created(UUID id, Requested view) {}

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final TwoFactorService twoFactor;
    private final AuditService audit;
    private final Notifications notifications;
    private final Clock clock;

    public PortalAccountDeletion(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, TwoFactorService twoFactor, AuditService audit, Notifications notifications, Clock clock) {
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.twoFactor = twoFactor;
        this.audit = audit;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** Organizações ligadas à conta (vínculo de Aluno ou Responsável, ativo ou encerrado, com ficha ligada) e o que acontece em cada uma. */
    public Preview preview(AccountPrincipal who) {
        requirePortal(who);
        return accountTx.forAccount(who.accountId(), () -> new Preview(organizations(who.accountId()).stream()
                .map(org -> inOrganization(org, () -> situation(org, who.accountId()))).toList()));
    }

    /** Senha (e código das duas etapas) conferidos fora da transação, para a falha contar na trava do login (RN-ACE-10) mesmo quando o pedido é recusado. */
    public Result request(AccountPrincipal who, Input in, String ip) {
        requirePortal(who);
        if (in == null || in.confirmation() == null || !CONFIRMATION.equals(in.confirmation().strip())) throw new ApiValidationException("confirmation", "digite EXCLUIR");
        if (in.password() == null || in.password().isBlank()) throw new ApiValidationException("password", "obrigatória");
        twoFactor.confirm(who.accountId(), in.password(), in.code(), ip);
        Instant now = clock.instant();
        Instant due = now.plus(DEADLINE_DAYS, ChronoUnit.DAYS);
        List<Created> created = accountTx.forAccount(who.accountId(), () -> {
            List<UUID> orgs = organizations(who.accountId());
            if (orgs.isEmpty()) throw new ApiStatusException(ErrorCode.CONFLICT);
            List<Created> saved = new ArrayList<>();
            for (UUID org : orgs) {
                Created c = inOrganization(org, () -> insert(org, who, now, due, ip));
                if (c != null) saved.add(c);
            }
            if (saved.isEmpty()) throw new ApiStatusException(ErrorCode.REQUEST_ALREADY_OPEN);
            return saved;
        });
        // Depois do commit; falha de envio não desfaz o pedido (Notifications engole e registra sem dado).
        created.forEach(c -> notifications.publish(c.view().organizationId(), null, NotificationType.DATA_DELETION_REQUEST, "deletion_request", c.id(), Map.of()));
        return new Result(created.stream().map(Created::view).toList());
    }

    private static void requirePortal(AccountPrincipal who) {
        if (who == null || (who.role() != Role.STUDENT && who.role() != Role.GUARDIAN)) throw new AccessDeniedException("Portal session required");
    }

    /** Dentro do escopo da conta: organizações onde ela tem vínculo de Aluno ou Responsável ativo ou encerrado e ao menos uma ficha ligada, em ordem fixa. */
    private List<UUID> organizations(UUID account) {
        return jdbc.sql("select distinct l.organization_id from account_link l where l.account_id = :acc and l.role in ('STUDENT', 'GUARDIAN') and l.status in ('ACTIVE', 'ENDED') "
                + "order by l.organization_id").param("acc", account).query(UUID.class).list().stream()
                .filter(org -> inOrganization(org, () -> jdbc.sql("select exists (select 1 from student s where " + PortalShell.LINKED + ")")
                        .param("org", org).param("acc", account).query(Boolean.class).single()))
                .toList();
    }

    /** Troca o escopo da transação aberta para a organização (RLS e auditoria), sem sair dela: é o que dá o "tudo ou nada" entre organizações. */
    private <T> T inOrganization(UUID org, Supplier<T> work) {
        jdbc.sql("select set_config('app.organization_id', :org, true), set_config('app.scope_initialized', 'true', true)").param("org", org.toString()).query().singleRow();
        try (var ignored = OrganizationContext.open(ScopedAudit.system(org))) {
            return work.get();
        }
    }

    private Organization situation(UUID org, UUID account) {
        String name = jdbc.sql("select name from organization where id = :org").param("org", org).query(String.class).single();
        boolean active = jdbc.sql("select exists (select 1 from student s join enrollment_modality em on em.organization_id = s.organization_id and em.student_id = s.id "
                + "and em.status <> 'ENDED' where " + PortalShell.LINKED + ")").param("org", org).param("acc", account).query(Boolean.class).single();
        long debt = jdbc.sql("select coalesce(sum(c.amount_cents), 0) from charge c where c.organization_id = :org and c.status in ('OPEN', 'IN_REVIEW') "
                + "and c.student_id in (select s.id from student s where " + PortalShell.LINKED + ")").param("org", org).param("acc", account).query(Long.class).single();
        Open open = jdbc.sql("select requested_at, due_at from account_deletion_request where organization_id = :org and account_id = :acc and status = 'OPEN'")
                .param("org", org).param("acc", account)
                .query((rs, n) -> new Open(rs.getObject(1, OffsetDateTime.class).toInstant(), rs.getObject(2, OffsetDateTime.class).toInstant())).optional().orElse(null);
        return new Organization(org, name, active, debt, open);
    }

    /** Uma solicitação aberta por conta e organização: o índice único parcial decide a corrida e quem perde não grava nada. {@code null} se já havia. */
    private Created insert(UUID org, AccountPrincipal who, Instant now, Instant due, String ip) {
        UUID id = UUID.randomUUID();
        int inserted = jdbc.sql("insert into account_deletion_request (id, organization_id, account_id, requested_at, due_at, ip) values (:id, :org, :acc, :at, :due, :ip) "
                + "on conflict do nothing").param("id", id).param("org", org).param("acc", who.accountId()).param("at", OffsetDateTime.ofInstant(now, java.time.ZoneOffset.UTC))
                .param("due", OffsetDateTime.ofInstant(due, java.time.ZoneOffset.UTC)).param("ip", ip).update();
        if (inserted == 0) return null;
        // Sem senha, código nem dado do aluno: só a origem e o prazo (RN-AUD-02).
        var after = new LinkedHashMap<String, Object>();
        after.put("origin", "portal");
        after.put("dueAt", due.toString());
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "account.deletion_requested", "account_deletion_request",
                id.toString(), null, Map.of(), after, null, ip));
        String name = jdbc.sql("select name from organization where id = :org").param("org", org).query(String.class).single();
        return new Created(id, new Requested(org, name, now, due));
    }
}
