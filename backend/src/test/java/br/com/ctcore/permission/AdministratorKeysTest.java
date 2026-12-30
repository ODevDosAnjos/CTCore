package br.com.ctcore.permission;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-ACE-32 (issue 1287): cada chave abre só a sua permissão ao Administrador; o Coordenador não depende delas e o Professor nunca ganha. */
class AdministratorKeysTest {
    private static final List<Permission> KEYED = List.of(Permission.REFUND, Permission.CHARGE_CANCEL, Permission.REVENUE);
    // O Administrador, o Coordenador e o Professor sem unidade não consultam o banco.
    private final Permissions permissions = new Permissions(null, null);
    private final UUID unit = UUID.randomUUID();

    private AccountPrincipal who(Role role, AdminKeys keys) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), role, role == Role.TEACHER ? Set.of() : Set.of(unit)).withKeys(keys);
    }

    private List<Permission> granted(AccountPrincipal who) {
        return KEYED.stream().filter(p -> permissions.effective(who).get(p) != Access.NONE).toList();
    }

    @Test
    @DisplayName("Administrador: sem chave nenhuma das três; cada chave liga só a sua, em effective e em grant")
    void eachKeyOpensItsOwn() {
        assertThat(granted(who(Role.ADMINISTRATOR, AdminKeys.NONE))).isEmpty();
        assertThat(granted(who(Role.ADMINISTRATOR, new AdminKeys(true, false, false)))).containsExactly(Permission.REFUND);
        assertThat(granted(who(Role.ADMINISTRATOR, new AdminKeys(false, true, false)))).containsExactly(Permission.CHARGE_CANCEL);
        assertThat(granted(who(Role.ADMINISTRATOR, new AdminKeys(false, false, true)))).containsExactly(Permission.REVENUE);
        assertThat(permissions.grant(who(Role.ADMINISTRATOR, new AdminKeys(true, false, false)), Permission.REFUND, unit)).isEqualTo(Access.FULL);
        assertThat(permissions.grant(who(Role.ADMINISTRATOR, new AdminKeys(false, true, true)), Permission.REFUND, unit)).isEqualTo(Access.NONE);
        assertThat(permissions.grant(who(Role.ADMINISTRATOR, AdminKeys.ALL), Permission.REFUND, UUID.randomUUID())).isEqualTo(Access.NONE);
        assertThat(permissions.effective(who(Role.ADMINISTRATOR, AdminKeys.NONE)).get(Permission.RENEGOTIATION)).isEqualTo(Access.FULL);
        assertThat(permissions.effective(who(Role.ADMINISTRATOR, AdminKeys.NONE)).get(Permission.COLLECTIONS)).isEqualTo(Access.FULL);
    }

    @Test
    @DisplayName("Coordenador tem as três sem chave; Professor não tem nenhuma, mesmo com as chaves no principal")
    void otherRolesDoNotDependOnKeys() {
        assertThat(granted(who(Role.COORDINATOR, AdminKeys.NONE))).containsExactlyElementsOf(KEYED);
        assertThat(permissions.effective(who(Role.TEACHER, AdminKeys.ALL)).get(Permission.REFUND)).isEqualTo(Access.NONE);
        assertThat(permissions.effective(who(Role.TEACHER, AdminKeys.ALL)).get(Permission.CHARGE_CANCEL)).isEqualTo(Access.NONE);
        assertThat(permissions.effective(who(Role.TEACHER, AdminKeys.ALL)).get(Permission.REVENUE)).isEqualTo(Access.NONE);
    }
}
