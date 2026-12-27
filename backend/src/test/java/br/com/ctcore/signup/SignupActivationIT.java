package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountService;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.identity.InviteService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.sql.Connection;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/** RF-CAD-03 (issue 148): a ativação cria a organização uma vez só, com conta, vínculo, assinatura e cupom; isolamento entre organizações. */
class SignupActivationIT extends SignupBase {
    @Autowired SignupActivation activation;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;
    @Autowired AccountService accounts;
    @Autowired InviteService invites;
    @Autowired Outbox outbox;
    final UUID other = UUID.randomUUID();

    /** Convite de outra academia para um e-mail sem conta: a conta nasce convidada, sem senha (RN-ACE-07). */
    private InviteService.Issued invited(String email) {
        admin.update("insert into organization (id, name) values (?, 'Outra Academia')", other);
        return invites.invite(Inviter.system(), other, email, "Maria Convidada", Role.STUDENT, Set.of(), LocalDate.of(1990, 1, 1));
    }

    private Map<String, Object> account() {
        return admin.queryForMap("select status, password_hash, password_changed_at, name, phone from account");
    }

    private String audited(String key) {
        return admin.queryForObject("select after_data->>? from audit_log where action = 'organization.created'", String.class, key);
    }

    private int accept(InviteService.Issued invite, String password) throws Exception {
        return post("/api/v1/auth/invitations/" + invite.code() + "/accept", Map.of("password", password)).getResponse().getStatus();
    }

    @ParameterizedTest(name = "convite {0}")
    @ValueSource(strings = {"PENDING", "EXPIRED", "CANCELED", "NONE"})
    @DisplayName("RN-CAD-03 (issue 1175): CA1: quem tinha conta convidada, sem senha, paga e entra com a senha do cadastro; o convite da outra academia fica como estava")
    void passwordlessAccountEnters(String invite) throws Exception {
        if (invite.equals("NONE")) {
            admin.update("insert into account (email, name, status) values ('Maria@Exemplo.test', 'Maria Convidada', 'INVITED')");
        } else {
            var issued = invited("Maria@Exemplo.test");
            if (invite.equals("CANCELED")) invites.cancel(Inviter.system(), other, issued.linkId());
            if (invite.equals("EXPIRED")) clock.now = clock.now.plus(Duration.ofDays(8));
        }
        String theirs = "select string_agg(concat_ws('|', l.status, i.used_at, i.canceled_at), ',') from account_link l join account_invite i on i.link_id = l.id where l.role = 'STUDENT'";
        String before = admin.queryForObject(theirs, String.class);
        UUID id = confirmedSignup(null);
        assertThat(account()).containsEntry("status", "INVITED").containsEntry("password_hash", null); // só o pagamento muda a conta
        assertThat(login("maria@exemplo.test", PASSWORD)).isEqualTo(401);
        paidByCard(id, "k");
        assertThat(count("account")).isEqualTo(1);
        assertThat(account()).containsEntry("status", "ACTIVE");
        assertThat(account().get("password_changed_at")).isNotNull();
        assertThat(login("maria@exemplo.test", PASSWORD)).isEqualTo(200);
        assertThat(admin.queryForObject(theirs, String.class)).isEqualTo(before);
        assertThat(audited("accountActivated")).isEqualTo("true");
        assertThat(admin.queryForObject("select count(*) from audit_log where after_data::text like '%$argon2%'", Long.class)).isZero();
    }

