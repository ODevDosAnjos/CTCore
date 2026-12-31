package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MvcResult;

/** RF-PNL-05 (issue 139; RN-MOD-04, RN-GRA-01): catálogo, graduação padrão e pedidos de modalidade nova pelo painel. */
@Import({AuthBase.Config.class})
class PlatformCatalogIT extends PlatformNoticesBase {
    private static final String CATALOG = "/api/v1/platform/modalities";
    private static final String REQUESTS = "/api/v1/platform/modality-requests";

    /** O catálogo é global e vem das migrações: sai só o que o teste criou ou mudou (o Wrestling nasce sem padrão e é o único que os testes gravam). */
    @AfterEach
    void restoreCatalog() {
        truncateAll();
        admin.update("delete from modality_default_level where modality_id = (select id from modality where name = 'Wrestling')");
        admin.update("delete from modality where name in ('Sambo', 'Sambo Combate', 'Aikido', 'Corrida')");
    }

    private UUID modality(String name) {
        return admin.queryForObject("select id from modality where name = ?", UUID.class, name);
    }

    private static Map<String, Object> level(String name) {
        Map<String, Object> m = new HashMap<>();
        m.put("name", name);
        m.put("color", "#112233");
        m.put("secondaryColor", null);
        m.put("maxDegree", 4);
        m.put("minAge", null);
        m.put("maxAge", null);
        m.put("kids", false);
        return m;
    }

    private static Map<String, Object> with(String key, Object value) {
        Map<String, Object> m = level("Branca");
        m.put(key, value);
        return m;
    }

    private int save(Cookie owner, UUID id, List<?> levels) throws Exception {
        return status(HttpMethod.PUT, CATALOG + "/" + id + "/default-levels", Map.of("levels", levels), owner);
    }

    private String refused(HttpMethod method, String url, Object body, Cookie owner) throws Exception {
        MvcResult r = call(method, url, body, owner);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(400);
        return body(r).path("fields").get(0).path("field").asText();
    }

    private JsonNode entry(Cookie owner, String name) throws Exception {
        for (JsonNode m : read(CATALOG, owner).path("modalities")) {
            if (m.path("name").asText().equals(name)) return m;
        }
        throw new AssertionError(name + " fora do catálogo");
    }

    private void activate(Cookie coordinator, UUID modality) throws Exception {
        assertThat(status(HttpMethod.PUT, "/api/v1/modalities/" + modality + "/activation", Map.of("active", true), coordinator)).isEqualTo(200);
    }

    private UUID ask(Cookie coordinator, String name) throws Exception {
        MvcResult r = call(HttpMethod.POST, "/api/v1/modalities/requests", Map.of("name", name, "note", "Temos turma"), coordinator);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(201);
        return UUID.fromString(body(r).path("id").asText());
    }

    private String requestStatus(UUID id) {
        return admin.queryForObject("select status from modality_request where id = ?", String.class, id);
    }

    private int auditRows() {
        return admin.queryForObject("select count(*) from audit_log where organization_id is null", Integer.class);
    }

    @Test
    @DisplayName("CA1: sem sessão 401; Suporte, gestão, portal e Dono sem duas etapas 403 nas quatro rotas, sem gravar")
    void permission() throws Exception {
        UUID org = subscribed("Alfa");
        Cookie coordinator = member(org, "COORDINATOR", "coord@x.test");
        UUID request = ask(coordinator, "Sambo");
        List<Cookie> denied = new ArrayList<>(List.of(coordinator, staff("SUPPORT")));
        for (String role : new String[] {"ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN"}) {
            denied.add(member(org, role, role.toLowerCase() + "@x.test"));
        }
        UUID plain = account("dono-sem-2fa@x.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", plain);
        denied.add(sessionOf("dono-sem-2fa@x.test"));
        denied.add(null);
        UUID wrestling = modality("Wrestling");
        for (Cookie session : denied) {
            int expected = session == null ? 401 : 403;
            assertThat(status(HttpMethod.GET, CATALOG, null, session)).isEqualTo(expected);
            assertThat(status(HttpMethod.POST, CATALOG, Map.of("name", "Aikido"), session)).isEqualTo(expected);
            assertThat(status(HttpMethod.PUT, CATALOG + "/" + wrestling + "/default-levels", Map.of("levels", List.of(level("Branca"))), session)).isEqualTo(expected);
            assertThat(status(HttpMethod.POST, REQUESTS + "/" + request + "/dismissal", null, session)).isEqualTo(expected);
        }
        assertThat(requestStatus(request)).isEqualTo("OPEN");
        assertThat(admin.queryForObject("select count(*) from modality", Integer.class)).isEqualTo(14);
        assertThat(admin.queryForObject("select count(*) from modality_default_level where modality_id = ?", Integer.class, wrestling)).isZero();
        assertThat(auditRows()).isZero();
    }

