package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountMailer;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.mail.EmailRetryJob;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-COM-04 (issue 925): registro, limpeza, histórico, perfis, isolamento, RLS e anonimização, com banco real. */
@Import(EmailHistoryIT.FixedClock.class)
class EmailHistoryIT extends StudentAnonymizationBase {
    /** No passado: sessões e tokens semeados com o now() do banco continuam válidos. */
    static final OffsetDateTime NOW = OffsetDateTime.ofInstant(Instant.parse("2026-06-15T12:00:00Z"), ZoneOffset.UTC);

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock emailHistoryClock() {
            return Clock.fixed(NOW.toInstant(), ZoneOffset.UTC);
        }
    }

    @Autowired AccountMailer mailer;
    @Autowired EmailRetryJob job;
    @Autowired JdbcClient runtime;
    @Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;

    @AfterEach
    void cleanEmails() {
        adminJdbc().execute("truncate email_message cascade");
    }

    AccountPrincipal coordinator(Tenant t) {
        AccountPrincipal who = manager(t, Role.COORDINATOR);
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", who.accountId());
        return who;
    }

    UUID mail(UUID org, String to, String template, String status, String error, String createdAt) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into email_message (id, organization_id, to_email, template, subject, status, last_error, created_at) "
                + "values (?, ?, ?, ?, 'Assunto', ?, ?, cast(? as timestamptz))", id, org, to, template, status, error, createdAt);
        return id;
    }

    UUID sent(Tenant t, String to) {
        return mail(t.orgId(), to, "CHARGE_CREATED", "SENT", null, "2026-03-10T12:00:00Z");
    }

    void email(UUID student, String email) {
        adminJdbc().update("update student set email = ? where id = ?", email, student);
    }

    JsonNode list(String path, AccountPrincipal who, int status) throws Exception {
        var response = call(MockMvcRequestBuilders.get("/api/v1" + path), who).getResponse();
        assertThat(response.getStatus()).as(path + " " + response.getContentAsString()).isEqualTo(status);
        return body(response);
    }

    static List<String> recipients(JsonNode page) {
        List<String> out = new ArrayList<>();
        page.path("items").forEach(i -> out.add(i.path("recipient").asText()));
        return out;
    }

    @Test
    @DisplayName("CA1: convite grava a organização e sai mesmo para endereço Com problema")
    void invite() {
        Tenant t = tenant();
        UUID student = student(t, "Aluno", "1990-01-01", null);
        email(student, "problema@envios.example");
        adminJdbc().update("update student set email_problem_at = now() where id = ?", student);

        mailer.invite(t.orgId(), "problema@envios.example", "codigo", true);

        var row = adminJdbc().queryForMap("select organization_id, status from email_message where to_email = 'problema@envios.example'");
        assertThat(row.get("organization_id")).isEqualTo(t.orgId());
        assertThat(row.get("status")).isEqualTo("SENT");
    }

    @Test
    @DisplayName("CA8: 12 meses para a organização e 30 dias para a conta; PENDING fica")
    void cleanup() {
        Tenant t = tenant();
        String old = NOW.minusMonths(13).toString();
        String recent = NOW.minusMonths(11).toString();
        mail(t.orgId(), "org-antigo@envios.example", "WELCOME", "FAILED", null, old);
        mail(t.orgId(), "org-novo@envios.example", "WELCOME", "SENT", null, recent);
        mail(null, "conta-antiga@envios.example", "PASSWORD_CHANGED", "SENT", null, NOW.minusDays(31).toString());
        mail(null, "conta-nova@envios.example", "PASSWORD_CHANGED", "SENT", null, NOW.minusDays(29).toString());

        ReflectionTestUtils.invokeMethod(job, "runOnce");

        assertThat(adminJdbc().queryForList("select to_email from email_message order by to_email", String.class))
                .containsExactly("conta-nova@envios.example", "org-novo@envios.example");
    }

    @Test
    @DisplayName("CA2, CA5: situações mostradas e omitidas, e o selo de endereço Com problema")
    void statuses() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = coordinator(t);
        for (String[] r : new String[][] {{"sent", "SENT", null}, {"failed", "FAILED", "NOT_SENT"}, {"bounced", "BOUNCED", null}, {"problem", "SKIPPED", "EMAIL_PROBLEM"},
                {"pending", "PENDING", null}, {"disabled", "DISABLED", null}, {"optout", "SKIPPED", "OPT_OUT"}}) {
            mail(t.orgId(), r[0] + "@envios.example", "CHARGE_CREATED", r[1], r[2], "2026-03-10T12:00:00Z");
        }
        UUID student = student(t, "Aluno", "1990-01-01", null);
        email(student, "problem@envios.example");
        adminJdbc().update("update student set email_problem_at = now() where id = ?", student);

        JsonNode page = list("/emails", coordinator, 200);

        assertThat(page.path("total").asInt()).isEqualTo(4);
        page.path("items").forEach(i -> {
            String name = i.path("recipient").asText().split("@")[0];
            assertThat(i.path("status").asText()).as(name).isEqualTo(name.equals("sent") ? "SENT" : "NOT_DELIVERED");
            assertThat(i.path("emailProblem").asBoolean()).as(name).isEqualTo(name.equals("problem"));
            assertThat(i.path("read").isNull()).isTrue();
        });
        assertThat(recipients(page)).containsExactlyInAnyOrder("sent@envios.example", "failed@envios.example", "bounced@envios.example", "problem@envios.example");
    }

    @Test
    @DisplayName("CA3: Lido no portal só na linha da conta que abriu o comunicado")
    void read() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = coordinator(t);
        UUID reader = account("leu@envios.example");
        UUID student = student(t, "Aluno", "1990-01-01", reader);
        UUID announcement = UUID.randomUUID();
        adminJdbc().update("insert into announcement (id, organization_id, unit_id, target_kind, type, title, body, channels, sent_at, recipient_count, author_account_id) "
                + "values (?, ?, ?, 'UNIT', 'GENERAL', 'Recesso', 'Texto', '{EMAIL,PORTAL}', now(), 2, ?)", announcement, t.orgId(), t.unitId(), coordinator.accountId());
        adminJdbc().update("insert into announcement_read (organization_id, announcement_id, student_id, account_id) values (?, ?, ?, ?)", t.orgId(), announcement, student, reader);
        for (String to : new String[] {"LEU@envios.example", "nao-leu@envios.example"}) {
            UUID id = mail(t.orgId(), to, "ANNOUNCEMENT", "SENT", null, "2026-03-10T12:00:00Z");
            adminJdbc().update("update email_message set announcement_id = ? where id = ?", announcement, id);
        }

        JsonNode page = list("/emails?kind=ANNOUNCEMENT", coordinator, 200);

        assertThat(page.path("items")).hasSize(2);
        page.path("items").forEach(i -> assertThat(i.path("read").asBoolean()).isEqualTo(i.path("recipient").asText().startsWith("LEU")));
    }

    @Test
    @DisplayName("CA4: período em São Paulo, situação, tipo, busca, paginação, vazio e 422")
    void filters() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = coordinator(t);
        // 02:00Z de 11/03 ainda é 10/03 em São Paulo.
        mail(t.orgId(), "a@envios.example", "CHARGE_CREATED", "SENT", null, "2026-03-11T02:00:00Z");
        mail(t.orgId(), "b@envios.example", "ANNOUNCEMENT", "FAILED", null, "2026-03-11T12:00:00Z");
        for (int i = 0; i < 24; i++) sent(t, "lote" + i + "@envios.example");

        assertThat(recipients(list("/emails?from=2026-03-11", coordinator, 200))).containsExactly("b@envios.example");
        assertThat(list("/emails?to=2026-03-10", coordinator, 200).path("total").asInt()).isEqualTo(25);
        assertThat(recipients(list("/emails?status=NOT_DELIVERED", coordinator, 200))).containsExactly("b@envios.example");
        assertThat(recipients(list("/emails?kind=ANNOUNCEMENT", coordinator, 200))).containsExactly("b@envios.example");
        assertThat(list("/emails?kind=AUTOMATIC&status=SENT", coordinator, 200).path("total").asInt()).isEqualTo(25);
        assertThat(recipients(list("/emails?q=A@ENVIOS", coordinator, 200))).containsExactly("a@envios.example");
        JsonNode second = list("/emails?page=2", coordinator, 200);
        assertThat(second.path("total").asInt()).isEqualTo(26);
        assertThat(recipients(second)).hasSize(1);
        assertThat(list("/emails?q=ninguem", coordinator, 200).path("total").asInt()).isZero();
        for (String bad : new String[] {"from=ontem", "to=2026-01-01&from=2026-02-01", "status=X", "kind=X", "page=0", "size=7"}) {
            list("/emails?" + bad, coordinator, 422);
        }
    }

    @Test
    @DisplayName("CA6: adulto só o dele; menor o dele e os dos responsáveis; sem endereço, vazio")
    void studentTab() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = coordinator(t);
        UUID adult = student(t, "Adulto", "1990-01-01", null);
        email(adult, "Adulto@envios.example");
        UUID minor = student(t, "Menor", NOW.toLocalDate().minusYears(10).toString(), null);
        email(minor, "menor@envios.example");
        UUID parent = account("mae@envios.example");
        guardian(t, parent, "52998224725", true, minor, adult);
        UUID nobody = student(t, "Sem contato", "1990-01-01", null);
        for (String to : new String[] {"adulto@envios.example", "menor@envios.example", "mae@envios.example", "outro@envios.example"}) sent(t, to);

        assertThat(recipients(list("/students/" + adult + "/emails", coordinator, 200))).containsExactly("adulto@envios.example");
        assertThat(recipients(list("/students/" + minor + "/emails", coordinator, 200))).containsExactlyInAnyOrder("menor@envios.example", "mae@envios.example");
        assertThat(list("/students/" + nobody + "/emails", coordinator, 200).path("total").asInt()).isZero();
    }

    @Test
    @DisplayName("CA7: alcance do Administrador, perfis sem acesso e isolamento entre organizações")
    void access() throws Exception {
        Tenant a = tenant();
        Tenant b = tenant();
        UUID near = student(a, "Perto", "1990-01-01", null);
        email(near, "perto@envios.example");
        UUID far = student(b, "Longe", "1990-01-01", null);
        email(far, "longe@envios.example");
        guardian(a, account("resp-perto@envios.example"), "52998224725", true, near);
        for (String to : new String[] {"perto@envios.example", "resp-perto@envios.example", "equipe@envios.example"}) sent(a, to);
        sent(b, "org-b@envios.example");
        sent(b, "longe@envios.example");
        AccountPrincipal admin = manager(a, Role.ADMINISTRATOR, a.unitId());

        assertThat(recipients(list("/emails", admin, 200))).containsExactlyInAnyOrder("perto@envios.example", "resp-perto@envios.example");
        list("/students/" + far + "/emails", admin, 404);
        assertThat(list("/emails", coordinator(a), 200).path("total").asInt()).isEqualTo(3);
        AccountPrincipal noUnit = manager(a, Role.ADMINISTRATOR);
        assertThat(list("/emails", noUnit, 200).path("total").asInt()).isZero();
        list("/students/" + near + "/emails", noUnit, 404);
        AccountPrincipal coordinatorB = coordinator(b);
        assertThat(recipients(list("/emails", coordinatorB, 200))).containsExactlyInAnyOrder("org-b@envios.example", "longe@envios.example");
        list("/students/" + near + "/emails", coordinatorB, 404);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            list("/emails", portal(a, account(role + "@envios.example"), role), 403);
            list("/students/" + near + "/emails", portal(a, account("ficha-" + role + "@envios.example"), role), 403);
        }
    }

    @Test
    @DisplayName("CA7, R9 (#1196): a RLS esconde a outra organização no contexto e, sem contexto, mostra só o e-mail de conta")
    void rowLevelSecurity() {
        Tenant a = tenant();
        Tenant b = tenant();
        sent(a, "a@envios.example");
        sent(b, "b@envios.example");
        mail(null, "conta@envios.example", "PASSWORD_CHANGED", "SENT", null, "2026-03-10T12:00:00Z");

        String sql = "select to_email from email_message order by to_email";
        assertThat(transactions.provision(a.orgId(), () -> runtime.sql(sql).query(String.class).list())).containsExactly("a@envios.example", "conta@envios.example");
        assertThat(runtime.sql(sql).query(String.class).list()).containsExactly("conta@envios.example");
    }

    @Test
    @DisplayName("CA9: anonimizar apaga o histórico do aluno e do responsável sem outro aluno")
    void anonymization() throws Exception {
        Tenant t = tenant();
        Staff coordinator = new Staff(t, Role.COORDINATOR, t.unitId());
        UUID student = former(t, null);
        email(student, "sai@envios.example");
        UUID sibling = student(t, "Irmão", "1990-01-01", null);
        guardian(t, account("so-dele@envios.example"), "52998224725", true, student);
        guardian(t, account("dos-dois@envios.example"), "11144477735", false, student, sibling);
        for (String to : new String[] {"SAI@envios.example", "so-dele@envios.example", "dos-dois@envios.example"}) sent(t, to);

        assertThat(anonymize(coordinator, student).getStatus()).isEqualTo(200);

        assertThat(adminJdbc().queryForList("select to_email from email_message", String.class)).containsExactly("dos-dois@envios.example");
    }
}
