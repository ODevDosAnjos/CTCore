package br.com.ctcore.identity;

import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio da issue 138: sessão da equipe (duas etapas), organização com assinatura ativa e chamada das rotas de ação pelo servidor real. */
abstract class PlatformActionsBase extends AuthBase {
    @AfterEach
    void cleanPlatform() {
        admin.update("delete from platform_feature");
        truncateCascade(admin, "organization", "account", "subscription_refund");
    }

    Cookie staff(String role) throws Exception {
        String email = role.toLowerCase() + "-" + UUID.randomUUID() + "@x.test";
        UUID id = account(email);
        admin.update("insert into platform_staff (account_id, role) values (?, ?)", id, role);
        enableTwoFactor(id, email);
        return sessionOf(email);
    }

    /** Organização com assinatura ativa (relógio dos testes: 2026-10-17) e a primeira fatura paga em 2026-10-14. */
    UUID subscribed(String name) {
        UUID org = org(name);
        admin.update("update organization set holder_document = ? where id = ?", String.valueOf(10000000000000L + Math.abs(org.getLeastSignificantBits() % 80000000000000L)), org);
        admin.update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at, activated_at) "
                + "values (?, 'ACTIVE', date '2026-10-01', date '2026-11-01', 1, now(), '2026-10-01T12:00:00Z')", org);
        admin.update("insert into subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, total_cents, status, paid_at) "
                + "values (?, date '2026-10-01', date '2026-11-01', date '2026-10-11', 15000, 0, 0, 0, 15000, 'PAID', '2026-10-14T15:00:00Z')", org);
        return org;
    }

    MvcResult call(HttpMethod method, String url, Object body, Cookie session) throws Exception {
        return send(MockMvcRequestBuilders.request(method, url), body, session).andReturn();
    }

    static String url(UUID org, String path) {
        return "/api/v1/platform/organizations/" + org + path;
    }

    int audits(UUID org, String action) {
        return admin.queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, org, action);
    }

    String auditActor(UUID org, String action) {
        return admin.queryForObject("select actor_type from audit_log where organization_id = ? and action = ? order by occurred_at desc limit 1", String.class, org, action);
    }

    String subscriptionStatus(UUID org) {
        return admin.queryForObject("select status from subscription where organization_id = ?", String.class, org);
    }
}