    @Test
    @DisplayName("CA2, CA3: 14 modalidades em ordem, contagem só de ativações ativas; a criada vale para todos sem ser ativada")
    void listAndCreate() throws Exception {
        Cookie owner = staff("OWNER");
        UUID a = subscribed("Alfa");
        UUID b = subscribed("Beta");
        Cookie coordA = member(a, "COORDINATOR", "a@x.test");
        activate(coordA, modality("Judô"));
        activate(member(b, "COORDINATOR", "b@x.test"), modality("Judô"));
        activate(coordA, modality("Boxe"));
        admin.update("update organization_modality set active = false where organization_id = ? and modality_id = ?", a, modality("Boxe"));

        JsonNode list = read(CATALOG, owner).path("modalities");
        assertThat(list).hasSize(14);
        assertThat(list.get(0).path("name").asText()).isEqualTo("Boxe");
        assertThat(entry(owner, "Jiu-Jitsu").path("levels")).hasSize(20);
        assertThat(entry(owner, "Judô").path("levels")).hasSize(15);
        assertThat(entry(owner, "Wrestling").path("levels")).isEmpty();
        assertThat(entry(owner, "Judô").path("organizations").asInt()).isEqualTo(2);
        assertThat(entry(owner, "Boxe").path("organizations").asInt()).isZero();

        assertThat(status(HttpMethod.POST, CATALOG, Map.of("name", "  Sambo "), owner)).isEqualTo(201);
        assertThat(entry(owner, "Sambo").path("organizations").asInt()).isZero();
        assertThat(audits("modality.created", modality("Sambo").toString())).isEqualTo(1);
        JsonNode seen = null;
        for (JsonNode m : read("/api/v1/modalities", coordA)) {
            if (m.path("name").asText().equals("Sambo")) seen = m;
        }
        assertThat(seen).isNotNull();
        assertThat(seen.path("active").asBoolean()).isFalse();
        assertThat(read("/api/v1/public/signup/options", null).toString()).contains("Sambo");
    }

