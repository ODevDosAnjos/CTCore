package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-LGP-02: acesso (papéis, sessão, CSRF) e isolamento entre organizações da exclusão de conta, com banco real. */
class PortalAccountDeletionAccessIT extends PortalAccountDeletionBase {
    @Test
    @DisplayName("CA9: Professor, Administrador e Coordenador recebem 403 em GET e POST e nada é gravado")
    void managementRoles() throws Exception {
        Tenant a = tenant();
        for (Role role : new Role[] {Role.TEACHER, Role.ADMINISTRATOR, Role.COORDINATOR}) {
            AccountPrincipal who = manager(a, role, a.unitId());
            assertThat(preview(who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(ask(who, valid()).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(total()).isZero();
        assertThat(notifications()).isZero();
    }

    @Test
    @DisplayName("CA9: sem sessão é 401; sem o cabeçalho CSRF o POST é recusado")
    void sessionAndCsrf() throws Exception {
        Tenant a = tenant();
        UUID acc = login("sessao@pad.example");
        adult(a, acc, "ACTIVE");
        assertThat(preview(null).getStatus()).isEqualTo(401);
        assertThat(ask(null, valid()).getStatus()).isIn(401, 403);

        AccountPrincipal who = portal(a, acc, Role.STUDENT);
        MockHttpServletResponse noCsrf = mvc.perform(MockMvcRequestBuilders.post(PATH).secure(true).contentType("application/json").content(valid())
                .with(authentication(UsernamePasswordAuthenticationToken.authenticated(who, "synthetic", AuthorityUtils.createAuthorityList("ROLE_STUDENT"))))).andReturn().getResponse();
        assertThat(noCsrf.getStatus()).isEqualTo(403);
        assertThat(total()).isZero();
    }

    @Test
    @DisplayName("CA10: duas pessoas em organizações diferentes não se veem; a tabela tem RLS e o papel de execução não apaga")
    void isolation() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID accA = login("a@pad.example"), accB = login("b@pad.example");
        adult(a, accA, "ACTIVE");
        adult(b, accB, "ACTIVE");
        AccountPrincipal coordB = coordinator(b);

        assertThat(ask(portal(a, accA, Role.STUDENT), valid()).getStatus()).isEqualTo(201);

        assertThat(open(b.orgId(), accB)).isZero();
        var seenByB = body(preview(portal(b, accB, Role.STUDENT))).path("organizations");
        assertThat(seenByB).hasSize(1);
        assertThat(seenByB.get(0).path("organizationId").asText()).isEqualTo(b.orgId().toString());
        assertThat(seenByB.get(0).path("request").isNull()).isTrue();
        assertThat(adminJdbc().queryForObject("select count(*) from notification where link_id = ?", Integer.class, coordB.activeLinkId())).isZero();
        assertThat(adminJdbc().queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.account_deletion_request'::regclass", Boolean.class)).isTrue();
        assertThat(adminJdbc().queryForObject("select has_table_privilege('ctcore_app', 'account_deletion_request', 'DELETE')", Boolean.class)).isFalse();
    }

    @Test
    @DisplayName("CA7: dois envios simultâneos deixam uma só solicitação aberta por organização")
    void concurrent() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID acc = login("corrida@pad.example");
        adult(a, acc, "ACTIVE");
        adult(b, acc, "ACTIVE");
        AccountPrincipal who = portal(a, acc, Role.STUDENT);
        var pool = Executors.newFixedThreadPool(2);
        try {
            List<Callable<Integer>> calls = List.of(() -> ask(who, valid()).getStatus(), () -> ask(who, valid()).getStatus());
            List<Integer> statuses = pool.invokeAll(calls).stream().map(f -> {
                try {
                    return f.get();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }).toList();
            assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdownNow();
        }
        assertThat(open(a.orgId(), acc)).isEqualTo(1);
        assertThat(open(b.orgId(), acc)).isEqualTo(1);
    }
}
