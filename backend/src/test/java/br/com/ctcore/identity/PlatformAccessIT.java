package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.platform.FunnelEvents;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

@Import({AuthBase.Config.class})
class PlatformAccessIT extends AuthBase {
    @Autowired FunnelEvents funnel;

    @AfterEach
    void cleanStaff() {
        admin.update("delete from platform_staff");
        admin.update("delete from funnel_event");
    }

    private UUID staff(String email, String role) {
        UUID id = account(email);
        admin.update("insert into platform_staff (account_id, role) values (?, ?)", id, role);
        return id;
    }

    @Test
    @DisplayName("RF-PNL-01: CA1: equipe sem duas etapas só alcança a configuração; com ela, a sessão traz platform e a área PLATAFORMA, sem vínculo")
    void staffNeedsTwoFactor() throws Exception {
        UUID id = staff("dono@x.test", "OWNER");
        Cookie s = sessionOf("dono@x.test");

        var gated = get("/api/v1/platform/overview", s).andReturn();
        assertThat(gated.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(gated).path("code").asText()).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");
        assertThat(body(get("/api/v1/auth/session", s).andReturn()).path("twoFactor").path("required").asBoolean()).isTrue();

        activate(s, "dono@x.test");
        var view = body(get("/api/v1/auth/session", s).andReturn());
        assertThat(view.path("platform").path("role").asText()).isEqualTo("OWNER");
        assertThat(view.path("links").size()).isZero();
        assertThat(admin.queryForObject("select area from account_session where account_id = ?", String.class, id)).isEqualTo("PLATFORM");
    }

    @Test
    @DisplayName("RF-PNL-01: CA1: conta comum não tem platform e conta da equipe desativada não obriga duas etapas")
    void ordinaryAccountHasNoPlatform() throws Exception {
        link(account("c@x.test"), org(), "ADMINISTRATOR", "ACTIVE");
        assertThat(body(get("/api/v1/auth/session", sessionOf("c@x.test")).andReturn()).path("platform").isNull()).isTrue();

        UUID off = staff("off@x.test", "SUPPORT");
        admin.update("update platform_staff set active = false where account_id = ?", off);
        var view = body(get("/api/v1/auth/session", sessionOf("off@x.test")).andReturn());
        assertThat(view.path("platform").isNull()).isTrue();
        assertThat(view.path("twoFactor").path("required").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("RF-PNL-01: CA13: o evento do funil grava só tipo e instante; tipo inválido é recusado")
    void funnelEventHasOnlyKindAndTime() {
        funnel.record(FunnelEvents.DEMO_OPENED);
        assertThat(admin.queryForList("select column_name from information_schema.columns where table_name = 'funnel_event' order by 1", String.class))
                .containsExactly("id", "kind", "occurred_at");
        assertThat(count("select count(*) from funnel_event where kind = 'DEMO_OPENED' and occurred_at is not null")).isEqualTo(1);
        assertThatThrownBy(() -> funnel.record("OTHER")).isInstanceOf(IllegalArgumentException.class);
        assertThat(count("select count(*) from funnel_event")).isEqualTo(1);
    }
}
