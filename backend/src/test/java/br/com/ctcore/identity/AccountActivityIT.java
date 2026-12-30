package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE-25 (issue 631): GET /auth/activity shows the accesses of the session's own account, and nothing of anyone else. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class AccountActivityIT extends AuthBase {
    static final String ACTIVITY = "/api/v1/auth/activity";
    static final String FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
    static final String CHROME = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

    @Autowired LoginAttempts attempts;

    UUID org;

    @BeforeEach
    void world() {
        PostgresIT.truncateCascade(admin, "organization", "account", "login_attempt");
        org = org();
    }

    @AfterEach
    void clean() {
        PostgresIT.truncateCascade(admin, "organization", "account", "login_attempt");
    }

    /** Account created well before the clock, with an active link of the given role. */
    UUID person(String email, String role) {
        UUID id = account(email);
        admin.update("update account set created_at = '2026-01-01T00:00:00Z' where id = ?", id);
        link(id, org, role, "ACTIVE");
        return id;
    }

    MvcResult loginWith(String email, String password, String agent) throws Exception {
        return send(MockMvcRequestBuilders.post("/api/v1/auth/login").header("User-Agent", agent),
                Map.of("email", email, "password", password, "challengeToken", "t"), null).andReturn();
    }

    Cookie sessionWith(String email, String agent) throws Exception {
        MvcResult r = loginWith(email, PASSWORD, agent);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return r.getResponse().getCookie("SESSION");
    }

    JsonNode activity(Cookie session) throws Exception {
        MvcResult r = get(ACTIVITY, session).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return body(r);
    }

    List<JsonNode> of(JsonNode rows, String result) {
        List<JsonNode> found = new ArrayList<>();
        rows.forEach(r -> { if (r.path("result").asText().equals(result)) found.add(r); });
        return found;
    }

    void attempt(String email, String ip, Instant at, String result) {
        admin.update("insert into login_attempt (email, ip, occurred_at, result) values (?, ?, ?::timestamptz, ?)",
                email, ip, at.toString(), result);
    }

    void tick() {
        clock.now = clock.now.plusSeconds(60);
    }

    @Test
    @DisplayName("RN-ACE-25: CA1: login certo vira SIGNED_IN com a hora e o aparelho")
    void signedIn() throws Exception {
        person("ana@x.com", "STUDENT");
        Instant at = clock.now;
        JsonNode row = of(activity(sessionWith("ana@x.com", FIREFOX)), "SIGNED_IN").get(0);
        assertThat(Instant.parse(row.path("at").asText())).isEqualTo(at);
        assertThat(row.path("device").asText()).isEqualTo("Firefox em Windows");
    }

    @Test
    @DisplayName("RN-ACE-25: CA1: senha errada vira WRONG_PASSWORD com a hora e o aparelho")
    void wrongPassword() throws Exception {
        person("ana@x.com", "STUDENT");
        Cookie session = sessionWith("ana@x.com", FIREFOX);
        tick();
        Instant at = clock.now;
        assertThat(loginWith("ana@x.com", "Errada123", CHROME).getResponse().getStatus()).isEqualTo(401);
        List<JsonNode> rows = of(activity(session), "WRONG_PASSWORD");
        assertThat(rows).hasSize(1);
        assertThat(Instant.parse(rows.get(0).path("at").asText())).isEqualTo(at);
        assertThat(rows.get(0).path("device").asText()).isEqualTo("Chrome em Android");
    }

    @Test
    @DisplayName("RN-ACE-25: CA1: código de duas etapas errado vira WRONG_CODE com a hora e o aparelho")
    void wrongCode() throws Exception {
        UUID ana = person("ana@x.com", "STUDENT");
        Cookie session = sessionWith("ana@x.com", FIREFOX);
        enableTwoFactor(ana, "ana@x.com");
        tick();
        Instant at = clock.now;
        String ticket = body(loginWith("ana@x.com", PASSWORD, CHROME)).path("ticket").asText();
        MvcResult wrong = send(MockMvcRequestBuilders.post("/api/v1/auth/login/two-factor").header("User-Agent", CHROME),
                Map.of("ticket", ticket, "code", "000000"), null).andReturn();
        assertThat(wrong.getResponse().getStatus()).isNotEqualTo(200);
        List<JsonNode> rows = of(activity(session), "WRONG_CODE");
        assertThat(rows).hasSize(1);
        assertThat(Instant.parse(rows.get(0).path("at").asText())).isEqualTo(at);
        assertThat(rows.get(0).path("device").asText()).isEqualTo("Chrome em Android");
    }

    @Test
    @DisplayName("RN-ACE-25: CA1: tentativa com a conta travada vira LOCKED com a hora e o aparelho")
    void locked() throws Exception {
        person("ana@x.com", "STUDENT");
        Cookie session = sessionWith("ana@x.com", FIREFOX);
        for (int i = 0; i < 5; i++) {
            tick();
            loginWith("ana@x.com", "Errada123", FIREFOX);
        }
        tick();
        Instant at = clock.now;
        assertThat(loginWith("ana@x.com", PASSWORD, CHROME).getResponse().getStatus()).isEqualTo(429);
        List<JsonNode> rows = of(activity(session), "LOCKED");
        assertThat(rows).hasSize(1);
        assertThat(Instant.parse(rows.get(0).path("at").asText())).isEqualTo(at);
        assertThat(rows.get(0).path("device").asText()).isEqualTo("Chrome em Android");
    }

    @Test
    @DisplayName("RN-ACE-25: CA1: sessão de gestão encerrada por login em outro aparelho vira SESSION_REPLACED com o aparelho dela")
    void sessionReplaced() throws Exception {
        person("ana@x.com", "ADMINISTRATOR");
        sessionWith("ana@x.com", FIREFOX);
        tick();
        Instant at = clock.now;
        JsonNode rows = activity(sessionWith("ana@x.com", CHROME));
        List<JsonNode> replaced = of(rows, "SESSION_REPLACED");
        assertThat(replaced).hasSize(1);
        assertThat(Instant.parse(replaced.get(0).path("at").asText())).isEqualTo(at);
        assertThat(replaced.get(0).path("device").asText()).isEqualTo("Firefox em Windows");
        assertThat(of(rows, "SIGNED_IN")).hasSize(2);
    }

    @Test
    @DisplayName("RN-ACE-25: CA2: até 20 linhas dos últimos 30 dias, da mais nova para a mais antiga")
    void last30DaysUpTo20() throws Exception {
        person("ana@x.com", "STUDENT");
        Cookie session = sessionWith("ana@x.com", FIREFOX);
        admin.update("delete from login_attempt");
        for (int i = 1; i <= 25; i++) {
            attempt("ana@x.com", null, clock.now.minusSeconds(3600L * i), "WRONG_PASSWORD");
        }
        attempt("ana@x.com", null, clock.now.minusSeconds(31L * 24 * 3600), "SIGNED_IN");
        JsonNode rows = activity(session);
        assertThat(rows).hasSize(20);
        for (int i = 0; i < 20; i++) {
            assertThat(Instant.parse(rows.get(i).path("at").asText())).isEqualTo(clock.now.minusSeconds(3600L * (i + 1)));
        }
        assertThat(of(rows, "SIGNED_IN")).isEmpty();
    }

    @Test
    @DisplayName("RN-ACE-25: CA3: só o e-mail atual da conta, desde a troca; nada de outro e-mail nem de outra conta")
    void onlyOwnCurrentEmail() throws Exception {
        UUID ana = person("ana@x.com", "STUDENT");
        person("bia@x.com", "STUDENT");
        Instant changedAt = clock.now.minusSeconds(3 * 24 * 3600);
        admin.update("insert into account_email_change (account_id, new_email, code_hash, expires_at, used_at) "
                + "values (?, 'ana@x.com', 'h1', ?::timestamptz, ?::timestamptz)", ana, changedAt.toString(), changedAt.toString());
        attempt("ana@x.com", null, changedAt.minusSeconds(3600), "WRONG_PASSWORD"); // before the e-mail was hers
        attempt("anaantiga@x.com", null, clock.now.minusSeconds(3600), "WRONG_PASSWORD"); // her old e-mail
        attempt("bia@x.com", null, clock.now.minusSeconds(3600), "WRONG_PASSWORD"); // other account
        attempt("ninguem@x.com", null, clock.now.minusSeconds(3600), "WRONG_PASSWORD"); // no account
        attempt("ana@x.com", null, clock.now.minusSeconds(1800), "WRONG_CODE"); // hers

        Cookie anaSession = sessionWith("ana@x.com", FIREFOX);
        tick();
        Cookie biaSession = sessionWith("bia@x.com", CHROME);

        JsonNode anaRows = activity(anaSession);
        assertThat(anaRows).extracting(r -> r.path("result").asText()).containsExactly("SIGNED_IN", "WRONG_CODE");
        JsonNode biaRows = activity(biaSession);
        assertThat(biaRows).extracting(r -> r.path("result").asText()).containsExactly("SIGNED_IN", "WRONG_PASSWORD");
        assertThat(biaRows.get(0).path("device").asText()).isEqualTo("Chrome em Android");
    }

    @Test
    @DisplayName("RN-ACE-25: CA4: SUCCESS, CHALLENGE_FAILED, IP_LIMITED, RESET_REQUEST e CODE_REQUEST ficam fora, e os novos registros não mexem na trava")
    void ignoredResultsAndLockUnchanged() throws Exception {
        person("ana@x.com", "STUDENT");
        Cookie session = sessionWith("ana@x.com", FIREFOX);
        admin.update("delete from login_attempt");
        for (String result : new String[]{"SUCCESS", "CHALLENGE_FAILED", "IP_LIMITED", "RESET_REQUEST", "CODE_REQUEST"}) {
            attempt("ana@x.com", null, clock.now.minusSeconds(600), result);
        }
        assertThat(activity(session)).isEmpty();

        admin.update("delete from login_attempt");
        for (int i = 5; i >= 1; i--) {
            attempt("ana@x.com", null, clock.now.minusSeconds(60L * i), "WRONG_PASSWORD");
            attempt("ana@x.com", null, clock.now.minusSeconds(60L * i - 10), "SIGNED_IN");
            attempt("ana@x.com", null, clock.now.minusSeconds(60L * i - 20), "SESSION_REPLACED");
        }
        assertThat(attempts.check("ana@x.com", null)).isEqualTo(LoginAttempts.Status.EMAIL_LOCKED);
    }

    @Test
    @DisplayName("RN-ACE-25: CA5, CA6: IP só com o prefixo mascarado, nunca inteiro; sem aparelho vira 'Aparelho desconhecido'")
    void maskedIp() throws Exception {
        person("ana@x.com", "STUDENT");
        Cookie session = sessionWith("ana@x.com", FIREFOX);
        admin.update("delete from login_attempt");
        attempt("ana@x.com", "203.0.113.45", clock.now.minusSeconds(60), "WRONG_PASSWORD");
        attempt("ana@x.com", "2001:db8:abcd:12::1", clock.now.minusSeconds(120), "WRONG_PASSWORD");
        MvcResult r = get(ACTIVITY, session).andReturn();
        String raw = r.getResponse().getContentAsString();
        JsonNode rows = body(r);
        assertThat(rows.get(0).path("ip").asText()).isEqualTo("203.0.113");
        assertThat(rows.get(1).path("ip").asText()).isEqualTo("2001:db8:abcd::/48");
        assertThat(raw).doesNotContain("203.0.113.45").doesNotContain("2001:db8:abcd:12::1");
        assertThat(rows.get(0).path("device").asText()).isEqualTo(DeviceLabel.UNKNOWN);
        assertThat(rows.get(0).path("city").isNull() || rows.get(0).path("city").isMissingNode()).isTrue();
    }

    @Test
    @DisplayName("RN-ACE-25: CA7: sem sessão 401; com sessão de gestão ou de portal, 200 com a própria conta")
    void needsSession() throws Exception {
        assertThat(get(ACTIVITY, null).andReturn().getResponse().getStatus()).isEqualTo(401);
        person("ana@x.com", "ADMINISTRATOR");
        person("bia@x.com", "GUARDIAN");
        assertThat(activity(sessionWith("ana@x.com", FIREFOX))).hasSize(1);
        assertThat(activity(sessionWith("bia@x.com", CHROME))).hasSize(1);
    }
}
