package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Issue 1279 (T6): isolamento entre organizações, unidades e perfis da cobrança avulsa em grupo, no código e na RLS. */
class OneOffBatchIsolationIT extends OneOffBatchBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;

    @Test
    @DisplayName("Professor, Aluno e Responsável recebem 403 e quem não tem sessão, 401")
    void profiles() throws Exception {
        Tenant t = tenant();
        String body = body(UUID.randomUUID(), t.unitId(), null, enrolled(t, "Ana Alves", "1990-01-01"));
        ok(post(body, null), 401);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) assertThat(post(body, account(t, role)).getStatus()).as(role.name()).isEqualTo(403);
        nothingStored();
    }

    @Test
    @DisplayName("Outra academia e unidade fora do alcance recebem 404, inclusive com um único aluno alheio no meio da lista")
    void outOfReach() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID mine = enrolled(a, "Ana Alves", "1990-01-01"), theirs = enrolled(b, "Nome Que Nao Sai", "1990-01-01");
        var adminA = account(a, Role.ADMINISTRATOR);
        var adminB = account(b, Role.ADMINISTRATOR);

        var mixed = post(body(UUID.randomUUID(), a.unitId(), null, mine, theirs), adminA);
        ok(mixed, 404);
        assertThat(mixed.getContentAsString()).doesNotContain("Nome Que Nao Sai").doesNotContain(theirs.toString());
        ok(post(body(UUID.randomUUID(), a.unitId(), null, mine), adminB), 404);
        ok(post(body(UUID.randomUUID(), b.unitId(), null, mine), adminB), 404);
        ok(post(body(UUID.randomUUID(), a.unitId(), null, mine), account(b, Role.COORDINATOR)), 404);
        var elsewhere = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), a.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa', 'ACTIVE')", elsewhere.accountId(), "act-" + elsewhere.accountId() + "@example.com");
        ok(post(body(UUID.randomUUID(), a.unitId(), null, mine), elsewhere), 404);
        nothingStored();
    }

    @Test
    @DisplayName("A RLS esconde o pedido de uma organização da outra")
    void rowLevelSecurity() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID request = UUID.randomUUID();
        ok(post(body(request, a.unitId(), null, enrolled(a, "Ana Alves", "1990-01-01")), account(a, Role.ADMINISTRATOR)), 201);
        try (var ignored = OrganizationContext.open(account(b, Role.ADMINISTRATOR))) {
            assertThat(transactions.execute(() -> jdbc.sql("select count(*) from batch_request where id = :id").param("id", request).query(Long.class).single())).isZero();
        }
        assertThat(count("select count(*) from batch_request where id = ?", request)).isEqualTo(1);
    }
}
