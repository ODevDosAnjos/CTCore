package br.com.ctcore.support;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RF-AJU-05 (issue 134): profiles that cannot open a ticket and isolation between organizations. */
class SupportTicketIsolationIT extends SupportTicketBase {
    @Autowired JdbcClient runtime;
    @Autowired OrganizationTransactions transactions;

    @Test
    @DisplayName("RN-SUP-03: CA6: Aluno e Responsável recebem 403, o modo suporte é recusado, sem sessão 401; nada é gravado")
    void profiles() throws Exception {
        var t = tenant();
        for (Role role : new Role[] {Role.STUDENT, Role.GUARDIAN}) assertThat(post(body("/", null, null), staff(t, role)).getStatus()).as(role.name()).isEqualTo(403);
        var support = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), null, t.orgId(), Role.COORDINATOR, Set.of(), true);
        var r = post(body("/", null, null), support);
        assertThat(r.getStatus()).isEqualTo(403);
        assertThat(r.getContentAsString()).contains("SUPPORT_ACTION_FORBIDDEN");
        assertThat(post(body("/", null, null), null).getStatus()).isEqualTo(401);
        assertThat(count("select count(*) from support_ticket")).isZero();
    }

    @Test
    @DisplayName("RN-ORG-02: CA5: o chamado da organização A não aparece no contexto da B nem sem contexto; a organização é a da sessão")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        var id = ok(post("{\"screen\":\"/\",\"organizationId\":\"" + b.orgId() + "\"}", staff(a, Role.COORDINATOR)), 201).get("id").asText();
        assertThat(count("select count(*) from support_ticket where id = ?::uuid and organization_id = ?", id, a.orgId())).isOne();
        assertThat(visible()).isZero();
        assertThat(transactions.provision(b.orgId(), this::visible)).isZero();
        assertThat(transactions.provision(a.orgId(), this::visible)).isOne();
    }

    private int visible() {
        return runtime.sql("select count(*) from support_ticket").query(Integer.class).single();
    }
}
