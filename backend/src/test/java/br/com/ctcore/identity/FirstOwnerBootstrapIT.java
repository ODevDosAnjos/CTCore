package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.platform.FirstOwnerBootstrap;
import jakarta.servlet.http.Cookie;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;

@Import({AuthBase.Config.class})
@ExtendWith(OutputCaptureExtension.class)
class FirstOwnerBootstrapIT extends AuthBase {
    private static final String AUDIT = "select count(*) from audit_log where action = 'platform_staff.owner_bootstrapped'";

    @Autowired FirstOwnerBootstrap bootstrap;

    @BeforeEach
    @AfterEach
    void cleanAll() {
        truncateCascade(admin, "account", "audit_log");
    }

    private UUID staff(String email, String role, boolean active) {
        UUID id = account(email);
        admin.update("insert into platform_staff (account_id, role, active) values (?, ?, ?)", id, role, active);
        return id;
    }

    private boolean activeOwner(String email) {
        return count("select count(*) from platform_staff s join account a on a.id = s.account_id "
                + "where lower(a.email) = lower(?) and s.role = 'OWNER' and s.active", email) == 1;
    }

    private void assertNothingWritten(long accounts, long staff) {
        assertThat(count("select count(*) from account")).isEqualTo(accounts);
        assertThat(count("select count(*) from platform_staff")).isEqualTo(staff);
        assertThat(count(AUDIT)).isZero();
    }

    @Test
    @DisplayName("RN-PNL-11: CA1: sem Dono e sem conta, cria a conta sem senha e o Dono uma vez só, com auditoria")
    void createsTheFirstOwnerOnce(CapturedOutput output) {
        bootstrap.run(" novo@x.test ");
        bootstrap.run("novo@x.test");

        var account = admin.queryForMap("select id, name, status, password_hash from account where email = 'novo@x.test'");
        assertThat(account.get("status")).isEqualTo("ACTIVE");
        assertThat(account.get("name")).isEqualTo("novo");
        assertThat(account.get("password_hash")).isNull();
        assertThat(count("select count(*) from platform_staff")).isEqualTo(1);
        assertThat(activeOwner("novo@x.test")).isTrue();
        assertThat(count(AUDIT)).isEqualTo(1);
        assertThat(count(AUDIT + " and actor_type = 'PLATFORM_OWNER' and organization_id is null and entity_id = ?",
                account.get("id").toString())).isEqualTo(1);
        assertThat(output.getAll()).doesNotContain("novo@x.test");
    }

    @Test
    @DisplayName("RN-PNL-11: CA2: com um Dono ativo, outro e-mail na configuração não faz nada")
    void activeOwnerWins() {
        staff("dono@x.test", "OWNER", true);
        bootstrap.run("outro@x.test");
        assertNothingWritten(1, 1);
    }

    @Test
    @DisplayName("RN-PNL-11: CA3: só Dono inativo ou Suporte: o e-mail informado vira Dono ativo")
    void inactiveOwnerAndSupportDoNotCount() {
        staff("velho@x.test", "OWNER", false);
        staff("suporte@x.test", "SUPPORT", true);
        bootstrap.run("novo@x.test");
        assertThat(activeOwner("novo@x.test")).isTrue();

        for (String own : new String[]{"velho@x.test", "suporte@x.test"}) {
            admin.update("update platform_staff set active = false where role = 'OWNER'");
            bootstrap.run(own);
            assertThat(activeOwner(own)).as(own).isTrue();
        }
        assertThat(count("select count(*) from account")).isEqualTo(3);
        assertThat(count(AUDIT)).isEqualTo(3);
    }

    @Test
    @DisplayName("RN-PNL-11: CA4: configuração vazia não grava nada")
    void blankDoesNothing() {
        bootstrap.run("");
        bootstrap.run("   ");
        bootstrap.run((String) null);
        assertNothingWritten(0, 0);
    }

    @Test
    @DisplayName("RN-PNL-11: CA5: a pessoa define a senha em Esqueci minha senha e as duas etapas são exigidas antes do painel")
    void passwordAndTwoStepOnFirstAccess() throws Exception {
        bootstrap.run("dona@x.test");
        post("/api/v1/auth/password-reset", Map.of("email", "dona@x.test", "challengeToken", "t"), null);
        var mails = outbox.list();
        Matcher link = Pattern.compile("redefinir-senha/(\\S+)").matcher(mails.get(mails.size() - 1).content());
        assertThat(link.find()).isTrue();
        var done = post("/api/v1/auth/password-reset/" + link.group(1), Map.of("password", PASSWORD), null).andReturn();
        assertThat(done.getResponse().getStatus()).isEqualTo(200);
        Cookie s = done.getResponse().getCookie("SESSION");

        var gated = get("/api/v1/platform/overview", s).andReturn();
        assertThat(gated.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(gated).path("code").asText()).isEqualTo("TWO_FACTOR_SETUP_REQUIRED");
        activate(s, "dona@x.test");
        assertThat(body(get("/api/v1/auth/session", s).andReturn()).path("platform").path("role").asText()).isEqualTo("OWNER");
        assertThat(get("/api/v1/platform/overview", s).andReturn().getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-PNL-11: CA6: conta sem vínculo vira Dono sem mudar a senha; convidada passa a ativa")
    void existingAccountKeepsPassword() {
        UUID id = account("pessoa@x.test");
        bootstrap.run("Pessoa@X.test");
        assertThat(activeOwner("pessoa@x.test")).isTrue();
        assertThat(admin.queryForObject("select password_hash from account where id = ?", String.class, id)).isEqualTo(passwordHash);
        assertThat(count("select count(*) from account")).isEqualTo(1);

        admin.update("delete from platform_staff");
        UUID invited = account("convite@x.test");
        admin.update("update account set status = 'INVITED' where id = ?", invited);
        link(invited, org(), "TEACHER", "ENDED");
        bootstrap.run("convite@x.test");
        assertThat(activeOwner("convite@x.test")).isTrue();
        assertThat(admin.queryForObject("select status from account where id = ?", String.class, invited)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("RN-PNL-11: CA7: conta desativada, de organização (RN-PNL-10) ou valor sem arroba não são promovidos, com aviso sem o e-mail")
    void refusedAccounts(CapturedOutput output) {
        UUID off = account("off@x.test");
        admin.update("update account set status = 'DEACTIVATED' where id = ?", off);
        link(account("ativo@x.test"), org(), "COORDINATOR", "ACTIVE");
        link(account("pendente@x.test"), org(), "STUDENT", "PENDING");

        for (String email : new String[]{"off@x.test", "ativo@x.test", "pendente@x.test", "sem-arroba"}) {
            bootstrap.run(email);
        }

        assertNothingWritten(3, 0);
        assertThat(output.getAll()).contains("nothing done").doesNotContain("off@x.test", "ativo@x.test", "pendente@x.test", "sem-arroba");
    }
}
