package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.Scopes;
import br.com.ctcore.storage.FileStorage;
import br.com.ctcore.storage.S3FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** #627 (RF-ORG-04): capa e fotos da estrutura da unidade, com banco e armazenamento reais. */
class UnitPhotosIT extends UnitBase {
    @Autowired S3FileStorage storage;

    static MockHttpServletRequestBuilder putCover(UUID unit, byte[] content) {
        return MockMvcRequestBuilders.multipart(HttpMethod.PUT, "/api/v1/units/" + unit + "/photos/cover")
                .file(new MockMultipartFile("file", "capa.png", "image/png", content));
    }

    static MockHttpServletRequestBuilder addPhoto(UUID unit, byte[] content) {
        return MockMvcRequestBuilders.multipart(HttpMethod.POST, "/api/v1/units/" + unit + "/photos")
                .file(new MockMultipartFile("file", "foto.jpg", "image/jpeg", content));
    }

    static MockHttpServletRequestBuilder deleteCover(UUID unit) {
        return MockMvcRequestBuilders.delete("/api/v1/units/" + unit + "/photos/cover");
    }

    static MockHttpServletRequestBuilder deletePhoto(UUID unit, String id) {
        return MockMvcRequestBuilders.delete("/api/v1/units/" + unit + "/photos/" + id);
    }

    static byte[] jpg(int w, int h) throws Exception {
        return LogoImageTest.image("jpg", w, h);
    }

    private JsonNode ok(MockHttpServletRequestBuilder request, AccountPrincipal who, int status) throws Exception {
        MockHttpServletResponse response = call(request, who).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(status);
        return body(response);
    }

    private void invalid(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        MockHttpServletResponse response = call(request, who).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(400);
        assertThat(response.getContentAsString()).contains("VALIDATION_ERROR").contains("\"field\":\"file\"");
    }

    private String cover(Tenant t) {
        return adminJdbc().queryForObject("select cover_photo from unit where id = ?", String.class, t.unitId());
    }

    private List<String> photos(Tenant t) {
        return adminJdbc().queryForList("select unnest(photos) from unit where id = ?", String.class, t.unitId());
    }

    private boolean exists(Tenant t, String file) {
        try (var ignored = Scopes.open(t.orgId(), null)) {
            storage.readUrl(file);
            return true;
        } catch (FileStorage.NotFound e) {
            return false;
        }
    }

    private List<Map<String, Object>> photoAudit(Tenant t) {
        return adminJdbc().queryForList("select action, before_data::text as b, after_data::text as a from audit_log "
                + "where organization_id = ? and action like 'unit.photo.%' order by occurred_at", t.orgId());
    }

    private AccountPrincipal admin(Tenant t) {
        return who(t, Role.ADMINISTRATOR);
    }

    @Test
    @DisplayName("#627 CA7: capa JPG 1200x900 volta com URL assinada, arquivo na pasta da organização; segundo envio troca e apaga o anterior; versão não sobe")
    void coverReplaced() throws Exception {
        var a = tenant();
        byte[] first = jpg(1200, 900);
        int version = adminJdbc().queryForObject("select version from unit where id = ?", Integer.class, a.unitId());
        var view = ok(putCover(a.unitId(), first), admin(a), 200);
        String file = cover(a);
        assertThat(file).matches("unit-" + a.unitId() + "-[0-9a-f-]{36}\\.jpg");
        assertThat(view.path("coverPhoto").path("id").asText()).isEqualTo(file.substring(0, file.length() - 4));
        String url = view.path("coverPhoto").path("url").asText();
        assertThat(url).contains("/org/" + a.orgId() + "/" + file).contains("X-Amz-Signature=");
        var download = HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        assertThat(download.statusCode()).isEqualTo(200);
        assertThat(download.body()).isEqualTo(first);
        assertThat(view.path("version").asInt()).isEqualTo(version);

        ok(putCover(a.unitId(), LogoImageTest.image("png", 800, 600)), admin(a), 200);
        assertThat(cover(a)).endsWith(".png");
        assertThat(exists(a, file)).isFalse();
        assertThat(exists(a, cover(a))).isTrue();
        var read = ok(read(a.unitId()), who(a, Role.COORDINATOR), 200);
        assertThat(read.path("coverPhoto").path("url").asText()).contains(cover(a));
    }

    @Test
    @DisplayName("#627 CA8: 1000x1000, 600x450, PDF, arquivo corrompido, vazio e acima de 5 MB dão 400 em file e nada muda")
    void invalidFiles() throws Exception {
        var a = tenant();
        ok(putCover(a.unitId(), jpg(1200, 900)), admin(a), 200);
        String current = cover(a);
        byte[] good = jpg(1200, 900);
        byte[][] bad = {jpg(1000, 1000), jpg(600, 450), "%PDF-1.4 fake".getBytes(), Arrays.copyOf(good, good.length / 3), new byte[0]};
        for (byte[] b : bad) {
            invalid(putCover(a.unitId(), b), admin(a));
            invalid(addPhoto(a.unitId(), b), admin(a));
        }
        assertThat(call(putCover(a.unitId(), new byte[5 * 1024 * 1024 + 1024]), admin(a)).getResponse().getStatus()).isEqualTo(400);
        assertThat(cover(a)).isEqualTo(current);
        assertThat(photos(a)).isEmpty();
        assertThat(photoAudit(a)).hasSize(1);
    }

