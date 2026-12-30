package br.com.ctcore.permission;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.Organizations;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;

class PermissionsIT extends PostgresIT {
    @Autowired Permissions permissions;
    @Autowired Organizations organizations;

    record Org(UUID id, UUID unit) {}

    Org org() {
        UUID id = UUID.randomUUID();
        var input = new Organizations.InitialOrganization(id, "Synthetic", UUID.randomUUID(), "Unit", id.toString());
        organizations.initialize(input, Organizations.Defaults.standard());
        return new Org(id, input.unitId());
    }

    static AccountPrincipal who(Org o, Role role, UUID... units) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), o.id(), role, Set.of(units));
    }

    void flags(UUID unit, String value) {
        adminJdbc().update("update unit_settings set teacher_permissions = ?::boolean[] where unit_id = ?", value, unit);
    }

    @Test
    @DisplayName("CA2 / RN-ACE-05: Administrador só pode na unidade do vínculo; sem unidade, nada, mesmo na mesma organização")
    void administratorOnlyInOwnUnits() {
        Org o = org(), other = org();
        var admin = who(o, Role.ADMINISTRATOR, o.unit());
        var nowhere = who(o, Role.ADMINISTRATOR);
        assertThat(permissions.grant(admin, Permission.COLLECTIONS, o.unit())).isEqualTo(Access.FULL);
        assertThat(permissions.grant(admin, Permission.COLLECTIONS, other.unit())).isEqualTo(Access.NONE);
        assertThat(permissions.grant(nowhere, Permission.COLLECTIONS, o.unit())).isEqualTo(Access.NONE);
        assertThat(permissions.grant(admin, Permission.COLLECTIONS, null)).isEqualTo(Access.NONE);
        assertThat(permissions.grant(admin, Permission.ORGANIZATION_SETTINGS, null)).isEqualTo(Access.READ);
        assertThat(permissions.grant(admin, Permission.EXPORT_FULL, o.unit())).isEqualTo(Access.NONE);
        assertThatThrownBy(() -> permissions.require(admin, Permission.COLLECTIONS, other.unit())).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> permissions.require(nowhere, Permission.COLLECTIONS, o.unit())).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("CA3 / RN-ACE-05: Coordenador pode na unidade da organização, mesmo sem ela no vínculo, e não em unidade de outra")
    void coordinatorAnyUnitOfOwnOrganization() {
        Org a = org(), b = org();
        var coordinator = who(a, Role.COORDINATOR);
        assertThat(permissions.grant(coordinator, Permission.COLLECTIONS, a.unit())).isEqualTo(Access.FULL);
        assertThat(permissions.grant(coordinator, Permission.COLLECTIONS, null)).isEqualTo(Access.FULL);
        assertThat(permissions.grant(coordinator, Permission.COLLECTIONS, b.unit())).isEqualTo(Access.NONE);
        assertThat(permissions.grant(coordinator, Permission.EXPORT_FULL, null)).isEqualTo(Access.FULL);
    }

    @Test
    @DisplayName("CA4: as cinco permissões do Professor são independentes e desligada vale NONE")
    void teacherFlagsAreIndependent() {
        Org o = org();
        var teacher = who(o, Role.TEACHER, o.unit());
        Permission[] star = {Permission.AGENDA_EDIT, Permission.STUDENT_CONTACTS, Permission.TRIAL_CLASSES, Permission.STUDENT_RECORD};
        for (int on = 0; on < 4; on++) {
            StringBuilder v = new StringBuilder("{false");
            for (int i = 0; i < 4; i++) v.append(",").append(i == on);
            flags(o.unit(), v.append("}").toString());
            for (int i = 0; i < 4; i++) {
                assertThat(permissions.grant(teacher, star[i], o.unit())).isEqualTo(i == on ? PermissionTable.grant(Role.TEACHER, star[i]).access() : Access.NONE);
            }
        }
        // issue 904 (RN-COM-01): a posição 0 reservada, mesmo ligada, não libera comunicado ao Professor.
        flags(o.unit(), "{true,true,true,true,false}");
        assertThat(permissions.grant(teacher, Permission.ANNOUNCEMENTS, o.unit())).isEqualTo(Access.NONE);
        assertThat(permissions.grant(teacher, Permission.STUDENT_CONTACTS, o.unit())).isEqualTo(Access.READ);
        assertThat(permissions.grant(teacher, Permission.COLLECTIONS, o.unit())).isEqualTo(Access.NONE);
    }

    @Test
    @DisplayName("CA5: Professor: permissão desligada na unidade dá 403, ligada passa; a ligada em outra academia não vale, e sem unidade no vínculo dá 403")
    void teacherFlagPerUnit() {
        Org o = org(), other = org();
        flags(o.unit(), "{true,true,false,true,false}");
        flags(other.unit(), "{true,true,true,true,false}");
        var teacher = who(o, Role.TEACHER, o.unit(), other.unit());
        permissions.require(teacher, Permission.AGENDA_EDIT, o.unit());
        assertThatThrownBy(() -> permissions.require(teacher, Permission.STUDENT_CONTACTS, o.unit())).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> permissions.require(teacher, Permission.STUDENT_CONTACTS, other.unit())).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> permissions.require(who(o, Role.TEACHER), Permission.AGENDA_EDIT, o.unit())).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("CA8: efetivas do Professor: ligada na unidade do vínculo vale; desligada é NONE, mesmo ligada em outra academia; sem unidade, NONE")
    void effectiveTeacher() {
        Org o = org(), other = org();
        flags(o.unit(), "{false,false,true,true,false}");
        flags(other.unit(), "{true,true,true,true,false}");
        assertThat(permissions.effective(who(o, Role.TEACHER)).get(Permission.STUDENT_CONTACTS)).isEqualTo(Access.NONE);
        var eff = permissions.effective(who(o, Role.TEACHER, o.unit(), other.unit()));
        assertThat(eff.get(Permission.ANNOUNCEMENTS)).isEqualTo(Access.NONE);
        assertThat(eff.get(Permission.STUDENT_CONTACTS)).isEqualTo(Access.READ);
        assertThat(eff.get(Permission.AGENDA_EDIT)).isEqualTo(Access.NONE);
        assertThat(eff.get(Permission.TRIAL_CLASSES)).isEqualTo(Access.READ);
        assertThat(eff.get(Permission.REPORTS)).isEqualTo(Access.OWN);
        assertThat(eff.get(Permission.COLLECTIONS)).isEqualTo(Access.NONE);
        assertThat(eff).hasSize(Permission.values().length);
    }

    @Test
    @DisplayName("R6: o Professor não lê configuração de unidade de outra organização, mesmo com a unidade no vínculo")
    void otherOrganizationUnitIsInvisible() {
        Org a = org(), b = org();
        flags(b.unit(), "{true,true,true,true,false}");
        var forged = who(a, Role.TEACHER, b.unit());
        assertThat(permissions.grant(forged, Permission.STUDENT_CONTACTS, b.unit())).isEqualTo(Access.NONE);
        assertThat(permissions.effective(forged).get(Permission.STUDENT_CONTACTS)).isEqualTo(Access.NONE);
    }

    @Test
    @DisplayName("Portal, sem papel e sem vínculo ativo: tudo NONE")
    void portalAndNoLink() {
        Org o = org();
        for (AccountPrincipal p : new AccountPrincipal[] {who(o, Role.STUDENT), who(o, Role.GUARDIAN), who(o, null),
                new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), null, null, null, Set.of()), null}) {
            assertThat(permissions.effective(p).values()).containsOnly(Access.NONE);
            assertThat(permissions.grant(p, Permission.HOME, null)).isEqualTo(Access.NONE);
        }
    }
}
