package br.com.ctcore.student;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.identity.InviteService;
import java.sql.Types;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-ACE-28: a conta do portal é ligada ao cadastro do aluno adulto ao emitir o convite; entrar continua dependendo do aceite. É a única entrada para convidar
 * o adulto. Tudo aqui roda dentro da transação da organização, aberta por quem chama.
 */
@Component
class StudentAccess {
    /** {@code status}: SENT (com o código, para quem envia o e-mail), EXISTING_ACCOUNT, MINOR, NO_EMAIL ou EMAIL_IN_USE. */
    record Invite(String status, String code) {}

    /** A conta ligada ao cadastro e a situação do vínculo de Aluno dela na organização ({@code NONE} se não há vínculo). */
    record Linked(UUID accountId, String status) {}

    private final JdbcClient jdbc;
    private final InviteService invites;
    private final AuditService audit;

    StudentAccess(@Lazy JdbcClient jdbc, InviteService invites, AuditService audit) {
        this.jdbc = jdbc;
        this.invites = invites;
        this.audit = audit;
    }

    Optional<Linked> of(UUID org, UUID studentId) {
        return jdbc.sql("select s.account_id, coalesce(l.status, 'NONE') from student s left join account_link l on l.organization_id = s.organization_id "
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
        UUID known = jdbc.sql("select id from account where lower(email) = lower(:e)").param("e", student.email().strip()).query(UUID.class).optional().orElse(null);
        boolean same = current != null && current.accountId().equals(known);
        // Antes do convite: ele cancelaria o convite aberto da mesma conta, que é de outra pessoa.
        if (known != null && !same && someoneElse(org, student, known)) return new Invite("EMAIL_IN_USE", null);
        var issued = invites.inviteStudent(new Inviter(who.accountId(), who.role(), who.units()), org, student.email(), student.name());
        if (!same) {
            jdbc.sql("update student set account_id = :a where organization_id = :org and id = :id").param("a", issued.accountId()).param("org", org)
                    .param("id", student.id()).update();
            audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "student.access_granted", "student",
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

    /** O convite ainda não aceito era do e-mail anterior: solta a conta e a devolve, para a auditoria. Vínculo ativo ou encerrado não é tocado. */
    Optional<UUID> dropPending(UUID org, UUID studentId) {
        Optional<UUID> account = of(org, studentId).filter(l -> l.status().equals("PENDING")).map(Linked::accountId);
        account.ifPresent(a -> jdbc.sql("update student set account_id = null where organization_id = :org and id = :id").param("org", org)
                .param("id", studentId).update());
        return account;
    }
}
