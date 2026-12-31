package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.integration.EmailSender;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.integration.OutgoingEmail;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;

/** RN-ACE-30 (issue 1286): the code by e-mail of Student and Guardian, with the real routes and database. */
@ExtendWith(OutputCaptureExtension.class)
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class LoginCodeIT extends AuthBase {
    static final String REQUEST = "/api/v1/auth/login/code/request";
    static final String ENTER = "/api/v1/auth/login/code";
    static final String PHRASE = "Se este e-mail for de aluno ou responsável, o código chega em instantes. Ele vale 10 minutos.";
    static final String CODE_SUBJECT = "Seu código para entrar no CTCore";
    static final String PASSWORD_SUBJECT = "Entre no CTCore com a sua senha";
    static final String EMAIL = "ana@x.com";
    static final Pattern DIGITS = Pattern.compile("<strong>(\\d{6})</strong>");

    @Autowired InviteService invites;
    @Autowired LoginCodeCleanupJob cleanup;
    @Autowired EmailChangeService emailChanges;
    @Autowired AccountTransactions accountTx;
    @Autowired JdbcClient jdbc;
    @MockitoSpyBean EmailSender sender;

    private UUID student(String email) {
        UUID id = account(email);
        link(id, org(), "STUDENT", "ACTIVE");
        return id;
    }

    private MvcResult ask(String email) throws Exception {
        return post(REQUEST, Map.of("email", email, "challengeToken", "t"), null).andReturn();
    }

    private MvcResult enter(String email, String code) throws Exception {
        return post(ENTER, Map.of("email", email, "code", code), null).andReturn();
    }

    private List<Outbox.Message> mailsTo(String email) {
        return outbox.list().stream().filter(m -> m.recipient().equals(email)).toList();
    }

    /** The code of the last code e-mail to the address. */
    private String codeSentTo(String email) {
        var mails = mailsTo(email).stream().filter(m -> m.subject().equals(CODE_SUBJECT)).toList();
        assertThat(mails).as("e-mail com o código para " + email).isNotEmpty();
        Matcher m = DIGITS.matcher(mails.get(mails.size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    private String askCode(String email) throws Exception {
        assertThat(ask(email).getResponse().getStatus()).isEqualTo(200);
        return codeSentTo(email);
    }

    private static String wrong(String code) {
        return code.equals("000000") ? "111111" : "000000";
    }

    private int status(MvcResult r) {
        return r.getResponse().getStatus();
    }

    private long sessions(UUID account) {
        return count("select count(*) from account_session where account_id = ?", account);
    }

    @Test
    @DisplayName("RN-ACE-30, RN-ACE-19: o aluno entra com o código, ganha o cookie de 30 dias e a entrada fica na atividade e na auditoria")
    void entersWithTheCode() throws Exception {
        UUID ana = student(EMAIL);
        String code = askCode(EMAIL);
        assertThat(mailsTo(EMAIL)).hasSize(1);
        assertThat(mailsTo(EMAIL).get(0).subject()).doesNotContain(code);

        MvcResult r = enter(EMAIL, code);

        assertThat(status(r)).isEqualTo(200);
        assertThat(body(r).path("account").path("email").asText()).isEqualTo(EMAIL);
        assertThat(r.getResponse().getHeaders("Set-Cookie")).filteredOn(c -> c.startsWith("SESSION=")).singleElement().asString().contains("Max-Age=2592000", "HttpOnly", "Secure", "SameSite=Lax");
        Cookie session = r.getResponse().getCookie("SESSION");
        assertThat(status(get("/api/v1/auth/session", session).andReturn())).isEqualTo(200);
        assertThat(count("select count(*) from account_session where account_id = ? and area = 'PORTAL'", ana)).isEqualTo(1);
        assertThat(count("select count(*) from login_attempt where email = ? and result in ('CODE_REQUEST', 'SUCCESS', 'SIGNED_IN')", EMAIL)).isEqualTo(3);
        assertThat(count("select count(*) from audit_log where action = 'account.login_code_requested' and entity_id = ?", ana.toString())).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where action = 'account.login_code_used' and entity_id = ?", ana.toString())).isEqualTo(1);
        assertThat(count("select count(*) from account_login_code where account_id = ? and used_at is not null", ana)).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ACE-30, RN-ACE-11: o pedido responde o mesmo para qualquer conta; o que cada uma recebe depende dos vínculos")
    void sameAnswerForEveryAccount() throws Exception {
        UUID org = org();
        link(account("aluno@x.com"), org, "STUDENT", "ACTIVE");
        link(account("resp@x.com"), org, "GUARDIAN", "ACTIVE");
        UUID noPassword = account("sem-senha@x.com");
        link(noPassword, org, "STUDENT", "ACTIVE");
        admin.update("update account set password_hash = null where id = ?", noPassword);
        link(account("coord@x.com"), org, "COORDINATOR", "ACTIVE");
        link(account("adm@x.com"), org, "ADMINISTRATOR", "ACTIVE");
        link(account("prof@x.com"), org, "TEACHER", "ACTIVE");
        UUID both = account("misto@x.com");
        link(both, org, "STUDENT", "ACTIVE");
        link(both, org, "TEACHER", "ACTIVE");
        UUID staff = account("equipe@x.com");
        admin.update("insert into platform_staff (account_id, role) values (?, 'SUPPORT')", staff);
        link(staff, org, "STUDENT", "ACTIVE");
        link(account("sem-vinculo@x.com"), org, "STUDENT", "ENDED");
        UUID gone = account("desativada@x.com");
        link(gone, org, "STUDENT", "ACTIVE");
        admin.update("update account set status = 'DEACTIVATED' where id = ?", gone);
        invites.invite(new Inviter(account("quem-convida@x.com"), Role.COORDINATOR, Set.of()), org, "convidada@x.com", "Convidada", Role.ADMINISTRATOR,
                Set.of(), null);
        outbox.clear();

        List<String> emails = List.of("aluno@x.com", "resp@x.com", "sem-senha@x.com", "coord@x.com", "adm@x.com", "prof@x.com", "misto@x.com",
                "equipe@x.com", "sem-vinculo@x.com", "desativada@x.com", "convidada@x.com", "ninguem@x.com");
        for (String email : emails) {
            MvcResult r = ask(email);
            assertThat(status(r)).as(email).isEqualTo(200);
            assertThat(body(r).path("message").asText()).as(email).isEqualTo(PHRASE);
            assertThat(body(r).size()).as(email).isEqualTo(1);
        }

        for (String email : List.of("aluno@x.com", "resp@x.com", "sem-senha@x.com")) {
            assertThat(mailsTo(email)).as(email).extracting(Outbox.Message::subject).containsExactly(CODE_SUBJECT);
        }
        for (String email : List.of("coord@x.com", "adm@x.com", "prof@x.com", "misto@x.com", "equipe@x.com", "sem-vinculo@x.com")) {
            assertThat(mailsTo(email)).as(email).extracting(Outbox.Message::subject).containsExactly(PASSWORD_SUBJECT);
        }
        assertThat(mailsTo("desativada@x.com")).isEmpty();
        assertThat(mailsTo("ninguem@x.com")).isEmpty();
        assertThat(mailsTo("convidada@x.com")).singleElement().satisfies(m -> assertThat(m.content()).contains("/convite/"));
        assertThat(count("select count(*) from account_login_code")).isEqualTo(3);
        assertThat(count("select count(*) from account where lower(email) = 'ninguem@x.com'")).isZero();
    }

    @Test
    @DisplayName("RN-ACE-30: o pedido responde sem ler a conta, mesmo com as tabelas de conta travadas, e o resto fica para depois")
    void answersWithoutReadingTheAccount() throws Exception {
        student(EMAIL);
        WORK.hold = true;
        try (var flows = Executors.newSingleThreadExecutor(); Connection holder = adminJdbc().getDataSource().getConnection()) {
            holder.setAutoCommit(false);
            try (var st = holder.createStatement()) {
                st.execute("lock table account, account_link, platform_staff in access exclusive mode");
            }
            var answers = flows.submit(() -> List.of(shapeOfRequest(EMAIL), shapeOfRequest("ninguem@x.com")));
            List<String> got = answers.get(30, TimeUnit.SECONDS);
            assertThat(got.get(0)).isEqualTo(got.get(1)).isEqualTo("200|" + PHRASE);
            holder.rollback();
        }
        assertThat(outbox.list()).isEmpty();
        assertThat(count("select count(*) from account_login_code")).isZero();
        assertThat(WORK.held).hasSize(2);

        WORK.held.forEach(Runnable::run);
        assertThat(codeSentTo(EMAIL)).hasSize(6);
        assertThat(mailsTo("ninguem@x.com")).isEmpty();
    }

    private String shapeOfRequest(String email) throws Exception {
        MvcResult r = ask(email);
        return r.getResponse().getStatus() + "|" + body(r).path("message").asText();
    }

    @Test
    @DisplayName("RN-ACE-30: com a fila do envio cheia o pedido responde o mesmo e nada é enviado")
    void fullQueue() throws Exception {
        student(EMAIL);
        WORK.refuse = true;

        assertThat(shapeOfRequest(EMAIL)).isEqualTo("200|" + PHRASE);
        assertThat(outbox.list()).isEmpty();
    }

    @Test
    @DisplayName("RN-ACE-30: o código vale 10 minutos e serve uma vez; o erro é o mesmo para errado, vencido, usado e e-mail desconhecido")
    void tenMinutesAndOnce() throws Exception {
        UUID ana = student(EMAIL);
        String first = askCode(EMAIL);
        String wrong = shape(enter(EMAIL, wrong(first)));
        assertThat(wrong).startsWith("401|INVALID_LOGIN_CODE|");

        clock.now = clock.now.plus(Duration.ofMinutes(10));
        assertThat(shape(enter(EMAIL, first))).isEqualTo(wrong);
        assertThat(sessions(ana)).isZero();

        String second = askCode(EMAIL);
        clock.now = clock.now.plus(Duration.ofMinutes(9).plusSeconds(59));
        assertThat(status(enter(EMAIL, second))).isEqualTo(200);
        assertThat(shape(enter(EMAIL, second))).isEqualTo(wrong);
        assertThat(shape(enter("ninguem@x.com", second))).isEqualTo(wrong);
        assertThat(sessions(ana)).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ACE-30: pedir outro código cancela o anterior")
    void askingAgainCancels() throws Exception {
        UUID ana = student(EMAIL);
        String first = askCode(EMAIL);
        UUID firstId = admin.queryForObject("select id from account_login_code where account_id = ?", UUID.class, ana);
        String second = askCode(EMAIL);

        assertThat(count("select count(*) from account_login_code where id = ? and canceled_at is not null", firstId)).isEqualTo(1);
        if (!first.equals(second)) {
            assertThat(shape(enter(EMAIL, first))).startsWith("401|INVALID_LOGIN_CODE");
        }
        assertThat(status(enter(EMAIL, second))).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-ACE-30, RN-ACE-10: 5 erros cancelam o código e travam o e-mail, também para a senha")
    void fiveErrors() throws Exception {
        student(EMAIL);
        String code = askCode(EMAIL);
        for (int i = 0; i < 5; i++) {
            assertThat(shape(enter(EMAIL, wrong(code)))).startsWith("401|INVALID_LOGIN_CODE");
        }
        assertThat(count("select count(*) from account_login_code where failed_attempts = 5 and canceled_at is not null")).isEqualTo(1);

        MvcResult locked = enter(EMAIL, code);
        assertThat(shape(locked)).startsWith("429|TOO_MANY_REQUESTS").contains("retryAt");
        assertThat(shape(login(EMAIL, PASSWORD))).startsWith("429|TOO_MANY_REQUESTS");
        assertThat(shape(ask(EMAIL))).startsWith("429|TOO_MANY_REQUESTS").contains("retryAt");

        clock.now = clock.now.plus(Duration.ofMinutes(15));
        assertThat(shape(enter(EMAIL, code))).startsWith("401|INVALID_LOGIN_CODE");
        assertThat(count("select count(*) from account_session")).isZero();
    }

    @Test
    @DisplayName("RN-ACE-30: 3 pedidos por e-mail em 15 minutos e 10 por dia, iguais para e-mail que não existe")
    void limitByEmail() throws Exception {
        for (int round = 0; round < 3; round++) {
            for (int i = 0; i < 3; i++) {
                assertThat(status(ask("ninguem@x.com"))).isEqualTo(200);
            }
            MvcResult refused = ask("NINGUEM@x.com");
            assertThat(shape(refused)).startsWith("429|TOO_MANY_REQUESTS").doesNotContain("retryAt");
            clock.now = clock.now.plus(Duration.ofMinutes(16));
        }
        assertThat(status(ask("ninguem@x.com"))).isEqualTo(200);
        clock.now = clock.now.plus(Duration.ofMinutes(16));
        assertThat(status(ask("ninguem@x.com"))).isEqualTo(429);
        clock.now = clock.now.plus(Duration.ofDays(1));
        assertThat(status(ask("ninguem@x.com"))).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-ACE-30: 20 pedidos por IP em 15 minutos")
    void limitByIp() throws Exception {
        for (int i = 0; i < 20; i++) {
            assertThat(status(ask("pessoa" + i + "@x.com"))).isEqualTo(200);
        }
        assertThat(status(ask("outra@x.com"))).isEqualTo(429);
        assertThat(count("select count(*) from login_attempt where result = 'CODE_REQUEST'")).isEqualTo(20);
        clock.now = clock.now.plus(Duration.ofMinutes(16));
        assertThat(status(ask("outra@x.com"))).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-ACE-30: desafio recusado não envia nada")
    void challengeRefused() throws Exception {
        student(EMAIL);
        Mockito.when(challenge.verify(ArgumentMatchers.any())).thenReturn(false);

        assertThat(shape(ask(EMAIL))).startsWith("400|CHALLENGE_FAILED");
        assertThat(outbox.list()).isEmpty();
    }

    /** Everything a table or the log keeps of the flow. */
    private String kept(CapturedOutput output) {
        return output.getAll()
                + admin.queryForObject("select coalesce(string_agg(concat_ws(' ', to_email, subject, body, last_error), ' '), '') from email_message", String.class)
                + admin.queryForObject("select coalesce(string_agg(concat_ws(' ', email, device, result), ' '), '') from login_attempt", String.class)
                + admin.queryForObject("select coalesce(string_agg(concat_ws(' ', action, before_data::text, after_data::text, reason), ' '), '') from audit_log", String.class)
                + admin.queryForObject("select coalesce(string_agg(code_hash, ' '), '') from account_login_code", String.class);
    }

    @Test
    @DisplayName("RN-ACE-30, RNF-11: o código não fica em tabela, auditoria, log nem assunto; do código só o hash Argon2")
    void codeRestsNowhere(CapturedOutput output) throws Exception {
        student(EMAIL);
        String code = askCode(EMAIL);
        enter(EMAIL, wrong(code));
        assertThat(status(enter(EMAIL, code))).isEqualTo(200);

        assertThat(kept(output)).doesNotContain(code);
        assertThat(count("select count(*) from email_message where template = 'LOGIN_CODE' and status = 'SENT' and body is null")).isEqualTo(1);
        String hash = admin.queryForObject("select code_hash from account_login_code", String.class);
        assertThat(hash).contains("argon2");
        assertThat(encoder.matches(code, hash)).isTrue();
    }

    @Test
    @DisplayName("RN-ACE-30, RNF-14: o envio que falha não guarda o texto, não tenta de novo e não leva o código para o log")
    void failedSendKeepsNothing(CapturedOutput output) throws Exception {
        student(EMAIL);
        StringBuilder sent = new StringBuilder();
        Mockito.doAnswer(call -> {
            sent.append(call.<OutgoingEmail>getArgument(0).html());
            // A provider error may carry the message: only the class of the error may go anywhere.
            throw new IllegalStateException(call.<OutgoingEmail>getArgument(0).html());
        }).when(sender).send(ArgumentMatchers.argThat(mail -> mail != null && mail.subject().equals(CODE_SUBJECT)));

        assertThat(shapeOfRequest(EMAIL)).isEqualTo("200|" + PHRASE);

        Matcher m = DIGITS.matcher(sent);
        assertThat(m.find()).isTrue();
        assertThat(kept(output)).doesNotContain(m.group(1));
        assertThat(count("select count(*) from email_message where template = 'LOGIN_CODE' and status = 'FAILED' and body is null "
                + "and next_attempt_at is null and last_error = 'IllegalStateException' and attempts = 1")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ACE-30: quem ganha um vínculo de gestão ou entra na equipe da plataforma depois de pedir não entra com o código")
    void promotedBetweenRequestAndUse() throws Exception {
        UUID ana = student(EMAIL), bia = student("bia@x.com");
        String anaCode = askCode(EMAIL), biaCode = askCode("bia@x.com");
        link(ana, org(), "ADMINISTRATOR", "ACTIVE");
        admin.update("insert into platform_staff (account_id, role) values (?, 'SUPPORT')", bia);

        assertThat(shape(enter(EMAIL, anaCode))).startsWith("401|INVALID_LOGIN_CODE");
        assertThat(shape(enter("bia@x.com", biaCode))).startsWith("401|INVALID_LOGIN_CODE");
        assertThat(count("select count(*) from account_session")).isZero();
        assertThat(count("select count(*) from account_login_code where used_at is not null")).isZero();
    }

    @Test
    @DisplayName("RN-ACE-30, RN-ACE-20: senha nova derruba o código aberto")
    void newPasswordEndsTheCode() throws Exception {
        student(EMAIL);
        String code = askCode(EMAIL);
        assertThat(status(post("/api/v1/auth/password-reset", Map.of("email", EMAIL, "challengeToken", "t"), null).andReturn())).isEqualTo(200);
        var mails = mailsTo(EMAIL);
        Matcher link = Pattern.compile("redefinir-senha/(\\S+)").matcher(mails.get(mails.size() - 1).content());
        assertThat(link.find()).isTrue();
        assertThat(status(post("/api/v1/auth/password-reset/" + link.group(1), Map.of("password", "Novasenha1"), null).andReturn())).isEqualTo(200);

        assertThat(shape(enter(EMAIL, code))).startsWith("401|INVALID_LOGIN_CODE");
        assertThat(count("select count(*) from account_login_code where canceled_at is not null")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ACE-30, RN-ACE-15: e-mail novo derruba o código aberto, enviado ao endereço antigo")
    void newEmailEndsTheCode() throws Exception {
        UUID ana = student(EMAIL);
        String code = askCode(EMAIL);
        admin.update("insert into account_email_change (account_id, new_email, code_hash, expires_at, created_at) values (?, 'nova@x.com', ?, ?::timestamptz, ?::timestamptz)",
                ana, Codes.hash("troca"), clock.now.plus(Duration.ofHours(1)).toString(), clock.now.toString());

        emailChanges.confirm(ana, "troca", "192.0.2.1");

        assertThat(shape(enter("nova@x.com", code))).startsWith("401|INVALID_LOGIN_CODE");
        assertThat(count("select count(*) from account_login_code where canceled_at is not null")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-ORG-01, RN-ACE-30: o código de uma conta não abre outra, e o banco só mostra o da conta em questão")
    void oneAccountOnly() throws Exception {
        UUID ana = student(EMAIL);
        UUID bia = student("bia@x.com");
        String anaCode = askCode(EMAIL);
        String biaCode = askCode("bia@x.com");

        if (!anaCode.equals(biaCode)) {
            assertThat(shape(enter("bia@x.com", anaCode))).startsWith("401|INVALID_LOGIN_CODE");
            assertThat(sessions(ana) + sessions(bia)).isZero();
        }
        assertThat(accountTx.forAccount(bia, () -> jdbc.sql("select account_id from account_login_code").query(UUID.class).list())).containsExactly(bia);
        assertThat(jdbc.sql("select count(*) from account_login_code").query(Long.class).single()).isZero();
    }

    @Test
    @DisplayName("RN-ACE-25: o código errado aparece na atividade recente da conta")
    void wrongCodeInTheActivity() throws Exception {
        UUID ana = student(EMAIL);
        // A atividade só conta depois da criação da conta, que o banco grava com o relógio dele.
        admin.update("update account set created_at = '2026-01-01T00:00:00Z' where id = ?", ana);
        String code = askCode(EMAIL);
        enter(EMAIL, wrong(code));
        Cookie session = enter(EMAIL, code).getResponse().getCookie("SESSION");

        List<String> results = body(get("/api/v1/auth/activity", session).andReturn()).findValuesAsText("result");

        assertThat(results).contains("WRONG_EMAIL_CODE", "SIGNED_IN").doesNotContain("CODE_REQUEST");
    }

    @Test
    @DisplayName("RN-ACE-30: a limpeza diária apaga só os códigos vencidos")
    void cleanup() throws Exception {
        student(EMAIL);
        askCode(EMAIL);

        assertThat(cleanup.runOnce()).isZero();
        clock.now = clock.now.plus(Duration.ofMinutes(10));
        assertThat(cleanup.runOnce()).isEqualTo(1);
        assertThat(count("select count(*) from account_login_code")).isZero();
    }
}
