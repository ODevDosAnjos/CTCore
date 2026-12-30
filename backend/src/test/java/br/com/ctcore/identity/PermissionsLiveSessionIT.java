package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

/** RN-ACE-32 (issue 1287): o que o Dono libera ou tira vale no pedido seguinte, com a sessão já aberta, sem sair e entrar de novo. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class PermissionsLiveSessionIT extends PlatformActionsBase {
    private String level(Cookie session, String permission) throws Exception {
        return body(get("/api/v1/permissions", session).andReturn()).at("/permissions/" + permission).asText();
    }

    private int summary(Cookie session, UUID unit) throws Exception {
        return get("/api/v1/payables/summary?unitId=" + unit, session).andReturn().getResponse().getStatus();
    }

    @Test
    @DisplayName("Ligar e desligar as chaves muda /permissions e a resposta da rota na mesma sessão")
    void keysAreReadOnEveryRequest() throws Exception {
        UUID org = subscribed("Alfa"), unit = unit(org);
        admin.update("update unit set created_at = timestamptz '2026-01-01 12:00:00+00' where id = ?", unit);
        String email = "aux-" + UUID.randomUUID() + "@x.test";
        UUID account = account(email);
        UUID link = link(account, org, "ADMINISTRATOR", "ACTIVE");
        admin.update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, org, unit);
        enableTwoFactor(account, email);
        Cookie session = sessionOf(email);

        // Vínculo gravado direto no banco: as três nascem desligadas.
        assertThat(level(session, "REFUND")).isEqualTo("NONE");
        assertThat(level(session, "REVENUE")).isEqualTo("NONE");
        assertThat(level(session, "COLLECTIONS")).isEqualTo("FULL");
        assertThat(summary(session, unit)).isEqualTo(403);

        admin.update("update account_link set can_refund = true, can_see_revenue = true where id = ?", link);
        assertThat(level(session, "REFUND")).isEqualTo("FULL");
        assertThat(level(session, "CHARGE_CANCEL")).isEqualTo("NONE");
        assertThat(level(session, "REVENUE")).isEqualTo("FULL");
        assertThat(summary(session, unit)).isEqualTo(200);

        admin.update("update account_link set can_refund = false, can_see_revenue = false where id = ?", link);
        assertThat(level(session, "REFUND")).isEqualTo("NONE");
        assertThat(summary(session, unit)).isEqualTo(403);
    }
}
