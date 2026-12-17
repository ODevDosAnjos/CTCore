package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.isolation.OrganizationTransactions;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RF-CAD-03 (issue 148): a ativação cria a organização uma vez só, com conta, vínculo, assinatura e cupom; isolamento entre organizações. */
class SignupActivationIT extends SignupBase {
    @Autowired SignupActivation activation;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;

    @Test
    @DisplayName("RF-CAD-03: CA6: e-mail com conta mantém a senha e só ganha o vínculo; sem conta, a conta nasce ativa com o hash do cadastro")
    void accounts() throws Exception {
        admin.update("insert into account (email, name, password_hash, status) values ('maria@exemplo.test', 'Maria Antiga', 'hash-antigo', 'ACTIVE')");
        UUID id = confirmedSignup(null);
        assertThat(read(pay(id, "k", payBody("CREDIT_CARD", cardOk()))).path("status").asText()).isEqualTo("PAID");
        assertThat(count("account")).isEqualTo(1);
        assertThat(admin.queryForObject("select password_hash from account", String.class)).isEqualTo("hash-antigo");
        assertThat(count("account_link")).isEqualTo(1);

        truncateCascade(admin, "signup", "organization", "account");
        UUID fresh = confirmedSignup(null);
        String hash = admin.queryForObject("select password_hash from signup where id = ?", String.class, fresh);
        assertThat(hash).isNotBlank();
        pay(fresh, "k", payBody("CREDIT_CARD", cardOk()));
        var account = admin.queryForMap("select status, password_hash from account");
        assertThat(account).containsEntry("status", "ACTIVE").containsEntry("password_hash", hash);
        assertThat(admin.queryForObject("select password_hash from signup", String.class)).isNull();
        assertThat(admin.queryForObject("select account_id is not null and organization_id is not null and activated_at is not null from signup", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("RF-CAD-03: CA7: o desconto do cupom gasta um ciclo e o uso conta para outro documento")
    void couponUse() throws Exception {
        coupon("PROMO", "PERCENT", 20, null, 1, true);
        UUID id = confirmedSignup("PROMO");
        pay(id, "k", payBody("CREDIT_CARD", cardOk()));
        assertThat(admin.queryForObject("select cycles_used from subscription_discount where source = 'COUPON'", Integer.class)).isEqualTo(1);
        assertThat(admin.queryForObject("select discount_cents from subscription_invoice", Long.class)).isEqualTo(3000);
        assertThat(admin.queryForObject("select reason from coupon_check('PROMO', '52998224725', current_date)", String.class)).isEqualTo("EXHAUSTED");
    }

    @Test
    @DisplayName("RF-CAD-03: CA12: duas ativações ao mesmo tempo deixam uma só organização e uma só fatura")
    void race() throws Exception {
        UUID id = confirmedSignup(null);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<UUID> task = () -> activation.activate(id, null, "127.0.0.1");
            var a = pool.submit(task);
            var b = pool.submit(task);
            assertThat(a.get()).isEqualTo(b.get());
        } finally {
            pool.shutdownNow();
        }
        assertThat(count("organization")).isEqualTo(1);
        assertThat(count("subscription_invoice")).isEqualTo(1);
        assertThat(count("account_link")).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-CAD-03: CA14: só a organização nova ganha linhas e outra organização não vê a assinatura nem a fatura criadas")
    void isolation() throws Exception {
        UUID other = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Outra')", other);
        long before = admin.queryForObject("select (select count(*) from unit where organization_id = ?) + (select count(*) from account_link where organization_id = ?)", Long.class, other, other);
        pay(confirmedSignup(null), "k", payBody("CREDIT_CARD", cardOk()));
        UUID created = admin.queryForObject("select id from organization where id <> ?", UUID.class, other);
        assertThat(admin.queryForObject("select (select count(*) from unit where organization_id = ?) + (select count(*) from account_link where organization_id = ?)", Long.class, other, other))
                .isEqualTo(before);
        assertThat(admin.queryForObject("select count(*) from subscription where organization_id = ?", Long.class, other)).isZero();
        long seen = transactions.provision(other, () -> jdbc.sql("select (select count(*) from subscription) + (select count(*) from subscription_invoice) "
                + "+ (select count(*) from unit where organization_id = :o)").param("o", created).query(Long.class).single());
        assertThat(seen).isZero();
    }
}
