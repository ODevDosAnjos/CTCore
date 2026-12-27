package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;

/** RF-PNL-08 (CA2, CA3, CA4, CA11): criar, listar, editar e encerrar avisos pelo painel, com situação calculada em Brasília e auditoria sem organização. */
@Import({AuthBase.Config.class})
class PlatformNoticesIT extends PlatformNoticesBase {
    private static final List<String> BOTH = List.of("COORDINATOR", "ADMINISTRATOR");

    private String field(HttpMethod method, String url, Object body, Cookie owner) throws Exception {
        var r = call(method, url, body, owner);
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        return body(r).path("fields").get(0).path("field").asText();
    }

    @Test
    @DisplayName("CA2: aviso válido vale (201, LIVE); audiência vazia, de aluno ou desconhecida, título e texto fora do tamanho, datas trocadas, início de ontem e importante ausente, 400 no campo")
    void create() throws Exception {
        Cookie owner = staff("OWNER");
        UUID id = create(owner, notice("Manutenção programada", BOTH, false, "2026-10-17", "2026-10-20"));
        JsonNode row = read(NOTICES, owner).get(0);
        assertThat(row.path("id").asText()).isEqualTo(id.toString());
        assertThat(row.path("status").asText()).isEqualTo("LIVE");
        assertThat(row.path("emailSent").asBoolean()).isFalse();
        assertThat(row.path("audience")).extracting(JsonNode::asText).containsExactly("COORDINATOR", "ADMINISTRATOR");
        assertThat(audits("platform_notice.created", id.toString())).isEqualTo(1);

        for (List<String> bad : List.of(List.<String>of(), List.of("STUDENT"), List.of("GUARDIAN"), List.of("COORDINATOR", "OUTRO"))) {
            assertThat(field(HttpMethod.POST, NOTICES, notice("Título válido", bad, false, "2026-10-17", "2026-10-18"), owner)).as(bad.toString()).isEqualTo("audience");
        }
        assertThat(field(HttpMethod.POST, NOTICES, notice("ab", BOTH, false, "2026-10-17", "2026-10-18"), owner)).isEqualTo("title");
        assertThat(field(HttpMethod.POST, NOTICES, notice("a".repeat(121), BOTH, false, "2026-10-17", "2026-10-18"), owner)).isEqualTo("title");
        var shortText = notice("Título válido", BOTH, false, "2026-10-17", "2026-10-18");
        shortText.put("text", "abcd");
        assertThat(field(HttpMethod.POST, NOTICES, shortText, owner)).isEqualTo("text");
        shortText.put("text", "a".repeat(501));
        assertThat(field(HttpMethod.POST, NOTICES, shortText, owner)).isEqualTo("text");
        assertThat(field(HttpMethod.POST, NOTICES, notice("Título válido", BOTH, false, "2026-10-18", "2026-10-17"), owner)).isEqualTo("endsOn");
        assertThat(field(HttpMethod.POST, NOTICES, notice("Título válido", BOTH, false, "2026-10-16", "2026-10-18"), owner)).isEqualTo("startsOn");
        var noFlag = notice("Título válido", BOTH, false, "2026-10-17", "2026-10-18");
        noFlag.remove("important");
        assertThat(field(HttpMethod.POST, NOTICES, noFlag, owner)).isEqualTo("important");
        assertThat(read(NOTICES, owner)).hasSize(1);
    }

