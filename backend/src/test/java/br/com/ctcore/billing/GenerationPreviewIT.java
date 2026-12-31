package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-COB-03, RN-COB-02: a prévia usa a mesma conta da tarefa, não grava nada e respeita permissão e alcance. */
class GenerationPreviewIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;
    @Autowired ObjectMapper json;
    @MockitoSpyBean Clock clock;

    @AfterEach
    void clean() {
        adminJdbc().execute("truncate portal_request cascade");
    }

    private MonthlyGeneration generation(String instant) {
        return new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc), Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
    }

    private MonthlyGeneration generation() {
        return generation("2027-03-20T12:00:00Z");
    }

    private MonthlyGeneration.Preview preview(AccountPrincipal who) {
        try (var ignored = br.com.ctcore.isolation.OrganizationContext.open(who)) {
            return generation().preview(who);
        }
    }

    private AccountPrincipal account(Tenant t, Role role) {
        AccountPrincipal p = who(t, role);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa Sintética', 'ACTIVE')", p.accountId(), "gen-" + p.accountId() + "@example.com");
        return p;
    }

    /** Modalidade cuja próxima mensalidade vence no dia dado de abril de 2027, dentro dos 30 dias da prévia. */
    private UUID row(Tenant t, int dueDay, long plan) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"), dueDay, plan);
        BillingFixtures.nextDue(adminJdbc(), row, LocalDate.of(2027, 4, dueDay));
        return row;
    }

    private UUID student(UUID row) {
        return adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, row);
    }

    @Test
    @DisplayName("#1269 CA10: em 20/03/2027 a prévia mostra o que vence até 19/04, o total, o que já foi criado e os não cobrados; nada é gravado; a tarefa de 31/03 cria o previsto")
    void nextThirtyDays() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID a = row(t, 10, 20000), b = row(t, 10, 15000), c = row(t, 10, 20000), full = row(t, 10, 20000), fresh = row(t, 10, 30000), later = row(t, 10, 40000);
        BillingFixtures.nextDue(adminJdbc(), later, "2027-05-10");
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(c), c, "PERCENT", 25, null, "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(full), full, "PERCENT", 100, null, "ACTIVE");
        UUID open = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student(a), a, LocalDate.parse("2027-03-01"), null, 10000, "OPEN");
        UUID paid = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student(b), b, LocalDate.parse("2027-03-01"), null, 5000, "PAID");
        UUID canceled = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student(c), c, LocalDate.parse("2027-03-01"), null, 7000, "CANCELED");
        BillingFixtures.due(adminJdbc(), open, "2027-03-25");
        BillingFixtures.due(adminJdbc(), paid, "2027-03-26");
        BillingFixtures.due(adminJdbc(), canceled, "2027-03-27");
        long before = adminJdbc().queryForObject("select count(*) from charge", Long.class);

        var preview = preview(admin);

        assertThat(adminJdbc().queryForObject("select count(*) from charge", Long.class)).isEqualTo(before);
        assertThat(preview.from()).isEqualTo(LocalDate.parse("2027-03-20"));
        assertThat(preview.to()).isEqualTo(LocalDate.parse("2027-04-19"));
        assertThat(preview.days()).hasSize(1);
        var day = preview.days().get(0);
        assertThat(day.dueOn()).isEqualTo(LocalDate.parse("2027-04-10"));
        assertThat(day.generatesOn()).isEqualTo(LocalDate.parse("2027-03-31"));
        assertThat(day.lines()).extracting(MonthlyGeneration.Line::modalityRowId).containsExactlyInAnyOrder(a, b, c, fresh).doesNotContain(later);
        // D5: todas são a próxima mensalidade da modalidade, então todas podem ser canceladas pela prévia.
        assertThat(day.lines()).allMatch(MonthlyGeneration.Line::adjustable);
        assertThat(preview.count()).isEqualTo(4);
        assertThat(preview.totalCents()).isEqualTo(20000 + 15000 + 15000 + 30000);
        assertThat(preview.alreadyCreated()).isEqualTo(new MonthlyGeneration.AlreadyCreated(1, 10000));
        assertThat(preview.skipped()).extracting(MonthlyGeneration.Skipped::reason).containsExactly("FULL_BENEFIT");
        var discounted = day.lines().stream().filter(l -> l.modalityRowId().equals(c)).findFirst().orElseThrow();
        assertThat(discounted.discountCents()).isEqualTo(5000);
        assertThat(discounted.amountCents()).isEqualTo(15000);
        assertThat(discounted.plan()).isNotBlank();

        transactions.provision(t.orgId(), () -> generation("2027-03-31T05:00:00Z").runUnit(t.orgId(), t.unitId()));
        List<String> created = new ArrayList<>();
        for (var m : adminJdbc().queryForList("select due_on, amount_cents from charge where due_on = date '2027-04-10' order by amount_cents")) {
            created.add(m.get("due_on") + ":" + m.get("amount_cents"));
        }
        List<String> previewed = day.lines().stream().sorted((x, y) -> Long.compare(x.amountCents(), y.amountCents())).map(l -> day.dueOn() + ":" + l.amountCents()).toList();
        assertThat(created).containsExactlyElementsOf(previewed);
    }

    @Test
    @DisplayName("CA16: Professor, Aluno e Responsável 403; sem sessão 401; outra academia não entra; o parâmetro antigo days é ignorado")
    void rules() throws Exception {
        var t = tenant();
        var other = tenant();
        row(t, 10, 20000);
        row(other, 10, 15000);
        var admin = account(t, Role.ADMINISTRATOR);
        String url = "/api/v1/billing/generation-preview";
        // A chamada pela API usa o relógio da aplicação: o dia fica o mesmo da prévia montada aqui.
        doAnswer(call -> Clock.fixed(Instant.parse("2027-03-20T12:00:00Z"), call.getArgument(0))).when(clock).withZone(any());

        assertThat(call(MockMvcRequestBuilders.get(url), null).getResponse().getStatus()).isEqualTo(401);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(MockMvcRequestBuilders.get(url), account(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        for (String query : new String[] {"", "?days=0", "?days=60"}) {
            var ok = call(MockMvcRequestBuilders.get(url + query), admin).getResponse();
            assertThat(ok.getStatus()).as(query).isEqualTo(200);
            var body = json.readTree(ok.getContentAsString());
            assertThat(body.get("count").asInt()).isEqualTo(1);
            assertThat(body.get("from").asText()).isEqualTo("2027-03-20");
            assertThat(body.get("to").asText()).isEqualTo("2027-04-19");
            assertThat(body.get("alreadyCreated").get("count").asInt()).isZero();
        }
        assertThat(call(MockMvcRequestBuilders.get(url), account(t, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(200);

        assertThat(preview(account(t, Role.COORDINATOR)).totalCents()).isEqualTo(20000);
        assertThat(preview(admin).totalCents()).isEqualTo(20000);
        assertThat(preview(admin).days()).extracting(MonthlyGeneration.Day::dueOn).containsExactly(LocalDate.parse("2027-04-10"));
    }

    @Test
    @DisplayName("CA9, CA11: a modalidade encerrada antes do mês corrente não aparece; bolsa de 100% vem em skipped")
    void endedAndFullBenefit() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID a = row(t, 10, 20000), full = row(t, 10, 20000), ended = row(t, 10, 20000);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(full), full, "PERCENT", 100, null, "ACTIVE");
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = timestamptz '2027-02-10 12:00:00Z' where id = ?", ended);

        var preview = preview(admin);

        var lines = preview.days().stream().flatMap(d -> d.lines().stream()).toList();
        assertThat(lines).hasSize(1).allMatch(l -> l.modalityRowId().equals(a));
        assertThat(preview.skipped()).extracting(MonthlyGeneration.Skipped::reason).containsExactly("FULL_BENEFIT");
        assertThat(preview.skipped()).noneMatch(s -> s.studentId().equals(student(ended)));
    }

    @Test
    @DisplayName("#915 CA4: as mensalidades da academia viram um dia só, somadas; o Administrador sem a academia no vínculo não vê nada")
    void reach() {
        var t = tenant();
        row(t, 10, 20000);
        row(t, 10, 5000);
        var coordinator = account(t, Role.COORDINATOR);
        var admin = account(t, Role.ADMINISTRATOR);

        var all = preview(coordinator);
        assertThat(all.days()).extracting(MonthlyGeneration.Day::dueOn).containsExactly(LocalDate.parse("2027-04-10"));
        assertThat(all.days().get(0).count()).isEqualTo(2);
        assertThat(all.count()).isEqualTo(2);
        assertThat(all.totalCents()).isEqualTo(25000);
        assertThat(preview(admin).totalCents()).isEqualTo(25000);

        var nobody = preview(new AccountPrincipal(admin.accountId(), admin.sessionId(), admin.activeLinkId(), t.orgId(), Role.ADMINISTRATOR, java.util.Set.of()));
        assertThat(nobody.days()).isEmpty();
        assertThat(nobody.count()).isZero();
        assertThat(nobody.totalCents()).isZero();
        assertThat(nobody.alreadyCreated()).isEqualTo(new MonthlyGeneration.AlreadyCreated(0, 0));
        assertThat(nobody.skipped()).isEmpty();
    }

    @Test
    @DisplayName("#915 CA5: bolsa de 100%, encerramento pedido e encerrada no mês corrente vêm em skipped; a antiga e a rematriculada não")
    void skippedReasons() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID full = row(t, 10, 20000), closing = row(t, 10, 20000), ended = row(t, 10, 20000), old = row(t, 10, 20000), again = row(t, 10, 20000);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(full), full, "PERCENT", 100, null, "ACTIVE");
        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, reason, status, requested_by_account_id, ip) "
                + "values (?, ?, ?, ?, 'CLOSURE', ?, 'SCHEDULE', 'OPEN', ?, '203.0.113.1')", UUID.randomUUID(), t.orgId(), student(closing), t.unitId(), closing, admin.accountId());
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = timestamptz '2027-03-05 12:00:00Z' where id in (?, ?)", ended, again);
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = timestamptz '2027-02-10 12:00:00Z' where id = ?", old);
        var reenrolled = br.com.ctcore.student.EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student(again), t.unitId(), "ACTIVE", 0, null);
        BillingFixtures.nextDue(adminJdbc(), reenrolled.row(), "2027-04-10");

        var preview = preview(admin);

        assertThat(preview.skipped()).extracting(s -> s.studentId() + ":" + s.reason())
                .containsExactlyInAnyOrder(student(full) + ":FULL_BENEFIT", student(closing) + ":END_REQUESTED", student(ended) + ":MODALITY_ENDED");
        // a rematrícula (plano de 150,00) volta a ser cobrada; nenhum dos não cobrados entra no total.
        assertThat(preview.count()).isEqualTo(1);
        assertThat(preview.totalCents()).isEqualTo(15000);
    }

    @Test
    @DisplayName("#1186 CA1, CA2: o benefício é o do dia em que a mensalidade nasce (31/03): o que venceu em 30/03 não entra (nem a bolsa de 100%), o que vence em 31/03 entra; a tarefa gera igual")
    void benefitOfTheGenerationDay() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID ending = row(t, 10, 20000), lasting = row(t, 10, 20000), full = row(t, 10, 20000);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(ending), ending, "PERCENT", 50, "2027-03-30", "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(lasting), lasting, "PERCENT", 50, "2027-03-31", "ACTIVE");
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(full), full, "PERCENT", 100, "2027-03-30", "ACTIVE");

        var preview = preview(admin);

        assertThat(preview.skipped()).isEmpty();
        var previewed = preview.days().get(0).lines().stream().map(l -> l.modalityRowId() + ":" + l.discountCents() + ":" + l.amountCents()).toList();
        assertThat(previewed).containsExactlyInAnyOrder(ending + ":0:20000", lasting + ":10000:10000", full + ":0:20000");
        transactions.provision(t.orgId(), () -> generation("2027-03-31T05:00:00Z").runUnit(t.orgId(), t.unitId()));
        assertThat(generated()).containsExactlyInAnyOrderElementsOf(previewed);
    }

    @Test
    @DisplayName("#1186 CA3: a tarefa atrasada para 05/04 usa o benefício válido em 05/04, não o do dia em que a mensalidade devia ter nascido")
    void lateRunUsesItsOwnDay() {
        var t = tenant();
        UUID ended = row(t, 10, 20000);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(ended), ended, "PERCENT", 50, "2027-04-03", "ACTIVE");
        transactions.provision(t.orgId(), () -> generation("2027-04-05T05:00:00Z").runUnit(t.orgId(), t.unitId()));
        assertThat(generated()).containsExactly(ended + ":0:20000");
    }

    private List<String> generated() {
        return adminJdbc().queryForList("select enrollment_modality_id || ':' || benefit_cents || ':' || amount_cents from charge where due_on = date '2027-04-10'", String.class);
    }
}
