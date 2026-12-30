package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MvcResult;

/** RN-ACE-19 (issue 1286): the 30 days of Student, Guardian and Professor outlive the browser; a promotion brings the 12 hours at once. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class SessionPersistenceIT extends AuthBase {
    static final String SESSION = "/api/v1/auth/session";
    static final String SESSIONS = "/api/v1/auth/sessions";
    static final String BELL = "/api/v1/notifications/unread-count";
    static final String MONTH = "Max-Age=2592000";

    /** The Set-Cookie of the session in this answer, or null when none went. */
    private static String sent(MvcResult r) {
        return r.getResponse().getHeaders("Set-Cookie").stream().filter(c -> c.startsWith("SESSION=")).findFirst().orElse(null);
    }

    private MvcResult read(Cookie session) throws Exception {
        return get(SESSION, session).andReturn();
    }

    private int status(Cookie session) throws Exception {
        return read(session).getResponse().getStatus();
    }

    private Instant at(String column, Cookie session) {
        OffsetDateTime value = admin.queryForObject("select " + column + " from account_session where token_hash = ?", OffsetDateTime.class,
                Codes.hash(session.getValue()));
        return value == null ? null : value.toInstant();
    }

    private void later(Duration d) {
        clock.now = clock.now.plus(d);
    }

    private String loginCookie(String email) throws Exception {
        MvcResult r = login(email, PASSWORD);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return sent(r);
    }

    @Test
    @DisplayName("RN-ACE-19: Aluno, Responsável e Professor ganham cookie de 30 dias; gestão, plataforma e conta sem vínculo, cookie que some com o navegador")
    void whoStaysSignedIn() throws Exception {
        UUID org = org();
        for (String role : new String[] {"STUDENT", "GUARDIAN", "TEACHER"}) {
            String email = role.toLowerCase() + "@x.com";
            link(account(email), org, role, "ACTIVE");
            assertThat(loginCookie(email)).as(role).contains(MONTH, "HttpOnly", "Secure", "SameSite=Lax", "Path=/");
            Cookie cookie = sessionOf(email);
            assertThat(at("expires_at", cookie)).as(role).isEqualTo(clock.now.plus(Duration.ofDays(30)));
            assertThat(at("cookie_until", cookie)).as(role).isEqualTo(clock.now.plus(Duration.ofDays(30)));
        }
        link(account("coord@x.com"), org, "COORDINATOR", "ACTIVE");
        link(account("adm@x.com"), org, "ADMINISTRATOR", "ACTIVE");
        UUID both = account("misto@x.com");
        link(both, org, "TEACHER", "ACTIVE");
        link(both, org, "ADMINISTRATOR", "ACTIVE");
        UUID staff = account("equipe@x.com");
        admin.update("insert into platform_staff (account_id, role) values (?, 'SUPPORT')", staff);
        link(staff, org, "STUDENT", "ACTIVE");
        account("solta@x.com");
        for (String email : new String[] {"coord@x.com", "adm@x.com", "misto@x.com", "equipe@x.com", "solta@x.com"}) {
            assertThat(loginCookie(email)).as(email).doesNotContain("Max-Age", "Expires");
            Cookie cookie = sessionOf(email);
            assertThat(at("expires_at", cookie)).as(email).isEqualTo(clock.now.plus(Duration.ofHours(12)));
            assertThat(at("cookie_until", cookie)).as(email).isNull();
        }
    }

    @Test
    @DisplayName("RN-ACE-19: o uso renova o cookie uma vez por dia, com o mesmo token; a sessão vence depois de 30 dias parada")
    void renewsOnceADay() throws Exception {
        link(account("prof@x.com"), org(), "TEACHER", "ACTIVE");
        Cookie cookie = sessionOf("prof@x.com");
        assertThat(sent(read(cookie))).isNull();
        later(Duration.ofHours(23));
        assertThat(sent(read(cookie))).isNull();

        later(Duration.ofHours(1).plusSeconds(60));
        MvcResult renewed = read(cookie);
        assertThat(sent(renewed)).startsWith("SESSION=" + cookie.getValue() + ";").contains(MONTH);
        assertThat(renewed.getResponse().getHeader("Cache-Control")).contains("no-store");
        assertThat(at("cookie_until", cookie)).isEqualTo(clock.now.plus(Duration.ofDays(30)));
        assertThat(sent(read(cookie))).isNull();

        later(Duration.ofDays(29));
        assertThat(status(cookie)).isEqualTo(200);
        later(Duration.ofDays(30).plusSeconds(60));
        assertThat(status(cookie)).isEqualTo(401);
    }

    @Test
    @DisplayName("RN-ACE-19: sessão aberta antes da mudança, sem prazo de cookie, ganha os 30 dias na próxima abertura")
    void openSessionGetsTheMonth() throws Exception {
        link(account("stu@x.com"), org(), "STUDENT", "ACTIVE");
        Cookie cookie = sessionOf("stu@x.com");
        admin.update("update account_session set cookie_until = null");

        assertThat(sent(read(cookie))).startsWith("SESSION=" + cookie.getValue() + ";").contains(MONTH);
    }

    @Test
    @DisplayName("RN-ACE-19: a consulta que a tela faz sozinha não renova a sessão do Professor")
    void polledReadsDoNotRenew() throws Exception {
        link(account("prof@x.com"), org(), "TEACHER", "ACTIVE");
        Cookie cookie = sessionOf("prof@x.com");
        Instant expires = at("expires_at", cookie);
        later(Duration.ofDays(2));

        MvcResult r = get(BELL, cookie).andReturn();

        assertThat(r.getResponse().getStatus()).isNotEqualTo(401);
        assertThat(sent(r)).isNull();
        assertThat(at("expires_at", cookie)).isEqualTo(expires);
    }

    @Test
    @DisplayName("RN-ACE-19: aluno que vira Administrador e ficou mais de 12 horas parado entra de novo, sem que ninguém toque na sessão")
    void promotedWhileIdle() throws Exception {
        UUID org = org(), ana = account("ana@x.com");
        link(ana, org, "STUDENT", "ACTIVE");
        Cookie cookie = sessionOf("ana@x.com");
        link(ana, org, "ADMINISTRATOR", "ACTIVE");
        later(Duration.ofHours(12));

        assertThat(status(cookie)).isEqualTo(401);
        assertThat(count("select count(*) from account_session where account_id = ?", ana)).isZero();
    }

    @Test
    @DisplayName("RN-ACE-19: aluno que vira Administrador em uso cai para 12 horas e o cookie perde a duração")
    void promotedInUse() throws Exception {
        UUID org = org(), ana = account("ana@x.com");
        link(ana, org, "STUDENT", "ACTIVE");
        Cookie cookie = sessionOf("ana@x.com");
        later(Duration.ofHours(1));
        link(ana, org, "ADMINISTRATOR", "ACTIVE");

        MvcResult r = read(cookie);

        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(sent(r)).startsWith("SESSION=" + cookie.getValue() + ";").doesNotContain("Max-Age", "Expires");
        assertThat(at("expires_at", cookie)).isEqualTo(clock.now.plus(Duration.ofHours(12)));
        assertThat(at("cookie_until", cookie)).isNull();
        assertThat(sent(read(cookie))).isNull();
        later(Duration.ofHours(12).plusSeconds(1));
        assertThat(status(cookie)).isEqualTo(401);
    }

    @Test
    @DisplayName("RF-ACE-04, RN-ACE-19: a lista de sessões segue o mesmo critério: a parada de quem foi promovido não aparece nem se encerra")
    void listFollowsTheSameRule() throws Exception {
        UUID org = org(), ana = account("ana@x.com");
        link(ana, org, "STUDENT", "ACTIVE");
        Cookie idle = sessionOf("ana@x.com");
        UUID idleId = admin.queryForObject("select id from account_session where token_hash = ?", UUID.class, Codes.hash(idle.getValue()));
        link(ana, org, "ADMINISTRATOR", "ACTIVE");
        later(Duration.ofHours(13));
        Cookie now = sessionOf("ana@x.com");

        assertThat(body(get(SESSIONS, now).andReturn())).hasSize(1);
        assertThat(delete(SESSIONS + "/" + idleId, now).andReturn().getResponse().getStatus()).isEqualTo(404);
    }
}
