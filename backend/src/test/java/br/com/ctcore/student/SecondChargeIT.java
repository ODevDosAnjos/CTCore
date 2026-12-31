package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.billing.MonthlyCharges;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.permission.Permissions;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-22, RN-COB-02 e RN-COB-04 (#1179, #1269): a segunda cobrança anunciada pela conclusão é a que a tarefa cria 10 dias antes, com o relógio fixo em 01/02/2026. */
@Import(SecondChargeIT.FixedClock.class)
class SecondChargeIT extends OrganizationBase {
    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock secondChargeClock() {
            return Clock.fixed(Instant.parse("2026-02-01T15:00:00Z"), ZoneOffset.UTC);
        }
    }

    @Autowired ObjectMapper json;
    @Autowired JdbcClient jdbc;
    @Autowired AuditService audit;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired ScopedAudit scopedAudit;

    private AccountPrincipal coordinator(Tenant t) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.COORDINATOR, Set.of(t.unitId()));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    /** Pedido de uma modalidade com plano de R$ 200,00; o vencimento do aluno novo é o dia da matrícula. */
    private String request(Tenant t, int kind, String benefit) {
        var db = adminJdbc();
        UUID modality = EnrollmentFixtures.modality(db, t.orgId(), kind);
        UUID klass = EnrollmentFixtures.klass(db, t.orgId(), t.unitId(), modality, EnrollmentFixtures.teacher(db, t.orgId(), null));
        UUID plan = UUID.randomUUID();
        db.update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), t.unitId(), modality, EnrollmentFixtures.planAgeRange(db, t.orgId(), plan), "P" + plan, "p" + plan);
        return "{\"modalities\":[{\"unitId\":\"" + t.unitId() + "\",\"modalityId\":\"" + modality + "\",\"primaryClassId\":\"" + klass + "\",\"otherClassIds\":[],\"planId\":\"" + plan + "\""
                + (benefit == null ? "" : ",\"benefit\":" + benefit) + "}],\"units\":[]}";
    }

    private static String scholarship(String validUntil) {
        return "{\"type\":\"PERCENT\",\"value\":100,\"reason\":\"FAMILY\",\"validUntil\":" + (validUntil == null ? "null" : "\"" + validUntil + "\"") + "}";
    }

    private JsonNode post(UUID student, String path, String body, AccountPrincipal who, int status) throws Exception {
        String url = "/api/v1/students/" + student + "/enrollment/";
        String content = "conclude".equals(path)
                ? Confirmations.body(body, call(MockMvcRequestBuilders.post(url + "preview").contentType("application/json").content(body), who).getResponse()) : body;
        var r = call(MockMvcRequestBuilders.post(url + path).contentType("application/json").content(content), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    private MonthlyGeneration.Run generate(Tenant t, String instant) {
        var generation = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
        return transactions.provision(t.orgId(), () -> generation.runUnit(t.orgId(), t.unitId()));
    }

    private UUID student(Tenant t) {
        return BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Fictício");
    }

    @Test
    @DisplayName("#1179 CA14, #1269: matrícula em 01/02/2026: a prévia anuncia 01/03, fevereiro não ganha outra cobrança e a geração de 19/02 cria a de 01/03")
    void announcedIsGenerated() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        UUID s = student(t);
        String body = request(t, 0, null);

        var preview = post(s, "preview", body, who, 200);
        var summary = post(s, "conclude", body, who, 201).get("summary");

        assertThat(preview.at("/units/0/secondDueOn").asText()).isEqualTo("2026-03-01");
        assertThat(summary.at("/units/0/secondDueOn").asText()).isEqualTo("2026-03-01");
        assertThat(adminJdbc().queryForObject("select second_due_on::text from enrollment_start where unit_id = ?", String.class, t.unitId())).isEqualTo("2026-03-01");
        assertThat(generate(t, "2026-02-01T15:00:00Z").created()).isZero();
        assertThat(generate(t, "2026-02-18T15:00:00Z").created()).isZero();
        assertThat(generate(t, "2026-02-19T15:00:00Z").created()).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select reference_month || ' ' || due_on || ' ' || amount_cents from charge where student_id = ? order by reference_month", String.class, s))
                .containsExactly("2026-02-01 2026-02-01 20000", "2026-03-01 2026-03-01 " + preview.at("/units/0/secondChargeCents").asLong());
    }

    @Test
    @DisplayName("#1179 CA15 (RN-COB-04): bolsa de 100% sem validade não tem segunda cobrança; a que vence antes de a mensalidade nascer volta ao valor do plano, como a geração faz")
    void scholarship() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        String[][] cases = {{null, "0"}, {"2026-02-19", "0"}, {"2026-02-18", "20000"}};
        for (int i = 0; i < cases.length; i++) {
            UUID s = student(t);
            String body = request(t, i, scholarship(cases[i][0]));
            assertThat(post(s, "preview", body, who, 200).at("/units/0/secondChargeCents").asText()).as("validade " + cases[i][0]).isEqualTo(cases[i][1]);
            assertThat(post(s, "conclude", body, who, 201).at("/summary/units/0/secondChargeCents").asText()).isEqualTo(cases[i][1]);
        }
        var run = generate(t, "2026-02-19T15:00:00Z");
        assertThat(run.created()).isEqualTo(1);
        assertThat(run.skippedZero()).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select sum(amount_cents) from charge where reference_month = date '2026-03-01'", Long.class)).isEqualTo(20000);
    }
}
