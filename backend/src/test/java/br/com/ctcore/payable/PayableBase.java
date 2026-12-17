package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Apoio dos testes das contas a pagar (RF-CPG-01): relógio fixo (12:00 de 08/12/2026 em Brasília), contas, unidades, professores e chamadas. */
@Import(PayableBase.FixedClock.class)
public abstract class PayableBase extends OrganizationBase {
    static final Instant NOW = Instant.parse("2026-12-08T15:00:00Z");
    static final LocalDate TODAY = LocalDate.of(2026, 12, 8);
    private static final AtomicInteger ORDER = new AtomicInteger();

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock payableClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Autowired protected ObjectMapper json;

    @AfterEach
    protected void cleanPayables() {
        adminJdbc().update("delete from payable");
        adminJdbc().update("delete from account where email like 'pay-%@example.com'");
    }

    protected AccountPrincipal staff(Tenant t, Role role, UUID... units) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Gestora Sintética', 'ACTIVE')", id, "pay-" + id + "@example.com");
        return new AccountPrincipal(id, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, units.length == 0 ? Set.of(t.unitId()) : Set.of(units));
    }

    protected Tenant secondUnit(Tenant t) {
        UUID second = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Zeta', ?)", second, t.orgId(), "z" + second.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), second);
        return new Tenant(t.orgId(), second);
    }

    protected UUID teacher(Tenant t, String status) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, status) values (?, ?, 'Prof Sintético', ?, ?)", id, t.orgId(), "prof" + id, status);
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, t.unitId());
        return id;
    }

    /** Corpo válido de uma conta fixa; os testes trocam os campos que interessam. */
    protected Map<String, Object> body(Tenant t) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("unitId", t.unitId());
        body.put("description", "Aluguel da sala");
        body.put("category", "RENT");
        body.put("amountCents", 150000);
        body.put("dueOn", "2026-12-10");
        body.put("kind", "FIXED");
        return body;
    }

    /** Conta direto no banco: {@code due} é a data de vencimento; contas fixas e variáveis ganham cadeia ativa própria. */
    protected UUID payable(Tenant t, String kind, Long amount, String due, String status) {
        UUID id = UUID.randomUUID();
        UUID account = status.equals("PAID") ? staff(t, Role.COORDINATOR).accountId() : null;
        boolean recurring = !kind.equals("ONE_TIME");
        adminJdbc().update("insert into payable (id, organization_id, unit_id, description, category, amount_cents, due_on, due_day, kind, status, recurrence_id, recurrence_active, "
                + "paid_on, payment_method, paid_by_account_id, cancel_reason, created_at) values (?, ?, ?, 'Conta sintética', 'RENT', ?, ?::date, extract(day from ?::date), ?, ?, ?, ?, "
                + "case when ? = 'PAID' then ?::date end, case when ? = 'PAID' then 'PIX' end, ?, case when ? = 'CANCELED' then 'DUPLICATE' end, "
                + "timestamptz '2026-12-01 00:00:00+00' + ? * interval '1 minute')",
                id, t.orgId(), t.unitId(), amount, due, due, kind, status, recurring ? UUID.randomUUID() : null, recurring, status, due, status, account, status, ORDER.incrementAndGet());
        return id;
    }

    protected MockHttpServletResponse send(HttpMethod method, String path, Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(method, "/api/v1/payables" + path);
        if (body != null) request.contentType("application/json").content(body instanceof String s ? s : json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    protected MockHttpServletResponse pay(UUID id, String paidOn, String method, byte[] file, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.multipart("/api/v1/payables/" + id + "/pay");
        if (paidOn != null) request.param("paidOn", paidOn);
        if (method != null) request.param("method", method);
        if (file != null) request.file(new MockMultipartFile("file", "comprovante", "application/octet-stream", file));
        return call(request, who).getResponse();
    }

    protected JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    protected static byte[] pdf() {
        return "%PDF-1.4 comprovante sintético".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);
    }

    protected int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    protected String status(UUID id) {
        return adminJdbc().queryForObject("select status from payable where id = ?", String.class, id);
    }

    protected int audits(Tenant t, String action) {
        return count("select count(*) from audit_log where organization_id = ? and action = ?", t.orgId(), action);
    }
}
