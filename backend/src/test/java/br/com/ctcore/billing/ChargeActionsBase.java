package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio dos testes do painel, do cancelamento e da renegociação (RF-COB-02): contas, alunos, cobranças em aberto e chamadas. */
public abstract class ChargeActionsBase extends OrganizationBase {
    @Autowired protected ObjectMapper json;

    protected AccountPrincipal account(Tenant t, Role role) {
        AccountPrincipal p = who(t, role);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Gestora Sintética', 'ACTIVE')", p.accountId(), "act-" + p.accountId() + "@example.com");
        return p;
    }

    /** Administrador sem a academia no vínculo: não alcança nada. A conta existe, para nada falhar antes da recusa. */
    protected AccountPrincipal withoutUnit(Tenant t) {
        AccountPrincipal p = account(t, Role.ADMINISTRATOR);
        return new AccountPrincipal(p.accountId(), p.sessionId(), p.activeLinkId(), p.organizationId(), p.role(), Set.of()).withKeys(AdminKeys.ALL);
    }

    /** O "hoje" da unidade de teste (fuso padrão da unidade): a JVM roda em UTC e a data dela passa para o dia seguinte às 21h de Brasília (#331). */
    protected LocalDate today() {
        return LocalDate.now(ZoneId.of("America/Sao_Paulo"));
    }

    protected UUID student(Tenant t) {
        return BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Sintético", "1990-01-01");
    }

    protected UUID charge(Tenant t, UUID unit, UUID student, LocalDate due, long amount, String status) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, description, due_on, plan_cents, amount_cents, status) "
                + "values (?, ?, ?, ?, 'ONE_OFF', 'Kimono', ?, ?, ?, ?)", id, t.orgId(), unit, student, due, amount, amount, status);
        return id;
    }

    protected UUID open(Tenant t, UUID student, long amount) {
        return charge(t, t.unitId(), student, today().plusDays(5), amount, "OPEN");
    }

    protected MockHttpServletResponse send(HttpMethod method, String path, String body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(method, "/api/v1" + path);
        if (body != null) request.contentType("application/json").content(body);
        return call(request, who).getResponse();
    }

    protected JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    protected int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    protected int audits(Tenant t, String action) {
        return count("select count(*) from audit_log where organization_id = ? and action = ?", t.orgId(), action);
    }

    protected String status(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }

    protected static String renegotiation(Object ids, Object amount, String first, int installments, String reason) {
        return "{\"chargeIds\":" + ids + (amount == null ? "" : ",\"amountCents\":" + amount) + (first == null ? "" : ",\"firstDueOn\":\"" + first + "\"")
                + ",\"installments\":" + installments + reasonJson(reason) + "}";
    }

    /** "CODE" or "OTHER|texto" (the text of OTHER). */
    private static String reasonJson(String reason) {
        if (reason == null) return "";
        String[] p = reason.split("[|]", 2);
        return ",\"reason\":\"" + p[0] + "\"" + (p.length == 2 ? ",\"reasonText\":\"" + p[1] + "\"" : "");
    }

    protected static String ids(UUID... ids) {
        StringBuilder b = new StringBuilder("[");
        for (int i = 0; i < ids.length; i++) b.append(i == 0 ? "" : ",").append('"').append(ids[i]).append('"');
        return b.append(']').toString();
    }
}
