package br.com.ctcore.batch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.batch.BatchRequests.Action;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RNF-12 (issue 1279): o id do pedido em lote, com o hash do corpo, por organização. */
class BatchRequestsIT extends OrganizationBase {
    record Out(int done) {}

    @Autowired BatchRequests batches;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;

    private AccountPrincipal account(Tenant t) {
        AccountPrincipal p = who(t, Role.ADMINISTRATOR);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa Sintética', 'ACTIVE')", p.accountId(), "batch-" + p.accountId() + "@example.com");
        return p;
    }

    /** Começa o pedido e, se for novo, termina com {@code result}, tudo numa transação. */
    private Optional<Out> run(AccountPrincipal who, UUID id, Action action, String hash, int result) {
        try (var ignored = OrganizationContext.open(who)) {
            return transactions.execute(() -> {
                Optional<Out> done = batches.begin(who.organizationId(), id, action, hash, who.accountId(), Out.class);
                if (done.isEmpty()) batches.finish(who.organizationId(), id, new Out(result));
                return done;
            });
        }
    }

    private long rows() {
        return adminJdbc().queryForObject("select count(*) from batch_request", Long.class);
    }

    @Test
    @DisplayName("RNF-12: a primeira vez segue; a repetição devolve o resultado gravado; outro corpo ou outra ação é 409")
    void repeats() {
        var who = account(tenant());
        UUID id = UUID.randomUUID();
        String hash = batches.hash(Action.PAYMENTS, "a", 1);
        assertThat(run(who, id, Action.PAYMENTS, hash, 3)).isEmpty();
        assertThat(run(who, id, Action.PAYMENTS, hash, 9)).contains(new Out(3));
        assertThatThrownBy(() -> run(who, id, Action.PAYMENTS, batches.hash(Action.PAYMENTS, "a", 2), 9)).isInstanceOf(ApiStatusException.class).hasMessage("CONFLICT");
        assertThatThrownBy(() -> run(who, id, Action.ONE_OFF_CHARGES, hash, 9)).isInstanceOf(ApiStatusException.class).hasMessage("CONFLICT");
        assertThat(rows()).isEqualTo(1);
    }

    @Test
    @DisplayName("RNF-12: o mesmo id em outra organização não colide e a RLS esconde a linha da primeira")
    void perOrganization() {
        Tenant a = tenant(), b = tenant();
        var adminA = account(a);
        var adminB = account(b);
        UUID id = UUID.randomUUID();
        String hash = batches.hash("x");
        assertThat(run(adminA, id, Action.PAYMENTS, hash, 1)).isEmpty();
        try (var ignored = OrganizationContext.open(adminB)) {
            assertThat(transactions.execute(() -> jdbc.sql("select count(*) from batch_request").query(Long.class).single())).isZero();
        }
        assertThat(run(adminB, id, Action.PAYMENTS, hash, 2)).isEmpty();
        assertThat(rows()).isEqualTo(2);
    }

    @Test
    @DisplayName("RNF-13: a transação que volta leva a linha junto e o mesmo id serve de novo")
    void rollbackFreesTheId() {
        var who = account(tenant());
        UUID id = UUID.randomUUID();
        try (var ignored = OrganizationContext.open(who)) {
            assertThatThrownBy(() -> transactions.execute(() -> {
                batches.begin(who.organizationId(), id, Action.PAYMENTS, batches.hash("first"), who.accountId(), Out.class);
                throw new IllegalStateException("lote recusado");
            })).isInstanceOf(IllegalStateException.class);
        }
        assertThat(rows()).isZero();
        assertThat(run(who, id, Action.PAYMENTS, batches.hash("corrected"), 1)).isEmpty();
    }

    @Test
    @DisplayName("RNF-12: o hash separa os valores, inclusive nulos")
    void canonicalHash() {
        assertThat(batches.hash("a,b", null)).isNotEqualTo(batches.hash("a", "b")).isEqualTo(batches.hash("a,b", null)).hasSize(64);
    }
}
