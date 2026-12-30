package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

/** RN-ACE-19 (issue 1198): o que a tela consulta sozinha não é uso; a sessão sem uso vence mesmo com a aba aberta. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class SessionUseIT extends AuthBase {
    private static final String BELL = "/api/v1/notifications/unread-count";
    private static final String SHELL = "/api/v1/portal/shell";
    private static final String SESSION = "/api/v1/auth/session";

    private int status(String url, Cookie session) throws Exception {
        return get(url, session).andReturn().getResponse().getStatus();
    }

    private Instant at(String column, Cookie session) {
        return admin.queryForObject("select " + column + " from account_session where token_hash = ?", OffsetDateTime.class, Codes.hash(session.getValue())).toInstant();
    }

    private Instant linkAccess() {
        return admin.queryForObject("select last_access_at from account_link", OffsetDateTime.class).toInstant();
    }

    private Cookie manager() throws Exception {
        link(account("mgr@x.com"), org(), "ADMINISTRATOR", "ACTIVE");
        return sessionOf("mgr@x.com");
    }

    @Test
    @DisplayName("RN-ACE-19 #1198 CA6: gestão com a aba aberta e só o sino consultando: dentro das 12 horas segue, depois dá 401")
    void openTabExpires() throws Exception {
        Cookie session = manager();
        for (int hour = 1; hour <= 11; hour++) {
            clock.now = clock.now.plus(Duration.ofHours(1));
            assertThat(status(BELL, session)).as("hora " + hour).isNotEqualTo(401);
        }
        clock.now = clock.now.plus(Duration.ofHours(1)).plusSeconds(1);
        assertThat(status(BELL, session)).isEqualTo(401);
        assertThat(status(SESSION, session)).isEqualTo(401);
    }

    @Test
    @DisplayName("RN-ACE-19 #1198 CA7: um uso de verdade na 11ª hora vale mais 12 horas a partir dele, com o sino consultando no meio")
    void realUseRenews() throws Exception {
        Cookie session = manager();
        clock.now = clock.now.plus(Duration.ofHours(11));
        assertThat(status(BELL, session)).isNotEqualTo(401);
        assertThat(status(SESSION, session)).isEqualTo(200);
        clock.now = clock.now.plus(Duration.ofHours(11));
        assertThat(status(BELL, session)).isNotEqualTo(401);
        clock.now = clock.now.plus(Duration.ofHours(1)).minusSeconds(1);
        assertThat(status(BELL, session)).isNotEqualTo(401);
        clock.now = clock.now.plusSeconds(2);
        assertThat(status(BELL, session)).isEqualTo(401);
    }

    @Test
    @DisplayName("RN-ACE-19 #1198 CA8: só as rotas da lista não renovam, mesmo com o caminho codificado; as vizinhas renovam")
    void whatCounts() throws Exception {
        Cookie session = manager();
        Instant used = at("last_used_at", session), expires = at("expires_at", session), access = linkAccess();
        clock.now = clock.now.plus(Duration.ofHours(1));
        for (String url : List.of(BELL, BELL + "?x=1", SHELL, "/api/v1/subscription/payments/" + UUID.randomUUID(), "/api/v1/portal/payments/" + UUID.randomUUID(),
                "/api/v1/public/charges/" + "A".repeat(43))) { // issue 1290: a volta da página do provedor consulta por relógio
            assertThat(status(url, session)).as(url).isNotEqualTo(401);
            assertThat(at("last_used_at", session)).as(url).isEqualTo(used);
            assertThat(at("expires_at", session)).as(url).isEqualTo(expires);
            assertThat(linkAccess()).as(url).isEqualTo(access); // nem o último acesso do vínculo (RF-ACE-07)
        }
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(java.net.URI.create("/api/v1/notifications/%75nread-count"))
                .secure(true).cookie(session));
        assertThat(at("last_used_at", session)).as("codificado").isEqualTo(used);
        for (String url : List.of(SESSION, "/api/v1/notifications", "/api/v1/portal/payments/options?ids=" + UUID.randomUUID(), "/api/v1/portal/home")) {
            clock.now = clock.now.plus(Duration.ofHours(1));
            assertThat(status(url, session)).as(url).isNotEqualTo(401);
            assertThat(at("last_used_at", session)).as(url).isEqualTo(clock.now);
            assertThat(linkAccess()).as(url).isEqualTo(clock.now);
            assertThat(at("expires_at", session)).as(url).isEqualTo(clock.now.plus(Duration.ofHours(12)));
        }
    }

    @Test
    @DisplayName("RN-ACE-19 #1198 CA9: no portal, só a moldura consultando: 30 dias e a sessão vence")
    void portal() throws Exception {
        link(account("stu@x.com"), org(), "STUDENT", "ACTIVE");
        Cookie session = sessionOf("stu@x.com");
        clock.now = clock.now.plus(Duration.ofDays(29));
        assertThat(status(SHELL, session)).isNotEqualTo(401);
        clock.now = clock.now.plus(Duration.ofDays(1)).plusSeconds(1);
        assertThat(status(SHELL, session)).isEqualTo(401);
    }
}
