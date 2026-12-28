package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;

/** RN-PNL-03: a liberação é do Coordenador, dura 24 horas e ele a encerra antes. */
@Import({AuthBase.Config.class})
class SupportAccessIT extends SupportBase {

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA7 e CA8: libera por 24 h, uma por vez; encerra uma vez; a lista traz situação e alterações")
    void grantsAndEnds() throws Exception {
        UUID org = subscribed("Alfa");
        Cookie coordinator = member("COORDINATOR", org);
        var created = call(HttpMethod.POST, ACCESS, null, coordinator);
        assertThat(created.getResponse().getStatus()).isEqualTo(201);
        String id = body(created).path("id").asText();
        assertThat(body(created).path("status").asText()).isEqualTo("ACTIVE");
        assertThat(java.time.OffsetDateTime.parse(body(created).path("expiresAt").asText()).toInstant())
                .isEqualTo(java.time.OffsetDateTime.parse(body(created).path("grantedAt").asText()).toInstant().plusSeconds(24 * 3600));
        assertThat(status(HttpMethod.POST, ACCESS, coordinator)).isEqualTo(409);

        var ended = call(HttpMethod.POST, ACCESS + "/" + id + "/end", null, coordinator);
        assertThat(ended.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(ended).path("status").asText()).isEqualTo("ENDED");
        assertThat(status(HttpMethod.POST, ACCESS + "/" + id + "/end", coordinator)).isEqualTo(409);

        clock.now = clock.now.plusSeconds(60);
        String second = body(call(HttpMethod.POST, ACCESS, null, coordinator)).path("id").asText();
        // Vencida: o registro fica no passado em vez de o relógio andar 24 h, que venceria também a sessão.
        admin.update("update support_grant set granted_at = granted_at - interval '24 hours', expires_at = expires_at - interval '24 hours' where id = ?::uuid", second);
        assertThat(status(HttpMethod.POST, ACCESS + "/" + second + "/end", coordinator)).isEqualTo(409);
        JsonNode items = body(call(HttpMethod.GET, ACCESS, null, coordinator)).path("items");
        assertThat(items).extracting(i -> i.path("status").asText()).containsExactly("ENDED", "EXPIRED");
        assertThat(items.get(0).path("grantedByName").asText()).isEqualTo("Nome");
        assertThat(items.get(0).path("changes").asLong()).isZero();
        assertThat(actions(org)).containsExactlyInAnyOrder("support.access_granted", "support.access_ended", "support.access_granted");
    }

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA7: Administrador, Professor e portal 403; de outra organização 404 e nada dela aparece")
    void profilesAndIsolation() throws Exception {
        UUID alfa = subscribed("Alfa");
        UUID beta = subscribed("Beta");
        Cookie inAlfa = member("COORDINATOR", alfa);
        Cookie inBeta = member("COORDINATOR", beta);
        String id = body(call(HttpMethod.POST, ACCESS, null, inAlfa)).path("id").asText();
        for (String role : List.of("ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            Cookie session = member(role, alfa);
            assertThat(status(HttpMethod.GET, ACCESS, session)).as(role).isEqualTo(403);
            assertThat(status(HttpMethod.POST, ACCESS, session)).as(role).isEqualTo(403);
            assertThat(status(HttpMethod.POST, ACCESS + "/" + id + "/end", session)).as(role).isEqualTo(403);
        }
        assertThat(status(HttpMethod.GET, ACCESS, null)).isEqualTo(401);
        assertThat(body(call(HttpMethod.GET, ACCESS, null, inBeta)).path("items")).isEmpty();
        assertThat(status(HttpMethod.POST, ACCESS + "/" + id + "/end", inBeta)).isEqualTo(404);
        assertThat(count("select count(*) from support_grant where ended_at is not null")).isZero();
    }
}
