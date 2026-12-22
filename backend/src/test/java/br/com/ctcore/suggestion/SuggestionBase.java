package br.com.ctcore.suggestion;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio dos testes das sugestões (RF-AJU-06): relógio que o teste move (começa às 12:00 de 08/12/2026 em Brasília), contas e chamadas. */
@Import(SuggestionBase.MovableClock.class)
public abstract class SuggestionBase extends OrganizationBase {
    protected static final AtomicReference<Instant> NOW = new AtomicReference<>();
    protected static final Instant NOON = Instant.parse("2026-12-08T15:00:00Z");

    @TestConfiguration
    static class MovableClock {
        @Bean
        @Primary
        Clock suggestionClock() {
            return new Clock() {
                @Override
                public ZoneId getZone() {
                    return ZoneOffset.UTC;
                }

                @Override
                public Clock withZone(ZoneId zone) {
                    return this;
                }

                @Override
                public Instant instant() {
                    return NOW.get();
                }
            };
        }
    }

    @Autowired protected ObjectMapper json;
    @Autowired protected Outbox outbox;

    @BeforeEach
    void startDay() {
        NOW.set(NOON);
        outbox.clear();
    }

    @AfterEach
    protected void cleanSuggestions() {
        adminJdbc().update("delete from suggestion");
        adminJdbc().update("delete from account where email like 'sug-%@example.com'");
    }

    protected AccountPrincipal staff(Tenant t, Role role) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Gestora Sintética', 'ACTIVE')", id, "sug-" + id + "@example.com");
        return as(id, t, role);
    }

    /** A mesma conta com vínculo em outra organização. */
    protected AccountPrincipal as(UUID accountId, Tenant t, Role role) {
        return new AccountPrincipal(accountId, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(t.unitId()));
    }

    protected MockHttpServletResponse post(Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(HttpMethod.POST, "/api/v1/suggestions").contentType("application/json")
                .content(body instanceof String s ? s : json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    protected MockHttpServletResponse get(String query, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.request(HttpMethod.GET, "/api/v1/suggestions" + query), who).getResponse();
    }

    protected static Map<String, Object> body(String text) {
        return Map.of("area", "finance", "text", text);
    }

    protected JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    protected int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }
}
