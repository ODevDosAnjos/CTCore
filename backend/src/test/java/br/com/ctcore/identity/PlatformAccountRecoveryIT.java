package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.mail.EmailTemplate;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PNL-14, RN-ACE-18 (#1176): the platform Owner turns off the two-step of who lost the phone and the backup codes. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class PlatformAccountRecoveryIT extends PlatformActionsBase {
    private static final String ACCOUNTS = "/api/v1/platform/accounts";
    private static final String TARGET = "ana@x.test";
    private static final String NEW_PASSWORD = "Novasenha1";
    private static final String SUBJECT = "As duas etapas da sua conta foram desligadas";

    @MockitoSpyBean PasswordEncoder spied;
    @Autowired InviteService invites;

    private String ownerEmail;
    private UUID ownerId;
    private Cookie owner;

    @BeforeEach
    void setUpOwner() throws Exception {
        ownerEmail = "dono@plataforma.test";
        ownerId = member(ownerEmail, "OWNER");
        owner = sessionOf(ownerEmail);
        outbox.clear();
    }

    private UUID member(String email, String role) {
        UUID id = account(email);
        admin.update("insert into platform_staff (account_id, role) values (?, ?)", id, role);
        enableTwoFactor(id, email);
        return id;
    }

    /** Account with one active link and two-step on. */
    private UUID target(String role, UUID org) {
        UUID id = account(TARGET);
        link(id, org, role, "ACTIVE");
        enableTwoFactor(id, TARGET);
        return id;
    }

    private String token(String email, Cookie session, String action) throws Exception {
        MvcResult r = post("/api/v1/auth/reauth", Map.of("action", action, "password", PASSWORD, "code", nextCode(secrets.get(email))), session).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return body(r).path("reauthToken").asText();
    }

    private String token() throws Exception {
        return token(ownerEmail, owner, "RESET_TWO_FACTOR");
    }

    private static Map<String, Object> why() {
        return Map.of("reason", "DEVICE_LOST", "documentKind", "CNH");
    }

    private MvcResult reset(UUID id, Object body, String token, Cookie session) throws Exception {
        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.post(ACCOUNTS + "/" + id + "/two-factor/reset");
        if (token != null) request.header("X-Reauth-Token", token);
        return send(request, body, session).andReturn();
    }

    private void resetOk(UUID id) throws Exception {
        MvcResult r = reset(id, why(), token(), owner);
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(204);
    }

    private MvcResult lookup(String email, Cookie session) throws Exception {
        return post(ACCOUNTS + "/lookup", Map.of("email", email), session).andReturn();
    }

    private int session(Cookie session) throws Exception {
        return get("/api/v1/auth/session", session).andReturn().getResponse().getStatus();
    }

    private long twoFactorRows(UUID id) {
        return count("select count(*) from account_two_factor where account_id = ?", id);
    }

    private long resetAudits() {
        return count("select count(*) from audit_log where action = 'account.two_factor_reset'");
    }

    /** What the refusals must leave as it was. */
    private void untouched(UUID id) {
        assertThat(twoFactorRows(id)).isEqualTo(1);
        assertThat(admin.queryForObject("select password_hash from account where id = ?", String.class, id)).isEqualTo(passwordHash);
        assertThat(resetAudits()).isZero();
        assertThat(outbox.list()).isEmpty();
    }

    private String link() throws Exception {
        assertThat(post("/api/v1/auth/password-reset", Map.of("email", TARGET, "challengeToken", "t"), null).andReturn().getResponse().getStatus()).isEqualTo(200);
        List<Outbox.Message> mails = outbox.list();
        Matcher m = Pattern.compile("redefinir-senha/([^\\s\"<]+)").matcher(mails.get(mails.size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    private MvcResult newPassword(String code) throws Exception {
        return post("/api/v1/auth/password-reset/" + code, Map.of("password", NEW_PASSWORD), null).andReturn();
    }

    @Test
    @DisplayName("RN-ACE-18, RN-ACE-17: CA1, CA2: cai tudo, a senha antiga não serve e o Coordenador volta pela senha nova e pela configuração")
    void coordinatorComesBack() throws Exception {
        UUID org = org("Alfa");
        UUID id = account(TARGET);
        link(id, org, "COORDINATOR", "ACTIVE");
        var old = activate(sessionOf(TARGET), TARGET);
        Cookie open = sessionOf(TARGET);
        admin.update("insert into account_session (account_id, token_hash, expires_at) values (?, ?, ?)", id, Codes.hash("outra"),
                java.sql.Timestamp.from(clock.now.plusSeconds(3600)));
        admin.update("update account_two_factor set pending_secret_encrypted = secret_encrypted, pending_expires_at = ? where account_id = ?",
                java.sql.Timestamp.from(clock.now.plusSeconds(600)), id);
        String ticket = body(login(TARGET, PASSWORD)).path("ticket").asText();
        String staleLink = link();
        outbox.clear();
        assertThat(session(open)).isEqualTo(200);

        resetOk(id);

        assertThat(twoFactorRows(id)).isZero();
        assertThat(count("select count(*) from account_backup_code where account_id = ?", id)).isZero();
        assertThat(count("select count(*) from account_session where account_id = ?", id)).isZero();
        assertThat(session(open)).isEqualTo(401);
        assertThat(shape(post("/api/v1/auth/login/two-factor", Map.of("ticket", ticket, "code", nextCode(old.secret())), null).andReturn()))
                .startsWith("401|TWO_FACTOR_TICKET_INVALID");
        assertThat(newPassword(staleLink).getResponse().getStatus()).isEqualTo(410);
        assertThat(shape(login(TARGET, PASSWORD))).startsWith("401|INVALID_CREDENTIALS");

        MvcResult back = newPassword(link());
        assertThat(back.getResponse().getStatus()).isEqualTo(200);
        Cookie session = back.getResponse().getCookie("SESSION");
        assertThat(session).isNotNull();
        assertThat(shape(get("/api/v1/organization", session).andReturn())).startsWith("403|TWO_FACTOR_SETUP_REQUIRED");
        var fresh = activate(session, TARGET);
        assertThat(fresh.secret()).isNotEqualTo(old.secret());
        assertThat(get("/api/v1/probe-org", session).andReturn().getResponse().getStatus()).isEqualTo(200);
        String next = body(login(TARGET, NEW_PASSWORD)).path("ticket").asText();
        for (String gone : List.of(nextCode(old.secret()), old.codes().get(0))) {
            assertThat(shape(post("/api/v1/auth/login/two-factor", Map.of("ticket", next, "code", gone), null).andReturn())).startsWith("401|INVALID_TWO_FACTOR_CODE");
        }
    }

    @Test
    @DisplayName("RN-ACE-18: CA3: quem não é obrigado entra com a senha nova, sem código, e pode ligar de novo")
    void optionalAccount() throws Exception {
        UUID id = target("TEACHER", org("Alfa"));
        resetOk(id);
        MvcResult back = newPassword(link());
        Cookie session = back.getResponse().getCookie("SESSION");
        assertThat(session).isNotNull();
        assertThat(get("/api/v1/probe-org", session).andReturn().getResponse().getStatus()).isEqualTo(200);
        activate(session, TARGET);
    }

    @Test
    @DisplayName("RN-ACE-18: CA4: um e-mail à pessoa, com o caminho da senha nova e sem código, motivo, documento nem nome de quem fez")
    void notice() throws Exception {
        UUID id = target("TEACHER", org("Alfa"));
        admin.update("update account set name = 'Dono Fulano' where id = ?", ownerId);
        resetOk(id);
        assertThat(outbox.list()).hasSize(1);
        Outbox.Message mail = outbox.list().get(0);
        assertThat(mail.subject()).isEqualTo(SUBJECT);
        assertThat(mail.content()).contains("/esqueci-senha").doesNotContain("redefinir-senha", "CNH", "celular", "Fulano", ownerEmail);
        assertThat(count("select count(*) from email_message where template = 'TWO_FACTOR_RESET' and to_email = ? and organization_id is null", TARGET)).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-PNL-14: CA5: só o Dono; Suporte (com token válido), perfis de academia e Dono desativado, 403; sem sessão, 401; sem CSRF, 403; sem duas etapas, a configuração")
    void onlyTheOwner() throws Exception {
        UUID org = org("Alfa");
        UUID id = target("COORDINATOR", org);
        member("suporte@plataforma.test", "SUPPORT");
        Cookie support = sessionOf("suporte@plataforma.test");
        String supportToken = token("suporte@plataforma.test", support, "RESET_TWO_FACTOR");
        assertThat(shape(reset(id, why(), supportToken, support))).startsWith("403|FORBIDDEN");
        assertThat(shape(lookup(TARGET, support))).startsWith("403|FORBIDDEN");
        for (String role : List.of("COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN")) {
            String email = role.toLowerCase() + "@y.test";
            UUID other = account(email);
            link(other, org("Org " + role), role, "ACTIVE");
            enableTwoFactor(other, email);
            Cookie session = sessionOf(email);
            String token = token(email, session, "RESET_TWO_FACTOR");
            assertThat(shape(reset(id, why(), token, session))).as(role).startsWith("403|FORBIDDEN");
            assertThat(shape(lookup(TARGET, session))).as(role).startsWith("403|FORBIDDEN");
        }
        UUID off = member("fora@plataforma.test", "OWNER");
        Cookie offSession = sessionOf("fora@plataforma.test");
        admin.update("update platform_staff set active = false where account_id = ?", off);
        assertThat(shape(lookup(TARGET, offSession))).startsWith("403|FORBIDDEN");
        assertThat(reset(id, why(), "x", offSession).getResponse().getStatus()).isEqualTo(403);

        UUID bare = account("semduas@plataforma.test");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", bare);
        Cookie bareSession = sessionOf("semduas@plataforma.test");
        assertThat(shape(lookup(TARGET, bareSession))).startsWith("403|TWO_FACTOR_SETUP_REQUIRED");
        assertThat(shape(reset(id, why(), "x", bareSession))).startsWith("403|TWO_FACTOR_SETUP_REQUIRED");

        assertThat(lookup(TARGET, null).getResponse().getStatus()).isEqualTo(401);
        assertThat(reset(id, why(), "x", null).getResponse().getStatus()).isEqualTo(401);
        assertThat(mvc.perform(MockMvcRequestBuilders.post(ACCOUNTS + "/" + id + "/two-factor/reset").secure(true).cookie(owner)
                .header("X-Reauth-Token", token()).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(why())))
                .andReturn().getResponse().getStatus()).isEqualTo(403);
        untouched(id);
        assertThat(count("select count(*) from audit_log where action = 'account.looked_up'")).isZero();
    }

    @Test
    @DisplayName("RN-ACE-21: CA6: sem token, de outra ação, de outra sessão, vencido ou usado, REAUTH_REQUIRED; cinco erros de confirmação travam")
    void needsReauth() throws Exception {
        UUID id = target("TEACHER", org("Alfa"));
        String otherAction = token(ownerEmail, owner, "FULL_EXPORT");
        member("dona2@plataforma.test", "OWNER");
        String otherSession = token("dona2@plataforma.test", sessionOf("dona2@plataforma.test"), "RESET_TWO_FACTOR");
        for (String bad : new String[] {null, "inventado", otherAction, otherSession}) {
            assertThat(shape(reset(id, why(), bad, owner))).startsWith("403|REAUTH_REQUIRED");
        }
        String expired = token();
        clock.now = clock.now.plusSeconds(301);
        assertThat(shape(reset(id, why(), expired, owner))).startsWith("403|REAUTH_REQUIRED");
        untouched(id);
        String used = token();
        assertThat(reset(id, why(), used, owner).getResponse().getStatus()).isEqualTo(204);
        UUID second = account("outra@x.test");
        enableTwoFactor(second, "outra@x.test");
        assertThat(shape(reset(second, why(), used, owner))).startsWith("403|REAUTH_REQUIRED");
        assertThat(twoFactorRows(second)).isEqualTo(1);
        for (int i = 0; i < 5; i++) {
            assertThat(shape(post("/api/v1/auth/reauth", Map.of("action", "RESET_TWO_FACTOR", "password", PASSWORD, "code", "000000"), owner).andReturn()))
                    .startsWith("401|INVALID_TWO_FACTOR_CODE");
        }
        assertThat(post("/api/v1/auth/reauth", Map.of("action", "RESET_TWO_FACTOR", "password", PASSWORD, "code", nextCode(secrets.get(ownerEmail))), owner)
                .andReturn().getResponse().getStatus()).isEqualTo(429);
    }

    @Test
    @DisplayName("RF-PNL-14: CA7: a própria, desativada, não aceita, sem duas etapas ou só pendente, 409; inexistente, 404; a recusa não gasta o token; outro membro da equipe pode")
    void targets() throws Exception {
        String token = token();
        UUID off = account("off@x.test");
        enableTwoFactor(off, "off@x.test");
        admin.update("update account set status = 'DEACTIVATED' where id = ?", off);
        UUID invited = account("convidada@x.test");
        enableTwoFactor(invited, "convidada@x.test");
        admin.update("update account set status = 'INVITED' where id = ?", invited);
        UUID none = account("sem@x.test");
        UUID pending = account("pendente@x.test");
        enableTwoFactor(pending, "pendente@x.test");
        admin.update("update account_two_factor set enabled_at = null where account_id = ?", pending);
        for (UUID id : List.of(ownerId, off, invited, none, pending)) {
            assertThat(shape(reset(id, why(), token, owner))).startsWith("409|CONFLICT");
        }
        assertThat(shape(reset(UUID.randomUUID(), why(), token, owner))).startsWith("404|NOT_FOUND");
        assertThat(count("select count(*) from account_two_factor")).isEqualTo(4);
        assertThat(count("select count(*) from account where password_hash <> ?", passwordHash)).isZero();
        assertThat(resetAudits()).isZero();
        assertThat(outbox.list()).isEmpty();

        assertThat(reset(member("dona2@plataforma.test", "OWNER"), why(), token, owner).getResponse().getStatus()).isEqualTo(204);
        resetOk(member("suporte@plataforma.test", "SUPPORT"));
    }

    @Test
    @DisplayName("RNF-47, RF-PNL-14: CA8: motivo e documento da lista; número comprido no texto do motivo é recusado; o token não é gasto")
    void validation() throws Exception {
        UUID id = target("TEACHER", org("Alfa"));
        String token = token();
        Map<Map<String, Object>, String> bad = new HashMap<>();
        bad.put(Map.of("documentKind", "RG"), "reason");
        bad.put(Map.of("reason", "INVENTADO", "documentKind", "RG"), "reason");
        bad.put(Map.of("reason", "OTHER", "documentKind", "RG"), "reasonText");
        bad.put(Map.of("reason", "OTHER", "reasonText", "Doc 111.444.777-35", "documentKind", "RG"), "reasonText");
        bad.put(Map.of("reason", "OTHER", "reasonText", "Doc 123456789", "documentKind", "RG"), "reasonText");
        bad.put(Map.of("reason", "DEVICE_LOST"), "documentKind");
        bad.put(Map.of("reason", "DEVICE_LOST", "documentKind", "CPF 111"), "documentKind");
        for (var e : bad.entrySet()) {
            MvcResult r = reset(id, e.getKey(), token, owner);
            assertThat(r.getResponse().getStatus()).as(e.toString()).isEqualTo(400);
            assertThat(body(r).path("fields").get(0).path("field").asText()).as(e.toString()).isEqualTo(e.getValue());
        }
        untouched(id);
        assertThat(reset(id, Map.of("reason", "OTHER", "reasonText", "Celular quebrou em 26/12/2026", "documentKind", "PASSPORT"), token, owner)
                .getResponse().getStatus()).isEqualTo(204);
        assertThat(admin.queryForObject("select reason from audit_log where action = 'account.two_factor_reset' and organization_id is null", String.class))
                .isEqualTo("Celular quebrou em 26/12/2026");
    }

    @Test
    @DisplayName("RN-PNL-02, RF-PNL-14: CA9: a plataforma guarda motivo e tipo do documento; cada academia com vínculo ativo, só o fato")
    void audit() throws Exception {
        UUID alfa = org("Alfa"), beta = org("Beta"), ended = org("Gama"), stranger = org("Delta");
        UUID id = target("ADMINISTRATOR", alfa);
        link(id, beta, "STUDENT", "ACTIVE");
        link(id, ended, "TEACHER", "ENDED");
        lookup(TARGET, owner);
        resetOk(id);
        Map<String, Object> platform = admin.queryForMap("select actor_type, actor_id, entity_id, reason_code, reason, after_data::text as after, before_data::text as before "
                + "from audit_log where action = 'account.two_factor_reset' and organization_id is null");
        assertThat(platform).containsEntry("actor_type", "PLATFORM_OWNER").containsEntry("actor_id", ownerId).containsEntry("entity_id", id.toString())
                .containsEntry("reason_code", "DEVICE_LOST").containsEntry("reason", null).containsEntry("before", null);
        assertThat(json.readTree((String) platform.get("after"))).isEqualTo(json.readTree("{\"documentKind\":\"CNH\"}"));
        List<Map<String, Object>> academies = admin.queryForList("select organization_id, actor_type, reason_code, reason, after_data, ip from audit_log "
                + "where action = 'account.two_factor_reset' and organization_id is not null");
        assertThat(academies).extracting(a -> a.get("organization_id")).containsExactlyInAnyOrder(alfa, beta);
        for (var a : academies) {
            assertThat(a).containsEntry("actor_type", "PLATFORM_OWNER").containsEntry("reason_code", null).containsEntry("reason", null)
                    .containsEntry("after_data", null).containsEntry("ip", null);
        }
        assertThat(audits(ended, "account.two_factor_reset") + audits(stranger, "account.two_factor_reset")).isZero();
        Map<String, Object> looked = admin.queryForMap("select organization_id, entity_id, after_data::text as after from audit_log where action = 'account.looked_up'");
        assertThat(looked).containsEntry("organization_id", null).containsEntry("entity_id", id.toString()).containsEntry("after", null);
    }

    @Test
    @DisplayName("RN-PNL-01, RF-PNL-14: CA10: a busca acha pelo e-mail exato e mostra só nome, situação e vínculos em aberto")
    void lookupShowsTheMinimum() throws Exception {
        UUID alfa = org("Alfa"), beta = org("Beta");
        UUID id = target("COORDINATOR", alfa);
        link(id, beta, "STUDENT", "PENDING");
        link(id, org("Gama"), "TEACHER", "ENDED");
        admin.update("update account set phone = '11999990000' where id = ?", id);
        MvcResult r = lookup("  ANA@x.test ", owner);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        JsonNode b = body(r);
        Set<String> names = new HashSet<>();
        b.fieldNames().forEachRemaining(names::add);
        assertThat(names).containsExactlyInAnyOrder("accountId", "name", "email", "status", "twoFactor", "staffRole", "links");
        assertThat(b.path("accountId").asText()).isEqualTo(id.toString());
        assertThat(b.path("name").asText()).isEqualTo("Nome");
        assertThat(b.path("email").asText()).isEqualTo(TARGET);
        assertThat(b.path("status").asText()).isEqualTo("ACTIVE");
        assertThat(b.path("twoFactor").asBoolean()).isTrue();
        assertThat(b.path("staffRole").isNull()).isTrue();
        assertThat(b.path("links")).isEqualTo(json.readTree("[{\"organization\":\"Alfa\",\"role\":\"COORDINATOR\",\"status\":\"ACTIVE\"},"
                + "{\"organization\":\"Beta\",\"role\":\"STUDENT\",\"status\":\"PENDING\"}]"));
        assertThat(body(lookup(ownerEmail, owner)).path("staffRole").asText()).isEqualTo("OWNER");
        assertThat(shape(lookup("ana", owner))).startsWith("400|VALIDATION_ERROR");
        assertThat(shape(lookup("an@x.test", owner))).startsWith("404|NOT_FOUND");
    }

    @Test
    @DisplayName("RN-ACE-07, RN-ACE-18: CA11: o convite em aberto continua pedindo a senha da conta, não aceita uma escolhida na hora")
    void openInviteStillAsksForThePassword() throws Exception {
        UUID id = target("TEACHER", org("Alfa"));
        UUID beta = org("Beta");
        var issued = invites.invite(new Inviter(account("coord@y.test"), Role.COORDINATOR, Set.of()), beta, TARGET, "Ana", Role.ADMINISTRATOR, Set.of(), null);
        resetOk(id);
        for (String password : List.of(NEW_PASSWORD, PASSWORD)) {
            assertThat(shape(post("/api/v1/auth/invitations/" + issued.code() + "/accept", Map.of("password", password), null).andReturn()))
                    .startsWith("401|INVALID_CREDENTIALS");
        }
        assertThat(count("select count(*) from account_link where organization_id = ? and status = 'ACTIVE'", beta)).isZero();
    }

    @Test
    @DisplayName("RN-ACE-18: CA12: o login com a senha antiga que estava em andamento não abre sessão")
    void loginInFlight() throws Exception {
        UUID id = target("TEACHER", org("Alfa"));
        String token = token();
        AtomicBoolean once = new AtomicBoolean();
        Mockito.doAnswer(call -> {
            Object matched = call.callRealMethod();
            if (once.compareAndSet(false, true)) {
                CompletableFuture.runAsync(() -> {
                    try {
                        assertThat(reset(id, why(), token, owner).getResponse().getStatus()).isEqualTo(204);
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                }).join();
            }
            return matched;
        }).when(spied).matches(Mockito.any(), Mockito.any());
        MvcResult r = login(TARGET, PASSWORD);
        assertThat(once).isTrue();
        assertThat(shape(r)).startsWith("401|INVALID_CREDENTIALS");
        assertThat(count("select count(*) from account_session where account_id = ?", id)).isZero();
    }

    @Test
    @DisplayName("RF-PNL-14: CA13: dois pedidos ao mesmo tempo: um vale, o outro é 409, com um registro e um e-mail")
    void twoAtOnce() throws Exception {
        UUID id = target("TEACHER", org("Alfa"));
        String first = token(), second = token();
        var a = CompletableFuture.supplyAsync(() -> statusOf(id, first));
        var b = CompletableFuture.supplyAsync(() -> statusOf(id, second));
        assertThat(List.of(a.join(), b.join())).containsExactlyInAnyOrder(204, 409);
        assertThat(count("select count(*) from audit_log where action = 'account.two_factor_reset' and organization_id is null")).isEqualTo(1);
        assertThat(outbox.list()).hasSize(1);
    }

    private int statusOf(UUID id, String token) {
        try {
            return reset(id, why(), token, owner).getResponse().getStatus();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    @DisplayName("RN-COM-11: o banco aceita todo modelo de e-mail e toda ação crítica que o código tem")
    void databaseAcceptsEveryValue() {
        for (EmailTemplate t : EmailTemplate.values()) {
            assertThat(admin.update("insert into email_message (to_email, template, subject, status) values ('x@x.test', ?, 's', 'DISABLED')", t.name())).isEqualTo(1);
        }
        UUID session = admin.queryForObject("select id from account_session where account_id = ?", UUID.class, ownerId);
        for (CriticalAction a : CriticalAction.values()) {
            assertThat(admin.update("insert into reauth_token (account_id, session_id, action, token_hash, expires_at) values (?, ?, ?, ?, now())",
                    ownerId, session, a.name(), "h-" + a)).isEqualTo(1);
        }
    }
}
