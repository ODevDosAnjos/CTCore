package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

/** #175: "seen up to" mark of the release notes, per account, with real database. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class AccountNewsIT extends AuthBase {
    static final String SESSION = "/api/v1/auth/session";
    static final String NEWS = "/api/v1/auth/news-seen";

    UUID org, ana, bia;
    Cookie anaCookie, biaCookie;

    @BeforeEach
    void data() throws Exception {
        PostgresIT.truncateCascade(admin, "organization", "account", "login_attempt");
        org = org("Um");
        ana = account("ana@example.com");
        bia = account("bia@example.com");
        UUID anaLink = link(ana, org, "TEACHER", "ACTIVE");
        UUID biaLink = link(bia, org, "TEACHER", "ACTIVE");
        anaCookie = sessionOf("ana@example.com");
        put("/api/v1/auth/session/link", Map.of("linkId", anaLink), anaCookie);
        biaCookie = sessionOf("bia@example.com");
        put("/api/v1/auth/session/link", Map.of("linkId", biaLink), biaCookie);
    }

    @AfterEach
    void clean() {
        PostgresIT.truncateCascade(admin, "organization", "account", "login_attempt");
    }

    int status(Object body, Cookie c) throws Exception {
        return put(NEWS, body, c).andReturn().getResponse().getStatus();
    }

    String seen(Cookie c) throws Exception {
        var node = body(get(SESSION, c).andReturn()).path("account").path("newsSeenUntil");
        return node.isNull() || node.isMissingNode() ? null : node.asText();
    }

    List<Map<String, Object>> audits() {
        return admin.queryForList("select organization_id, action, entity_id, before_data::text as before, after_data::text as after "
                + "from audit_log where action = 'account.news_seen'");
    }

    @Test
    @DisplayName("#175: CA10: grava a marca da própria conta, audita sem dados, só avança; CA11: outra conta não muda")
    void marksOnlyTheOwnAccountAndOnlyForward() throws Exception {
        assertThat(seen(anaCookie)).isNull();
        assertThat(status(Map.of("until", "2026-12-17"), anaCookie)).isEqualTo(204);
        assertThat(seen(anaCookie)).isEqualTo("2026-12-17");
        assertThat(seen(biaCookie)).isNull();
        assertThat(audits()).singleElement().satisfies(a -> {
            assertThat(a.get("organization_id")).isEqualTo(org);
            assertThat(a.get("entity_id")).isEqualTo(ana.toString());
            assertThat(a.get("before")).isNull();
            assertThat(a.get("after")).isNull();
        });

        assertThat(status(Map.of("until", "2026-12-01"), anaCookie)).isEqualTo(204);
        assertThat(seen(anaCookie)).isEqualTo("2026-12-17");
        assertThat(audits()).hasSize(1);

        assertThat(status(Map.of("until", "2027-01-05"), anaCookie)).isEqualTo(204);
        assertThat(seen(anaCookie)).isEqualTo("2027-01-05");
        assertThat(audits()).hasSize(2);
    }

    @Test
    @DisplayName("#175: CA10: data inválida ou ausente 400, sem sessão 401")
    void rejectsInvalidInput() throws Exception {
        assertThat(status(Map.of("until", "17/12/2026"), anaCookie)).isEqualTo(400);
        assertThat(status(Map.of("until", "2026-02-30"), anaCookie)).isEqualTo(400);
        assertThat(status(Map.of(), anaCookie)).isEqualTo(400);
        assertThat(status(Map.of("until", "2026-12-17"), null)).isEqualTo(401);
        assertThat(seen(anaCookie)).isNull();
        assertThat(audits()).isEmpty();
    }
}