    @Test
    @DisplayName("#627 CA9 / CA10: até 6 fotos da estrutura; a 7ª dá 400 em file; remover tira da resposta e apaga o arquivo; id inexistente 404")
    void structurePhotos() throws Exception {
        var a = tenant();
        JsonNode view = null;
        for (int i = 0; i < 6; i++) view = ok(addPhoto(a.unitId(), jpg(800, 600)), admin(a), 201);
        assertThat(view.path("photos")).hasSize(6);
        assertThat(photos(a)).hasSize(6);
        invalid(addPhoto(a.unitId(), jpg(800, 600)), admin(a));
        assertThat(photos(a)).hasSize(6);
        String file = photos(a).get(2);
        String id = view.path("photos").get(2).path("id").asText();
        assertThat(file).startsWith(id);
        var after = ok(deletePhoto(a.unitId(), id), admin(a), 200);
        assertThat(after.path("photos")).hasSize(5);
        assertThat(after.path("photos").toString()).doesNotContain(id);
        assertThat(exists(a, file)).isFalse();
        assertThat(call(deletePhoto(a.unitId(), id), admin(a)).getResponse().getStatus()).isEqualTo(404);
        assertThat(call(deletePhoto(a.unitId(), "logo-" + UUID.randomUUID()), admin(a)).getResponse().getStatus()).isEqualTo(404);
        ok(addPhoto(a.unitId(), jpg(800, 600)), admin(a), 201);
        assertThat(photos(a)).hasSize(6);
    }

    @Test
    @DisplayName("#627 CA10 / CA12: remover a capa apaga o arquivo; capa vazia responde 200 sem auditoria; auditoria com cover e arquivo, sem URL; lastChange é dela")
    void coverRemovedAndAudited() throws Exception {
        var a = tenant();
        var coordinator = who(a, Role.COORDINATOR);
        ok(putCover(a.unitId(), jpg(1200, 900)), coordinator, 200);
        String file = cover(a);
        ok(addPhoto(a.unitId(), jpg(800, 600)), coordinator, 201);
        var removed = ok(deleteCover(a.unitId()), coordinator, 200);
        assertThat(removed.path("coverPhoto").isNull()).isTrue();
        assertThat(cover(a)).isNull();
        assertThat(exists(a, file)).isFalse();
        assertThat(ok(deleteCover(a.unitId()), coordinator, 200).path("coverPhoto").isNull()).isTrue();
        var rows = photoAudit(a);
        assertThat(rows).extracting(r -> r.get("action")).containsExactly("unit.photo.add", "unit.photo.add", "unit.photo.remove");
        assertThat(rows.get(0).get("a").toString()).contains("\"cover\": true", file);
        assertThat(rows.get(1).get("a").toString()).contains("\"cover\": false");
        assertThat(rows.get(2).get("b").toString()).contains(file);
        assertThat(rows.get(2).get("a").toString()).contains("\"cover\": true");
        assertThat(rows.toString()).doesNotContain("X-Amz").doesNotContain("http");
        var last = adminJdbc().queryForObject("select max(occurred_at) from audit_log where organization_id = ? and action = 'unit.photo.remove'",
                java.time.OffsetDateTime.class, a.orgId());
        var lastChange = removed.path("lastChange").path("at").asText();
        assertThat(java.time.OffsetDateTime.parse(lastChange).toInstant()).isEqualTo(last.toInstant());
    }

    @Test
    @DisplayName("#627 CA11: Administrador de outra unidade, Professor e portal 403; Coordenador de outra organização 404; nada muda")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        ok(putCover(a.unitId(), jpg(1200, 900)), admin(a), 200);
        String file = cover(a);
        String id = file.substring(0, file.length() - 4);
        var otherAdmin = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), a.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        for (var who : List.of(otherAdmin, who(a, Role.TEACHER), who(a, Role.STUDENT), who(a, Role.GUARDIAN))) {
            for (var request : List.of(putCover(a.unitId(), jpg(1200, 900)), addPhoto(a.unitId(), jpg(800, 600)), deleteCover(a.unitId()),
                    deletePhoto(a.unitId(), id))) {
                assertThat(call(request, who).getResponse().getStatus()).as(who.role().name()).isEqualTo(403);
            }
        }
        for (var request : List.of(putCover(a.unitId(), jpg(1200, 900)), addPhoto(a.unitId(), jpg(800, 600)), deleteCover(a.unitId()),
                deletePhoto(a.unitId(), id))) {
            assertThat(call(request, who(b, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(404);
        }
        assertThat(cover(a)).isEqualTo(file);
        assertThat(exists(a, file)).isTrue();
        assertThat(photos(a)).isEmpty();
        assertThat(photoAudit(a)).hasSize(1);
        assertThat(exists(b, file)).isFalse();
    }
}
