package br.com.ctcore.payment;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio de RF-PAG-01: gestor com sessão real e token de reautenticação, as duas rotas e a leitura direta da situação da unidade. */
abstract class PaymentConnectionBase extends PaymentOnlineBase {
    /** Gestor com conta, vínculo ativo, sessão e um token de DISCONNECT_MERCADO_PAGO. */
    class Member {
        final UUID account = UUID.randomUUID();
        final UUID session = UUID.randomUUID();
        final UUID link = UUID.randomUUID();
        final String reauth = "reauth-" + account;
        final Role role;
        final Tenant tenant;
        final UUID[] units;
        final String email = "conn-" + account + "@example.com";

        Member(Tenant tenant, Role role, String name, UUID... units) {
            this.tenant = tenant;
            this.role = role;
            this.units = units;
            adminJdbc().update("insert into account (id, email, name, status) values (?, ?, ?, 'ACTIVE')", account, email, name);
            adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, 'ACTIVE')", link, account, tenant.orgId(), role.name());
            for (UUID unit : units) adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, tenant.orgId(), unit);
            adminJdbc().update("insert into account_session (id, account_id, token_hash, active_link_id, expires_at) values (?, ?, ?, ?, now() + interval '1 hour')",
                    session, account, Codes.hash("session-" + account), link);
            token(reauth);
            if (role == Role.COORDINATOR) adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", account);
        }

        void token(String value) {
            adminJdbc().update("insert into reauth_token (account_id, session_id, action, token_hash, expires_at) values (?, ?, 'DISCONNECT_MERCADO_PAGO', ?, now() + interval '5 minutes')",
                    account, session, Codes.hash(value));
        }

        AccountPrincipal principal() {
            return new AccountPrincipal(account, session, link, tenant.orgId(), role, Set.of(units));
        }
    }

    static MockHttpServletRequestBuilder connect(UUID unit) {
        return MockMvcRequestBuilders.post("/api/v1/units/" + unit + "/payment-connection");
    }

    static MockHttpServletRequestBuilder disconnect(UUID unit, String token) {
        var request = MockMvcRequestBuilders.delete("/api/v1/units/" + unit + "/payment-connection");
        return token == null ? request : request.header("X-Reauth-Token", token);
    }

    MockHttpServletResponse send(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        return call(request, who).getResponse();
    }

    /** Situação gravada: referência, motivo da perda e data, direto do banco. */
    Map<String, Object> stored(UUID unit) {
        return adminJdbc().queryForMap("select a.reference as ref, a.lost_reason as reason, a.status_at as at, a.connected_by as by "
                + "from unit_settings s left join payment_account a on a.id = s.payment_account_id where s.unit_id = ?", unit);
    }

    int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }
}
