package br.com.ctcore.payment;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio de RF-PAG-01: gestor com sessão real e token de reautenticação, as rotas de conta e a leitura direta do banco. */
abstract class PaymentAccountBase extends PaymentOnlineBase {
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

    static MockHttpServletRequestBuilder list() {
        return MockMvcRequestBuilders.get("/api/v1/payment-accounts");
    }

    static MockHttpServletRequestBuilder connect(String nickname) {
        return MockMvcRequestBuilders.post("/api/v1/payment-accounts").contentType("application/json")
                .content("{\"nickname\":" + (nickname == null ? "null" : "\"" + nickname + "\"") + "}");
    }

    static MockHttpServletRequestBuilder reconnect(UUID account) {
        return MockMvcRequestBuilders.post("/api/v1/payment-accounts/" + account + "/connection");
    }

    static MockHttpServletRequestBuilder disconnect(UUID account, String token) {
        var request = MockMvcRequestBuilders.delete("/api/v1/payment-accounts/" + account + "/connection");
        return token == null ? request : request.header("X-Reauth-Token", token);
    }

    static MockHttpServletRequestBuilder makeDefault(UUID account) {
        return MockMvcRequestBuilders.put("/api/v1/payment-accounts/" + account + "/default");
    }

    static MockHttpServletRequestBuilder assign(UUID unit, String choice, UUID account) {
        return MockMvcRequestBuilders.put("/api/v1/units/" + unit + "/payment-account").contentType("application/json")
                .content("{\"choice\":\"" + choice + "\"" + (account == null ? "" : ",\"accountId\":\"" + account + "\"") + "}");
    }

    MockHttpServletResponse send(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        return call(request, who).getResponse();
    }

    /** Conta conectada pela rota; devolve o id. */
    UUID connectedAccount(Member coordinator, String nickname) throws Exception {
        send(connect(nickname), coordinator.principal());
        return adminJdbc().queryForObject("select id from payment_account where organization_id = ? and nickname = ?", UUID.class, coordinator.tenant.orgId(), nickname);
    }

    UUID unit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, t.orgId(), name, name + "-" + id);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    String stateOf(UUID unit) {
        return adminJdbc().queryForObject("select state from unit_payment_account where unit_id = ?", String.class, unit);
    }

    UUID accountOfUnit(UUID unit) {
        return adminJdbc().queryForList("select account_id from unit_payment_account where unit_id = ?", UUID.class, unit).get(0);
    }

    int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }

    /** Tudo o que a auditoria gravou, para provar que a referência não está lá. */
    String auditText(Tenant t) {
        List<String> rows = adminJdbc().queryForList("select action || coalesce(before_data::text, '') || coalesce(after_data::text, '') || coalesce(reason, '') from audit_log where organization_id = ?",
                String.class, t.orgId());
        return rows.toString();
    }

    String reference(UUID account) {
        return adminJdbc().queryForObject("select reference from payment_account where id = ?", String.class, account);
    }
}
