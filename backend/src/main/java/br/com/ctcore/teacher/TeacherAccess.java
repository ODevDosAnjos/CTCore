package br.com.ctcore.teacher;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.IdentityException;
import br.com.ctcore.identity.IdentityException.Code;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.identity.LinkService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.Organizations;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-PRO-02: dar acesso ao sistema a um professor e reenviar o convite. Usa a cadeia de convite de #37 (mesmo serviço e mesmo
 * limite de usuários de gestão); o cadastro continua separado da conta e só ganha o {@code account_id}. Sem benefício (RN-PRO-08, D5).
 */
@Service
public class TeacherAccess {
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Teachers teachers;
    private final InviteService invites;
    private final AuditService audit;
    private final LinkService links;

    public TeacherAccess(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Teachers teachers, InviteService invites,
            AuditService audit, LinkService links) {
        this.links = links;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.teachers = teachers;
        this.invites = invites;
        this.audit = audit;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static Inviter inviter(AccountPrincipal who) {
        return new Inviter(who.accountId(), who.role(), who.units());
    }

    private static List<String> sorted(Set<UUID> ids) {
        return new TreeSet<>(ids).stream().map(UUID::toString).toList();
    }

    public Teachers.Detail grant(AccountPrincipal who, UUID id, List<UUID> unitIds, String ip) {
        teachers.requireAccess(who);
        Set<UUID> asked = new LinkedHashSet<>(unitIds == null ? List.of() : unitIds);
        asked.remove(null);
        boolean admin = who.role() == Role.ADMINISTRATOR;
        if (admin && !who.units().containsAll(asked)) throw new AccessDeniedException("Unit out of reach");
        return transactions.execute(() -> {
            jdbc.sql("select id from organization where id = :org for update").param("org", who.organizationId()).query(UUID.class).single();
            Teachers.Basic t = teachers.find(who, id);
            if (t.email() == null || t.email().isBlank()) throw new ApiValidationException("email", "o professor não tem e-mail cadastrado");
            if (t.status().equals("INACTIVE") || t.access().equals("PENDING") || t.access().equals("ACTIVE")) {
                throw new ApiStatusException(ErrorCode.CONFLICT);
            }
            Set<UUID> units = units(who, id, asked, admin);
            // Conta do e-mail já ligada como Professor (por #37) ou a outro cadastro: não se liga sozinha (D4).
            UUID known = jdbc.sql("select id from account where lower(btrim(email)) = lower(btrim(:e))").param("e", t.email())
                    .query(UUID.class).optional().orElse(null);
            boolean other = t.accountId() != null && !t.accountId().equals(known);
            boolean taken = known != null && jdbc.sql("select count(*) from teacher where organization_id = :org and account_id = :a and id <> :id and status = 'ACTIVE'")
                    .param("org", who.organizationId()).param("a", known).param("id", id).query(Integer.class).single() > 0;
            boolean linked = known != null && jdbc.sql("select count(*) from account_link where organization_id = :org and account_id = :a "
                    + "and role = 'TEACHER' and status in ('PENDING', 'ACTIVE')").param("org", who.organizationId()).param("a", known)
                    .query(Integer.class).single() > 0;
            if (other || taken || linked) throw new IdentityException(Code.ALREADY_LINKED, null);
            int staff = jdbc.sql("select count(*) from account_link where organization_id = :org and status in ('PENDING', 'ACTIVE') "
                    + "and role in ('COORDINATOR', 'ADMINISTRATOR', 'TEACHER')").param("org", who.organizationId()).query(Integer.class).single();
            try {
                Organizations.requireManagementUserCapacity(staff, false);
            } catch (IllegalStateException e) {
                throw new ApiStatusException(ErrorCode.STAFF_LIMIT_REACHED);
            }
            var issued = invites.inviteTeacher(inviter(who), who.organizationId(), t.email().strip(), t.name(), units);
            // Quem volta à academia: a conta passa do cadastro inativo para o novo (um cadastro por conta).
            jdbc.sql("update teacher set account_id = null where organization_id = :org and account_id = :a and id <> :id and status = 'INACTIVE'")
                    .param("org", who.organizationId()).param("a", issued.accountId()).param("id", id).update();
            jdbc.sql("update teacher set account_id = :a where id = :id").param("a", issued.accountId()).param("id", id).update();
            audit.record(new AuditEntry(actor(who), "teacher.access_granted", "teacher", id.toString(), null, null,
                    Map.of("unitIds", sorted(units)), null, ip));
            return teachers.detail(who, id);
        });
    }

    /** Unidades pedidas, ou as do professor que quem chama alcança; sempre do professor e ativas. */
    private Set<UUID> units(AccountPrincipal who, UUID id, Set<UUID> asked, boolean admin) {
        Set<UUID> mine = new LinkedHashSet<>(jdbc.sql("select tu.unit_id from teacher_unit tu join unit u on u.id = tu.unit_id "
                + "where tu.organization_id = :org and tu.teacher_id = :id and u.active").param("org", who.organizationId())
                .param("id", id).query(UUID.class).list());
        Set<UUID> units;
        if (asked.isEmpty()) {
            units = mine;
            if (admin) units.retainAll(who.units());
        } else {
            units = asked;
            if (!mine.containsAll(units)) throw new ApiValidationException("unitIds", "escolha unidades ativas do professor");
        }
        if (units.isEmpty()) throw new ApiValidationException("unitIds", "escolha ao menos uma unidade");
        return units;
    }

    /** RF-PRO-02: o que a remoção do acesso faz; {@code endsAccess} quando não sobra unidade com acesso. */
    public record Removal(List<Teachers.UnitRef> removed, List<Teachers.UnitRef> kept, boolean endsAccess) {}

    private record Plan(UUID link, boolean pending, Set<UUID> removed, Set<UUID> kept) {
        boolean ends() {
            return kept.isEmpty();
        }
    }

    /** Coordenador tira o acesso de todas as unidades do vínculo; o Administrador só das dele (RN-PRO-02). Dentro da transação. */
    private Plan plan(AccountPrincipal who, Teachers.Basic t) {
        if (t.accountId() == null || !(t.access().equals("ACTIVE") || t.access().equals("PENDING"))) throw new ApiStatusException(ErrorCode.CONFLICT);
        UUID link = jdbc.sql("select id from account_link where organization_id = :org and account_id = :a and role = 'TEACHER'")
                .param("org", who.organizationId()).param("a", t.accountId()).query(UUID.class).single();
        Set<UUID> removed = unitsOf(link);
        Set<UUID> kept = new LinkedHashSet<>();
        if (who.role() == Role.ADMINISTRATOR) {
            Set<UUID> reach = who.units() == null ? Set.of() : who.units();
            kept.addAll(removed);
            kept.removeAll(reach);
            removed.removeAll(kept);
            if (removed.isEmpty()) throw new ApiStatusException(ErrorCode.CONFLICT);
        }
        return new Plan(link, t.access().equals("PENDING"), removed, kept);
    }

    /** Vínculo de equipe aberto (Professor, Administrador ou Coordenador), com o nome da conta. */
    record Open(UUID id, Role role, boolean pending, Set<UUID> units, String accountName) {}

    /**
     * RN-PRO-05: os vínculos de equipe abertos da pessoa nesta organização. Sem conta ligada ao cadastro, vale a conta do e-mail dele (RN-ACE-01),
     * se não for a de outro professor ativo. Aluno e Responsável nunca entram. Dentro da transação.
     */
    List<Open> open(AccountPrincipal who, Teachers.Basic t) {
        UUID account = t.accountId();
        if (account == null && t.email() != null) {
            account = jdbc.sql("select a.id from account a where lower(btrim(a.email)) = lower(btrim(:e)) and not exists (select 1 from teacher o "
                    + "where o.organization_id = :org and o.account_id = a.id and o.status = 'ACTIVE')").param("e", t.email())
                    .param("org", who.organizationId()).query(UUID.class).optional().orElse(null);
        }
        if (account == null) return List.of();
        record Row(UUID id, Role role, boolean pending, String name) {}
        return jdbc.sql("select l.id, l.role, l.status = 'PENDING', coalesce(nullif(btrim(a.name), ''), a.email) from account_link l join account a on a.id = l.account_id "
                + "where l.organization_id = :org and l.account_id = :a and l.role in ('TEACHER', 'ADMINISTRATOR', 'COORDINATOR') and l.status <> 'ENDED' order by l.role desc")
                .param("org", who.organizationId()).param("a", account)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), Role.valueOf(rs.getString(2)), rs.getBoolean(3), rs.getString(4))).list().stream()
                .map(l -> new Open(l.id(), l.role(), l.pending(), unitsOf(l.id()), l.name())).toList();
    }

    private Set<UUID> unitsOf(UUID link) {
        return new LinkedHashSet<>(jdbc.sql("select unit_id from account_link_unit where link_id = :l").param("l", link).query(UUID.class).list());
    }

    /** Encerra os vínculos: pendente cancela o convite. Devolve o que {@link LinkService#sessionsAfter} precisa depois do commit (nulo se nenhum estava ativo). */
    LinkService.Before end(AccountPrincipal who, List<Open> ending) {
        LinkService.Before ended = null;
        for (Open l : ending) {
            if (!l.pending()) ended = links.endInScope(actor(who), who.organizationId(), l.id());
            else if (l.role() == Role.TEACHER) invites.cancelTeacher(inviter(who), who.organizationId(), l.id());
            else invites.cancel(inviter(who), who.organizationId(), l.id());
        }
        return ended;
    }

    /**
     * RN-PRO-02: o e-mail do cadastro mudou. Convite pendente de Professor é cancelado, com o de Administrador que ainda não foi aceito, e a conta
     * antiga sai do cadastro para o próximo convite ir ao endereço novo. Acesso já aceito não muda: o login é da pessoa (RN-ACE-15).
     */
    void emailChanged(AccountPrincipal who, Teachers.Basic t) {
        List<Open> open = open(who, t);
        if (open.stream().anyMatch(l -> l.role() == Role.TEACHER && !l.pending())) return; // o de agora: a mesma gravação pode ter encerrado o acesso
        boolean pending = open.stream().anyMatch(l -> l.role() == Role.TEACHER && l.pending());
        if (pending && who.role() == Role.ADMINISTRATOR && open.stream().anyMatch(l -> l.role() == Role.ADMINISTRATOR)) {
            throw new AccessDeniedException("Management access is for the coordinator");
        }
        List<Open> canceled = pending ? open.stream().filter(l -> l.pending() && l.role() != Role.COORDINATOR).toList() : List.of();
        end(who, canceled);
        if (canceled.size() == open.size()) jdbc.sql("update teacher set account_id = null where id = :id").param("id", t.id()).update();
    }

    /**
     * RN-PRO-02: o vínculo de Professor aberto acompanha o cadastro. Só as diferenças: o acesso pode ter sido dado em parte das unidades e não
     * cresce sozinho para as outras. Sem unidade, o vínculo acaba (a devolução é a de {@link #end}).
     */
    LinkService.Before syncUnits(AccountPrincipal who, Teachers.Basic t, Set<UUID> lost, Set<UUID> gained) {
        Open link = lost.isEmpty() && gained.isEmpty() ? null
                : open(who, t).stream().filter(l -> l.role() == Role.TEACHER).findFirst().orElse(null);
        if (link == null) return null;
        Set<UUID> next = new LinkedHashSet<>(link.units());
        next.removeAll(lost);
        next.addAll(gained);
        if (next.equals(link.units())) return null;
        if (next.isEmpty()) return end(who, List.of(link));
        Set<UUID> removed = new LinkedHashSet<>(link.units());
        removed.removeAll(next);
        boolean losesReach = !removed.isEmpty() && jdbc.sql("select count(*) from unit where active and id in (:u)").param("u", removed).query(Integer.class).single() > 0;
        if (!removed.isEmpty()) jdbc.sql("delete from account_link_unit where link_id = :l and unit_id in (:u)").param("l", link.id()).param("u", removed).update();
        for (UUID unit : next) {
            jdbc.sql("insert into account_link_unit (link_id, organization_id, unit_id) values (:l, :o, :u) on conflict do nothing")
                    .param("l", link.id()).param("o", who.organizationId()).param("u", unit).update();
        }
        audit.record(new AuditEntry(actor(who), "link.units_changed", "account_link", link.id().toString(), null,
                Map.of("unitIds", sorted(link.units())), Map.of("unitIds", sorted(next)), null, null));
        if (losesReach) links.dropSessions(link.id());
        return null;
    }

    public Removal removalPreview(AccountPrincipal who, UUID id) {
        teachers.requireAccess(who);
        return transactions.execute(() -> {
            Plan p = plan(who, teachers.find(who, id));
            return new Removal(teachers.unitRefs(p.removed()), teachers.unitRefs(p.kept()), p.ends());
        });
    }

    /** RF-PRO-02: tira o acesso sem inativar o cadastro; encerrando o vínculo, as sessões de gestão saem (RN-ACE-20). */
    public Teachers.Detail remove(AccountPrincipal who, UUID id, String ip) {
        teachers.requireAccess(who);
        record Result(Teachers.Detail detail, LinkService.Before ended) {}
        // O fim das sessões audita em outras organizações e por isso roda depois do commit desta.
        Result r = transactions.execute(() -> {
            jdbc.sql("select id from organization where id = :org for update").param("org", who.organizationId()).query(UUID.class).single();
            Plan p = plan(who, teachers.find(who, id));
            LinkService.Before ended = null;
            if (p.ends()) {
                if (p.pending()) invites.cancelTeacher(inviter(who), who.organizationId(), p.link());
                else ended = links.endInScope(actor(who), who.organizationId(), p.link());
            } else {
                jdbc.sql("delete from account_link_unit where link_id = :l and unit_id in (:u)").param("l", p.link()).param("u", p.removed()).update();
            }
            audit.record(new AuditEntry(actor(who), "teacher.access_removed", "teacher", id.toString(), null, null,
                    Map.of("removedUnitIds", sorted(p.removed()), "keptUnitIds", sorted(p.kept()), "accessEnded", p.ends()), null, ip));
            return new Result(teachers.detail(who, id), ended);
        });
        if (r.ended() != null) links.sessionsAfter(actor(who), r.ended());
        return r.detail();
    }

    public void resend(AccountPrincipal who, UUID id, String ip) {
        teachers.requireAccess(who);
        UUID link = transactions.execute(() -> {
            Teachers.Basic t = teachers.find(who, id);
            if (!t.access().equals("PENDING")) throw new ApiStatusException(ErrorCode.CONFLICT);
            return jdbc.sql("select id from account_link where organization_id = :org and account_id = :a and role = 'TEACHER'")
                    .param("org", who.organizationId()).param("a", t.accountId()).query(UUID.class).single();
        });
        invites.resendTeacher(inviter(who), who.organizationId(), link);
        transactions.execute(() -> {
            audit.record(new AuditEntry(actor(who), "teacher.invite_resent", "teacher", id.toString(), null, null, null, null, ip));
            return null;
        });
    }
}
