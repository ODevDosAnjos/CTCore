package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.integration.Outbox;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE-17 (#1171): with two-step on, the new password and the accepted invite are worth at once, but the session waits for the code. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class TwoFactorDoorIT extends AuthBase {
    static final String EMAIL = "ana@x.com";
    static final String NEW_PASSWORD = "Novasenha1";
    static final String SESSION = "/api/v1/auth/session";

    @Autowired InviteService invites;
    @Autowired SessionService sessions;

    UUID id;
    UUID orgA;
    UUID orgB;
    UUID invitedLink;
    byte[] secret;

    /** Administrator of one organization with two-step on; the tests drive the second step by hand. */
    void setUpAccount() {
        id = account(EMAIL);
        orgA = org("Alfa");
        link(id, orgA, "ADMINISTRATOR", "ACTIVE");
        secret = enableTwoFactor(id, EMAIL);
        secrets.remove(EMAIL);
    }

    MvcResult send(String url, Object body, String agent) throws Exception {
        return send(MockMvcRequestBuilders.post(url).header("User-Agent", agent), body, null).andReturn();
    }

    MvcResult step2(String ticket, String code, String agent) throws Exception {
        return send("/api/v1/auth/login/two-factor", Map.of("ticket", ticket, "code", code), agent);
    }

    MvcResult step2(String ticket, String code) throws Exception {
        return step2(ticket, code, NewAccessIT.CHROME);
    }

    /** Signs in with both steps, in the given browser. */
    Cookie enter(String password, String agent) throws Exception {
        MvcResult r = send("/api/v1/auth/login", Map.of("email", EMAIL, "password", password, "challengeToken", "t"), agent);
        MvcResult ok = step2(ticketOf(r), nextCode(secret), agent);
        assertThat(ok.getResponse().getStatus()).isEqualTo(200);
        return ok.getResponse().getCookie("SESSION");
    }

    String resetLink(String email) throws Exception {
        assertThat(post("/api/v1/auth/password-reset", Map.of("email", email, "challengeToken", "t"), null).andReturn().getResponse().getStatus()).isEqualTo(200);
        List<Outbox.Message> mails = outbox.list();
        Matcher m = Pattern.compile("redefinir-senha/(\\S+)").matcher(mails.get(mails.size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    MvcResult reset(String agent) throws Exception {
        return send("/api/v1/auth/password-reset/" + resetLink(EMAIL), Map.of("password", NEW_PASSWORD), agent);
    }

    MvcResult reset() throws Exception {
        return reset(NewAccessIT.CHROME);
    }

    InviteService.Issued invite(String email, UUID organization) {
        return invites.invite(new Inviter(account("coord-" + organization + "@x.com"), Role.COORDINATOR, Set.of()), organization, email, "Ana", Role.ADMINISTRATOR, Set.of(), null);
    }

    MvcResult accept(String code) throws Exception {
        return send("/api/v1/auth/invitations/" + code + "/accept", Map.of("password", PASSWORD), NewAccessIT.CHROME);
    }

    MvcResult accept() throws Exception {
        orgB = org("Beta");
        var issued = invite(EMAIL, orgB);
        invitedLink = issued.linkId();
        return accept(issued.code());
    }

    /** The answer of who still owes the code: 200 with the ticket, and no cookie. */
    String ticketOf(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(r).path("twoFactorRequired").asBoolean()).isTrue();
        assertThat(r.getResponse().getCookie("SESSION")).isNull();
        assertThat(r.getResponse().getHeaders("Set-Cookie")).noneMatch(c -> c.contains("SESSION="));
        assertThat(body(r).has("account")).isFalse();
        return body(r).path("ticket").asText();
    }

    int status(Cookie session) throws Exception {
        return get(SESSION, session).andReturn().getResponse().getStatus();
    }

    long attempts(String result) {
        return count("select count(*) from login_attempt where email = ? and result = ?", EMAIL, result);
    }

    long mails(String subject) {
        return outbox.list().stream().filter(m -> m.subject().equals(subject)).count();
    }

    void wrongCodes(String ticket, int times) throws Exception {
        for (int i = 0; i < times; i++) {
            assertThat(shape(step2(ticket, "00000" + i))).startsWith("401|INVALID_TWO_FACTOR_CODE");
        }
    }

    @Test
    @DisplayName("RN-ACE-14, RN-ACE-17: CA1, CA2, CA5: a senha nova vale na hora e derruba as sessões, mas só o código abre a próxima; o bilhete serve uma vez")
    void resetWaitsForTheCode() throws Exception {
        setUpAccount();
        link(id, org("Gama"), "STUDENT", "ACTIVE");
        Cookie old = enter(PASSWORD, NewAccessIT.CHROME);
        String link = resetLink(EMAIL);
        String ticket = ticketOf(send("/api/v1/auth/password-reset/" + link, Map.of("password", NEW_PASSWORD), NewAccessIT.CHROME));

        assertThat(count("select count(*) from account_session where ended_at is null")).isZero();
        assertThat(status(old)).isEqualTo(401);
        assertThat(shape(login(EMAIL, PASSWORD))).startsWith("401|INVALID_CREDENTIALS");
        ticketOf(login(EMAIL, NEW_PASSWORD));
        assertThat(shape(post("/api/v1/auth/password-reset/" + link, Map.of("password", "Novasenha2"), null).andReturn())).startsWith("410|RESET_LINK_INVALID");
        assertThat(mails("Sua senha foi alterada")).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where action = 'account.password_reset'")).isEqualTo(2);
        assertThat(count("select count(distinct organization_id) from audit_log where action = 'account.password_reset'")).isEqualTo(2);

        MvcResult ok = step2(ticket, nextCode(secret));
        assertThat(ok.getResponse().getStatus()).isEqualTo(200);
        assertThat(status(ok.getResponse().getCookie("SESSION"))).isEqualTo(200);
        assertThat(shape(step2(ticket, nextCode(secret)))).startsWith("401|TWO_FACTOR_TICKET_INVALID");
    }

    @Test
    @DisplayName("RN-ACE-07, RN-ACE-17: CA3, CA4, CA5: o convite aceito vale na hora e não mexe nas sessões abertas, mas só o código abre a nova")
    void inviteWaitsForTheCode() throws Exception {
        setUpAccount();
        Cookie open = enter(PASSWORD, NewAccessIT.CHROME);
        long before = count("select count(*) from account_session");
        String ticket = ticketOf(accept());

        assertThat(count("select count(*) from account_session")).isEqualTo(before);
        assertThat(status(open)).isEqualTo(200);
        assertThat(admin.queryForObject("select status from account_link where id = ?", String.class, invitedLink)).isEqualTo("ACTIVE");
        assertThat(count("select count(*) from account_invite where link_id = ? and used_at is not null", invitedLink)).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'invite.accepted'", orgB)).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'link.created'", orgB)).isEqualTo(1);

        MvcResult ok = step2(ticket, nextCode(secret));
        assertThat(ok.getResponse().getStatus()).isEqualTo(200);
        assertThat(ok.getResponse().getCookie("SESSION")).isNotNull();
        assertThat(body(ok).path("links")).hasSize(2);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"reset", "invite"})
    @DisplayName("RN-ACE-10: CA6: 5 códigos errados matam o bilhete e travam o e-mail por 15 minutos")
    void fiveWrongCodesLock(String path) throws Exception {
        setUpAccount();
        String ticket = ticketOf(path.equals("reset") ? reset() : accept());
        wrongCodes(ticket, 5);
        assertThat(count("select count(*) from login_ticket where used_at is not null and failed_attempts = 5")).isEqualTo(1);
        String password = path.equals("reset") ? NEW_PASSWORD : PASSWORD;
        assertThat(login(EMAIL, password).getResponse().getStatus()).isEqualTo(429);
        clock.now = clock.now.plusSeconds(15 * 60 + 1);
        assertThat(shape(step2(ticket, nextCode(secret)))).startsWith("401|TWO_FACTOR_TICKET_INVALID");
        ticketOf(login(EMAIL, password));
    }

    @Test
    @DisplayName("RN-ACE-10: CA7: quem travou por senha errada cria a senha nova e entra, aqui e em outro aparelho")
    void newPasswordEndsTheLock() throws Exception {
        setUpAccount();
        for (int i = 0; i < 5; i++) {
            login(EMAIL, "Errada123");
        }
        assertThat(login(EMAIL, PASSWORD).getResponse().getStatus()).isEqualTo(429);
        String ticket = ticketOf(reset());
        ticketOf(login(EMAIL, NEW_PASSWORD));
        assertThat(step2(ticket, nextCode(secret)).getResponse().getStatus()).isEqualTo(200);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"reset", "invite"})
    @DisplayName("RN-ACE-10: CA8, CA9: a senha nova e o convite não dão tentativas de código a mais")
    void noExtraGuesses(String path) throws Exception {
        setUpAccount();
        wrongCodes(ticketOf(login(EMAIL, PASSWORD)), 4);
        wrongCodes(ticketOf(path.equals("reset") ? reset() : accept()), 1);
        MvcResult locked = login(EMAIL, path.equals("reset") ? NEW_PASSWORD : PASSWORD);
        assertThat(locked.getResponse().getStatus()).isEqualTo(429);
        assertThat(locked.getResponse().getContentAsString()).contains("retryAt");
    }

    @Test
    @DisplayName("RN-ACE-17: CA10: bilhete da senha nova vencido não abre; o login com ela funciona")
    void expiredTicket() throws Exception {
        setUpAccount();
        String ticket = ticketOf(reset());
        clock.now = clock.now.plusSeconds(301);
        assertThat(shape(step2(ticket, nextCode(secret)))).startsWith("401|TWO_FACTOR_TICKET_INVALID");
        assertThat(count("select count(*) from account_session")).isZero();
        assertThat(enter(NEW_PASSWORD, NewAccessIT.CHROME)).isNotNull();
    }

    @Test
    @DisplayName("RN-ACE-22, RN-ACE-23, RN-ACE-25, RF-ACE-07: CA11: aviso, atividade e último acesso só depois do código, uma vez; a outra sessão de gestão cai")
    void effectsOnlyAfterTheCode() throws Exception {
        setUpAccount();
        enter(PASSWORD, NewAccessIT.CHROME);
        long signedIn = attempts("SIGNED_IN");
        var lastAccess = admin.queryForObject("select last_access_at from account where id = ?", java.sql.Timestamp.class, id);
        clock.now = clock.now.plusSeconds(60);

        String ticket = ticketOf(reset(NewAccessIT.FIREFOX));
        assertThat(attempts("SIGNED_IN")).isEqualTo(signedIn);
        assertThat(admin.queryForObject("select last_access_at from account where id = ?", java.sql.Timestamp.class, id)).isEqualTo(lastAccess);
        assertThat(mails("Novo acesso à sua conta")).isZero();

        Cookie between = enter(NEW_PASSWORD, NewAccessIT.CHROME);
        assertThat(status(between)).isEqualTo(200);
        assertThat(mails("Novo acesso à sua conta")).isZero();

        assertThat(step2(ticket, nextCode(secret), NewAccessIT.FIREFOX).getResponse().getStatus()).isEqualTo(200);
        assertThat(attempts("SIGNED_IN")).isEqualTo(signedIn + 2); // the one in between and this one
        assertThat(admin.queryForObject("select last_access_at from account where id = ?", java.sql.Timestamp.class, id).toInstant()).isEqualTo(clock.now);
        assertThat(mails("Novo acesso à sua conta")).isEqualTo(1);
        assertThat(shape(get(SESSION, between).andReturn())).startsWith("401|SESSION_REPLACED");
    }

    @Test
    @DisplayName("RN-ACE-17, RN-ACE-24: CA12: quem é obrigado e ainda não configurou entra só para configurar")
    void requiredWithoutSetup() throws Exception {
        link(account("coord@x.com"), org(), "COORDINATOR", "ACTIVE");
        MvcResult coordinator = send("/api/v1/auth/password-reset/" + resetLink("coord@x.com"), Map.of("password", NEW_PASSWORD), NewAccessIT.CHROME);

        UUID strict = org();
        admin.update("insert into organization_settings (organization_id, require_admin_two_factor) values (?, true) "
                + "on conflict (organization_id) do update set require_admin_two_factor = true", strict);
        MvcResult administrator = accept(invite("nova@x.com", strict).code());

        for (MvcResult r : List.of(coordinator, administrator)) {
            assertThat(r.getResponse().getStatus()).isEqualTo(200);
            Cookie session = r.getResponse().getCookie("SESSION");
            assertThat(session).isNotNull();
            assertThat(status(session)).isEqualTo(200);
            assertThat(shape(get("/api/v1/probe-org", session).andReturn())).startsWith("403|TWO_FACTOR_SETUP_REQUIRED");
        }
    }

    @Test
    @DisplayName("RN-ACE-17, RN-ACE-31: CA14: a única dispensa do código é a do computador confiável, no login e no convite, e nunca depois da senha nova")
    void onlyTheTrustedComputerSkipsTheCode() throws Exception {
        setUpAccount();
        MvcResult first = step2Trusting(ticketOf(login(EMAIL, PASSWORD)));
        Cookie computer = first.getResponse().getCookie(TrustedComputerCookie.name(id));
        assertThat(computer).isNotNull();

        MvcResult again = withCookie("/api/v1/auth/login", Map.of("email", EMAIL, "password", PASSWORD, "challengeToken", "t"), computer);
        assertThat(again.getResponse().getCookie("SESSION")).isNotNull();
        String code = invite(EMAIL, org("Beta")).code();
        MvcResult invited = withCookie("/api/v1/auth/invitations/" + code + "/accept", Map.of("password", PASSWORD), computer);
        assertThat(invited.getResponse().getCookie("SESSION")).isNotNull();

        ticketOf(withCookie("/api/v1/auth/password-reset/" + resetLink(EMAIL), Map.of("password", NEW_PASSWORD), computer));
        ticketOf(withCookie("/api/v1/auth/login", Map.of("email", EMAIL, "password", NEW_PASSWORD, "challengeToken", "t"), computer));
    }

    MvcResult step2Trusting(String ticket) throws Exception {
        return send("/api/v1/auth/login/two-factor", Map.of("ticket", ticket, "code", nextCode(secret), "trustComputer", true), NewAccessIT.CHROME);
    }

    MvcResult withCookie(String url, Object body, Cookie cookie) throws Exception {
        return send(MockMvcRequestBuilders.post(url).header("User-Agent", NewAccessIT.CHROME).cookie(cookie), body, null).andReturn();
    }

    @Test
    @DisplayName("RN-ACE-17: CA14: a criação direta de sessão recusa conta com as duas etapas e não grava nada")
    void directCreationIsRefused() {
        setUpAccount();
        assertThatThrownBy(() -> sessions.create(id, "1.1.1.1", "a")).isInstanceOf(IllegalStateException.class);
        assertThat(count("select count(*) from account_session")).isZero();
        assertThat(attempts("SIGNED_IN")).isZero();
    }

    /** Asks the code by e-mail (RN-ACE-30) and reads it from the outbox. */
    String emailCode(String email) throws Exception {
        assertThat(post("/api/v1/auth/login/code/request", Map.of("email", email, "challengeToken", "t"), null).andReturn().getResponse().getStatus())
                .isEqualTo(200);
        List<Outbox.Message> mails = outbox.list();
        Matcher m = Pattern.compile("<strong>(\\d{6})</strong>").matcher(mails.get(mails.size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    @Test
    @DisplayName("RN-ACE-30, RN-ACE-31: com as duas etapas ligadas o código do e-mail só dá o bilhete, também em computador confiável")
    void emailCodeAsksTheAuthenticator() throws Exception {
        String email = "bia@x.com";
        UUID bia = account(email);
        link(bia, org("Gama"), "STUDENT", "ACTIVE");
        byte[] own = enableTwoFactor(bia, email);
        Map<String, Object> password = Map.of("email", email, "password", PASSWORD, "challengeToken", "t");
        MvcResult first = send("/api/v1/auth/login", password, NewAccessIT.CHROME);
        MvcResult trusting = send("/api/v1/auth/login/two-factor",
                Map.of("ticket", ticketOf(first), "code", nextCode(own), "trustComputer", true), NewAccessIT.CHROME);
        Cookie computer = trusting.getResponse().getCookie(TrustedComputerCookie.name(bia));
        assertThat(computer).isNotNull();
        // The computer is trusted: the password alone opens a session.
        assertThat(withCookie("/api/v1/auth/login", password, computer).getResponse().getCookie("SESSION")).isNotNull();
        long sessions = count("select count(*) from account_session where account_id = ?", bia);
        long successes = count("select count(*) from login_attempt where email = ? and result = 'SUCCESS'", email);

        String code = emailCode(email);
        Map<String, Object> entry = Map.of("email", email, "code", code);

        String ticket = ticketOf(withCookie("/api/v1/auth/login/code", entry, computer));

        assertThat(count("select count(*) from account_session where account_id = ?", bia)).isEqualTo(sessions);
        assertThat(count("select count(*) from login_attempt where email = ? and result = 'SUCCESS'", email)).isEqualTo(successes);
        assertThat(shape(post("/api/v1/auth/login/code", entry, null).andReturn())).startsWith("401|INVALID_LOGIN_CODE");
        assertThat(step2(ticket, nextCode(own)).getResponse().getCookie("SESSION")).isNotNull();
        assertThat(count("select count(*) from account_session where account_id = ?", bia)).isEqualTo(sessions + 1);
    }
}
