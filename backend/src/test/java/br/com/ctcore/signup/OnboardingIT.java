package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-CAD-04 (issue 149): andamento do assistente, permissão, isolamento e auditoria. */
class OnboardingIT extends SignupBase {
    static final String URL = "/api/v1/organization/onboarding";

    @Autowired SignupActivation activation;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;

    private UUID born() throws Exception {
        UUID signup = confirmedSignup(null);
        paidByCard(signup, "k");
        // the Coordinator already set up the two steps (RN-ACE), otherwise every route answers 403
        admin.update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) select id, 'x', now() from account on conflict do nothing");
        return admin.queryForObject("select organization_id from signup where id = ?", UUID.class, signup);
    }

    private AccountPrincipal who(UUID org, Role role, UUID session) {
        return new AccountPrincipal(admin.queryForObject("select account_id from account_link limit 1", UUID.class), session, UUID.randomUUID(), org, role, Set.of());
    }

    private MvcResult call(AccountPrincipal p, String body) throws Exception {
        var req = body == null ? MockMvcRequestBuilders.get(URL)
                : MockMvcRequestBuilders.put(URL).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(req.secure(true).with(authentication(
                new UsernamePasswordAuthenticationToken(p, null, AuthorityUtils.createAuthorityList("ROLE_" + p.role()))))).andReturn();
    }

    private JsonNode put(AccountPrincipal p, int step, String action) throws Exception {
        MvcResult r = call(p, "{\"step\":" + step + ",\"action\":\"" + action + "\"}");
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return read(r);
    }

    @Test
    @DisplayName("RF-CAD-04: CA1: ativar duas vezes deixa um só andamento, na etapa 1 e em aberto; organização sem registro não tem assistente")
    void activation() throws Exception {
        UUID signup = confirmedSignup(null);
        paidByCard(signup, "k");
        UUID org = activation.activate(signup, null, "127.0.0.1");
        admin.update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) select id, 'x', now() from account");
        assertThat(count("onboarding")).isEqualTo(1);
        JsonNode v = read(call(who(org, Role.COORDINATOR, UUID.randomUUID()), null));
        assertThat(v.path("available").asBoolean()).isTrue();
        assertThat(v.path("open").asBoolean()).isTrue();
        assertThat(v.path("currentStep").asInt()).isEqualTo(1);

        UUID old = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Antiga')", old);
        AccountPrincipal p = who(old, Role.COORDINATOR, UUID.randomUUID());
        assertThat(read(call(p, null)).path("available").asBoolean()).isFalse();
        assertThat(call(p, "{\"step\":2,\"action\":\"SAVE\"}").getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("RF-CAD-04: CA3 a CA6: pular, avançar, voltar, adiar na sessão e concluir uma vez")
    void progress() throws Exception {
        UUID org = born();
        UUID session = UUID.randomUUID();
        AccountPrincipal p = who(org, Role.COORDINATOR, session);
        JsonNode v = put(p, 1, "SKIP");
        assertThat(v.path("currentStep").asInt()).isEqualTo(2);
        assertThat(v.path("skipped").toString()).isEqualTo("[1]");
        assertThat(put(p, 1, "SAVE").path("skipped").toString()).isEqualTo("[1]"); // voltar não tira
        assertThat(put(p, 2, "SAVE").path("skipped").toString()).isEqualTo("[]"); // avançar sem pular tira
        assertThat(read(call(p, null)).path("currentStep").asInt()).isEqualTo(2);

        assertThat(put(p, 2, "DEFER").path("open").asBoolean()).isFalse();
        assertThat(read(call(who(org, Role.COORDINATOR, UUID.randomUUID()), null)).path("open").asBoolean()).isTrue();

        assertThat(put(p, 7, "CONCLUDE").path("concluded").asBoolean()).isTrue();
        var first = admin.queryForObject("select concluded_at from onboarding", java.sql.Timestamp.class);
        clock.now = clock.now.plusSeconds(3600);
        put(p, 7, "CONCLUDE");
        assertThat(admin.queryForObject("select concluded_at from onboarding", java.sql.Timestamp.class)).isEqualTo(first);
        assertThat(read(call(who(org, Role.COORDINATOR, UUID.randomUUID()), null)).path("open").asBoolean()).isFalse();

        assertThat(admin.queryForList("select distinct action from audit_log where action like 'onboarding.%' order by action", String.class))
                .containsExactly("onboarding.concluded", "onboarding.deferred", "onboarding.step_saved", "onboarding.step_skipped");
    }

    @Test
    @DisplayName("RF-CAD-04: CA4: etapa fora de 1 a 7 ou ação desconhecida responde 400 e nada muda")
    void invalid() throws Exception {
        AccountPrincipal p = who(born(), Role.COORDINATOR, UUID.randomUUID());
        for (String body : new String[] {"{\"step\":0,\"action\":\"SAVE\"}", "{\"step\":8,\"action\":\"SAVE\"}", "{\"step\":7,\"action\":\"SKIP\"}",
                "{\"action\":\"SAVE\"}", "{\"step\":2}", "{\"step\":2,\"action\":\"ERASE\"}"}) {
            assertThat(call(p, body).getResponse().getStatus()).as(body).isEqualTo(400);
        }
        assertThat(admin.queryForObject("select current_step from onboarding", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-CAD-04: CA9: outros perfis recebem 403; outra organização não vê nem altera o andamento, nem pela RLS")
    void isolation() throws Exception {
        UUID org = born();
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT}) {
            AccountPrincipal p = who(org, role, UUID.randomUUID());
            assertThat(call(p, null).getResponse().getStatus()).as(role.name()).isEqualTo(403);
            assertThat(call(p, "{\"step\":2,\"action\":\"SAVE\"}").getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        UUID other = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Outra')", other);
        assertThat(read(call(who(other, Role.COORDINATOR, UUID.randomUUID()), null)).path("available").asBoolean()).isFalse();
        int changed = transactions.provision(other, () -> jdbc.sql("update onboarding set current_step = 3 where organization_id = :o").param("o", org).update());
        assertThat(changed).isZero();
        assertThat(admin.queryForObject("select current_step from onboarding", Integer.class)).isEqualTo(1);
    }
}
