package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.permission.Permissions;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-COB-03, RN-COB-02: a prévia usa a mesma conta da tarefa, não grava nada e respeita permissão e alcance. */
class GenerationPreviewIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;
    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        BillingFixtures.cleanAll(adminJdbc());
    }

    private MonthlyGeneration generation(String instant) {
        return new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
    }

    private MonthlyGeneration generation() {
        return generation("2027-03-20T12:00:00Z");
    }

    private MonthlyGeneration.Preview preview(AccountPrincipal who, UUID unit) {
        try (var ignored = br.com.ctcore.isolation.OrganizationContext.open(who)) {
            return generation().preview(who, unit);
        }
    }

    private void pointer(UUID row, String month) {
        adminJdbc().update("update enrollment_modality set next_charge_ref = cast(? as date) where id = ?", month, row);
    }

    private AccountPrincipal account(Tenant t, Role role) {
        AccountPrincipal p = who(t, role);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa Sintética', 'ACTIVE')", p.accountId(), "gen-" + p.accountId() + "@example.com");
        return p;
    }

    private UUID row(Tenant t, int dueDay, long plan) {
        return BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"), dueDay, plan);
    }

    private UUID student(UUID row) {
        return adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, row);
    }

    @Test
    @DisplayName("#651 CA10: em 20/03/2027, unidade com dia 10: a prévia mostra abril com vencimento 10/04, o total, o de março e os não cobrados; nada é gravado; a tarefa de 01/04 cria o previsto")
    void nextFirstOfMonth() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID a = row(t, 10, 20000), b = row(t, 10, 15000), c = row(t, 10, 20000), full = row(t, 10, 20000), fresh = row(t, 10, 30000), later = row(t, 10, 40000);
        for (UUID r : List.of(a, b, c, full)) pointer(r, "2027-04-01");
        pointer(later, "2027-05-01");
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(c), c, "PERCENT", 25, null, "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(full), full, "PERCENT", 100, null, "ACTIVE");
        BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student(a), a, LocalDate.parse("2027-03-01"), null, 10000, "OPEN");
        BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student(b), b, LocalDate.parse("2027-03-01"), null, 5000, "PAID");
        BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student(c), c, LocalDate.parse("2027-03-01"), null, 7000, "CANCELED");
        long before = adminJdbc().queryForObject("select count(*) from charge", Long.class);

        var preview = preview(admin, t.unitId());

        assertThat(adminJdbc().queryForObject("select count(*) from charge", Long.class)).isEqualTo(before);
        assertThat(preview.referenceMonth()).isEqualTo(LocalDate.parse("2027-04-01"));
        assertThat(preview.days()).hasSize(1);
        var day = preview.days().get(0);
        assertThat(day.dueOn()).isEqualTo(LocalDate.parse("2027-04-10"));
        assertThat(day.generatesOn()).isEqualTo(LocalDate.parse("2027-04-01"));
        assertThat(day.lines()).extracting(MonthlyGeneration.Line::modalityRowId).containsExactlyInAnyOrder(a, b, c, fresh).doesNotContain(later);
        assertThat(day.lines()).allMatch(l -> l.referenceMonth().equals(LocalDate.parse("2027-04-01")));
        // D5: só a modalidade cujo ponteiro já está em abril pode ser cancelada pela prévia.
        assertThat(day.lines()).filteredOn(MonthlyGeneration.Line::adjustable).extracting(MonthlyGeneration.Line::modalityRowId).containsExactlyInAnyOrder(a, b, c);
        assertThat(preview.count()).isEqualTo(4);
        assertThat(preview.totalCents()).isEqualTo(20000 + 15000 + 15000 + 30000);
        assertThat(preview.previousMonthTotalCents()).isEqualTo(15000);
        assertThat(day.previousTotalCents()).isEqualTo(15000);
        assertThat(preview.skipped()).extracting(MonthlyGeneration.Skipped::reason).containsExactly("FULL_BENEFIT");
        var discounted = day.lines().stream().filter(l -> l.modalityRowId().equals(c)).findFirst().orElseThrow();
        assertThat(discounted.discountCents()).isEqualTo(5000);
        assertThat(discounted.amountCents()).isEqualTo(15000);
        assertThat(discounted.plan()).isNotBlank();

        transactions.provision(t.orgId(), () -> generation("2027-04-01T05:00:00Z").runUnit(t.orgId(), t.unitId()));
        List<String> created = new ArrayList<>();
        for (var m : adminJdbc().queryForList("select due_on, amount_cents from charge where reference_month = date '2027-04-01' order by amount_cents")) {
            created.add(m.get("due_on") + ":" + m.get("amount_cents"));
        }
        List<String> previewed = day.lines().stream().sorted((x, y) -> Long.compare(x.amountCents(), y.amountCents())).map(l -> day.dueOn() + ":" + l.amountCents()).toList();
        assertThat(created).containsExactlyElementsOf(previewed);
    }

    @Test
    @DisplayName("CA16: Professor, Aluno e Responsável 403; sem sessão 401; unidade fora do alcance vem vazia; o parâmetro antigo days é ignorado")
    void rules() throws Exception {
        var t = tenant();
        var other = tenant();
        row(t, 10, 20000);
        var admin = account(t, Role.ADMINISTRATOR);
        String url = "/api/v1/billing/generation-preview?unitId=" + t.unitId();

        assertThat(call(MockMvcRequestBuilders.get(url), null).getResponse().getStatus()).isEqualTo(401);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(MockMvcRequestBuilders.get(url), account(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        for (String query : new String[] {"", "&days=0", "&days=60"}) {
            var ok = call(MockMvcRequestBuilders.get(url + query), admin).getResponse();
            assertThat(ok.getStatus()).as(query).isEqualTo(200);
            var body = json.readTree(ok.getContentAsString());
            assertThat(body.get("count").asInt()).isEqualTo(1);
            assertThat(body.has("until")).isFalse();
            assertThat(body.has("alreadyGeneratedCents")).isFalse();
        }
        assertThat(call(MockMvcRequestBuilders.get(url), account(t, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(200);

        var foreign = call(MockMvcRequestBuilders.get("/api/v1/billing/generation-preview?unitId=" + other.unitId()), admin).getResponse();
        assertThat(foreign.getStatus()).isEqualTo(200);
        assertThat(json.readTree(foreign.getContentAsString()).get("count").asInt()).isZero();
        assertThat(preview(account(t, Role.COORDINATOR), other.unitId()).count()).isZero();
        assertThat(preview(admin, t.unitId()).referenceMonth()).isEqualTo(LocalDate.parse("2027-04-01"));
    }

    @Test
    @DisplayName("CA9, CA11: a modalidade encerrada não aparece; bolsa de 100% vem em skipped")
    void endedAndFullBenefit() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID a = row(t, 10, 20000), full = row(t, 10, 20000), ended = row(t, 10, 20000);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(full), full, "PERCENT", 100, null, "ACTIVE");
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where id = ?", ended);

        var preview = preview(admin, t.unitId());

        var lines = preview.days().stream().flatMap(d -> d.lines().stream()).toList();
        assertThat(lines).hasSize(1).allMatch(l -> l.modalityRowId().equals(a));
        assertThat(preview.skipped()).extracting(MonthlyGeneration.Skipped::reason).containsExactly("FULL_BENEFIT");
        assertThat(preview.skipped()).noneMatch(s -> s.studentId().equals(student(ended)));
    }
}
