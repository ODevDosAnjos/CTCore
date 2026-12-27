package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;

/** RF-PNL-08 (CA9, CA10, CA11): notas de versão criadas, editadas e apagadas pelo Dono e lidas pela gestão. */
@Import({AuthBase.Config.class})
class PlatformReleaseNotesIT extends PlatformNoticesBase {
    private static final String READ = "/api/v1/release-notes";

    private UUID createNote(Cookie owner, Object body) throws Exception {
        var r = call(HttpMethod.POST, NOTES, body, owner);
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        return UUID.fromString(body(r).path("id").asText());
    }

    private String field(Object body, Cookie owner) throws Exception {
        var r = call(HttpMethod.POST, NOTES, body, owner);
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        return body(r).path("fields").get(0).path("field").asText();
    }

    @Test
    @DisplayName("CA9: nota válida vale e aparece no topo; área desconhecida, data de amanhã, título curto e texto de 1001 caracteres, 400 no campo; edita, apaga, 404 e auditoria")
    void crud() throws Exception {
        Cookie owner = staff("OWNER");
        UUID old = createNote(owner, note("2026-10-10", "home", "Nota antiga"));
        UUID id = createNote(owner, note("2026-10-17", "finance", "Cobranças mais claras"));
        JsonNode list = read(NOTES, owner);
        assertThat(list.get(0).path("id").asText()).isEqualTo(id.toString());
        assertThat(list.get(0).path("area").asText()).isEqualTo("finance");
        assertThat(list.get(1).path("id").asText()).isEqualTo(old.toString());

        assertThat(field(note("2026-10-17", "outra", "Título válido"), owner)).isEqualTo("area");
        assertThat(field(note("2026-10-18", "home", "Título válido"), owner)).isEqualTo("publishedOn");
        assertThat(field(note("2026-10-17", "home", "ab"), owner)).isEqualTo("title");
        var longText = note("2026-10-17", "home", "Título válido");
        longText.put("text", "a".repeat(1001));
        assertThat(field(longText, owner)).isEqualTo("text");

        assertThat(status(HttpMethod.PUT, NOTES + "/" + id, note("2026-10-16", "people", "Título editado"), owner)).isEqualTo(204);
        assertThat(read(NOTES, owner).get(0).path("title").asText()).isEqualTo("Título editado");
        assertThat(status(HttpMethod.DELETE, NOTES + "/" + id, null, owner)).isEqualTo(204);
        assertThat(read(NOTES, owner)).hasSize(1);
        assertThat(status(HttpMethod.DELETE, NOTES + "/" + id, null, owner)).isEqualTo(404);
        assertThat(status(HttpMethod.PUT, NOTES + "/" + UUID.randomUUID(), note("2026-10-16", "people", "Título editado"), owner)).isEqualTo(404);
        for (String action : new String[] {"release_note.created", "release_note.updated", "release_note.deleted"}) {
            assertThat(audits(action, id.toString())).as(action).isEqualTo(1);
        }
    }

    @Test
    @DisplayName("CA10: a gestão lê as notas de hoje para trás, da mais recente para a mais antiga; Aluno e Responsável 403, sem sessão 401")
    void management() throws Exception {
        Cookie owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        createNote(owner, note("2026-10-16", "home", "Ontem"));
        createNote(owner, note("2026-10-17", "reports", "Hoje"));
        UUID tomorrow = createNote(owner, note("2026-10-17", "settings", "Amanhã"));
        admin.update("update release_note set published_on = date '2026-10-18' where id = ?", tomorrow);
        for (String role : new String[] {"COORDINATOR", "ADMINISTRATOR", "TEACHER"}) {
            JsonNode notes = read(READ, member(org, role, role.toLowerCase() + "@x.test"));
            assertThat(notes.findValuesAsText("title")).containsExactly("Hoje", "Ontem");
            assertThat(notes.get(0).has("createdBy")).isFalse();
        }
        assertThat(status(HttpMethod.GET, READ, null, member(org, "STUDENT", "s@x.test"))).isEqualTo(403);
        assertThat(status(HttpMethod.GET, READ, null, member(org, "GUARDIAN", "g@x.test"))).isEqualTo(403);
        assertThat(status(HttpMethod.GET, READ, null, null)).isEqualTo(401);
    }
}
