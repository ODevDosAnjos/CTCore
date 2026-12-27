package br.com.ctcore.student;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.IdentityException;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.identity.LinkService;
import br.com.ctcore.identity.Role;
import java.sql.Types;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-ACE-28: a conta do portal é ligada ao cadastro do aluno adulto ao emitir o convite; entrar continua dependendo do aceite. É a única entrada para convidar
 * o adulto. RN-ACE-29: também fecha o acesso, do aluno e do responsável. Tudo aqui roda dentro da transação da organização, aberta por quem chama.
 */
@Component
class StudentAccess {
    /** RN-ACE-13, RN-ACE-29: o convite e os três reenvios do dia, por conta e organização, nos convites que saem da ficha. */
    private static final int INVITES_PER_DAY = 4;

    /** {@code status}: SENT (com o código, para quem envia o e-mail), EXISTING_ACCOUNT, MINOR, NO_EMAIL ou EMAIL_IN_USE. */
    record Invite(String status, String code) {}

    /** A conta ligada ao cadastro e a situação do vínculo de Aluno dela na organização: {@code EXPIRED} se foi o prazo do ex-aluno, {@code NONE} se não há vínculo. */
    record Linked(UUID accountId, String status) {}

    private final JdbcClient jdbc;
    private final InviteService invites;
    private final AuditService audit;
    private final LinkService links;
    private final Clock clock;

    StudentAccess(@Lazy JdbcClient jdbc, InviteService invites, AuditService audit, LinkService links, Clock clock) {
        this.links = links;
        this.clock = clock;
        this.jdbc = jdbc;
        this.invites = invites;
        this.audit = audit;
    }

