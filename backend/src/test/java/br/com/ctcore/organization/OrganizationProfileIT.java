package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.Scopes;
import br.com.ctcore.storage.FileStorage;
import br.com.ctcore.storage.S3FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class OrganizationProfileIT extends OrganizationBase {
    @Autowired ObjectMapper json;
    @Autowired S3FileStorage storage;

    JsonNode ok(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, Tenant t, Role role) throws Exception {
        var response = call(request, who(t, role)).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        return json.readTree(response.getContentAsString());
    }

    JsonNode invalid(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, Tenant t, String field) throws Exception {
        var response = call(request, who(t, Role.COORDINATOR)).getResponse();
        assertThat(response.getStatus()).isEqualTo(400);
        assertThat(response.getContentAsString()).contains("VALIDATION_ERROR").contains("\"" + field + "\"");
        return json.readTree(response.getContentAsString());
    }

    List<Map<String, Object>> audit(Tenant t, String action) {
        return adminJdbc().queryForList("select actor_profile, actor_id, before_data::text as b, after_data::text as a, entity_id from audit_log "
                + "where organization_id = ? and action = ? order by occurred_at", t.orgId(), action);
    }


    String logoColumn(Tenant t) {
        return adminJdbc().queryForObject("select logo_url from organization where id = ?", String.class, t.orgId());
    }

    boolean exists(Tenant t, String file) {
        try (var ignored = Scopes.open(t.orgId(), null)) {
            storage.readUrl(file);
            return true;
        } catch (FileStorage.NotFound e) {
            return false;
        }
    }

    @Test
    @DisplayName("CA1 / CA13: Coordenador e Administrador leem; a resposta tem exatamente as chaves do contrato e logo nula sem logo")
    void read() throws Exception {
        var a = tenant();
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) {
            var view = ok(get(), a, role);
            assertThat(view.fieldNames()).toIterable().containsExactlyInAnyOrder("name", "holderDocument", "holderName", "logoUrl", "website", "instagram", "facebook", "youtube",
                    "version", "lastChange", "rules", "coordinator");
            assertThat(view.path("name").asText()).isEqualTo("Synthetic " + a.orgId());
            assertThat(view.path("logoUrl").isNull()).isTrue();
            assertThat(view.path("coordinator").isNull()).isTrue();
            assertThat(view.path("rules").toString()).isEqualTo(RULES_DEFAULT);
        }
    }

    static final String RULES_DEFAULT = "{\"deactivationDays\":30,\"formerStudentRetentionMonths\":12,\"trialRetentionMonths\":6,\"crossUnitTraining\":\"plan\",\"notifyGraduation\":true}";

    static String rules(int days, int former, int trial, String cross) {
        return "{\"deactivationDays\":" + days + ",\"formerStudentRetentionMonths\":" + former + ",\"trialRetentionMonths\":" + trial
                + ",\"crossUnitTraining\":\"" + cross + "\",\"notifyGraduation\":true}";
    }

    @Test
    @DisplayName("CA13 / RF-ORG-01 / RN-ORG-13: coordinator traz nome, e-mail e duas etapas do Coordenador ativo, para os dois perfis")
    void coordinatorInView() throws Exception {
        var a = tenant();
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, 'marcos@academialeao.example', 'Marcos Leão', 'ACTIVE')", account);
        adminJdbc().update("insert into account_link (account_id, organization_id, role, status) values (?, ?, 'COORDINATOR', 'ACTIVE')", account, a.orgId());
        assertThat(ok(get(), a, Role.ADMINISTRATOR).path("coordinator").toString())
                .isEqualTo("{\"name\":\"Marcos Leão\",\"email\":\"marcos@academialeao.example\",\"twoFactorEnabled\":false}");
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", account);
        assertThat(ok(get(), a, Role.COORDINATOR).path("coordinator").path("twoFactorEnabled").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("CA13 / RF-ORG-01 / RN-ORG-13: PATCH com rules grava as quatro regras, sobe a versão e audita antes e depois; sem rules mantém")
    void rulesUpdate() throws Exception {
        var a = tenant();
        var coordinator = who(a, Role.COORDINATOR);
        var view = ok(patch("{\"name\":\"Dojo\",\"rules\":" + rules(45, 24, 3, "denied") + "}"), a, Role.COORDINATOR);
        assertThat(view.path("rules").toString()).isEqualTo(rules(45, 24, 3, "denied"));
        assertThat(view.path("version").asInt()).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select deactivation_days || '/' || trial_retention_months || '/' || cross_unit_training from organization_settings where organization_id = ?",
                String.class, a.orgId())).isEqualTo("45/3/denied");
        var rows = audit(a, "organization.update");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("b").toString()).contains("\"deactivationDays\": 30", "\"crossUnitTraining\": \"plan\"");
        assertThat(rows.get(0).get("a").toString()).contains("\"deactivationDays\": 45", "\"crossUnitTraining\": \"denied\"");
        // omitido: as regras ficam; igual: nada muda
        assertThat(ok(patch("{\"name\":\"Dojo\"}"), a, Role.COORDINATOR).path("rules").toString()).isEqualTo(rules(45, 24, 3, "denied"));
        var same = ok(patch("{\"name\":\"Dojo\",\"rules\":" + rules(45, 24, 3, "denied") + "}"), a, Role.COORDINATOR);
        assertThat(same.path("version").asInt()).isEqualTo(1);
        assertThat(audit(a, "organization.update")).hasSize(1);
        // RN-GRA-10: a chave de aviso da graduação nasce ligada e o Coordenador a desliga, com auditoria
        var off = ok(patch("{\"name\":\"Dojo\",\"rules\":" + rules(45, 24, 3, "denied").replace("\"notifyGraduation\":true", "\"notifyGraduation\":false") + "}"), a,
                Role.COORDINATOR);
        assertThat(off.path("rules").path("notifyGraduation").asBoolean()).isFalse();
        assertThat(audit(a, "organization.update").get(1).get("a").toString()).contains("\"notifyGraduation\": false");
        ok(patch("{\"name\":\"Dojo\",\"rules\":" + rules(45, 24, 3, "denied") + "}"), a, Role.COORDINATOR);
        // só regra mudou: a versão sobe e a auditoria traz as regras
        assertThat(ok(patch("{\"name\":\"Dojo\",\"rules\":" + rules(45, 24, 4, "denied") + "}"), a, Role.COORDINATOR).path("version").asInt()).isEqualTo(4);
        assertThat(audit(a, "organization.update")).hasSize(4);
    }

    @Test
    @DisplayName("CA13 / RF-ORG-01: regra fora da faixa ou ausente responde 400 apontando rules.<campo> e nada é gravado")
    void rulesValidation() throws Exception {
        var a = tenant();
        String[][] bad = {
            {"deactivationDays", rules(14, 12, 6, "plan")}, {"deactivationDays", rules(91, 12, 6, "plan")},
            {"formerStudentRetentionMonths", rules(30, 0, 6, "plan")}, {"formerStudentRetentionMonths", rules(30, 61, 6, "plan")},
            {"trialRetentionMonths", rules(30, 12, 0, "plan")},
            {"crossUnitTraining", rules(30, 12, 6, "x")},
            {"deactivationDays", "{\"formerStudentRetentionMonths\":12,\"trialRetentionMonths\":6,\"crossUnitTraining\":\"plan\"}"},
            {"notifyGraduation", "{\"deactivationDays\":30,\"formerStudentRetentionMonths\":12,\"trialRetentionMonths\":6,\"crossUnitTraining\":\"plan\"}"}};
        for (String[] b : bad) invalid(patch("{\"name\":\"Outro\",\"rules\":" + b[1] + "}"), a, "rules." + b[0]);
        assertThat(adminJdbc().queryForObject("select name || version from organization where id = ?", String.class, a.orgId())).isEqualTo("Synthetic " + a.orgId() + "0");
        ok(patch("{\"name\":\"Faixa\",\"rules\":" + rules(15, 1, 60, "allowed") + "}"), a, Role.COORDINATOR);
        ok(patch("{\"name\":\"Faixa\",\"rules\":" + rules(90, 60, 1, "plan") + "}"), a, Role.COORDINATOR);
    }

    @Test
    @DisplayName("CA13 / RNF-26: Administrador não grava regras (403); organização B não vê nem altera as regras da A")
    void rulesIsolated() throws Exception {
        var a = tenant();
        var b = tenant();
        assertThat(call(patch("{\"name\":\"Hack\",\"rules\":" + rules(60, 12, 6, "denied") + "}"), who(a, Role.ADMINISTRATOR)).getResponse().getStatus()).isEqualTo(403);
        ok(patch("{\"name\":\"A\",\"rules\":" + rules(60, 12, 6, "denied") + "}"), a, Role.COORDINATOR);
        assertThat(ok(get(), b, Role.COORDINATOR).path("rules").toString()).isEqualTo(RULES_DEFAULT);
        assertThat(adminJdbc().queryForObject("select deactivation_days from organization_settings where organization_id = ?", Integer.class, b.orgId())).isEqualTo(30);
        assertThat(call(get(), who(a, Role.TEACHER)).getResponse().getStatus()).isEqualTo(403);
    }

    @Test
    @DisplayName("CA3 / CA6 / CA7: PATCH salva nome e titular (só dígitos) e a leitura devolve; vazio salva nulo")
    void update() throws Exception {
        var a = tenant();
        var view = ok(patch("{\"name\":\"  Dojo Alfa \",\"holderDocument\":\"11.222.333/0001-81\"}"), a, Role.COORDINATOR);
        assertThat(view.path("name").asText()).isEqualTo("Dojo Alfa");
        assertThat(view.path("holderDocument").asText()).isEqualTo("11222333000181");
        assertThat(ok(get(), a, Role.ADMINISTRATOR)).isEqualTo(view);
        var cleared = ok(patch("{\"name\":\"Dojo Alfa\",\"holderDocument\":null}"), a, Role.COORDINATOR);
        assertThat(cleared.path("holderDocument").isNull()).isTrue();
        assertThat(ok(patch("{\"name\":\"Dojo\",\"holderDocument\":\"529.982.247-25\"}"), a, Role.COORDINATOR).path("holderDocument").asText())
                .isEqualTo("52998224725");
    }

    @Test
    @DisplayName("RN-MAT-21: nome do titular grava aparado, não exige documento, sobe a versão e audita antes e depois; vazio, nulo e omitido apagam")
    void holderName() throws Exception {
        var a = tenant();
        int version = 0;
        for (String erase : new String[] {",\"holderName\":\"\"", ",\"holderName\":\"   \"", ",\"holderName\":null", ""}) {
            var view = ok(patch("{\"name\":\"Dojo\",\"holderName\":\"  Dojo Ltda.  \"}"), a, Role.COORDINATOR);
            assertThat(view.path("holderName").asText()).isEqualTo("Dojo Ltda.");
            assertThat(view.path("holderDocument").isNull()).isTrue();
            assertThat(view.path("version").asInt()).isEqualTo(++version);
            assertThat(ok(get(), a, Role.ADMINISTRATOR)).isEqualTo(view);
            var cleared = ok(patch("{\"name\":\"Dojo\"" + erase + "}"), a, Role.COORDINATOR);
            assertThat(cleared.path("holderName").isNull()).as(erase).isTrue();
            assertThat(cleared.path("version").asInt()).isEqualTo(++version);
            assertThat(lastHolderName(a)).as(erase).isEqualTo("Dojo Ltda.>null");
        }
        // só o documento: o nome continua nulo; os dois juntos: documento mascarado na auditoria, nome com o valor
        assertThat(ok(patch("{\"name\":\"Dojo\",\"holderDocument\":\"52998224725\"}"), a, Role.COORDINATOR).path("holderName").isNull()).isTrue();
        String both = "{\"name\":\"Dojo\",\"holderDocument\":\"52998224725\",\"holderName\":\"" + "x".repeat(160) + "\"}";
        version = ok(patch(both), a, Role.COORDINATOR).path("version").asInt();
        int audits = audit(a, "organization.update").size();
        assertThat(ok(patch(both), a, Role.COORDINATOR).path("version").asInt()).isEqualTo(version);
        assertThat(audit(a, "organization.update")).hasSize(audits);
        assertThat(audit(a, "organization.update").toString()).contains("x".repeat(160)).doesNotContain("52998224725");
        var before = row(a);
        invalid(patch("{\"name\":\"Dojo\",\"holderName\":\"" + "x".repeat(161) + "\"}"), a, "holderName");
        assertThat(row(a)).isEqualTo(before);
        assertThat(audit(a, "organization.update")).hasSize(audits);
    }

    private String links(Tenant t) {
        return adminJdbc().queryForList("select website, instagram, facebook, youtube, version from organization where id = ?", t.orgId()).toString();
    }

    @Test
    @DisplayName("#627 CA1: Coordenador grava site e Instagram aparados; os outros voltam nulos; GET relê; auditoria com antes e depois; vazio limpa")
    void socialLinks() throws Exception {
        var a = tenant();
        var view = ok(patch("{\"name\":\"Dojo\",\"website\":\" https://academia.example \",\"instagram\":\"https://instagram.com/academia\"}"), a,
                Role.COORDINATOR);
        assertThat(view.path("website").asText()).isEqualTo("https://academia.example");
        assertThat(view.path("instagram").asText()).isEqualTo("https://instagram.com/academia");
        assertThat(view.path("facebook").isNull()).isTrue();
        assertThat(view.path("youtube").isNull()).isTrue();
        assertThat(ok(get(), a, Role.ADMINISTRATOR)).isEqualTo(view);
        var rows = audit(a, "organization.update");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("a").toString()).contains("\"website\": \"https://academia.example\"", "\"instagram\": \"https://instagram.com/academia\"");
        var all = ok(patch("{\"name\":\"Dojo\",\"website\":\"https://academia.example\",\"instagram\":\"https://instagram.com/academia\","
                + "\"facebook\":\"https://facebook.com/academia\",\"youtube\":\"https://youtube.com/@academia\"}"), a, Role.COORDINATOR);
        assertThat(all.path("youtube").asText()).isEqualTo("https://youtube.com/@academia");
        assertThat(lastLink(a, "facebook")).isEqualTo("null>https://facebook.com/academia");
        var cleared = ok(patch("{\"name\":\"Dojo\",\"website\":\"\",\"instagram\":null,\"facebook\":\"  \"}"), a, Role.COORDINATOR);
        for (String f : new String[] {"website", "instagram", "facebook", "youtube"}) assertThat(cleared.path(f).isNull()).as(f).isTrue();
        assertThat(lastLink(a, "website")).isEqualTo("https://academia.example>null");
    }

    private String lastLink(Tenant t, String key) {
        return adminJdbc().queryForObject("select coalesce(before_data->>'" + key + "', 'null') || '>' || coalesce(after_data->>'" + key + "', 'null') "
                + "from audit_log where organization_id = ? and action = 'organization.update' order by occurred_at desc limit 1", String.class, t.orgId());
    }

    @Test
    @DisplayName("#627 CA2: URL sem esquema, ftp, javascript: e acima de 200 caracteres dão 400 no campo e nada muda; o banco recusa acima de 200")
    void socialLinksInvalid() throws Exception {
        var a = tenant();
        ok(patch("{\"name\":\"Dojo\",\"website\":\"https://academia.example\"}"), a, Role.COORDINATOR);
        String before = links(a);
        String long201 = "https://a.example/" + "x".repeat(183);
        String[][] bad = {{"website", "academia"}, {"website", "ftp://x.example"}, {"website", long201}, {"instagram", "instagram.com/x"},
            {"facebook", "javascript:alert(1)"}, {"youtube", "https://localhost"}};
        for (String[] b : bad) invalid(patch("{\"name\":\"Outro\",\"" + b[0] + "\":\"" + b[1] + "\"}"), a, b[0]);
        assertThat(links(a)).isEqualTo(before);
        assertThat(audit(a, "organization.update")).hasSize(1);
        assertThatThrownBy(() -> adminJdbc().update("update organization set website = ? where id = ?", long201, a.orgId()))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("#627 CA3 / RNF-26: Administrador, Professor e portal recebem 403 ao gravar redes; nada muda; outra organização não é afetada")
    void socialLinksRefused() throws Exception {
        var a = tenant();
        var b = tenant();
        String body = "{\"name\":\"Synthetic " + a.orgId() + "\",\"website\":\"https://invasor.example\"}";
        String beforeA = links(a);
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT}) {
            assertThat(call(patch(body), who(a, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(links(a)).isEqualTo(beforeA);
        String beforeB = links(b);
        ok(patch(body), a, Role.COORDINATOR);
        assertThat(links(b)).isEqualTo(beforeB);
    }

    // Antes e depois do nome do titular no último organization.update, como "antes>depois".
    private String lastHolderName(Tenant t) {
        return adminJdbc().queryForObject("select coalesce(before_data->>'holderName', 'null') || '>' || coalesce(after_data->>'holderName', 'null') "
                + "from audit_log where organization_id = ? and action = 'organization.update' order by occurred_at desc limit 1", String.class, t.orgId());
    }

    @Test
    @DisplayName("RN-MAT-21 / RNF-26: Administrador, Professor e portal não gravam o titular (403); o PATCH de uma organização não altera a outra")
    void holderNameRefused() throws Exception {
        var a = tenant();
        var b = tenant();
        var beforeA = row(a);
        var beforeB = row(b);
        String body = "{\"name\":\"Hack\",\"holderName\":\"Invasora Ltda.\"}";
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(patch(body), who(a, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(row(a)).isEqualTo(beforeA);
        assertThat(audit(a, "organization.update")).isEmpty();
        ok(patch(body), a, Role.COORDINATOR);
        assertThat(row(b)).isEqualTo(beforeB);
        assertThat(audit(b, "organization.update")).isEmpty();
    }

    @Test
    @DisplayName("#758 CA2: color no PATCH é ignorado; os outros campos gravam, sem color na resposta nem na auditoria")
    void colorIgnored() throws Exception {
        var a = tenant();
        int saved = 0;
        for (String color : new String[] {"#1a56db", "#ffeb3b", "azul"}) {
            var view = ok(patch("{\"name\":\"Dojo " + ++saved + "\",\"color\":\"" + color + "\"}"), a, Role.COORDINATOR);
            assertThat(view.path("name").asText()).isEqualTo("Dojo " + saved);
            assertThat(view.has("color")).isFalse();
        }
        assertThat(audit(a, "organization.update")).hasSize(3)
                .allSatisfy(r -> assertThat(String.valueOf(r.get("b")) + r.get("a")).doesNotContain("color"));
        // só a cor "muda": a versão não sobe e nada é auditado
        var same = ok(patch("{\"name\":\"Dojo 3\",\"color\":\"#000000\"}"), a, Role.COORDINATOR);
        assertThat(same.path("version").asInt()).isEqualTo(3);
        assertThat(audit(a, "organization.update")).hasSize(3);
    }

    @Test
    @DisplayName("#758 CA3: PATCH com color dá 403 a Administrador e Professor; o do Coordenador não altera outra organização")
    void colorPatchPermissions() throws Exception {
        var a = tenant();
        var b = tenant();
        var beforeA = row(a);
        var beforeB = row(b);
        String body = "{\"name\":\"Hack\",\"color\":\"#1a56db\"}";
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER}) {
            assertThat(call(patch(body), who(a, role)).getResponse().getStatus()).isEqualTo(403);
        }
        assertThat(row(a)).isEqualTo(beforeA);
        ok(patch(body), a, Role.COORDINATOR);
        assertThat(row(b)).isEqualTo(beforeB);
        assertThat(audit(b, "organization.update")).isEmpty();
    }

    @Test
    @DisplayName("CA5 / CA6 / CA7: valores inválidos dão erro com o campo apontado e nada é salvo")
    void validation() throws Exception {
        var a = tenant();
        var before = row(a);
        String longName = "x".repeat(121);
        invalid(patch("{\"name\":\"\"}"), a, "name");
        invalid(patch("{\"name\":\"   \"}"), a, "name");
        invalid(patch("{\"name\":\"" + longName + "\"}"), a, "name");
        invalid(patch("{\"name\":\"ok\",\"holderDocument\":\"529.982.247-26\"}"), a, "holderDocument");
        invalid(patch("{\"name\":\"ok\",\"holderDocument\":\"abc\"}"), a, "holderDocument");
        assertThat(ok(patch("{\"name\":\"" + "x".repeat(120) + "\"}"), a, Role.COORDINATOR).path("name").asText()).hasSize(120);
        assertThat(row(a)).isNotEqualTo(before);
        var current = row(a);
        invalid(patch("{\"name\":\"\"}"), a, "name");
        assertThat(row(a)).isEqualTo(current);
    }

    @Test
    @DisplayName("T2: o banco também recusa titular fora do formato")
    void databaseChecks() {
        var a = tenant();
        for (String bad : new String[] {"", "x".repeat(161)}) {
            assertThatThrownBy(() -> adminJdbc().update("update organization set holder_name = ? where id = ?", bad, a.orgId()))
                    .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        }
        assertThatThrownBy(() -> adminJdbc().update("update organization set holder_document = '123' where id = ?", a.orgId())).isInstanceOf(Exception.class);
    }

    @Test
    @DisplayName("CA8 / CA11: PNG, JPEG e WebP de 512 x 512; a URL assinada baixa a imagem; a troca apaga o arquivo antigo")
    void logoReplace() throws Exception {
        var a = tenant();
        byte[] png = LogoImageTest.image("png", 512, 512);
        var first = ok(putLogo(png, "qualquer.txt"), a, Role.COORDINATOR);
        String firstFile = logoColumn(a);
        assertThat(firstFile).matches("logo-[0-9a-f-]{36}\\.png");
        String url = first.path("logoUrl").asText();
        assertThat(url).contains("/org/" + a.orgId() + "/" + firstFile).contains("X-Amz-Signature=");
        var download = HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(url)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        assertThat(download.statusCode()).isEqualTo(200);
        assertThat(download.body()).isEqualTo(png);

        ok(putLogo(LogoImageTest.image("jpg", 512, 512), "a.png"), a, Role.COORDINATOR);
        String secondFile = logoColumn(a);
        assertThat(secondFile).endsWith(".jpg");
        assertThat(exists(a, firstFile)).isFalse();
        assertThat(exists(a, secondFile)).isTrue();

        ok(putLogo(LogoImageTest.webp("L", 512, 512), "a.png"), a, Role.COORDINATOR);
        assertThat(logoColumn(a)).endsWith(".webp");
        assertThat(exists(a, secondFile)).isFalse();
        assertThat(logoColumn(a)).doesNotContain("http").doesNotContain("/");
    }

    @Test
    @DisplayName("CA9: texto .png, 511 x 512, 1024 x 1024, GIF, SVG, vazio e acima de 5 MB dão erro e a logo anterior permanece")
    void logoInvalid() throws Exception {
        var a = tenant();
        ok(putLogo(LogoImageTest.image("png", 512, 512), "a.png"), a, Role.COORDINATOR);
        String current = logoColumn(a);
        byte[][] bad = {"not an image".getBytes(), LogoImageTest.image("png", 511, 512), LogoImageTest.image("png", 1024, 1024),
            LogoImageTest.image("gif", 512, 512), "<svg xmlns='http://www.w3.org/2000/svg'/>".getBytes(), new byte[0]};
        for (byte[] content : bad) invalid(putLogo(content, "logo.png"), a, "file");
        var huge = call(putLogo(new byte[5 * 1024 * 1024 + 1024], "big.png"), who(a, Role.COORDINATOR)).getResponse();
        assertThat(huge.getStatus()).isEqualTo(400);
        assertThat(logoColumn(a)).isEqualTo(current);
        assertThat(exists(a, current)).isTrue();
    }

    @Test
    @DisplayName("CA10: DELETE remove a logo e o arquivo; repetir não dá erro")
    void logoRemove() throws Exception {
        var a = tenant();
        ok(putLogo(LogoImageTest.image("png", 512, 512), "a.png"), a, Role.COORDINATOR);
        String file = logoColumn(a);
        assertThat(ok(deleteLogo(), a, Role.COORDINATOR).path("logoUrl").isNull()).isTrue();
        assertThat(logoColumn(a)).isNull();
        assertThat(exists(a, file)).isFalse();
        assertThat(ok(deleteLogo(), a, Role.COORDINATOR).path("logoUrl").isNull()).isTrue();
        assertThat(audit(a, "organization.logo.remove")).hasSize(1);
    }

    @Test
    @DisplayName("CA12: auditoria com antes e depois só dos campos alterados; sem mudança ou recusado não grava; sem URL assinada nem titular completo")
    void auditTrail() throws Exception {
        var a = tenant();
        var coordinator = who(a, Role.COORDINATOR);
        assertThat(call(patch("{\"name\":\"Novo\",\"holderDocument\":\"52998224725\"}"), coordinator).getResponse().getStatus()).isEqualTo(200);
        var rows = audit(a, "organization.update");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("actor_profile")).isEqualTo("COORDINATOR");
        assertThat(rows.get(0).get("actor_id")).isEqualTo(coordinator.accountId());
        assertThat(rows.get(0).get("entity_id")).isEqualTo(a.orgId().toString());
        assertThat(rows.get(0).get("a").toString()).contains("Novo").doesNotContain("52998224725");
        assertThat(rows.get(0).get("b").toString()).contains("Synthetic");

        call(patch("{\"name\":\"Novo\",\"holderDocument\":\"52998224725\"}"), coordinator);
        call(patch("{\"name\":\"\"}"), coordinator);
        call(patch("{\"name\":\"Hack\"}"), who(a, Role.ADMINISTRATOR));
        call(patch("{\"name\":\"Só nome\",\"holderDocument\":\"52998224725\"}"), coordinator);
        rows = audit(a, "organization.update");
        assertThat(rows).hasSize(2);
        assertThat(rows).anySatisfy(r -> assertThat(r.get("a").toString()).contains("Só nome"));

        call(putLogo(LogoImageTest.image("png", 512, 512), "a.png"), coordinator);
        call(putLogo(LogoImageTest.image("png", 512, 512), "a.png"), coordinator);
        assertThat(audit(a, "organization.logo.update")).hasSize(2);
        assertThat(audit(a, "organization.logo.update").toString()).doesNotContain("X-Amz").doesNotContain("http");
    }

    @Test
    @DisplayName("Isolamento: logo e dados de A não aparecem para B; a pasta do armazenamento é da própria organização")
    void logoIsolated() throws Exception {
        var a = tenant();
        var b = tenant();
        ok(putLogo(LogoImageTest.image("png", 512, 512), "a.png"), a, Role.COORDINATOR);
        assertThat(ok(get(), b, Role.COORDINATOR).path("logoUrl").isNull()).isTrue();
        assertThat(logoColumn(b)).isNull();
        assertThat(exists(b, logoColumn(a))).isFalse();
    }
}
