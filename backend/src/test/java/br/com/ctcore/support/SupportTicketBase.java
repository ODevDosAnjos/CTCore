package br.com.ctcore.support;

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
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-AJU-05 (issue 134): movable clock (12:00 of 08/12/2026 in Brasília), accounts and calls. */
@Import(SupportTicketBase.MovableClock.class)
abstract class SupportTicketBase extends OrganizationBase {
    static final AtomicReference<Instant> NOW = new AtomicReference<>();
    static final Instant NOON = Instant.parse("2026-12-08T15:00:00Z");

    @TestConfiguration
    static class MovableClock {
        @Bean
        @Primary
        Clock ticketClock() {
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

    @Autowired ObjectMapper json;
    @Autowired Outbox outbox;

    @BeforeEach
    void startDay() {
        NOW.set(NOON);
        outbox.clear();
    }

    AccountPrincipal staff(Tenant t, Role role) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pessoa Sintética', 'ACTIVE')", id, "sup-" + id + "@example.com");
        return new AccountPrincipal(id, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(t.unitId()));
    }

    MockHttpServletResponse post(Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(HttpMethod.POST, "/api/v1/support-tickets").contentType("application/json")
                .content(body instanceof String s ? s : json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    static Map<String, Object> body(String screen, String errorCode, String message) {
        var body = new HashMap<String, Object>();
        body.put("screen", screen);
        body.put("errorCode", errorCode);
        body.put("message", message);
        return body;
    }

    JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }
}