    /** A situação do vínculo de alias {@code link}, com o encerramento pelo prazo (RN-INA-09) à parte; {@code absent} quando não há vínculo. */
    static String status(String link, String absent) {
        return "case when " + link + ".status = 'ENDED' and " + link + ".retention_ended_at is not null then 'EXPIRED' else coalesce(" + link + ".status, '" + absent + "') end";
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    Optional<Linked> of(UUID org, UUID studentId) {
        return jdbc.sql("select s.account_id, " + status("l", "NONE") + " from student s left join account_link l on l.organization_id = s.organization_id "
                + "and l.account_id = s.account_id and l.role = 'STUDENT' where s.organization_id = :org and s.id = :id and s.account_id is not null")
                .param("org", org).param("id", studentId).query((rs, n) -> new Linked(rs.getObject(1, UUID.class), rs.getString(2))).optional();
    }

    /** RN-MAT-08: convida e liga. Permissão e alcance são conferidos por quem chama. */
    Invite invite(AccountPrincipal who, Students.Detail student, String ip) {
        if (student.minor()) return new Invite("MINOR", null);
        if (student.email() == null || student.email().isBlank()) return new Invite("NO_EMAIL", null);
        UUID org = who.organizationId();
        Linked current = of(org, student.id()).orElse(null);
        if (current != null && current.status().equals("ACTIVE")) return new Invite("EXISTING_ACCOUNT", null); // mesmo com outro e-mail na ficha
        UUID known = accountOf(student.email()).orElse(null);
        boolean same = current != null && current.accountId().equals(known);
        // Antes do convite: ele cancelaria o convite aberto da mesma conta, que é de outra pessoa.
        if (known != null && !same && someoneElse(org, student, known)) return new Invite("EMAIL_IN_USE", null);
        var issued = invites.inviteStudent(new Inviter(who.accountId(), who.role(), who.units()), org, student.email(), student.name());
        if (!same) {
            jdbc.sql("update student set account_id = :a where organization_id = :org and id = :id").param("a", issued.accountId()).param("org", org)
                    .param("id", student.id()).update();
            audit.record(new AuditEntry(actor(who), "student.access_granted", "student",
                    student.id().toString(), student.registeredUnitId(), null,
                    Map.of("accountId", issued.accountId().toString(), "linkId", issued.linkId().toString()), null, ip));
        }
        return issued.code() == null ? new Invite("EXISTING_ACCOUNT", null) : new Invite("SENT", issued.code());
    }

    /** A conta já é de outra pessoa da organização. Responsável sem o CPF igual ao do aluno conta como outra pessoa. */
    private boolean someoneElse(UUID org, Students.Detail student, UUID account) {
        return jdbc.sql("select exists (select 1 from student o where o.organization_id = :org and o.account_id = :a and o.id <> :id) "
                + "or exists (select 1 from guardian g where g.organization_id = :org and g.account_id = :a and g.cpf is distinct from :cpf)")
                .param("org", org).param("a", account).param("id", student.id()).param("cpf", student.cpf(), Types.VARCHAR).query(Boolean.class).single();
    }

    Optional<UUID> accountOf(String email) {
        return jdbc.sql("select id from account where lower(email) = lower(:e)").param("e", email.strip()).query(UUID.class).optional();
    }

    /** Antes de convidar pela ficha: tirar o acesso e convidar em sequência não pode enviar e-mails sem limite. */
    void requireInviteQuota(UUID org, UUID account) {
        int today = jdbc.sql("select count(*) from account_invite where organization_id = :org and account_id = :a and created_at > :since").param("org", org)
                .param("a", account).param("since", now().minusDays(1)).query(Integer.class).single();
        if (today >= INVITES_PER_DAY) throw new IdentityException(IdentityException.Code.TOO_MANY_REQUESTS, null);
    }

    /**
     * Cancela os convites abertos da conta neste papel e encerra o vínculo com a organização; devolve o vínculo encerrado, ou vazio se não havia o que
     * encerrar. A ordem (convite, depois vínculo) é a do aceite: quem espera pelo convite encontra o vínculo como o outro o deixou.
     */
    Optional<UUID> close(AccountPrincipal who, UUID account, Role role, boolean onlyPending) {
        UUID org = who.organizationId();
        jdbc.sql("update account_invite set canceled_at = :now where organization_id = :org and used_at is null and canceled_at is null and link_id in "
                + "(select id from account_link where organization_id = :org and account_id = :a and role = :r)").param("now", now()).param("org", org).param("a", account)
                .param("r", role.name()).update();
        Optional<UUID> link = jdbc.sql("select id from account_link where organization_id = :org and account_id = :a and role = :r and "
                + (onlyPending ? "status = 'PENDING'" : "status in ('PENDING', 'ACTIVE')") + " for update").param("org", org).param("a", account).param("r", role.name())
                .query(UUID.class).optional();
        link.ifPresent(id -> links.endInScope(actor(who), org, id));
        return link;
    }

    private void unlink(UUID org, UUID studentId) {
        jdbc.sql("update student set account_id = null where organization_id = :org and id = :id").param("org", org).param("id", studentId).update();
    }

    /**
     * O convite ainda não aceito era do e-mail anterior: cancela, encerra o vínculo, solta a conta e a devolve, para a auditoria. Vínculo ativo ou encerrado não
     * é tocado, nem o que acabou de ser aceito.
     */
    Optional<UUID> dropPending(AccountPrincipal who, UUID studentId) {
        UUID org = who.organizationId();
        Optional<UUID> account = of(org, studentId).filter(l -> l.status().equals("PENDING")).map(Linked::accountId).filter(a -> close(who, a, Role.STUDENT, true).isPresent());
        account.ifPresent(a -> unlink(org, studentId));
        return account;
    }

    /** RN-ACE-29: tira o acesso pendente ou ativo do adulto. A conta sai do cadastro, senão quem também é responsável continuaria vendo a ficha dele. */
    void remove(AccountPrincipal who, Students.Detail student, String ip) {
        UUID org = who.organizationId();
        Linked current = of(org, student.id()).orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
        UUID link = close(who, current.accountId(), Role.STUDENT, false).orElseThrow(() -> new ApiStatusException(ErrorCode.CONFLICT));
        unlink(org, student.id());
        audit.record(new AuditEntry(actor(who), "student.access_removed", "student", student.id().toString(), student.registeredUnitId(),
                Map.of("accountId", current.accountId().toString(), "linkId", link.toString()), null, null, ip));
    }
}
