package br.com.ctcore.trial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.ChallengeVerifier;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-AEX-01 (issue 155): servidor real, banco real com RLS, relógio fixo e dados fictícios. */
@AutoConfigureMockMvc
@org.springframework.context.annotation.Import(PublicTrialIT.Config.class)
class PublicTrialIT extends PostgresIT {
    static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-12-16T15:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        MutableClock trialClock() {
            return new MutableClock();
        }
    }

    @MockitoBean ChallengeVerifier challenge;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired MutableClock clock;
    final JdbcTemplate admin = adminJdbc();
    final UUID org = UUID.randomUUID(), unit = UUID.randomUUID(), other = UUID.randomUUID(), otherUnit = UUID.randomUUID();
    UUID offered, notOffered;

    @BeforeEach
    void setup() {
        clean();
        Mockito.when(challenge.verify(Mockito.any())).thenReturn(true);
        clock.now = Instant.parse("2026-12-16T15:00:00Z");
        List<UUID> modalities = admin.queryForList("select id from modality order by name limit 2", UUID.class);
        offered = modalities.get(0);
        notOffered = modalities.get(1);
        organization(org, unit, "Academia Fictícia", "centro");
        organization(other, otherUnit, "Outra Fictícia", "norte");
        admin.update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true), (?, ?, true)", org, offered, org, notOffered);
        admin.update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true)", org, unit, offered);
        admin.update("insert into unit_short_name_history (short_name, organization_id, unit_id, replaced_at) values ('centro-antigo', ?, ?, now())", org, unit);
    }

    @AfterEach
    void clean() {
        truncateCascade(admin, "signup_attempt", "organization", "account");
    }

    private void organization(UUID id, UUID unitId, String name, String shortName) {
        admin.update("insert into organization (id, name) values (?, ?)", id, name);
        admin.update("insert into unit (id, organization_id, name, short_name, address, city, phone) values (?, ?, 'Unidade Centro', ?, 'Rua Fictícia, 100', 'Rio de Janeiro', '21900000000')",
                unitId, id, shortName);
        // A aula experimental nasce desligada (RN-ORG-18): estas unidades a ligaram.
        admin.update("insert into unit_settings (organization_id, unit_id, trial_link_enabled) values (?, ?, true)", id, unitId);
    }

    private Map<String, Object> body() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("contactName", "Visitante Sintético");
        m.put("phone", "(21) 90000-0155");
        m.put("forChild", false);
        m.put("periods", List.of("EVENING"));
        m.put("acceptPrivacy", true);
        m.put("challengeToken", "t");
        return m;
    }

    private MvcResult get(String shortName, AccountPrincipal who) throws Exception {
        return perform(MockMvcRequestBuilders.get("/api/v1/public/trial/" + shortName), who);
    }

    private MvcResult post(String shortName, Object body, AccountPrincipal who) throws Exception {
        return perform(MockMvcRequestBuilders.post("/api/v1/public/trial/" + shortName + "/requests").with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)), who);
    }

    private int status(Object body) throws Exception {
        return post("centro", body, null).getResponse().getStatus();
    }

    private MvcResult perform(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        request.secure(true);
        if (who != null) {
            request.with(authentication(UsernamePasswordAuthenticationToken.authenticated(who, "synthetic", List.of())));
        }
        return mvc.perform(request).andReturn();
    }

    private JsonNode read(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    private long count(String table) {
        return admin.queryForObject("select count(*) from " + table, Long.class);
    }

    private void nextHour() {
        clock.now = clock.now.plusSeconds(3700);
    }

    @Test
    @DisplayName("RF-AEX-01: CA1, CA2: a página traz organização, unidade, endereço e só as modalidades oferecidas; o nome antigo vale e o inexistente é 404")
    void page() throws Exception {
        JsonNode page = read(get("centro", null));
        assertThat(page.path("organizationName").asText()).isEqualTo("Academia Fictícia");
        assertThat(page.path("unitName").asText()).isEqualTo("Unidade Centro");
        assertThat(page.path("address").asText()).isEqualTo("Rua Fictícia, 100, Rio de Janeiro");
        assertThat(page.path("phone").asText()).isEqualTo("21900000000");
        assertThat(page.path("accepting").asBoolean()).isTrue();
        assertThat(page.path("modalities").findValuesAsText("id")).containsExactly(offered.toString());
        assertThat(read(get("centro-antigo", null)).path("shortName").asText()).isEqualTo("centro");
        assertThat(get("nunca-existiu", null).getResponse().getStatus()).isEqualTo(404);
        assertThat(post("nunca-existiu", body(), null).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("RF-AEX-01: RN-AEX-04: CA3, CA4: campos inválidos dão 400 com o campo e nada é gravado")
    void validation() throws Exception {
        Map<String, Object> bad = body();
        bad.put("contactName", " ");
        bad.put("phone", "2133334444");
        bad.put("forChild", true);
        bad.put("childAge", 18);
        bad.put("modalityId", notOffered);
        bad.put("periods", List.of("DAWN"));
        bad.put("message", "a".repeat(501));
        bad.put("acceptPrivacy", false);
        MvcResult r = post("centro", bad, null);
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        assertThat(read(r).path("fields").findValuesAsText("field"))
                .containsExactlyInAnyOrder("contactName", "phone", "childName", "childAge", "modalityId", "periods", "message", "acceptPrivacy");
        Map<String, Object> longName = body();
        longName.put("contactName", "a".repeat(121));
        assertThat(status(longName)).isEqualTo(400);
        assertThat(count("trial_request")).isZero();
        assertThat(count("notification")).isZero();
    }

    @Test
    @DisplayName("RN-AEX-10: CA5: desafio reprovado dá 400 e o 6º envio do IP na hora dá 429, sem gravar")
    void challengeAndRateLimit() throws Exception {
        Mockito.when(challenge.verify(Mockito.any())).thenReturn(false);
        MvcResult failed = post("centro", body(), null);
        assertThat(failed.getResponse().getStatus()).isEqualTo(400);
        assertThat(read(failed).path("code").asText()).isEqualTo("CHALLENGE_FAILED");
        Mockito.when(challenge.verify(Mockito.any())).thenReturn(true);
        for (int i = 0; i < 4; i++) assertThat(status(body())).isEqualTo(201);
        assertThat(status(body())).isEqualTo(429);
        assertThat(count("trial_request")).isEqualTo(4);
        nextHour();
        assertThat(status(body())).isEqualTo(201);
    }

    @Test
    @DisplayName("RN-AEX-01, RN-AEX-05: CA4, CA6, CA12: o pedido grava só o pedido, com o aceite; auditoria sem dado pessoal e notificação aos Administradores")
    void accepted() throws Exception {
        AccountPrincipal unitAdmin = linked(org, Role.ADMINISTRATOR, "admin", unit);
        Map<String, Object> b = body();
        b.put("forChild", true);
        b.put("childName", "Criança Sintética");
        b.put("childAge", 9);
        b.put("modalityId", offered);
        b.put("message", "Oi");
        long students = count("student"), accounts = count("account"), charges = count("charge");
        MvcResult r = post("centro", b, null);
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        assertThat(r.getResponse().getContentAsString()).isEmpty();
        var row = admin.queryForMap("select * from trial_request");
        assertThat(row).containsEntry("organization_id", org).containsEntry("unit_id", unit).containsEntry("phone", "21900000155")
                .containsEntry("child_age", 9).containsEntry("status", "RECEIVED").containsEntry("source", "LINK").containsEntry("privacy_version", 1);
        assertThat(((java.sql.Timestamp) row.get("privacy_accepted_at")).toInstant()).isEqualTo(clock.now);
        assertThat(List.of(count("student"), count("account"), count("charge"), count("enrollment_modality"))).containsExactly(students, accounts, charges, 0L);
        var audit = admin.queryForMap("select actor_type, after_data::text as a from audit_log where organization_id = ? and action = 'trial_request.created'", org);
        assertThat(audit.get("actor_type")).isEqualTo("SITE");
        assertThat((String) audit.get("a")).doesNotContain("Visitante", "Criança", "21900000155", "Oi");
        var notice = admin.queryForMap("select link_id, params::text as p from notification where type = 'TRIAL_REQUEST'");
        assertThat(notice.get("link_id")).isEqualTo(unitAdmin.activeLinkId());
        assertThat((String) notice.get("p")).contains("Visitante Sintético", "21900000155");
    }

    @Test
    @DisplayName("RN-AEX-02: CA9: o pedido acima do limite entra marcado, somando modalidades; outra unidade não conta")
    void overLimit() throws Exception {
        admin.update("update unit_settings set trial_limit = 2 where unit_id = ?", unit);
        Map<String, Object> withModality = body();
        withModality.put("modalityId", offered);
        assertThat(post("norte", body(), null).getResponse().getStatus()).isEqualTo(201);
        for (Object b : List.of(body(), withModality, body())) {
            assertThat(status(b)).isEqualTo(201);
            clock.now = clock.now.plusSeconds(1);
        }
        assertThat(admin.queryForList("select over_limit from trial_request where unit_id = ? order by created_at", Boolean.class, unit))
                .containsExactly(false, false, true);
    }

    @Test
    @DisplayName("RF-AEX-01: CA10: link desligado, unidade desativada e assinatura que bloqueia tudo não recebem; somente leitura recebe")
    void closed() throws Exception {
        admin.update("update unit_settings set trial_link_enabled = false where unit_id = ?", unit);
        assertClosed();
        admin.update("update unit_settings set trial_link_enabled = true where unit_id = ?", unit);
        admin.update("update unit set active = false where id = ?", unit);
        assertClosed();
        admin.update("update unit set active = true where id = ?", unit);
        admin.update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at, activated_at) "
                + "values (?, 'SUSPENDED', date '2026-12-01', date '2027-01-01', 1, now(), now())", org);
        for (String situation : List.of("SUSPENDED", "CANCELED", "CLOSED")) {
            admin.update("update subscription set status = ? where organization_id = ?", situation, org);
            assertClosed();
        }
        admin.update("update subscription set status = 'READ_ONLY' where organization_id = ?", org);
        nextHour();
        assertThat(status(body())).isEqualTo(201);
    }

    @Test
    @DisplayName("RN-ORG-18: a academia que não ligou nasce desligada: a página mostra o contato, o pedido é recusado e nada é gravado")
    void offFromTheStart() throws Exception {
        admin.update("update unit_settings set trial_link_enabled = default where unit_id = ?", unit);
        assertClosed();
        JsonNode page = read(get("centro", null));
        assertThat(page.path("organizationName").asText()).isEqualTo("Academia Fictícia");
        assertThat(page.path("unitName").asText()).isEqualTo("Unidade Centro");
        assertThat(page.path("address").asText()).isEqualTo("Rua Fictícia, 100, Rio de Janeiro");
        assertThat(page.path("phone").asText()).isEqualTo("21900000000");
        assertThat(count("notification")).isZero();
        assertThat(admin.queryForObject("select count(*) from audit_log where organization_id = ? and action = 'trial_request.created'", Long.class, org)).isZero();
    }

    private void assertClosed() throws Exception {
        nextHour();
        JsonNode page = read(get("centro", null));
        assertThat(page.path("accepting").asBoolean()).isFalse();
        assertThat(page.path("modalities")).isEmpty();
        assertThat(status(body())).isEqualTo(409);
        assertThat(count("trial_request")).isZero();
    }

    @Test
    @DisplayName("RF-AEX-01: CA11: com ou sem sessão a resposta é a mesma, o pedido fica na organização do endereço e a RLS o esconde das outras")
    void isolation() throws Exception {
        List<AccountPrincipal> visitors = new ArrayList<>();
        visitors.add(null);
        visitors.add(linked(other, Role.COORDINATOR, "coord"));
        visitors.add(linked(org, Role.TEACHER, "prof", unit));
        visitors.add(linked(org, Role.STUDENT, "aluno", unit));
        String anonymous = read(get("centro", null)).toString();
        for (AccountPrincipal who : visitors) {
            MvcResult page = get("centro", who);
            assertThat(page.getResponse().getStatus()).isEqualTo(200);
            assertThat(read(page).toString()).isEqualTo(anonymous);
            assertThat(post("centro", body(), who).getResponse().getStatus()).isEqualTo(201);
        }
        assertThat(admin.queryForList("select distinct organization_id from trial_request", UUID.class)).containsExactly(org);
        assertThat(visibleTo(org)).isEqualTo(4);
        assertThat(visibleTo(other)).isZero();
    }

    /** Lido pelo papel de execução (sem BYPASSRLS), com o escopo de uma organização. */
    private long visibleTo(UUID organizationId) throws Exception {
        try (var connection = java.sql.DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime")) {
            connection.setAutoCommit(false);
            try (var scope = connection.prepareStatement("select set_config('app.organization_id', ?, true)")) {
                scope.setString(1, organizationId.toString());
                scope.executeQuery().close();
            }
            try (var rows = connection.createStatement().executeQuery("select count(*) from trial_request")) {
                rows.next();
                return rows.getLong(1);
            }
        }
    }
}
