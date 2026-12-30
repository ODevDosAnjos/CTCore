package br.com.ctcore.teacher;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.identity.LinkService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.Organizations;
import br.com.ctcore.staff.StaffUsers;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-ACE-27: a chave "Também faz gestão nesta unidade" do professor. Só o Coordenador muda. Ligar cria (ou amplia) o vínculo de
 * Administrador da mesma conta; desligar tira a unidade dele e mantém o de Professor. Reaproveita as regras de {@link StaffUsers}
 * (último Administrador da unidade, RN-ORG-07) e o serviço de convites (conta que ainda não aceitou).
 */
@Service
public class TeacherManagement {
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Teachers teachers;
    private final StaffUsers staff;
    private final InviteService invites;
    private final LinkService links;
    private final AuditService audit;

    public TeacherManagement(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Teachers teachers, StaffUsers staff,
            InviteService invites, LinkService links, AuditService audit) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.teachers = teachers;
        this.staff = staff;
        this.invites = invites;
        this.links = links;
        this.audit = audit;
    }

    private record Admin(UUID id, String status) {}

    public Teachers.Detail set(AccountPrincipal who, UUID teacherId, UUID unitId, boolean enabled, String ip) {
        teachers.requireAccess(who);
        if (who.role() != Role.COORDINATOR) throw new AccessDeniedException("Only the Coordinator changes this");
        AuditActor actor = new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
        Inviter inviter = new Inviter(who.accountId(), who.role(), who.units());
        record Result(Teachers.Detail detail, LinkService.Before ended) {}
        // O fim das sessões (RN-ACE-20) audita em outras organizações e por isso roda depois do commit desta.
        Result r = transactions.execute(() -> {
            jdbc.sql("select id from organization where id = :org for update").param("org", who.organizationId()).query(UUID.class).single();
            Teachers.Basic t = teachers.find(who, teacherId);
            boolean active = jdbc.sql("select u.active from teacher_unit tu join unit u on u.id = tu.unit_id where tu.organization_id = :org "
                    + "and tu.teacher_id = :t and u.id = :u").param("org", who.organizationId()).param("t", teacherId).param("u", unitId)
                    .query(Boolean.class).optional().orElseThrow(() -> new ApiValidationException("unitId", "escolha uma unidade do professor"));
            UUID account = t.accountId();
            Admin admin = account == null ? null : jdbc.sql("select id, status from account_link where organization_id = :org and account_id = :a and role = 'ADMINISTRATOR'")
                    .param("org", who.organizationId()).param("a", account).query((rs, n) -> new Admin(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElse(null);
            boolean open = admin != null && !admin.status().equals("ENDED");
            boolean on = open && jdbc.sql("select count(*) from account_link_unit where link_id = :l and unit_id = :u").param("l", admin.id()).param("u", unitId)
                    .query(Integer.class).single() > 0;
            if (on == enabled) return new Result(teachers.detail(who, teacherId), null);
            LinkService.Before ended = null;
            if (enabled) {
                if (!(t.access().equals("PENDING") || t.access().equals("ACTIVE")) || t.status().equals("INACTIVE")) throw new ApiStatusException(ErrorCode.CONFLICT);
                if (!active) throw new ApiValidationException("unitId", "escolha uma unidade ativa");
                if (open) {
                    insertUnit(who.organizationId(), admin.id(), unitId);
                } else {
                    int count = jdbc.sql("select count(*) from account_link where organization_id = :org and status in ('PENDING', 'ACTIVE') "
                            + "and role in ('COORDINATOR', 'ADMINISTRATOR', 'TEACHER')").param("org", who.organizationId()).query(Integer.class).single();
                    try {
                        Organizations.requireManagementUserCapacity(count, false);
                    } catch (IllegalStateException e) {
                        throw new ApiStatusException(ErrorCode.STAFF_LIMIT_REACHED);
                    }
                    String accountStatus = jdbc.sql("select status from account where id = :a").param("a", account).query(String.class).single();
                    if (accountStatus.equals("ACTIVE")) {
                        UUID link = admin != null ? admin.id() : jdbc.sql("insert into account_link (account_id, organization_id, role, status, starts_on) "
                                + "values (:a, :o, 'ADMINISTRATOR', 'ACTIVE', current_date) returning id").param("a", account)
                                .param("o", who.organizationId()).query(UUID.class).single();
                        if (admin != null) {
                            // RN-ACE-32: the management access opened again starts without the released keys.
                            jdbc.sql("update account_link set status = 'ACTIVE', ends_on = null, can_refund = false, can_cancel_charge = false, "
                                    + "can_see_revenue = false where id = :l").param("l", link).update();
                            jdbc.sql("delete from account_link_unit where link_id = :l").param("l", link).update();
                        }
                        insertUnit(who.organizationId(), link, unitId);
                    } else {
                        // Conta que ainda não aceitou: o convite de Administrador é um segundo convite, um por vínculo (D8).
                        invites.invite(inviter, who.organizationId(), t.email().strip(), t.name(), Role.ADMINISTRATOR, Set.of(unitId), null);
                    }
                }
            } else {
                if (admin.status().equals("ACTIVE")) staff.requireOtherAdministrators(who, admin.id(), Set.of(unitId));
                jdbc.sql("delete from account_link_unit where link_id = :l and unit_id = :u").param("l", admin.id()).param("u", unitId).update();
                int left = jdbc.sql("select count(*) from account_link_unit where link_id = :l").param("l", admin.id()).query(Integer.class).single();
                if (left == 0) {
                    if (admin.status().equals("PENDING")) invites.cancel(inviter, who.organizationId(), admin.id());
                    else ended = links.endInScope(actor, who.organizationId(), admin.id());
                }
            }
            audit.record(new AuditEntry(actor, enabled ? "teacher.management_enabled" : "teacher.management_disabled", "teacher", teacherId.toString(), unitId,
                    Map.of("enabled", !enabled), Map.of("enabled", enabled), null, ip));
            return new Result(teachers.detail(who, teacherId), ended);
        });
        if (r.ended() != null) links.sessionsAfter(actor, r.ended());
        return r.detail();
    }

    private void insertUnit(UUID org, UUID link, UUID unit) {
        jdbc.sql("insert into account_link_unit (link_id, organization_id, unit_id) values (:l, :o, :u) on conflict do nothing")
                .param("l", link).param("o", org).param("u", unit).update();
    }
}
