package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;

/** RF-PNL-04 (R10, R11): reenviar o convite do Coordenador e transferir a coordenação pela plataforma (CA10, CA11). */
@Import({AuthBase.Config.class})
class PlatformCoordinatorActionsIT extends PlatformActionsBase {
    private static final String PROOF = "Documento do titular conferido no chamado 4521";

    private String role(UUID account, UUID org) {
        return admin.queryForObject("select role || ':' || status from account_link where account_id = ? and organization_id = ? order by status limit 1", String.class, account, org);
    }

    @Test
    @DisplayName("CA10: reenvia o convite pendente (antigo cancelado, novo por e-mail, auditado); a 4ª no dia, 429; Coordenador ativo, 409")
    void resend() throws Exception {
        var owner = staff("OWNER");
        UUID org = subscribed("Alfa");
        UUID coordinator = account("pendente@x.test");
        UUID link = link(coordinator, org, "COORDINATOR", "PENDING");
        admin.update("insert into account_invite (account_id, link_id, organization_id, code_hash, expires_at) values (?, ?, ?, 'h0', now() + interval '1 day')", coordinator, link, org);
        outbox.clear();
        assertThat(call(HttpMethod.POST, url(org, "/coordinator-invite/resend"), null, owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(admin.queryForObject("select count(*) from account_invite where link_id = ? and canceled_at is not null", Integer.class, link)).isEqualTo(1);
        assertThat(admin.queryForObject("select count(*) from account_invite where link_id = ? and canceled_at is null and used_at is null", Integer.class, link)).isEqualTo(1);
        assertThat(outbox.list()).extracting(m -> m.recipient()).contains("pendente@x.test");
        assertThat(audits(org, "invite.resent")).isEqualTo(1);
        assertThat(auditActor(org, "invite.resent")).isEqualTo("PLATFORM_OWNER");
        assertThat(call(HttpMethod.POST, url(org, "/coordinator-invite/resend"), null, owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(call(HttpMethod.POST, url(org, "/coordinator-invite/resend"), null, owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(call(HttpMethod.POST, url(org, "/coordinator-invite/resend"), null, owner).getResponse().getStatus()).isEqualTo(429);

        UUID active = subscribed("Beta");
        link(account("ativo@x.test"), active, "COORDINATOR", "ACTIVE");
        assertThat(call(HttpMethod.POST, url(active, "/coordinator-invite/resend"), null, owner).getResponse().getStatus()).isEqualTo(409);
        assertThat(call(HttpMethod.POST, url(org(), "/coordinator-invite/resend"), null, owner).getResponse().getStatus()).isEqualTo(409);
    }

    @Test
    @DisplayName("CA11: o Suporte transfere a coordenação com comprovação; o antigo perde a gestão e a sessão, o novo recebe e-mail, auditado com a comprovação")
    void transfer() throws Exception {
        var support = staff("SUPPORT");
        UUID org = subscribed("Gama"), unit = unit(org);
        UUID oldCoordinator = account("antigo@x.test"), one = account("adm1@x.test"), two = account("adm2@x.test");
        link(oldCoordinator, org, "COORDINATOR", "ACTIVE");
        for (UUID adm : new UUID[] {one, two}) {
            UUID l = link(adm, org, "ADMINISTRATOR", "ACTIVE");
            admin.update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", l, org, unit);
        }
        UUID other = subscribed("Outra"), outsider = account("fora@x.test");
        link(outsider, other, "ADMINISTRATOR", "ACTIVE");
        UUID pending = account("pend@x.test");
        link(pending, org, "ADMINISTRATOR", "PENDING");
        UUID teacher = account("prof@x.test");
        link(teacher, org, "TEACHER", "ACTIVE");
        enableTwoFactor(oldCoordinator, "antigo@x.test");
        sessionOf("antigo@x.test");
        assertThat(admin.queryForObject("select count(*) from account_session where account_id = ?", Integer.class, oldCoordinator)).isEqualTo(1);

        String url = url(org, "/coordination-transfer");
        for (UUID bad : new UUID[] {outsider, pending, teacher, oldCoordinator}) {
            var r = call(HttpMethod.POST, url, Map.of("accountId", bad.toString(), "proof", PROOF), support);
            assertThat(r.getResponse().getStatus()).isEqualTo(400);
            assertThat(body(r).path("fields").toString()).contains("accountId");
        }
        assertThat(call(HttpMethod.POST, url, Map.of("accountId", one.toString(), "proof", "123456789"), support).getResponse().getStatus()).isEqualTo(400);
        assertThat(role(oldCoordinator, org)).isEqualTo("COORDINATOR:ACTIVE");

        outbox.clear();
        assertThat(call(HttpMethod.POST, url, Map.of("accountId", one.toString(), "proof", PROOF), support).getResponse().getStatus()).isEqualTo(204);
        assertThat(role(one, org)).isEqualTo("COORDINATOR:ACTIVE");
        assertThat(admin.queryForObject("select status from account_link where account_id = ? and organization_id = ?", String.class, oldCoordinator, org)).isEqualTo("ENDED");
        assertThat(admin.queryForObject("select count(*) from account_session where account_id = ?", Integer.class, oldCoordinator)).isZero();
        assertThat(outbox.list()).extracting(m -> m.recipient()).contains("adm1@x.test");
        assertThat(audits(org, "organization.coordination_transferred")).isEqualTo(1);
        assertThat(auditActor(org, "organization.coordination_transferred")).isEqualTo("PLATFORM_SUPPORT");
        assertThat(admin.queryForObject("select after_data ->> 'proof' from audit_log where organization_id = ? and action = 'organization.coordination_transferred'", String.class, org)).isEqualTo(PROOF);
        assertThat(admin.queryForObject("select count(*) from account_link where organization_id = ? and role = 'COORDINATOR' and status = 'ACTIVE'", Integer.class, org)).isEqualTo(1);
        assertThat(audits(other, "organization.coordination_transferred")).isZero();
    }

    @Test
    @DisplayName("CA11: Administrador único de uma unidade ativa, 409 LAST_UNIT_ADMINISTRATOR e nada muda; sem Coordenador, 409")
    void blocked() throws Exception {
        var owner = staff("OWNER");
        UUID org = subscribed("Delta"), unit = unit(org);
        UUID coordinator = account("c@x.test"), only = account("unico@x.test");
        link(coordinator, org, "COORDINATOR", "ACTIVE");
        UUID l = link(only, org, "ADMINISTRATOR", "ACTIVE");
        admin.update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", l, org, unit);
        var r = call(HttpMethod.POST, url(org, "/coordination-transfer"), Map.of("accountId", only.toString(), "proof", PROOF), owner);
        assertThat(r.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(r).path("code").asText()).isEqualTo("LAST_UNIT_ADMINISTRATOR");
        assertThat(role(coordinator, org)).isEqualTo("COORDINATOR:ACTIVE");
        assertThat(role(only, org)).isEqualTo("ADMINISTRATOR:ACTIVE");
        assertThat(audits(org, "organization.coordination_transferred")).isZero();

        UUID headless = subscribed("Eps");
        UUID adm = account("adm@x.test");
        link(adm, headless, "ADMINISTRATOR", "ACTIVE");
        assertThat(call(HttpMethod.POST, url(headless, "/coordination-transfer"), Map.of("accountId", adm.toString(), "proof", PROOF), owner).getResponse().getStatus()).isEqualTo(409);
    }
}