    @Test
    @DisplayName("RN-CAD-03 (issue 1175): CA2: o convite de outra academia que chega entre o cadastro e o pagamento não deixa a pessoa de fora")
    void invitedBetweenSignupAndPayment() throws Exception {
        UUID id = confirmedSignup(null);
        invited("maria@exemplo.test");
        paidByCard(id, "k");
        assertThat(count("account")).isEqualTo(1);
        assertThat(login("maria@exemplo.test", PASSWORD)).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-CAD-03, RN-ACE-07 (issue 1175): CA3: o convite da outra academia continua pendente, recusa senha errada e é aceito com a senha do cadastro")
    void otherInviteIsAcceptedWithTheSignupPassword() throws Exception {
        var invite = invited("maria@exemplo.test");
        paidByCard(confirmedSignup(null), "k");
        String link = "select status from account_link where id = '" + invite.linkId() + "'";
        assertThat(admin.queryForObject(link, String.class)).isEqualTo("PENDING");
        Object hash = account().get("password_hash");
        assertThat(accept(invite, "Outra1senha")).isEqualTo(401);
        assertThat(admin.queryForObject(link, String.class)).isEqualTo("PENDING");
        assertThat(accept(invite, PASSWORD)).isEqualTo(200);
        assertThat(admin.queryForObject(link, String.class)).isEqualTo("ACTIVE");
        assertThat(account().get("password_hash")).isEqualTo(hash);
    }

    @Test
    @DisplayName("RN-CAD-03 (issue 1175): CA4: conta com senha fica intacta, também quando a senha nasceu do convite aceito entre o cadastro e o pagamento")
    void accountWithPasswordIsUntouched() throws Exception {
        admin.update("insert into account (email, name, phone, password_hash, password_changed_at, status) "
                + "values ('maria@exemplo.test', 'Maria Antiga', '11900000000', 'hash-antigo', '2026-01-02T03:04:05Z', 'ACTIVE')");
        var before = account();
        UUID id = confirmedSignup(null);
        assertThat(admin.queryForObject("select password_hash from signup", String.class)).isNull();
        paidByCard(id, "k");
        assertThat(account()).isEqualTo(before);
        assertThat(audited("accountActivated")).isEqualTo("false");

        clean();
        var invite = invited("maria@exemplo.test");
        UUID late = confirmedSignup(null);
        assertThat(accept(invite, "Outra1senha")).isEqualTo(200);
        var accepted = account();
        paidByCard(late, "k");
        assertThat(account()).isEqualTo(accepted);
        assertThat(login("maria@exemplo.test", PASSWORD)).isEqualTo(401);
        assertThat(login("maria@exemplo.test", "Outra1senha")).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-CAD-03 (issue 1175): CA5: sem o e-mail confirmado, nem a ativação grava a senha na conta")
    void unconfirmedEmailWritesNothing() throws Exception {
        invited("maria@exemplo.test");
        var before = account();
        UUID id = UUID.fromString(read(post("/api/v1/public/signup", body())).path("signupId").asText());
        assertThat(pay(id, "k", payBody()).getResponse().getStatus()).isEqualTo(409);
        activation.activate(id, null, "127.0.0.1");
        assertThat(account()).isEqualTo(before);
        assertThat(audited("accountActivated")).isEqualTo("false");
    }

    @Test
    @DisplayName("RN-CAD-03 (issue 1175): a senha entra na mesma transação em que a academia nasce: ativação que falha não deixa nada na conta")
    void passwordGoesBackWithTheOrganization() throws Exception {
        invited("maria@exemplo.test");
        var before = account();
        UUID id = confirmedSignup(null);
        var unknownMethod = new SignupActivation.Paid(UUID.randomUUID(), "NENHUM", "pagamento-ficticio", LocalDate.of(2026, 12, 16), false,
                OffsetDateTime.parse("2026-12-16T15:00:00Z"));
        assertThatThrownBy(() -> activation.activate(id, unknownMethod, null)).isInstanceOf(DataIntegrityViolationException.class);
        assertThat(admin.queryForList("select name from organization", String.class)).containsExactly("Outra Academia");
        assertThat(account()).isEqualTo(before);
        assertThat(admin.queryForObject("select activated_at is null and password_hash is not null from signup", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("RN-CAD-03 (issue 1175): conta sem senha desativada depois do cadastro: a ativação é recusada e a conta não ganha senha nem vínculo")
    void deactivatedAccountIsRefused() throws Exception {
        admin.update("insert into account (email, name, status) values ('maria@exemplo.test', 'Maria', 'INVITED')");
        UUID id = confirmedSignup(null);
        assertThat(admin.queryForObject("select password_hash from signup", String.class)).isNotNull();
        admin.update("update account set status = 'DEACTIVATED'");
        var before = account();
        assertThatThrownBy(() -> activation.activate(id, null, "127.0.0.1"))
                .isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(ErrorCode.SIGNUP_ACCOUNT_UNAVAILABLE));
        assertThat(account()).isEqualTo(before);
        assertThat(count("organization") + count("account_link")).isZero();
    }

    @Test
    @DisplayName("RN-CAD-03 (issue 1175): a primeira senha só entra em conta do mesmo e-mail, que nunca teve senha e não foi desativada, e uma vez só")
    void firstPasswordGuards() {
        UUID invited = UUID.randomUUID(), withPassword = UUID.randomUUID(), deactivated = UUID.randomUUID();
        admin.update("insert into account (id, email, password_hash, status) values (?, 'convidada@exemplo.test', null, 'INVITED'), (?, 'antiga@exemplo.test', 'hash-antigo', 'ACTIVE'), "
                + "(?, 'desativada@exemplo.test', null, 'DEACTIVATED')", invited, withPassword, deactivated);
        String all = "select string_agg(concat_ws('|', email, status, password_hash, password_changed_at), ',' order by email) from account";
        String before = admin.queryForObject(all, String.class);
        assertThat(accounts.firstPassword(withPassword, "antiga@exemplo.test", "hash-novo")).isFalse();
        assertThat(accounts.firstPassword(deactivated, "desativada@exemplo.test", "hash-novo")).isFalse();
        assertThat(accounts.firstPassword(invited, "outra@exemplo.test", "hash-novo")).isFalse();
        assertThat(admin.queryForObject(all, String.class)).isEqualTo(before);
        assertThat(accounts.firstPassword(invited, " Convidada@Exemplo.test ", "hash-novo")).isTrue();
        assertThat(accounts.firstPassword(invited, "convidada@exemplo.test", "hash-outro")).isFalse();
        assertThat(admin.queryForMap("select status, password_hash from account where id = ?", invited)).containsEntry("status", "ACTIVE").containsEntry("password_hash", "hash-novo");
    }

    @Test
    @DisplayName("RN-CAD-03, RN-ACE-14 (issue 1175): cadastro aberto antes desta versão, sem a senha guardada: a conta fica ativa e “Esqueci minha senha” manda o link")
    void olderSignupWithoutHash() throws Exception {
        invited("maria@exemplo.test");
        UUID id = confirmedSignup(null);
        admin.update("update signup set password_hash = null where id = ?", id);
        paidByCard(id, "k");
        assertThat(account()).containsEntry("status", "ACTIVE").containsEntry("password_hash", null).containsEntry("password_changed_at", null);
        outbox.clear();
        post("/api/v1/auth/password-reset", Map.of("email", "maria@exemplo.test", "challengeToken", "t"));
        assertThat(outbox.list()).hasSize(1);
        assertThat(outbox.list().get(0).content()).contains("/redefinir-senha/").doesNotContain("/convite/");
    }

    @Test
    @DisplayName("RF-CAD-03: CA6: e-mail com conta mantém a senha e só ganha o vínculo; sem conta, a conta nasce ativa com o hash do cadastro")
    void accounts() throws Exception {
        admin.update("insert into account (email, name, password_hash, status) values ('maria@exemplo.test', 'Maria Antiga', 'hash-antigo', 'ACTIVE')");
        UUID id = confirmedSignup(null);
        paidByCard(id, "k");
        assertThat(count("account")).isEqualTo(1);
        assertThat(admin.queryForObject("select password_hash from account", String.class)).isEqualTo("hash-antigo");
        assertThat(count("account_link")).isEqualTo(1);

        truncateCascade(admin, "signup", "organization", "account");
        UUID fresh = confirmedSignup(null);
        String hash = admin.queryForObject("select password_hash from signup where id = ?", String.class, fresh);
        assertThat(hash).isNotBlank();
        paidByCard(fresh, "k");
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
        paidByCard(id, "k");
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

    /** Ativa e devolve o que aconteceu: ACTIVATED ou o motivo da recusa. */
    private String outcome(UUID signup) {
        try {
            activation.activate(signup, null, "127.0.0.1");
            return "ACTIVATED";
        } catch (ApiStatusException e) {
            return e.code.name();
        }
    }

    /** Espera a sessão da aplicação parar numa trava do banco. */
    private void awaitLock(CompletableFuture<?> running, String waiting) throws Exception {
        for (int i = 0; admin.queryForObject("select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock' and query like ?", Integer.class, waiting) == 0; i++) {
            assertThat(running.isDone()).as("a ativação deveria esperar a outra").isFalse();
            assertThat(i).as("a ativação deveria esperar a outra").isLessThan(400);
            Thread.sleep(50);
        }
    }

    @Test
    @DisplayName("RN-CAD-02 (issue 1175): CA11: duas ativações do mesmo documento ao mesmo tempo: uma cria a organização e a outra é recusada")
    void sameDocumentAtTheSameTime() throws Exception {
        UUID first = confirmedSignup(null);
        UUID second = confirmedSignup(DOCUMENT, "joana@exemplo.test", "Segunda Academia", null);
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var running = List.of(first, second).stream().map(id -> pool.submit(() -> {
                start.await();
                return outcome(id);
            })).toList();
            start.countDown();
            assertThat(List.of(running.get(0).get(), running.get(1).get())).containsExactlyInAnyOrder("ACTIVATED", "SIGNUP_DOCUMENT_EXISTS");
        } finally {
            pool.shutdownNow();
        }
        // A academia do próprio cadastro não conta: quem clica em "Pagar" no instante em que o aviso ativa não lê que o documento já existe.
        UUID activated = admin.queryForObject("select id from signup where activated_at is not null", UUID.class);
        assertThat(activation.refusal(activated)).isEmpty();
        assertThat(count("organization")).isEqualTo(1);
        assertThat(count("subscription_invoice")).isEqualTo(1);
        assertThat(count("account_link")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-CAD-02 (issue 1175): CA11: a segunda ativação espera a primeira acabar e só então confere o documento; outro documento não espera")
    void waitsForTheSameDocument() throws Exception {
        UUID second = confirmedSignup(null);
        UUID otherDocument = confirmedSignup("52998224725", "clara@exemplo.test", "Academia da Clara", null);
        try (Connection first = admin.getDataSource().getConnection()) { // a primeira ativação, ainda sem commit
            first.setAutoCommit(false);
            try (var lock = first.prepareStatement("select pg_advisory_xact_lock(hashtext('signup.document:' || ?))");
                    var born = first.prepareStatement("insert into organization (name, holder_document) values ('Primeira Academia', ?)")) {
                lock.setString(1, DOCUMENT);
                lock.execute();
                born.setString(1, DOCUMENT);
                born.executeUpdate();
            }
            assertThat(outcome(otherDocument)).isEqualTo("ACTIVATED");
            var running = CompletableFuture.supplyAsync(() -> outcome(second));
            awaitLock(running, "%pg_advisory_xact_lock%");
            first.commit();
            assertThat(running.get()).isEqualTo("SIGNUP_DOCUMENT_EXISTS");
        }
        assertThat(admin.queryForList("select name from organization order by name", String.class)).containsExactly("Academia da Clara", "Primeira Academia");
    }

    @Test
    @DisplayName("RN-CAD-08 (issue 1175): CA13: a fatura zerada espera quem está usando o cupom e só então confere o limite: o último uso não sai duas vezes")
    void freeInvoiceWaitsForTheCoupon() throws Exception {
        coupon("TUDO", "PERCENT", 100, null, 1, true);
        UUID second = confirmedSignup("TUDO");
        try (Connection connection = admin.getDataSource().getConnection()) { // a primeira ativação, ainda sem commit
            connection.setAutoCommit(false);
            JdbcTemplate first = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
            first.queryForList("select id from coupon for no key update");
            usage(first, "TUDO", "52998224725", true);
            var running = CompletableFuture.supplyAsync(() -> outcome(second));
            awaitLock(running, "%coupon%for no key update%");
            connection.commit();
            assertThat(running.get()).isEqualTo("COUPON_INVALID");
        }
        assertThat(uses("TUDO")).isEqualTo(1);
        assertThat(count("organization")).isEqualTo(1);
        assertThat(count("account")).isZero();
        assertThat(admin.queryForObject("select activated_at is null from signup", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("RF-CAD-03: CA14: só a organização nova ganha linhas e outra organização não vê a assinatura nem a fatura criadas")
    void isolation() throws Exception {
        UUID other = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Outra')", other);
        long before = admin.queryForObject("select (select count(*) from unit where organization_id = ?) + (select count(*) from account_link where organization_id = ?)", Long.class, other, other);
        paidByCard(confirmedSignup(null), "k");
        UUID created = admin.queryForObject("select id from organization where id <> ?", UUID.class, other);
        assertThat(admin.queryForObject("select (select count(*) from unit where organization_id = ?) + (select count(*) from account_link where organization_id = ?)", Long.class, other, other))
                .isEqualTo(before);
        assertThat(admin.queryForObject("select count(*) from subscription where organization_id = ?", Long.class, other)).isZero();
        long seen = transactions.provision(other, () -> jdbc.sql("select (select count(*) from subscription) + (select count(*) from subscription_invoice) "
                + "+ (select count(*) from unit where organization_id = :o)").param("o", created).query(Long.class).single());
        assertThat(seen).isZero();
    }
}
