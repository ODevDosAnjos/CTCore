package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.integration.Outbox;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE-31 (#1285): the computer where the password alone is enough for 7 days, and everything that ends it. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class TrustedComputerIT extends AuthBase {
    static final String EMAIL = "ana@x.com";
    static final String OTHER = "bia@x.com";
    static final String NEW_PASSWORD = "Novasenha1";
    static final String LOGIN = "/api/v1/auth/login";
    static final String STEP2 = "/api/v1/auth/login/two-factor";
    static final String SESSION = "/api/v1/auth/session";
    static final String SESSIONS = "/api/v1/auth/sessions";

    @Autowired AccountService accounts;
    @Autowired InviteService invites;
    @Autowired HikariDataSource pool;
    @Autowired AccountTransactions accountTx;
    @Autowired org.springframework.jdbc.core.simple.JdbcClient jdbc;
    @Autowired TrustedComputerCleanupJob cleanup;

    UUID id;
    UUID orgA;
    byte[] secret;

    /** What a login that asked to trust the computer leaves in the browser. */
    record Trusted(Cookie session, Cookie computer) {}

    void setUpAccount() {
        id = account(EMAIL);
        orgA = org("Alfa");
        link(id, orgA, "ADMINISTRATOR", "ACTIVE");
        secret = enableTwoFactor(id, EMAIL);
        secrets.remove(EMAIL);
    }

    MvcResult call(String url, Object body, String agent, Cookie... cookies) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.post(url).header("User-Agent", agent);
        if (cookies.length > 0) request.cookie(cookies);
        return send(request, body, null).andReturn();
    }

    MvcResult signIn(String email, String password, Cookie... cookies) throws Exception {
        return call(LOGIN, Map.of("email", email, "password", password, "challengeToken", "t"), NewAccessIT.CHROME, cookies);
    }

    MvcResult step2(String ticket, byte[] totp, boolean trust, Cookie... cookies) throws Exception {
        return call(STEP2, Map.of("ticket", ticket, "code", nextCode(totp), "trustComputer", trust), NewAccessIT.CHROME, cookies);
    }

    /** The answer of who still owes the code: 200 with the ticket, and no cookie of session or of trust. */
    String asksCode(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        assertThat(body(r).path("twoFactorRequired").asBoolean()).isTrue();
        assertThat(r.getResponse().getHeaders("Set-Cookie")).noneMatch(c -> c.startsWith("SESSION=") || c.startsWith("TRUSTED_"));
        assertThat(body(r).has("account")).isFalse();
        return body(r).path("ticket").asText();
    }

    Cookie entered(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        assertThat(body(r).has("account")).as(r.getResponse().getContentAsString()).isTrue();
        Cookie session = r.getResponse().getCookie("SESSION");
        assertThat(session).isNotNull();
        return session;
    }

    Trusted trust(UUID account, String email, byte[] totp, Cookie... cookies) throws Exception {
        MvcResult r = step2(asksCode(signIn(email, PASSWORD)), totp, true, cookies);
        Cookie session = entered(r);
        Cookie computer = r.getResponse().getCookie(TrustedComputerCookie.name(account));
        assertThat(computer).isNotNull();
        return new Trusted(session, new Cookie(computer.getName(), computer.getValue()));
    }

    Trusted trust() throws Exception {
        return trust(id, EMAIL, secret);
    }

    long rows(UUID account) {
        return count("select count(*) from account_trusted_computer where account_id = ?", account);
    }

    long sessionRows() {
        return count("select count(*) from account_session");
    }

    int status(Cookie session) throws Exception {
        return get(SESSION, session).andReturn().getResponse().getStatus();
    }

    String resetLink(String email) throws Exception {
        assertThat(post("/api/v1/auth/password-reset", Map.of("email", email, "challengeToken", "t"), null).andReturn().getResponse().getStatus()).isEqualTo(200);
        List<Outbox.Message> mails = outbox.list();
        Matcher m = Pattern.compile("redefinir-senha/(\\S+)").matcher(mails.get(mails.size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    UUID otherSession() {
        UUID session = UUID.randomUUID();
        admin.update("insert into account_session (id, account_id, token_hash, expires_at) values (?, ?, ?, '2027-01-01T00:00:00Z')",
                session, id, Codes.hash("outra-" + session));
        return session;
    }

    int change(Cookie session) throws Exception {
        return post("/api/v1/auth/password", Map.of("currentPassword", PASSWORD, "newPassword", NEW_PASSWORD), session).andReturn().getResponse().getStatus();
    }

    /** RF-PNL-14: the platform Owner turns the two-step off; the password falls with it. */
    void supportTurnsOff() throws Exception {
        String email = "dono@plataforma.test";
        UUID owner = account(email);
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", owner);
        enableTwoFactor(owner, email);
        Cookie session = sessionOf(email);
        String token = body(post("/api/v1/auth/reauth", Map.of("action", "RESET_TWO_FACTOR", "password", PASSWORD, "code", nextCode(secrets.get(email))), session)
                .andReturn()).path("reauthToken").asText();
        MvcResult r = send(MockMvcRequestBuilders.post("/api/v1/platform/accounts/" + id + "/two-factor/reset").header("X-Reauth-Token", token),
                Map.of("reason", "DEVICE_LOST", "documentKind", "CNH"), session).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(204);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"change-password", "reset-link", "disable", "replace", "end-others", "end-one", "deactivate", "support"})
    @DisplayName("RN-ACE-31: cada evento encerra a confiança na hora, e o bilhete aberto antes dele não termina o login nem confia depois")
    void eventEndsTheTrust(String event) throws Exception {
        setUpAccount();
        Trusted before = trust();
        entered(signIn(EMAIL, PASSWORD, before.computer()));
        Cookie session = entered(signIn(EMAIL, PASSWORD, before.computer()));
        String open = asksCode(signIn(EMAIL, PASSWORD));
        String password = PASSWORD;
        byte[] current = secret;

        switch (event) {
            case "change-password" -> {
                assertThat(change(session)).isEqualTo(204);
                password = NEW_PASSWORD;
            }
            case "reset-link" -> {
                MvcResult r = call("/api/v1/auth/password-reset/" + resetLink(EMAIL), Map.of("password", NEW_PASSWORD), NewAccessIT.CHROME, before.computer());
                asksCode(r);
                assertThat(body(r).path("canTrustComputer").asBoolean()).isTrue();
                password = NEW_PASSWORD;
            }
            case "disable" -> {
                assertThat(send(MockMvcRequestBuilders.delete("/api/v1/auth/two-factor"), Map.of("password", PASSWORD, "code", nextCode(secret)), session)
                        .andReturn().getResponse().getStatus()).isEqualTo(204);
                current = enableTwoFactor(id, EMAIL);
                secrets.remove(EMAIL);
            }
            case "replace" -> {
                MvcResult r = post("/api/v1/auth/two-factor/replace", Map.of("password", PASSWORD, "code", nextCode(secret)), session).andReturn();
                assertThat(r.getResponse().getStatus()).isEqualTo(200);
                current = Base32.decode(body(r).path("secret").asText());
                assertThat(rows(id)).as("o aparelho só muda na confirmação").isEqualTo(1);
                assertThat(post("/api/v1/auth/two-factor/replace/confirm", Map.of("code", nextCode(current)), session).andReturn().getResponse().getStatus())
                        .isEqualTo(204);
            }
            case "end-others" -> assertThat(delete(SESSIONS, session).andReturn().getResponse().getStatus()).isEqualTo(204);
            case "end-one" -> assertThat(delete(SESSIONS + "/" + otherSession(), session).andReturn().getResponse().getStatus()).isEqualTo(204);
            case "deactivate" -> {
                accounts.deactivate(id, new AuditActor(AuditActor.Type.ACCOUNT, id, null));
                admin.update("update account set status = 'ACTIVE' where id = ?", id);
            }
            default -> {
                supportTurnsOff();
                admin.update("update account set password_hash = ? where id = ?", passwordHash, id);
                current = enableTwoFactor(id, EMAIL);
                secrets.remove(EMAIL);
            }
        }

        assertThat(rows(id)).isZero();
        assertThat(shape(step2(open, current, true))).startsWith("401|TWO_FACTOR_TICKET_INVALID");
        assertThat(rows(id)).isZero();
        asksCode(signIn(EMAIL, password, before.computer()));
    }

    @Test
    @DisplayName("RN-ACE-31: encerrar uma sessão que não existe responde 404 e não encerra confiança nenhuma")
    void notFoundEndsNothing() throws Exception {
        setUpAccount();
        Trusted t = trust();
        assertThat(delete(SESSIONS + "/" + UUID.randomUUID(), t.session()).andReturn().getResponse().getStatus()).isEqualTo(404);
        assertThat(rows(id)).isEqualTo(1);
        entered(signIn(EMAIL, PASSWORD, t.computer()));
    }

    @Test
    @DisplayName("RN-ACE-31: o fim da confiança é da mesma transação: falha na troca de senha desfaz os dois, e código errado na troca de aparelho mantém")
    void sameTransaction() throws Exception {
        setUpAccount();
        Trusted t = trust();
        String open = asksCode(signIn(EMAIL, PASSWORD));
        otherSession();
        admin.execute("create function trusted_it_fail() returns trigger language plpgsql as $$ begin raise exception 'falha do teste'; end $$");
        admin.execute("create trigger trusted_it_fail before delete on account_session for each row execute function trusted_it_fail()");
        try {
            assertThat(change(t.session())).isGreaterThanOrEqualTo(500);
        } finally {
            admin.execute("drop trigger trusted_it_fail on account_session");
            admin.execute("drop function trusted_it_fail()");
        }
        assertThat(rows(id)).isEqualTo(1);
        assertThat(admin.queryForObject("select password_hash from account where id = ?", String.class, id)).isEqualTo(passwordHash);
        entered(step2(open, secret, false));

        Cookie session = entered(signIn(EMAIL, PASSWORD, t.computer()));
        assertThat(post("/api/v1/auth/two-factor/replace", Map.of("password", PASSWORD, "code", nextCode(secret)), session).andReturn().getResponse().getStatus())
                .isEqualTo(200);
        assertThat(post("/api/v1/auth/two-factor/replace/confirm", Map.of("code", "000000"), session).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(rows(id)).isEqualTo(1);
        entered(signIn(EMAIL, PASSWORD, t.computer()));
    }

    @Test
    @DisplayName("RN-ACE-31: a senha trocada enquanto o login pela confiança esperava a conta não deixa sessão")
    void passwordChangedWhileEntering() throws Exception {
        setUpAccount();
        Trusted t = trust();
        long sessions = sessionRows();
        pool.getHikariConfigMXBean().setMaximumPoolSize(4); // nos testes o pool é de uma conexão
        try (var flows = Executors.newSingleThreadExecutor(); Connection holder = adminJdbc().getDataSource().getConnection()) {
            holder.setAutoCommit(false);
            try (var st = holder.prepareStatement("select 1 from account where id = ? for update")) {
                st.setObject(1, id);
                assertThat(st.executeQuery().next()).isTrue();
            }
            Future<MvcResult> login = flows.submit(() -> signIn(EMAIL, PASSWORD, t.computer()));
            await("login parado na trava da conta").atMost(Duration.ofSeconds(20)).pollInterval(Duration.ofMillis(20))
                    .until(() -> login.isDone() || adminJdbc().queryForObject(
                            "select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'", Integer.class) >= 1);
            assertThat(login.isDone()).as("o login não esperou a trava").isFalse();
            try (var st = holder.prepareStatement("update account set password_hash = 'trocada' where id = ?")) {
                st.setObject(1, id);
                st.executeUpdate();
            }
            try (var st = holder.prepareStatement("delete from account_trusted_computer where account_id = ?")) {
                st.setObject(1, id);
                st.executeUpdate();
            }
            holder.commit();
            assertThat(shape(login.get(30, TimeUnit.SECONDS))).startsWith("401|INVALID_CREDENTIALS");
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
        assertThat(sessionRows()).isEqualTo(sessions);
    }

    @Test
    @DisplayName("RN-ACE-31, RN-ACE-23: a troca automática da sessão de gestão não é encerrar as sessões: a confiança continua e a sessão segue única")
    void singleManagementSessionKeepsTheTrust() throws Exception {
        setUpAccount();
        Trusted first = trust();
        MvcResult r = call(LOGIN, Map.of("email", EMAIL, "password", PASSWORD, "challengeToken", "t"), NewAccessIT.FIREFOX);
        Cookie second = entered(call(STEP2, Map.of("ticket", asksCode(r), "code", nextCode(secret)), NewAccessIT.FIREFOX));
        assertThat(shape(get(SESSION, first.session()).andReturn())).startsWith("401|SESSION_REPLACED");
        assertThat(rows(id)).isEqualTo(1);

        Cookie back = entered(signIn(EMAIL, PASSWORD, first.computer()));
        assertThat(shape(get(SESSION, second).andReturn())).startsWith("401|SESSION_REPLACED");
        assertThat(status(back)).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-ACE-31: marcada, o cookie tem os atributos da regra e o banco só o hash; desmarcada ou ausente, nada é criado")
    void cookieAndStorage() throws Exception {
        setUpAccount();
        MvcResult unmarked = step2(asksCode(signIn(EMAIL, PASSWORD)), secret, false);
        entered(unmarked);
        MvcResult absent = call(STEP2, Map.of("ticket", asksCode(signIn(EMAIL, PASSWORD)), "code", nextCode(secret)), NewAccessIT.CHROME);
        entered(absent);
        for (MvcResult r : List.of(unmarked, absent)) {
            assertThat(r.getResponse().getHeaders("Set-Cookie")).noneMatch(c -> c.startsWith("TRUSTED_"));
        }
        assertThat(rows(id)).isZero();

        MvcResult marked = step2(asksCode(signIn(EMAIL, PASSWORD)), secret, true);
        entered(marked);
        String name = TrustedComputerCookie.name(id);
        assertThat(name).matches("TRUSTED_[0-9a-f]{16}");
        String header = marked.getResponse().getHeaders("Set-Cookie").stream().filter(c -> c.startsWith(name + "=")).findFirst().orElseThrow();
        assertThat(header).contains("HttpOnly", "Secure", "SameSite=Strict", "Path=/api/v1/auth;", "Max-Age=604800").doesNotContain("Domain");
        String code = marked.getResponse().getCookie(name).getValue();
        assertThat(code).matches("[A-Za-z0-9_-]{43}");

        var row = admin.queryForMap("select code_hash, device, created_at, expires_at, last_used_at from account_trusted_computer where account_id = ?", id);
        assertThat(row.get("code_hash")).isEqualTo(Codes.hash(code));
        assertThat(row.get("device")).isEqualTo("Chrome em Windows");
        assertThat(((java.sql.Timestamp) row.get("created_at")).toInstant()).isEqualTo(clock.now);
        assertThat(((java.sql.Timestamp) row.get("expires_at")).toInstant()).isEqualTo(clock.now.plus(Duration.ofDays(7)));
        assertThat(row.get("last_used_at")).isNull();
        assertThat(admin.queryForObject("select row_to_json(t)::text from account_trusted_computer t where account_id = ?", String.class, id)).doesNotContain(code);
    }

    @Test
    @DisplayName("RN-ACE-31: cookie de outra conta, renomeado, malformado, trocado, revogado ou vencido no 7º dia pede o código, com a resposta de sempre")
    void attacksAskForTheCode() throws Exception {
        setUpAccount();
        UUID other = account(OTHER);
        byte[] otherSecret = enableTwoFactor(other, OTHER);
        secrets.remove(OTHER);
        Cookie theirs = trust(other, OTHER, otherSecret).computer();
        Trusted mine = trust();
        String name = mine.computer().getName();
        Instant created = clock.now;

        MvcResult none = signIn(EMAIL, PASSWORD);
        asksCode(none);
        List<Cookie> attacks = new ArrayList<>(List.of(theirs, new Cookie(name, theirs.getValue()), new Cookie(name, Codes.random()),
                new Cookie(name, "abc"), new Cookie(name, "!".repeat(43)), new Cookie(name, mine.computer().getValue() + "x"), new Cookie(name, "")));
        for (Cookie attack : attacks) {
            sameAnswer(none, signIn(EMAIL, PASSWORD, attack));
        }

        // Confiar de novo no mesmo navegador troca o código: o anterior não volta a valer.
        Cookie renewed = trust(id, EMAIL, secret, mine.computer()).computer();
        assertThat(renewed.getValue()).isNotEqualTo(mine.computer().getValue());
        assertThat(rows(id)).isEqualTo(1);
        sameAnswer(none, signIn(EMAIL, PASSWORD, mine.computer()));
        entered(signIn(EMAIL, PASSWORD, renewed));

        clock.now = admin.queryForObject("select expires_at from account_trusted_computer where account_id = ?", java.sql.Timestamp.class, id).toInstant();
        assertThat(clock.now).isAfter(created.plus(Duration.ofDays(7)));
        sameAnswer(none, signIn(EMAIL, PASSWORD, renewed));

        clock.now = created;
        admin.update("delete from account_trusted_computer where account_id = ?", id);
        sameAnswer(none, signIn(EMAIL, PASSWORD, renewed));
    }

    private void sameAnswer(MvcResult expected, MvcResult actual) throws Exception {
        asksCode(actual);
        ObjectNode a = (ObjectNode) body(expected);
        ObjectNode b = (ObjectNode) body(actual);
        a.remove("ticket");
        b.remove("ticket");
        assertThat(b).isEqualTo(a);
    }

    @Test
    @DisplayName("RN-ACE-10, RN-ACE-31: senha errada com cookie válido é a mesma recusa e não usa a confiança; e-mail travado recusa mesmo com senha e cookie certos")
    void theLockComesFirst() throws Exception {
        setUpAccount();
        Trusted t = trust();
        String plain = shape(signIn(EMAIL, "Errada123"));
        assertThat(shape(signIn(EMAIL, "Errada123", t.computer()))).isEqualTo(plain).startsWith("401|INVALID_CREDENTIALS");
        assertThat(count("select count(*) from login_attempt where email = ? and result = 'WRONG_PASSWORD'", EMAIL)).isEqualTo(2);
        assertThat(count("select count(*) from account_trusted_computer where last_used_at is not null")).isZero();

        for (int i = 0; i < 3; i++) {
            signIn(EMAIL, "Errada123");
        }
        long sessions = sessionRows();
        assertThat(signIn(EMAIL, PASSWORD, t.computer()).getResponse().getStatus()).isEqualTo(429);
        assertThat(sessionRows()).isEqualTo(sessions);
    }

    @Test
    @DisplayName("RN-ACE-31: os 7 dias são fixos: usar no 6º não estende, e no 7º o código volta")
    void sevenDaysWithoutRenewal() throws Exception {
        setUpAccount();
        Trusted t = trust();
        Instant created = clock.now;
        clock.now = created.plus(Duration.ofDays(6));
        entered(signIn(EMAIL, PASSWORD, t.computer()));
        assertThat(admin.queryForObject("select expires_at from account_trusted_computer where account_id = ?", java.sql.Timestamp.class, id).toInstant())
                .isEqualTo(created.plus(Duration.ofDays(7)));
        assertThat(admin.queryForObject("select last_used_at from account_trusted_computer where account_id = ?", java.sql.Timestamp.class, id).toInstant())
                .isEqualTo(clock.now);
        clock.now = created.plus(Duration.ofDays(7));
        asksCode(signIn(EMAIL, PASSWORD, t.computer()));
    }

    @Test
    @DisplayName("RN-ACE-31: duas contas no mesmo navegador têm cada uma a sua confiança, e encerrar uma não mexe na outra")
    void twoAccountsOneBrowser() throws Exception {
        setUpAccount();
        UUID other = account(OTHER);
        link(other, orgA, "ADMINISTRATOR", "ACTIVE");
        byte[] otherSecret = enableTwoFactor(other, OTHER);
        secrets.remove(OTHER);
        Trusted mine = trust();
        Trusted theirs = trust(other, OTHER, otherSecret);
        assertThat(theirs.computer().getName()).isNotEqualTo(mine.computer().getName());

        Cookie session = entered(signIn(EMAIL, PASSWORD, mine.computer(), theirs.computer()));
        entered(signIn(OTHER, PASSWORD, mine.computer(), theirs.computer()));
        assertThat(delete(SESSIONS, session).andReturn().getResponse().getStatus()).isEqualTo(204);
        asksCode(signIn(EMAIL, PASSWORD, mine.computer(), theirs.computer()));
        entered(signIn(OTHER, PASSWORD, mine.computer(), theirs.computer()));
    }

    @Test
    @DisplayName("RN-ACE-21, RN-ACE-31: na sessão aberta pela confiança as ações críticas, a troca de e-mail e as duas etapas continuam pedindo o código")
    void criticalActionsStillAskTheCode() throws Exception {
        setUpAccount();
        Cookie session = entered(signIn(EMAIL, PASSWORD, trust().computer()));
        for (MvcResult r : List.of(
                post("/api/v1/auth/reauth", Map.of("action", "FULL_EXPORT", "password", PASSWORD), session).andReturn(),
                post("/api/v1/auth/email-change", Map.of("newEmail", "nova@x.com", "password", PASSWORD), session).andReturn(),
                send(MockMvcRequestBuilders.delete("/api/v1/auth/two-factor"), Map.of("password", PASSWORD, "code", "000000"), session).andReturn(),
                post("/api/v1/auth/two-factor/replace", Map.of("password", PASSWORD, "code", "000000"), session).andReturn())) {
            assertThat(shape(r)).startsWith("401|INVALID_TWO_FACTOR_CODE");
        }
        assertThat(count("select count(*) from account_two_factor where enabled_at is not null and account_id = ?", id)).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ACE-31: a equipe da plataforma não tem a opção: nada é criado e uma linha posta à força não dispensa o código")
    void platformStaffHasNoTrust() throws Exception {
        String email = "equipe@plataforma.test";
        UUID staff = account(email);
        admin.update("insert into platform_staff (account_id, role) values (?, 'SUPPORT')", staff);
        byte[] totp = enableTwoFactor(staff, email);
        secrets.remove(email);

        MvcResult first = signIn(email, PASSWORD);
        assertThat(body(first).path("canTrustComputer").asBoolean()).isFalse();
        MvcResult entered = step2(asksCode(first), totp, true);
        entered(entered);
        assertThat(entered.getResponse().getHeaders("Set-Cookie")).noneMatch(c -> c.startsWith("TRUSTED_"));
        assertThat(rows(staff)).isZero();

        String code = Codes.random();
        admin.update("insert into account_trusted_computer (account_id, code_hash, device, created_at, expires_at) values (?, ?, 'x', ?, ?)",
                staff, Codes.hash(code), at(clock.now), at(clock.now.plus(Duration.ofDays(7))));
        asksCode(signIn(email, PASSWORD, new Cookie(TrustedComputerCookie.name(staff), code)));
    }

    @Test
    @DisplayName("RN-ACE-31: conta com confiança que entra na equipe da plataforma perde a confiança e não a recupera ao sair")
    void joiningThePlatformEndsTheTrust() throws Exception {
        String ownerEmail = "dono@plataforma.test";
        UUID owner = account(ownerEmail);
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", owner);
        enableTwoFactor(owner, ownerEmail);
        Cookie ownerSession = sessionOf(ownerEmail);

        id = account(EMAIL);
        secret = enableTwoFactor(id, EMAIL);
        secrets.remove(EMAIL);
        Cookie computer = trust().computer();
        entered(signIn(EMAIL, PASSWORD, computer));

        assertThat(post("/api/v1/platform/staff", Map.of("name", "Ana", "email", EMAIL, "role", "SUPPORT"), ownerSession).andReturn().getResponse().getStatus())
                .isEqualTo(201);
        assertThat(rows(id)).isZero();
        asksCode(signIn(EMAIL, PASSWORD, computer));

        assertThat(post("/api/v1/platform/staff/" + id + "/deactivation", null, ownerSession).andReturn().getResponse().getStatus()).isEqualTo(204);
        MvcResult after = signIn(EMAIL, PASSWORD, computer);
        asksCode(after);
        assertThat(body(after).path("canTrustComputer").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("RN-ACE-07, RN-ACE-14, RN-ACE-17: o convite de conta existente entra no computador confiável; a senha nova pelo link pede o código")
    void inviteTrustsAndNewPasswordAsks() throws Exception {
        setUpAccount();
        Cookie computer = trust().computer();
        UUID orgB = org("Beta");
        var issued = invites.invite(new Inviter(account("coord@x.com"), Role.COORDINATOR, Set.of()), orgB, EMAIL, "Ana", Role.ADMINISTRATOR, Set.of(), null);

        MvcResult accepted = call("/api/v1/auth/invitations/" + issued.code() + "/accept", Map.of("password", PASSWORD), NewAccessIT.CHROME, computer);
        entered(accepted);
        assertThat(body(accepted).path("links")).hasSize(2);

        asksCode(call("/api/v1/auth/password-reset/" + resetLink(EMAIL), Map.of("password", NEW_PASSWORD), NewAccessIT.CHROME, computer));
        assertThat(rows(id)).isZero();
    }

    @Test
    @DisplayName("RN-ACE-31, RN-AUD-01: ligar, usar e deixar de confiar vão para a auditoria de cada academia da conta, sem código, hash ou cookie")
    void audited() throws Exception {
        setUpAccount();
        UUID orgB = org("Beta");
        link(id, orgB, "TEACHER", "ACTIVE");
        Cookie computer = trust().computer();
        Cookie session = entered(signIn(EMAIL, PASSWORD, computer));
        assertThat(forget(computerOf(id), session).getResponse().getStatus()).isEqualTo(204);

        for (String action : List.of("account.computer_trusted", "account.trusted_computer_used", "account.computer_untrusted")) {
            assertThat(admin.queryForList("select organization_id from audit_log where action = ?", UUID.class, action)).as(action)
                    .containsExactlyInAnyOrder(orgA, orgB);
        }
        assertThat(admin.queryForList("select row_to_json(a)::text from audit_log a", String.class))
                .noneMatch(row -> row.contains(computer.getValue()) || row.contains(Codes.hash(computer.getValue())) || row.contains(computer.getName()));
    }

    private static final String COMPUTERS = "/api/v1/auth/trusted-computers";

    MvcResult computers(Cookie... cookies) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.get(COMPUTERS);
        request.cookie(cookies);
        return send(request, null, null).andReturn();
    }

    MvcResult forget(Object computer, Cookie... cookies) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.delete(COMPUTERS + "/" + computer);
        request.cookie(cookies);
        return send(request, null, null).andReturn();
    }

    UUID computerOf(UUID account) {
        return admin.queryForObject("select id from account_trusted_computer where account_id = ?", UUID.class, account);
    }

    @Test
    @DisplayName("RN-ACE-31, RF-ACE-04: a lista traz o aparelho, os prazos e qual é este, e Deixar de Confiar tira só aquele, com o cookie dele")
    void listAndForget() throws Exception {
        setUpAccount();
        Trusted here = trust();
        Instant created = clock.now;
        // o mesmo login noutro navegador, que confia sem o cookie do primeiro
        MvcResult r = call(LOGIN, Map.of("email", EMAIL, "password", PASSWORD, "challengeToken", "t"), NewAccessIT.FIREFOX);
        MvcResult other = call(STEP2, Map.of("ticket", asksCode(r), "code", nextCode(secret), "trustComputer", true), NewAccessIT.FIREFOX);
        Cookie session = entered(other);
        Cookie there = other.getResponse().getCookie(here.computer().getName());

        MvcResult listed = computers(session, here.computer());
        assertThat(listed.getResponse().getStatus()).isEqualTo(200);
        var items = body(listed);
        assertThat(items).hasSize(2);
        assertThat(items.get(0).path("device").asText()).isEqualTo("Firefox em Linux");
        assertThat(items.get(0).path("current").asBoolean()).isFalse();
        assertThat(items.get(1).path("device").asText()).isEqualTo("Chrome em Windows");
        assertThat(items.get(1).path("current").asBoolean()).isTrue();
        assertThat(OffsetDateTime.parse(items.get(1).path("createdAt").asText()).toInstant()).isEqualTo(created);
        assertThat(OffsetDateTime.parse(items.get(1).path("expiresAt").asText()).toInstant()).isEqualTo(created.plus(Duration.ofDays(7)));
        assertThat(items.get(1).path("lastUsedAt").isNull()).isTrue();
        assertThat(items.get(1).properties()).extracting(Map.Entry::getKey)
                .containsExactlyInAnyOrder("id", "device", "createdAt", "expiresAt", "lastUsedAt", "current");

        // o de outro navegador: o cookie daqui fica
        MvcResult forgotten = forget(items.get(0).path("id").asText(), session, here.computer());
        assertThat(forgotten.getResponse().getStatus()).isEqualTo(204);
        assertThat(forgotten.getResponse().getHeaders("Set-Cookie")).noneMatch(c -> c.startsWith("TRUSTED_"));
        asksCode(signIn(EMAIL, PASSWORD, there));
        Cookie again = entered(signIn(EMAIL, PASSWORD, here.computer()));

        MvcResult mine = forget(items.get(1).path("id").asText(), again, here.computer());
        assertThat(mine.getResponse().getStatus()).isEqualTo(204);
        assertThat(mine.getResponse().getHeaders("Set-Cookie"))
                .anyMatch(c -> c.startsWith(here.computer().getName() + "=;") && c.contains("Max-Age=0") && c.contains("Path=/api/v1/auth"));
        assertThat(status(again)).as("deixar de confiar não encerra sessão").isEqualTo(200);
        assertThat(body(computers(again))).isEmpty();
        asksCode(signIn(EMAIL, PASSWORD, here.computer()));
        assertThat(count("select count(*) from audit_log where action = 'account.computer_untrusted'")).isEqualTo(2);
        assertThat(forget(items.get(1).path("id").asText(), again).getResponse().getStatus()).isEqualTo(404);
        assertThat(count("select count(*) from audit_log where action = 'account.computer_untrusted'")).isEqualTo(2);
    }

    @Test
    @DisplayName("RN-ACE-31: o vencido não aparece na lista nem pode ser tirado")
    void expiredIsNotListed() throws Exception {
        setUpAccount();
        Cookie session = trust().session();
        admin.update("update account_trusted_computer set created_at = '2026-10-01T00:00:00Z', expires_at = '2026-10-08T00:00:00Z'");
        assertThat(body(computers(session))).isEmpty();
        assertThat(forget(computerOf(id), session).getResponse().getStatus()).isEqualTo(404);
        assertThat(rows(id)).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ORG-01, RN-ACE-31: sem sessão 401, sem CSRF 403, e em nenhum perfil uma conta vê ou tira o computador de outra academia")
    void routesStaySeparate() throws Exception {
        UUID b = account(OTHER);
        link(b, org("Beta"), "ADMINISTRATOR", "ACTIVE");
        byte[] otherSecret = enableTwoFactor(b, OTHER);
        secrets.remove(OTHER);
        trust(b, OTHER, otherSecret);
        UUID computerOfB = computerOf(b);

        assertThat(get(COMPUTERS, null).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(delete(COMPUTERS + "/" + computerOfB, null).andReturn().getResponse().getStatus()).isEqualTo(401);

        UUID orgAlfa = org("Alfa");
        int n = 0;
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            String email = "p" + n++ + "@x.com";
            UUID account = account(email);
            link(account, orgAlfa, role, "ACTIVE");
            byte[] totp = enableTwoFactor(account, email);
            secrets.remove(email);
            Cookie session = trust(account, email, totp).session();

            var items = body(computers(session));
            assertThat(items).as(role).hasSize(1);
            assertThat(items.get(0).path("id").asText()).isEqualTo(computerOf(account).toString());
            assertThat(forget(computerOfB, session).getResponse().getStatus()).as(role).isEqualTo(404);
            MvcResult noCsrf = mvc.perform(MockMvcRequestBuilders.delete(COMPUTERS + "/" + computerOf(account)).secure(true).cookie(session)).andReturn();
            assertThat(noCsrf.getResponse().getStatus()).as(role).isEqualTo(403);
            assertThat(rows(account)).isEqualTo(1);
        }
        assertThat(rows(b)).isEqualTo(1);
    }

    @Test
    @DisplayName("RNF-06, RN-ACE-31: com o escopo de uma conta, o computador de outra não aparece nem muda no banco")
    void rowLevelSecurity() {
        UUID a = account(EMAIL), b = account(OTHER);
        for (UUID each : List.of(a, b)) {
            admin.update("insert into account_trusted_computer (account_id, code_hash, device, created_at, expires_at) values (?, ?, 'x', ?, ?)",
                    each, Codes.hash("rls-" + each), at(clock.now), at(clock.now.plus(Duration.ofDays(7))));
        }
        accountTx.forAccount(a, () -> {
            assertThat(jdbc.sql("select account_id from account_trusted_computer").query(UUID.class).list()).containsExactly(a);
            assertThat(jdbc.sql("delete from account_trusted_computer where account_id = :b").param("b", b).update()).isZero();
            assertThat(jdbc.sql("update account_trusted_computer set expires_at = expires_at where account_id = :b").param("b", b).update()).isZero();
            return null;
        });
        assertThat(rows(b)).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ACE-31, RN-LGP-06: a limpeza diária apaga só os vencidos, de várias contas, pela função do banco")
    void cleanupDeletesOnlyExpired() {
        UUID a = account(EMAIL), b = account(OTHER);
        for (UUID each : List.of(a, b)) {
            admin.update("insert into account_trusted_computer (account_id, code_hash, device, created_at, expires_at) values (?, ?, 'x', ?, ?)",
                    each, Codes.hash("velho-" + each), at(clock.now.minus(Duration.ofDays(8))), at(clock.now.minus(Duration.ofDays(1))));
            admin.update("insert into account_trusted_computer (account_id, code_hash, device, created_at, expires_at) values (?, ?, 'x', ?, ?)",
                    each, Codes.hash("novo-" + each), at(clock.now), at(clock.now.plus(Duration.ofDays(7))));
        }
        assertThat(cleanup.runOnce()).isEqualTo(2);
        assertThat(admin.queryForList("select code_hash from account_trusted_computer", String.class))
                .containsExactlyInAnyOrder(Codes.hash("novo-" + a), Codes.hash("novo-" + b));
    }

    private static OffsetDateTime at(Instant instant) {
        return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }
}
