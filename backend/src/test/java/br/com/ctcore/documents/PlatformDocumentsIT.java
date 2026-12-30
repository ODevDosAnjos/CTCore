package br.com.ctcore.documents;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-PNL-07: modelos no painel. */
class PlatformDocumentsIT extends DocumentsBase {
    @Test
    @DisplayName("RF-PNL-07 CA1: sem sessão 401; Suporte e perfis de organização 403 nas três rotas, sem gravar")
    void permission() throws Exception {
        Tenant t = tenant();
        List<AccountPrincipal> refused = new java.util.ArrayList<>(List.of(member("SUPPORT")));
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) refused.add(staff(t, role));
        refused.add(null);
        for (AccountPrincipal who : refused) {
            int status = who == null ? 401 : 403;
            assertThat(send(HttpMethod.GET, PLATFORM, null, who).getStatus()).isEqualTo(status);
            assertThat(send(HttpMethod.GET, PLATFORM + "/TERMS", null, who).getStatus()).isEqualTo(status);
            assertThat(publish(who, "TERMS", null, TEXT, 2).getStatus()).isEqualTo(status);
        }
        assertThat(count("select count(*) from platform_document where published_by_account_id is not null")).isZero();
    }

    @Test
    @DisplayName("RF-PNL-07 CA2: banco novo tem os onze modelos na versão 1 (o contrato na 2, da issue 133, e os termos na 2, da issue 1266), com data só nos três primeiros")
    void list() throws Exception {
        JsonNode items = ok(send(HttpMethod.GET, PLATFORM, null, member("OWNER")), 200).get("items");
        assertThat(items).hasSize(11);
        for (JsonNode item : items) {
            String kind = item.get("kind").asText();
            boolean dpa = kind.equals("DPA"), terms = kind.equals("TERMS");
            assertThat(item.get("version").asInt()).isEqualTo(dpa || terms ? 2 : 1);
            boolean seeded = List.of("TERMS", "DPA", "PRIVACY").contains(item.get("kind").asText());
            assertThat(item.get("publishedAt").isNull()).isEqualTo(!seeded);
            if (seeded) assertThat(item.get("publishedAt").asText()).startsWith(dpa ? "2026-12-28" : terms ? "2026-12-29" : "2026-09-01");
        }
    }

    @Test
    @DisplayName("RF-PNL-07 CA3: publicar sobe a versão, guarda a anterior e audita sem organização")
    void publishes() throws Exception {
        var owner = member("OWNER");
        JsonNode r = ok(publish(owner, "TERMS", null, TEXT, 2), 201);
        assertThat(r.get("version").asInt()).isEqualTo(3);
        assertThat(r.get("body").asText()).isEqualTo(TEXT);
        assertThat(count("select count(*) from platform_document where kind = 'TERMS'")).isEqualTo(3);
        assertThat(count("select count(*) from audit_log where action = 'platform-document.published' and organization_id is null and entity_id = 'TERMS:3'")).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-PNL-07 CA4: texto igual, fora dos limites, chaves em termo e campo desconhecido: 400 no campo")
    void validates() throws Exception {
        var owner = member("OWNER");
        String current = ok(send(HttpMethod.GET, PLATFORM + "/ENROLLMENT", null, owner), 200).get("body").asText();
        assertField(publish(owner, "ENROLLMENT", null, current, 1), "body");
        assertField(publish(owner, "ENROLLMENT", null, "curto", 1), "body");
        assertField(publish(owner, "ENROLLMENT", null, "x".repeat(20001), 1), "body");
        assertField(publish(owner, "IMAGE_USE", null, TEXT + " {nome}", 1), "body");
        assertField(publish(owner, "WELCOME", "", "Olá", 1), "subject");
        assertField(publish(owner, "WELCOME", "x".repeat(151), "Olá", 1), "subject");
        assertField(publish(owner, "WELCOME", "Oi", "Olá, {turma}", 1), "body");
        assertField(publish(owner, "WELCOME", "Oi {nome", "Olá", 1), "subject");
        assertField(publish(owner, "WELCOME", "Oi", "", 1), "body");
        ok(publish(owner, "ANNOUNCEMENT_GENERAL", "Comunicado", "", 1), 201);
        assertThat(publish(owner, "NOPE", null, TEXT, 1).getStatus()).isEqualTo(404);
        assertThat(count("select count(*) from platform_document where published_by_account_id is not null and kind <> 'ANNOUNCEMENT_GENERAL'")).isZero();
    }

    private void assertField(org.springframework.mock.web.MockHttpServletResponse r, String field) throws Exception {
        assertThat(ok(r, 400).get("fields").get(0).get("field").asText()).isEqualTo(field);
    }

    @Test
    @DisplayName("RF-PNL-07 CA4: versão base antiga ou duas publicações simultâneas: uma grava e a outra recebe 409")
    void concurrency() throws Exception {
        var owner = member("OWNER");
        var pool = Executors.newFixedThreadPool(2);
        try {
            var a = pool.submit(() -> publish(owner, "DPA", null, TEXT + " A", 2).getStatus());
            var b = pool.submit(() -> publish(owner, "DPA", null, TEXT + " B", 2).getStatus());
            assertThat(List.of(a.get(30, TimeUnit.SECONDS), b.get(30, TimeUnit.SECONDS))).containsExactlyInAnyOrder(201, 409);
        } finally {
            pool.shutdown();
        }
        assertThat(ok(publish(owner, "DPA", null, TEXT + " C", 2), 409).get("code").asText()).isEqualTo("TERMS_VERSION_CONFLICT");
    }

    @Test
    @DisplayName("RF-PNL-07 CA6: boas-vindas e textos iniciais dos comunicados usam a versão atual")
    void emails() throws Exception {
        var owner = member("OWNER");
        ok(publish(owner, "WELCOME", "Chegou à {unidade}", "Oi, {nome}!", 1), 201);
        ok(publish(owner, "ANNOUNCEMENT_GENERAL", "Recado", "Recado de {unidade}", 1), 201);
        assertThat(texts.platform(br.com.ctcore.mail.TextModel.WELCOME).body()).isEqualTo("Oi, {nome}!");
        var general = texts.announcementTemplates().templates().get("GENERAL");
        assertThat(general.title()).isEqualTo("Recado");
        assertThat(general.body()).isEqualTo("Recado de {unidade}");
    }

    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.mail.TextModels texts;

    @Test
    @DisplayName("RF-PNL-07 CA7: rota pública só dos três documentos, sem sessão e com CORS liberado")
    void publicRoute() throws Exception {
        ok(publish(member("OWNER"), "PRIVACY", null, TEXT, 1), 201);
        var r = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/public/documents/PRIVACY")
                .header("Origin", "https://site.example"), null).getResponse();
        JsonNode body = ok(r, 200);
        assertThat(body.get("version").asInt()).isEqualTo(2);
        assertThat(body.get("body").asText()).isEqualTo(TEXT);
        assertThat(r.getHeader("Access-Control-Allow-Origin")).isEqualTo("*");
        for (String kind : new String[] {"ENROLLMENT", "WELCOME", "X"}) {
            assertThat(send(HttpMethod.GET, "/api/v1/public/documents/" + kind, null, null).getStatus()).isEqualTo(404);
        }
    }
}
