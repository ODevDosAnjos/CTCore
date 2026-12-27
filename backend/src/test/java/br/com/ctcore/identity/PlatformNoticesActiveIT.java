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

/** RF-PNL-08 (CA5, CA6): a gestão lê só os avisos no ar do próprio perfil, no máximo 3, sem dado de organização. */
@Import({AuthBase.Config.class})
class PlatformNoticesActiveIT extends PlatformNoticesBase {
    private static final String ACTIVE = "/api/v1/notices/active";

    private List<String> titles(Cookie session) throws Exception {
        return read(ACTIVE, session).findValuesAsText("title");
    }

    @Test
    @DisplayName("CA5: cada perfil vê só os avisos dele, o importante primeiro; agendado e encerrado não vêm; só id, title, text e important; Aluno e Responsável 403, sem sessão 401")
    void byProfile() throws Exception {
        Cookie owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        Cookie coordinator = member(org, "COORDINATOR", "c@x.test"), administrator = member(org, "ADMINISTRATOR", "a@x.test"), teacher = member(org, "TEACHER", "t@x.test");
        create(owner, notice("Só professor", List.of("TEACHER"), false, "2026-10-17", "2026-10-20"));
        create(owner, notice("Só coordenador", List.of("COORDINATOR"), false, "2026-10-17", "2026-10-20"));
        create(owner, notice("Importante para todos", List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER"), true, "2026-10-17", "2026-10-20"));
        create(owner, notice("Agendado", List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER"), false, "2026-10-18", "2026-10-20"));
        UUID gone = create(owner, notice("Encerrado", List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER"), false, "2026-10-17", "2026-10-20"));
        assertThat(status(HttpMethod.POST, NOTICES + "/" + gone + "/end", null, owner)).isEqualTo(204);

        assertThat(titles(coordinator)).containsExactly("Importante para todos", "Só coordenador");
        assertThat(titles(administrator)).containsExactly("Importante para todos");
        assertThat(titles(teacher)).containsExactly("Importante para todos", "Só professor");
        JsonNode first = read(ACTIVE, coordinator).get(0);
        assertThat(first.fieldNames()).toIterable().containsExactlyInAnyOrder("id", "title", "text", "important");
        assertThat(first.path("important").asBoolean()).isTrue();

        assertThat(status(HttpMethod.GET, ACTIVE, null, member(org, "STUDENT", "s@x.test"))).isEqualTo(403);
        assertThat(status(HttpMethod.GET, ACTIVE, null, member(org, "GUARDIAN", "g@x.test"))).isEqualTo(403);
        assertThat(status(HttpMethod.GET, ACTIVE, null, null)).isEqualTo(401);
    }

    @Test
    @DisplayName("CA5: com quatro avisos para o mesmo perfil, só 3, os mais novos")
    void limit() throws Exception {
        Cookie owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        Cookie teacher = member(org, "TEACHER", "t@x.test");
        for (int i = 1; i <= 4; i++) create(owner, notice("Aviso " + i, List.of("TEACHER"), false, "2026-10-17", "2026-10-20"));
        assertThat(titles(teacher)).containsExactly("Aviso 4", "Aviso 3", "Aviso 2");
    }

    @Test
    @DisplayName("CA6: os Coordenadores de duas organizações recebem o mesmo conjunto e nada de organização aparece na resposta")
    void sameForEveryOrganization() throws Exception {
        Cookie owner = staff("OWNER");
        UUID a = subscribed("Alfa"), b = subscribed("Beta");
        Cookie ca = member(a, "COORDINATOR", "ca@x.test"), cb = member(b, "COORDINATOR", "cb@x.test");
        create(owner, notice("Para todos", List.of("COORDINATOR"), false, "2026-10-17", "2026-10-20"));
        JsonNode ra = read(ACTIVE, ca), rb = read(ACTIVE, cb);
        assertThat(ra).isEqualTo(rb);
        assertThat(ra.toString()).doesNotContain(a.toString()).doesNotContain(b.toString()).doesNotContain("Alfa").doesNotContain("Beta");
        assertThat(ra).hasSize(1);
    }
}
