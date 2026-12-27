package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;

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
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.isolation.OrganizationContext;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-COB-02 (RF-COB-03), #651 D5: cancelar pela prévia só a mensalidade do mês seguinte, antes de a tarefa gerá-la; relógio fixo em 20/03/2027. */
class NextChargeAdjustIT extends OrganizationBase {
    private static final LocalDate REF = LocalDate.parse("2027-04-01");
    private static final String NOW = "2027-03-20T12:00:00Z";

    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired ScopedAudit scopedAudit;
    @Autowired ChargeActions actions;
    @Autowired ObjectMapper json;
    @MockitoSpyBean Clock clock;

    private AccountPrincipal account(Tenant t, Role role) {
        AccountPrincipal p = who(t, role);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa Sintética', 'ACTIVE')", p.accountId(), "gen-" + p.accountId() + "@example.com");
        return p;
    }

    /** Modalidade com a mensalidade de março já gerada: o ponteiro está em abril. */
    private UUID modality(Tenant t) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01"), 15, 20000);
        adminJdbc().update("update enrollment_modality set next_charge_ref = ? where id = ?", REF, row);
        return row;
    }

    private UUID student(UUID row) {
        return adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, row);
    }

    private MonthlyGeneration generation(String instant) {
        return new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
    }

    private MonthlyGeneration.Canceled cancelAt(UUID row, AccountPrincipal who, String reason, String reasonText, String month) {
        try (var ignored = OrganizationContext.open(who)) {
            return generation(NOW).cancelNext(who, student(row), row, new MonthlyGeneration.CancelNext(reason, reasonText, month), actions, "127.0.0.1");
        }
    }

    private ErrorCode refusedAt(UUID row, AccountPrincipal who, String month) {
        try {
            cancelAt(row, who, "DUPLICATE", null, month);
        } catch (ApiStatusException e) {
            return e.code;
        }
        return null;
    }

    private MockHttpServletResponse cancel(UUID row, String body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/students/" + student(row) + "/modalities/" + row + "/next-charge/cancel").contentType("application/json").content(body), who)
                .getResponse();
    }

    private long audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = ? and organization_id = ?", Long.class, action, t.orgId());
    }

    private LocalDate pointer(UUID row) {
        return adminJdbc().queryForObject("select next_charge_ref from enrollment_modality where id = ?", LocalDate.class, row);
    }

    private long charges(UUID row) {
        return adminJdbc().queryForObject("select count(*) from charge where enrollment_modality_id = ?", Long.class, row);
    }

    private void runJobOn(Tenant t, String instant) {
        transactions.provision(t.orgId(), () -> generation(instant).runUnit(t.orgId(), t.unitId()));
    }

    @Test
    @DisplayName("#651 CA11: cancela abril com motivo pela rota (relógio do servidor fixo), leva o ponteiro a maio e a tarefa de 01/04 não a recria; motivo inválido é 400")
    void cancelsTheNext() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID row = modality(t);
        for (String bad : new String[] {"{\"reason\":\"\"}", "{\"reason\":\"OTHER\",\"reasonText\":\"   \"}", "{\"reason\":\"OTHER\",\"reasonText\":\"" + "a".repeat(201) + "\"}", "{}", "{\"reason\":\"HOLIDAY\"}", "{\"reason\":\"DUPLICATE\",\"referenceMonth\":\"zz\"}"}) {
            assertThat(cancel(row, bad, admin).getStatus()).as(bad).isEqualTo(400);
        }
        assertThat(charges(row)).isZero();
        assertThat(audits(t, "charge.canceled")).isZero();

        doReturn(Instant.parse(NOW)).when(clock).instant();
        doAnswer(call -> Clock.fixed(Instant.parse(NOW), call.getArgument(0))).when(clock).withZone(any());
        var ok = cancel(row, "{\"reason\":\"OTHER\",\"reasonText\":\" Aluno viajando \",\"referenceMonth\":\"" + REF + "\"}", admin);
        assertThat(ok.getStatus()).isEqualTo(200);
        assertThat(json.readTree(ok.getContentAsString()).get("referenceMonth").asText()).isEqualTo(REF.toString());
        var charge = adminJdbc().queryForMap("select status, reason, reference_month, due_on, canceled_by_account_id from charge where enrollment_modality_id = ?", row);
        assertThat(charge.get("status")).isEqualTo("CANCELED");
        assertThat(charge.get("reason")).isEqualTo("Aluno viajando");
        assertThat(charge.get("reference_month").toString()).isEqualTo("2027-04-01");
        assertThat(charge.get("due_on").toString()).isEqualTo("2027-04-15");
        assertThat(charge.get("canceled_by_account_id")).isEqualTo(admin.accountId());
        assertThat(pointer(row)).isEqualTo(REF.plusMonths(1));
        assertThat(audits(t, "charge.canceled")).isEqualTo(1);
        assertThat(audits(t, "charge.generation_adjusted")).isEqualTo(1);

        runJobOn(t, "2027-04-01T05:00:00Z");
        runJobOn(t, "2027-04-02T05:00:00Z");
        assertThat(adminJdbc().queryForObject("select count(*) from charge where enrollment_modality_id = ? and reference_month = ?", Long.class, row, REF)).isEqualTo(1);
        assertThat(charges(row)).isEqualTo(1);
    }

    @Test
    @DisplayName("#651 CA11 (D5): maio, ou sem mês quando o próximo a gerar é maio ou ainda é o corrente, dá 409; sem mês e ponteiro em abril cancela abril; nada mais é gravado")
    void onlyTheMonthShown() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID row = modality(t);
        assertThat(refusedAt(row, admin, "2027-05-01")).isEqualTo(ErrorCode.CONFLICT);
        assertThat(refusedAt(row, admin, "2027-03-01")).isEqualTo(ErrorCode.CONFLICT);
        UUID later = modality(t), fresh = modality(t);
        adminJdbc().update("update enrollment_modality set next_charge_ref = date '2027-05-01' where id = ?", later);
        adminJdbc().update("update enrollment_modality set next_charge_ref = null where id = ?", fresh);
        assertThat(refusedAt(later, admin, null)).isEqualTo(ErrorCode.CONFLICT);
        assertThat(refusedAt(later, admin, REF.toString())).isEqualTo(ErrorCode.CONFLICT);
        assertThat(refusedAt(fresh, admin, null)).isEqualTo(ErrorCode.CONFLICT);
        assertThat(charges(row) + charges(later) + charges(fresh)).isZero();
        assertThat(pointer(later)).isEqualTo(LocalDate.parse("2027-05-01"));
        assertThat(audits(t, "charge.canceled") + audits(t, "charge.generation_adjusted")).isZero();

        assertThat(cancelAt(row, admin, "DUPLICATE", null, null).referenceMonth()).isEqualTo(REF);
    }

    @Test
    @DisplayName("CA7: duas chamadas simultâneas de cancelar o mesmo mês terminam com uma cobrança cancelada e 409 na outra")
    void concurrentCancel() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID row = modality(t);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<ErrorCode> one = () -> {
                try {
                    cancelAt(row, admin, "DUPLICATE", null, REF.toString());
                    return null;
                } catch (ApiStatusException e) {
                    return e.code;
                }
            };
            List<ErrorCode> results = new ArrayList<>();
            for (Future<ErrorCode> f : pool.invokeAll(List.of(one, one))) results.add(f.get());
            assertThat(results).containsExactlyInAnyOrder(null, ErrorCode.CONFLICT);
        } finally {
            pool.shutdown();
        }
        assertThat(charges(row)).isEqualTo(1);
        assertThat(audits(t, "charge.canceled")).isEqualTo(1);
        assertThat(audits(t, "charge.generation_adjusted")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: bolsa de 100% ou modalidade encerrada dá 422; modalidade de outro aluno dá 404; cobrança já existente do mês dá 409; nada muda")
    void notGenerating() throws Exception {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID free = modality(t);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(free), free, "PERCENT", 100, null, "ACTIVE");
        UUID ended = modality(t);
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = now() where id = ?", ended);
        for (UUID r : new UUID[] {free, ended}) {
            assertThat(refusedAt(r, admin, REF.toString())).isEqualTo(ErrorCode.UNPROCESSABLE);
        }
        UUID mine = modality(t), theirs = modality(t);
        assertThat(call(MockMvcRequestBuilders.post("/api/v1/students/" + student(theirs) + "/modalities/" + mine + "/next-charge/cancel").contentType("application/json")
                .content("{\"reason\":\"DUPLICATE\"}"), admin).getResponse().getStatus()).isEqualTo(404);
        BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student(mine), mine, REF, null, 20000, "OPEN");
        assertThat(refusedAt(mine, admin, REF.toString())).isEqualTo(ErrorCode.CONFLICT);
        assertThat(charges(free) + charges(ended)).isZero();
        assertThat(charges(mine)).isEqualTo(1);
        assertThat(pointer(mine)).isEqualTo(REF);
        assertThat(audits(t, "charge.canceled") + audits(t, "charge.generation_adjusted")).isZero();
    }

    @Test
    @DisplayName("CA6: Professor, Aluno e Responsável 403; sem sessão 401; unidade fora do alcance e outra organização 404")
    void permissionsAndIsolation() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID row = modality(t);
        String why = "{\"reason\":\"DUPLICATE\"}";
        assertThat(cancel(row, why, null).getStatus()).isEqualTo(401);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(cancel(row, why, account(t, role)).getStatus()).as(role.name()).isEqualTo(403);
        }
        var elsewhere = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Caixa', 'ACTIVE')", elsewhere.accountId(), "gen-" + elsewhere.accountId() + "@example.com");
        for (AccountPrincipal who : new AccountPrincipal[] {account(other, Role.ADMINISTRATOR), elsewhere}) {
            assertThat(cancel(row, why, who).getStatus()).isEqualTo(404);
        }
        assertThat(charges(row)).isZero();
        assertThat(pointer(row)).isEqualTo(REF);
    }

    @Test
    @DisplayName("#1186 CA2: bolsa de 100% que vence em 31/03: abril nasceria com o valor cheio, e a prévia consegue cancelar")
    void cancelsWhenTheFullBenefitEndsBefore() {
        var t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID row = modality(t);
        BillingFixtures.benefit(adminJdbc(), t.orgId(), t.unitId(), student(row), row, "PERCENT", 100, "2027-03-31", "ACTIVE");
        assertThat(cancelAt(row, admin, "DUPLICATE", null, REF.toString()).referenceMonth()).isEqualTo(REF);
        assertThat(adminJdbc().queryForObject("select status || ':' || amount_cents from charge where enrollment_modality_id = ?", String.class, row)).isEqualTo("CANCELED:20000");
    }
}