    @Test
    @DisplayName("CA4: nome inválido ou equivalente é 400 em name; duas criações juntas deixam uma modalidade")
    void names() throws Exception {
        Cookie owner = staff("OWNER");
        for (String name : new String[] {"", "A", "A".repeat(61), "judo", " JUDÔ "}) {
            assertThat(refused(HttpMethod.POST, CATALOG, Map.of("name", name), owner)).as(name).isEqualTo("name");
        }
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> one = () -> status(HttpMethod.POST, CATALOG, Map.of("name", "Sambo"), owner);
            Callable<Integer> other = () -> status(HttpMethod.POST, CATALOG, Map.of("name", "sambo"), owner);
            var x = pool.submit(one);
            var y = pool.submit(other);
            assertThat(List.of(x.get(), y.get())).containsExactlyInAnyOrder(201, 400);
        } finally {
            pool.shutdownNow();
        }
        assertThat(admin.queryForObject("select count(*) from modality where lower(name) = 'sambo'", Integer.class)).isEqualTo(1);
        admin.update("delete from modality where lower(name) = 'sambo'");
    }

    @Test
    @DisplayName("CA5: grava na ordem, lista vazia zera; campo inválido é 400 sem gravar; id inexistente 404")
    void levelsValidation() throws Exception {
        Cookie owner = staff("OWNER");
        UUID wrestling = modality("Wrestling");
        String url = CATALOG + "/" + wrestling + "/default-levels";
        assertThat(save(owner, wrestling, List.of(level("Azul"), level("Branca")))).isEqualTo(204);
        assertThat(entry(owner, "Wrestling").path("levels").findValuesAsText("name")).containsExactly("Azul", "Branca");

        Map<String, Object> ages = with("minAge", 20);
        ages.put("maxAge", 10);
        Map<List<?>, String> bad = new HashMap<>();
        bad.put(List.of(with("name", " ")), "levels[0].name");
        bad.put(List.of(with("name", "X")), "levels[0].name");
        bad.put(List.of(with("name", "A".repeat(41))), "levels[0].name");
        bad.put(List.of(level("Branca"), level("branca")), "levels[1].name");
        bad.put(List.of(with("color", "azul")), "levels[0].color");
        bad.put(List.of(with("maxDegree", 11)), "levels[0].maxDegree");
        bad.put(List.of(with("maxAge", 121)), "levels[0].maxAge");
        bad.put(List.of(ages), "levels[0].minAge");
        bad.put(java.util.stream.IntStream.range(0, 31).mapToObj(i -> level("N" + i)).toList(), "levels");
        for (var e : bad.entrySet()) {
            assertThat(refused(HttpMethod.PUT, url, Map.of("levels", e.getKey()), owner)).isEqualTo(e.getValue());
        }
        assertThat(entry(owner, "Wrestling").path("levels")).hasSize(2);
        assertThat(save(owner, UUID.randomUUID(), List.of())).isEqualTo(404);

        assertThat(save(owner, wrestling, List.of())).isEqualTo(204);
        assertThat(entry(owner, "Wrestling").path("levels")).isEmpty();
    }

    @Test
    @DisplayName("CA6, CA10: a cópia da organização não muda, quem ativa depois recebe o novo; salvar o mesmo não audita")
    void copies() throws Exception {
        Cookie owner = staff("OWNER");
        UUID wrestling = modality("Wrestling");
        String graduation = "/api/v1/modalities/" + wrestling + "/graduation";
        assertThat(save(owner, wrestling, List.of(level("Branca")))).isEqualTo(204);
        Cookie a = member(subscribed("Alfa"), "COORDINATOR", "a@x.test");
        activate(a, wrestling);
        assertThat(save(owner, wrestling, List.of(level("Branca"), level("Azul")))).isEqualTo(204);
        assertThat(save(owner, wrestling, List.of(level("Branca"), level("Azul")))).isEqualTo(204);
        assertThat(audits("modality.default_graduation_updated", wrestling.toString())).isEqualTo(2);
        var row = admin.queryForMap("select before_data::text b, after_data::text a from audit_log where action = 'modality.default_graduation_updated' "
                + "and jsonb_array_length(before_data -> 'levels') = 1");
        assertThat((String) row.get("a")).contains("Azul");

        assertThat(read(graduation, a).path("levels")).hasSize(1);
        assertThat(read(graduation, a).path("catalogLevels")).hasSize(2);
        Cookie b = member(subscribed("Beta"), "COORDINATOR", "b@x.test");
        activate(b, wrestling);
        assertThat(read(graduation, b).path("levels")).hasSize(2);
    }

    @Test
    @DisplayName("CA7, CA8: pedidos de todas as organizações sem a pessoa; incluir encerra os de mesmo nome")
    void include() throws Exception {
        Cookie owner = staff("OWNER");
        Cookie a = member(subscribed("Alfa"), "COORDINATOR", "a@x.test");
        Cookie b = member(subscribed("Beta"), "COORDINATOR", "b@x.test");
        UUID first = ask(a, "Sambo");
        UUID second = ask(b, "sambo");
        UUID other = ask(b, "Aikido");

        JsonNode requests = read(CATALOG, owner).path("requests");
        assertThat(requests).hasSize(3);
        JsonNode newest = requests.get(0);
        assertThat(newest.path("name").asText()).isEqualTo("Aikido");
        assertThat(newest.path("organization").path("name").asText()).isEqualTo("Beta");
        assertThat(newest.path("note").asText()).isEqualTo("Temos turma");
        List<String> keys = new ArrayList<>();
        newest.fieldNames().forEachRemaining(keys::add);
        assertThat(keys).containsExactlyInAnyOrder("id", "name", "note", "organization", "createdAt");

        assertThat(status(HttpMethod.POST, CATALOG, Map.of("name", "Sambo Combate", "requestId", first), owner)).isEqualTo(201);
        assertThat(requestStatus(first)).isEqualTo("ADDED");
        assertThat(requestStatus(second)).isEqualTo("ADDED");
        assertThat(requestStatus(other)).isEqualTo("OPEN");
        assertThat(entry(owner, "Sambo Combate").path("organizations").asInt()).isZero();
        assertThat(audits("modality.request_included", first.toString())).isEqualTo(1);
        assertThat(audits("modality.request_included", second.toString())).isEqualTo(1);
        assertThat(read(CATALOG, owner).path("requests")).hasSize(1);

        // Nome que já existe no catálogo: só encerra os pedidos.
        assertThat(status(HttpMethod.POST, CATALOG, Map.of("name", "judo", "requestId", other), owner)).isEqualTo(201);
        assertThat(requestStatus(other)).isEqualTo("ADDED");
        assertThat(admin.queryForObject("select count(*) from modality", Integer.class)).isEqualTo(15);
    }

    @Test
    @DisplayName("CA9, CA10: recusar permite pedir de novo; pedido inexistente ou encerrado é 404 sem modalidade nem auditoria")
    void dismiss() throws Exception {
        Cookie owner = staff("OWNER");
        Cookie a = member(subscribed("Alfa"), "COORDINATOR", "a@x.test");
        UUID request = ask(a, "Corrida");
        String url = REQUESTS + "/" + request + "/dismissal";
        assertThat(status(HttpMethod.POST, url, null, owner)).isEqualTo(204);
        assertThat(requestStatus(request)).isEqualTo("DISMISSED");
        assertThat(audits("modality.request_dismissed", request.toString())).isEqualTo(1);
        int before = auditRows();
        assertThat(status(HttpMethod.POST, url, null, owner)).isEqualTo(404);
        assertThat(status(HttpMethod.POST, REQUESTS + "/" + UUID.randomUUID() + "/dismissal", null, owner)).isEqualTo(404);
        assertThat(status(HttpMethod.POST, CATALOG, Map.of("name", "Corrida", "requestId", request), owner)).isEqualTo(404);
        assertThat(admin.queryForObject("select count(*) from modality", Integer.class)).isEqualTo(14);
        assertThat(auditRows()).isEqualTo(before);
        ask(a, "Corrida");
    }
}
