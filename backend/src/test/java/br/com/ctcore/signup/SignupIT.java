package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class SignupIT extends SignupBase {

    @Test
    @DisplayName("RF-CAD-01: CA12: cadastro válido grava hash (não a senha), vence em 7 dias e não cria organização")
    void creates() throws Exception {
        var r = post("/api/v1/public/signup", body());
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        assertThat(r.getResponse().getContentAsString()).doesNotContain(PASSWORD);
        var row = admin.queryForMap("select * from signup");
        assertThat(row.get("id").toString()).isEqualTo(read(r).path("signupId").asText());
        assertThat(row.get("holder_document")).isEqualTo(DOCUMENT);
        assertThat(row.get("phone")).isEqualTo("11912345678");
        assertThat((String) row.get("password_hash")).startsWith("$argon2").doesNotContain(PASSWORD);
        assertThat(((java.sql.Timestamp) row.get("expires_at")).toInstant()).isEqualTo(Instant.parse("2026-12-23T15:00:00Z"));
        assertThat(row.get("duplicate_confirmed")).isEqualTo(false);
        assertThat(row.get("prior_refund")).isEqualTo(false);
        assertThat(count("organization")).isZero();
        assertThat(count("account_link")).isZero();
    }

    @Test
    @DisplayName("RF-CAD-01: CA2, CA3: documento, celular e senha inválidos são recusados no servidor e nada é gravado")
    void validation() throws Exception {
        var bad = body();
        bad.put("document", "11.111.111/1111-11");
        bad.put("phone", "(11) 1234-5678");
        var r = post("/api/v1/public/signup", bad);
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        assertThat(read(r).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(read(r).path("fields").toString()).contains("document", "phone");

        var weak = body();
        weak.put("password", "abc");
        assertThat(read(post("/api/v1/public/signup", weak)).path("code").asText()).isEqualTo("PASSWORD_WEAK");
        var leaked = body();
        leaked.put("password", "Senha1234");
        assertThat(read(post("/api/v1/public/signup", leaked)).path("code").asText()).isEqualTo("PASSWORD_LEAKED");
        var noModality = body();
        noModality.put("modalityIds", java.util.List.of(UUID.randomUUID()));
        assertThat(post("/api/v1/public/signup", noModality).getResponse().getStatus()).isEqualTo(400);
        assertThat(count("signup")).isZero();
    }

    @Test
    @DisplayName("RN-CAD-01: CA4: 6º envio do mesmo IP na hora dá 429; uma hora depois volta a aceitar")
    void rateLimit() throws Exception {
        for (int i = 0; i < 5; i++) assertThat(post("/api/v1/public/signup", body()).getResponse().getStatus()).isEqualTo(201);
        var r = post("/api/v1/public/signup", body());
        assertThat(r.getResponse().getStatus()).isEqualTo(429);
        assertThat(read(r).path("code").asText()).isEqualTo("TOO_MANY_REQUESTS");
        assertThat(count("signup")).isEqualTo(5);
        clock.now = clock.now.plus(Duration.ofMinutes(61));
        assertThat(post("/api/v1/public/signup", body()).getResponse().getStatus()).isEqualTo(201);
    }

    @Test
    @DisplayName("RN-CAD-01: CA5: desafio recusado dá 400 CHALLENGE_FAILED e nada é gravado")
    void challengeFailed() throws Exception {
        Mockito.when(challenge.verify(Mockito.any())).thenReturn(false);
        var r = post("/api/v1/public/signup", body());
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        assertThat(read(r).path("code").asText()).isEqualTo("CHALLENGE_FAILED");
        assertThat(count("signup")).isZero();
    }

    @Test
    @DisplayName("RN-CAD-02: CA6: CNPJ já cadastrado dá 409 sem gravar; com confirmDuplicate grava marcado")
    void duplicate() throws Exception {
        admin.update("insert into organization (name, holder_document) values ('Existente', ?)", DOCUMENT);
        var r = post("/api/v1/public/signup", body());
        assertThat(r.getResponse().getStatus()).isEqualTo(409);
        assertThat(read(r).path("code").asText()).isEqualTo("SIGNUP_DOCUMENT_EXISTS");
        assertThat(count("signup")).isZero();
        var again = body();
        again.put("confirmDuplicate", true);
        assertThat(post("/api/v1/public/signup", again).getResponse().getStatus()).isEqualTo(201);
        assertThat(admin.queryForObject("select duplicate_confirmed from signup", Boolean.class)).isTrue();
        assertThat(count("organization")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-CAD-02: CA7: documento com reembolso anterior cadastra igual a um comum, só marcado")
    void priorRefund() throws Exception {
        refund(DOCUMENT);
        var r = post("/api/v1/public/signup", body());
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        assertThat(read(r).fieldNames()).toIterable().containsExactly("signupId");
        assertThat(admin.queryForObject("select prior_refund from signup", Boolean.class)).isTrue();
        assertThat(count("organization")).isZero();
    }

    @Test
    @DisplayName("RN-CAD-03: CA8: e-mail com conta reaproveita a conta, não a altera e a resposta tem o mesmo formato")
    void existingAccount() throws Exception {
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, name, password_hash, status) values (?, 'Maria@Exemplo.test', 'Maria', 'hash-antigo', 'ACTIVE')", account);
        var r = post("/api/v1/public/signup", body());
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        assertThat(read(r).fieldNames()).toIterable().containsExactly("signupId");
        assertThat(count("account")).isEqualTo(1);
        assertThat(admin.queryForObject("select password_hash from account", String.class)).isEqualTo("hash-antigo");
        var row = admin.queryForMap("select account_id, password_hash from signup");
        assertThat(row.get("account_id")).isEqualTo(account);
        assertThat(row.get("password_hash")).isNull();
    }

    @Test
    @DisplayName("RN-CAD-03 (issue 1175): e-mail de conta sem senha: o cadastro guarda o hash da senha digitada, não muda a conta e responde igual")
    void accountWithoutPassword() throws Exception {
        admin.update("insert into account (email, name, status) values ('Maria@Exemplo.test', 'Maria', 'INVITED')");
        var r = post("/api/v1/public/signup", body());
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        assertThat(read(r).fieldNames()).toIterable().containsExactly("signupId");
        assertThat(admin.queryForObject("select s.account_id = a.id from signup s cross join account a", Boolean.class)).isTrue();
        assertThat(admin.queryForObject("select password_hash from signup", String.class)).startsWith("$argon2").doesNotContain(PASSWORD);
        assertThat(admin.queryForMap("select status, password_hash from account")).containsEntry("status", "INVITED").containsEntry("password_hash", null);
    }

    @Test
    @DisplayName("RN-CAD-08: CA11: cupom inválido no envio dá 422 com o motivo; vazio ou válido cadastra")
    void coupon() throws Exception {
        coupon("VENCIDO", "PERCENT", 10, "2020-01-01", null, true);
        coupon("BOAS", "PERCENT", 10, null, null, true);
        var bad = body();
        bad.put("couponCode", "vencido");
        var r = post("/api/v1/public/signup", bad);
        assertThat(r.getResponse().getStatus()).isEqualTo(422);
        assertThat(read(r).path("code").asText()).isEqualTo("COUPON_INVALID");
        assertThat(read(r).path("fields").toString()).contains("EXPIRED");
        assertThat(count("signup")).isZero();
        var empty = body();
        empty.put("couponCode", "");
        assertThat(post("/api/v1/public/signup", empty).getResponse().getStatus()).isEqualTo(201);
        var good = body();
        good.put("couponCode", "boas");
        assertThat(post("/api/v1/public/signup", good).getResponse().getStatus()).isEqualTo(201);
        assertThat(admin.queryForObject("select count(*) from signup where coupon_id is not null", Long.class)).isEqualTo(1L);
    }

    @Test
    @DisplayName("RN-CAD-01: CA13: sem CSRF a rota é recusada e corpo vazio dá 400; as opções são públicas e sem dado pessoal")
    void publicRoutes() throws Exception {
        var noCsrf = mvc.perform(MockMvcRequestBuilders.post("/api/v1/public/signup").secure(true).contentType(MediaType.APPLICATION_JSON).content("{}")).andReturn();
        assertThat(noCsrf.getResponse().getStatus()).isEqualTo(403);
        assertThat(post("/api/v1/public/signup", "").getResponse().getStatus()).isEqualTo(400);
        var options = mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/signup/options").secure(true)).andReturn();
        assertThat(options.getResponse().getStatus()).isEqualTo(200);
        assertThat(read(options).path("modalities").size()).isGreaterThan(5);
        assertThat(read(options).path("sources").size()).isEqualTo(5);
        assertThat(count("signup")).isZero();
    }

    @Test
    @DisplayName("RN-ORG-02 (#1196): com a sessão de uma organização, o cadastro inteiro cria a academia nova e não lê nem grava nada na organização da sessão")
    void sessionOrganizationIsUntouched() throws Exception {
        UUID org = UUID.randomUUID(), unit = UUID.randomUUID();
        admin.update("insert into organization (id, name, holder_document) values (?, 'Academia da Sessão', '33000167000101')", org);
        admin.update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Unidade da Sessão', 'sessao')", unit, org);
        var who = linked(org, br.com.ctcore.identity.Role.COORDINATOR, "sessao-", unit);
        var before = snapshot(org);

        var options = as(who, MockMvcRequestBuilders.get("/api/v1/public/signup/options"), null);
        assertThat(options).isEqualTo(mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/signup/options").secure(true)).andReturn().getResponse().getContentAsString());
        as(who, MockMvcRequestBuilders.post("/api/v1/public/signup/coupon-check"), java.util.Map.of("code", "NADA"));
        String id = json.readTree(as(who, MockMvcRequestBuilders.post("/api/v1/public/signup"), body())).path("signupId").asText();
        String base = "/api/v1/public/signup/" + id;
        as(who, MockMvcRequestBuilders.get(base + "/email-status"), null);
        clock.now = clock.now.plus(Duration.ofMinutes(2)); // o reenvio tem espera de 60 s
        as(who, MockMvcRequestBuilders.post(base + "/email/resend"), null);
        admin.update("update signup set email_confirmed_at = now() where id = ?::uuid", id);
        as(who, MockMvcRequestBuilders.get(base + "/first-invoice"), null);
        String url = json.readTree(as(who, MockMvcRequestBuilders.post(base + "/payment").header("Idempotency-Key", "k1"), payBody())).path("checkoutUrl").asText();
        sim().pay(url.substring(url.lastIndexOf('/') + 1), br.com.ctcore.integration.PaymentMethod.PIX, br.com.ctcore.integration.PaymentStatus.APPROVED);
        as(who, MockMvcRequestBuilders.get(base + "/first-invoice"), null); // pergunta ao provedor e ativa

        assertThat(admin.queryForList("select name from organization order by name", String.class)).containsExactly("Academia Fictícia", "Academia da Sessão");
        assertThat(snapshot(org)).isEqualTo(before);
    }

    /** Chama com a sessão, exige sucesso e confere que nada da organização da sessão aparece na resposta. */
    private String as(br.com.ctcore.identity.AccountPrincipal who, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request, Object body) throws Exception {
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        var r = mvc.perform(request.secure(true).with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf())
                .with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(
                        org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(who, "synthetic",
                                org.springframework.security.core.authority.AuthorityUtils.createAuthorityList("ROLE_COORDINATOR"))))).andReturn().getResponse();
        String content = r.getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(r.getStatus()).as(content).isBetween(200, 204);
        assertThat(content).doesNotContain("da Sessão", who.organizationId().toString());
        return content;
    }

    /** O conteúdo de todas as tabelas da organização, por tabela. */
    private java.util.Map<String, String> snapshot(UUID org) {
        var tables = admin.queryForList("select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid where c.relnamespace = 'public'::regnamespace "
                + "and c.relkind = 'r' and a.attname = 'organization_id' and not a.attisdropped order by 1", String.class);
        var content = new java.util.TreeMap<String, String>();
        for (String table : tables) {
            content.put(table, admin.queryForObject("select coalesce(string_agg(t::text, '|' order by t::text), '') from " + table + " t where organization_id = ?", String.class, org));
        }
        content.put("organization", admin.queryForObject("select o::text from organization o where id = ?", String.class, org));
        return content;
    }
}