    @Test
    @DisplayName("CA3: agendado, no ar, terminado e encerrado pelo Dono; o dia vira às 00:00 de Brasília, não de UTC")
    void status() throws Exception {
        Cookie owner = staff("OWNER");
        create(owner, notice("Agendado", BOTH, false, "2026-10-18", "2026-10-19"));
        create(owner, notice("No ar", BOTH, false, "2026-10-17", "2026-10-17"));
        create(owner, notice("Terminado", BOTH, false, "2026-10-17", "2026-10-17"));
        UUID closed = create(owner, notice("Encerrado", BOTH, false, "2026-10-17", "2026-10-30"));
        assertThat(status(HttpMethod.POST, NOTICES + "/" + closed + "/end", null, owner)).isEqualTo(204);

        assertThat(statuses(owner)).containsEntry("Agendado", "SCHEDULED").containsEntry("No ar", "LIVE").containsEntry("Terminado", "LIVE").containsEntry("Encerrado", "ENDED");
        // 23:30 em Brasília: ainda é dia 17; 00:30 do dia 18 em Brasília (03:30 UTC): o do dia 17 terminou e o agendado entrou no ar
        clock.now = Instant.parse("2026-10-18T02:30:00Z");
        assertThat(statuses(owner)).containsEntry("Agendado", "SCHEDULED").containsEntry("Terminado", "LIVE");
        clock.now = Instant.parse("2026-10-18T03:30:00Z");
        assertThat(statuses(owner)).containsEntry("Agendado", "LIVE").containsEntry("Terminado", "ENDED").containsEntry("Encerrado", "ENDED");
        clock.now = Instant.parse("2026-10-20T15:00:00Z");
        assertThat(statuses(owner)).containsEntry("Agendado", "ENDED");
    }

    private Map<String, String> statuses(Cookie ignored) throws Exception {
        Cookie owner = staff("OWNER");
        Map<String, String> out = new java.util.HashMap<>();
        for (JsonNode n : read(NOTICES, owner)) out.put(n.path("title").asText(), n.path("status").asText());
        return out;
    }

    @Test
    @DisplayName("CA4: editar vale, encerrar tira da gestão e grava a auditoria; de novo, 409; id inexistente, 404")
    void editAndEnd() throws Exception {
        Cookie owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        Cookie coordinator = member(org, "COORDINATOR", "coord@x.test");
        UUID id = create(owner, notice("Aviso original", BOTH, false, "2026-10-17", "2026-10-20"));
        assertThat(status(HttpMethod.PUT, NOTICES + "/" + id, notice("Aviso editado", BOTH, false, "2026-10-17", "2026-10-25"), owner)).isEqualTo(204);
        JsonNode row = read(NOTICES, owner).get(0);
        assertThat(row.path("title").asText()).isEqualTo("Aviso editado");
        assertThat(row.path("endsOn").asText()).isEqualTo("2026-10-25");
        assertThat(audits("platform_notice.updated", id.toString())).isEqualTo(1);
        assertThat(read("/api/v1/notices/active", coordinator)).hasSize(1);

        assertThat(status(HttpMethod.POST, NOTICES + "/" + id + "/end", null, owner)).isEqualTo(204);
        assertThat(read(NOTICES, owner).get(0).path("status").asText()).isEqualTo("ENDED");
        assertThat(read("/api/v1/notices/active", coordinator)).isEmpty();
        assertThat(audits("platform_notice.ended", id.toString())).isEqualTo(1);
        assertThat(status(HttpMethod.POST, NOTICES + "/" + id + "/end", null, owner)).isEqualTo(409);
        assertThat(status(HttpMethod.PUT, NOTICES + "/" + id, notice("Outro título", BOTH, false, "2026-10-17", "2026-10-25"), owner)).isEqualTo(409);
        assertThat(status(HttpMethod.POST, NOTICES + "/" + UUID.randomUUID() + "/end", null, owner)).isEqualTo(404);
        assertThat(status(HttpMethod.PUT, NOTICES + "/" + UUID.randomUUID(), notice("Outro título", BOTH, false, "2026-10-17", "2026-10-25"), owner)).isEqualTo(404);
    }

    @Test
    @DisplayName("CA11: a auditoria dos avisos não tem organização, traz o ator e a conta do Dono e nenhum e-mail")
    void audit() throws Exception {
        Cookie owner = staff("OWNER");
        UUID id = create(owner, notice("Aviso auditado", BOTH, false, "2026-10-17", "2026-10-20"));
        var rows = new ArrayList<>(admin.queryForList("select actor_type, actor_id, actor_profile, after_data::text as after from audit_log where organization_id is null and action = 'platform_notice.created' and entity_id = ?", id.toString()));
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("actor_type")).isEqualTo("PLATFORM_OWNER");
        assertThat(rows.get(0).get("actor_id")).isNotNull();
        assertThat(rows.get(0).get("after").toString()).contains("Aviso auditado").doesNotContain("@");
    }
}
