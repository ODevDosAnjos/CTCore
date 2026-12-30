package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import br.com.ctcore.storage.FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;

/** RN-LGP-05, RN-LGP-06 (issue 1189): anonimizar encerra o acesso e apaga só o login que ninguém mais usa, com convite, aceite e login de verdade. */
class StudentAnonymizationAccessIT extends AdultPortalBase {
    private static final List<String> LOGIN_TABLES = List.of("account_backup_code", "account_two_factor", "login_ticket", "reauth_token", "account_session", "password_reset",
            "account_email_change", "account_device", "account_trusted_computer",
            "account_login_code");

    @Autowired FileStorage storage;

    // ---------------------------------------------------------------- chamadas

    private MockHttpServletResponse anonymizing(AccountPrincipal who, UUID student) throws Exception {
        String token = "reauth-" + UUID.randomUUID();
        adminJdbc().update("insert into account_session (id, account_id, token_hash, expires_at) values (?, ?, ?, ?::timestamptz + interval '1 hour') on conflict do nothing",
                who.sessionId(), who.accountId(), Codes.hash("session-" + who.accountId()), PortalClock.stamp());
        adminJdbc().update("insert into reauth_token (account_id, session_id, action, token_hash, expires_at) values (?, ?, 'ANONYMIZE_STUDENT', ?, ?::timestamptz + interval '5 minutes')",
                who.accountId(), who.sessionId(), Codes.hash(token), PortalClock.stamp());
        var body = json.createObjectNode().put("confirmation", "ANONIMIZAR");
        return call(at("POST", "/students/" + student + "/anonymization", body).header("X-Reauth-Token", token), who).getResponse();
    }

    private void anonymize(AccountPrincipal who, UUID student) throws Exception {
        var r = anonymizing(who, student);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(r.getContentAsString()).isEmpty();
    }

    /** Aluno adulto do cadastro rápido, com o e-mail completado depois (com e-mail, o cadastro já deixa um convite pendente) e convidado pela ficha: sem modalidade nem cobrança, já pode ser anonimizado. */
    private UUID invited(AccountPrincipal who, Tenant t, String name, String email) throws Exception {
        UUID s = quick(who, t.unitId(), quickRow(name, null)).get(0);
        edit(who, s, "email", email);
        assertThat(invite(api(who, "POST", "/students/" + s + "/portal-invite", null, 200))).isEqualTo("SENT");
        return s;
    }

    private UUID entered(AccountPrincipal who, Tenant t, String name, String email) throws Exception {
        UUID s = invited(who, t, name, email);
        acceptMailed(email);
        return s;
    }

    private void end(AccountPrincipal who, UUID student) throws Exception {
        end(who, student, api(who, "GET", "/students/" + student + "/enrollment", null, 200).at("/modalities/0/id").asText());
    }

    private MockHttpServletResponse login(String email) throws Exception {
        return call(at("POST", "/auth/login", json.createObjectNode().put("email", email).put("password", PASSWORD).put("challengeToken", "t")), null).getResponse();
    }

    private ObjectNode guardian(String cpf, String email, boolean financial) {
        return json.createObjectNode().put("name", "Responsável Fictício").put("cpf", cpf).put("email", email).put("phone", "11987654322").put("financial", financial);
    }

    private JsonNode link(AccountPrincipal who, UUID student, String cpf, String email) throws Exception {
        return api(who, "POST", "/students/" + student + "/guardians", guardian(cpf, email, true).put("reason", "GUARDIAN_ADDED"), 200);
    }

    // ---------------------------------------------------------------- leituras

    private Map<String, Object> row(UUID account) {
        return adminJdbc().queryForMap("select name, email, phone, photo, password_hash, status from account where id = ?", account);
    }

    private void assertErased(UUID account) {
        assertThat(row(account)).containsEntry("name", "Pessoa anonimizada").containsEntry("email", "anonimizado-" + account + "@anonimizado.invalid")
                .containsEntry("status", "DEACTIVATED").containsEntry("phone", null).containsEntry("photo", null).containsEntry("password_hash", null);
        for (String table : LOGIN_TABLES) assertThat(count("select count(*) from " + table + " where account_id = ?", account)).as(table).isZero();
    }

    private void assertKept(String email) throws Exception {
        assertThat(count("select count(*) from account where lower(email) = lower(?) and status = 'ACTIVE' and password_hash is not null", email)).as(email).isEqualTo(1);
        assertThat(login(email).getStatus()).as(email).isEqualTo(200);
    }

    /** Tudo o que a academia tem nas tabelas que a anonimização toca, linha a linha. */
    private String contents(UUID org) {
        StringBuilder all = new StringBuilder();
        for (String table : List.of("student", "guardian", "student_guardian", "account_link", "account_invite", "portal_request", "notification", "email_message", "audit_log")) {
            all.append(table).append('=').append(adminJdbc().queryForObject("select coalesce(string_agg(x::text, '|' order by x::text), '') from " + table
                    + " x where x.organization_id = ?", String.class, org)).append('\n');
        }
        return all.toString();
    }

    private List<String> trail(UUID org) {
        return adminJdbc().queryForList("select action || ':' || entity_type || ':' || coalesce(before_data::text, '') || coalesce(after_data::text, '') from audit_log "
                + "where organization_id = ? order by 1", String.class, org).stream().map(l -> l.replaceAll("[0-9a-f]{8}-[0-9a-f-]{27}", "<id>")).sorted().toList();
    }

    private void role(UUID account, UUID org, String role, String status) {
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", UUID.randomUUID(), account, org, role, status);
    }

    private void message(UUID org, String to, String status, String body) {
        adminJdbc().update("insert into email_message (to_email, template, subject, body, status, created_at, organization_id) values (?, 'PORTAL_REQUEST', 'Assunto', ?, ?, ?::timestamptz, ?)",
                to, body, status, PortalClock.stamp(), org);
    }

    private String messageBody(String to) {
        return adminJdbc().queryForObject("select body from email_message where to_email = ? and template = 'PORTAL_REQUEST'", String.class, to);
    }

    // ---------------------------------------------------------------- login do aluno

    @Test
    @DisplayName("CA1, CA2, CA9: o login do ex-aluno sem outro uso é apagado, a sessão cai, o e-mail fica livre e o financeiro e o aceite do termo ficam")
    void erasesTheUnusedLogin() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "ex@aluno.example";
        JsonNode done = enrollAdult(c, offer(t, t.unitId()), "Aluno Fictício", email);
        UUID s = student(done);
        Cookie session = acceptMailed(email);
        acceptTerms(session);
        UUID account = account(email);
        api(c, "POST", "/charges/" + done.at("/charges/0/id").asText() + "/payments", json.createObjectNode().put("method", "CASH").put("sendReceipt", true), 201);
        end(c, s);
        assertKept(email);
        var db = adminJdbc();
        db.update("update account set phone = '11987654321' where id = ?", account);
        db.update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", account);
        db.update("insert into account_backup_code (account_id, code_hash) values (?, 'h')", account);
        db.update("insert into login_ticket (account_id, token_hash, expires_at) values (?, 'th', now() + interval '5 minutes')", account);
        db.update("insert into password_reset (account_id, code_hash, expires_at) values (?, 'ph', now() + interval '1 hour')", account);
        db.update("insert into account_email_change (account_id, new_email, code_hash, expires_at) values (?, 'outro@aluno.example', 'eh', now() + interval '1 hour')", account);
        db.update("insert into account_device (account_id, device_hash, first_seen_at, last_seen_at) values (?, 'd', now(), now()) on conflict do nothing", account);
        db.update("insert into account_trusted_computer (account_id, code_hash, device, created_at, expires_at) values (?, ?, 'Chrome em Windows', now(), now() + interval '7 days')",
                account, Codes.hash("computador-" + account));
        db.update("insert into account_login_code (account_id, code_hash, created_at, expires_at) values (?, 'lh', now(), now() + interval '10 minutes')", account);
        message(null, email, "FAILED", "Mensagem da conta");
        String money = "select coalesce(string_agg(c.id || c.status || c.amount_cents || coalesce(p.amount_cents, 0), ',' order by c.id), '') from charge c left join payment p on p.charge_id = c.id where c.student_id = ?";
        String before = db.queryForObject(money, String.class, s);
        long terms = count("select count(*) from term_acceptance where student_id = ? and account_id = ?", s, account);
        assertThat(terms).isPositive();

        anonymize(c, s);

        assertErased(account);
        assertThat(count("select count(*) from account_link where account_id = ? and status = 'ENDED'", account)).isEqualTo(1);
        assertThat(linked(s)).isNull();
        web(session, "GET", "/auth/session", null, 401);
        assertThat(count("select count(*) from email_message where lower(to_email) = ?", email)).isZero();
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'link.ended'", t.orgId())).isEqualTo(1);
        assertThat(db.queryForObject(money, String.class, s)).isEqualTo(before);
        assertThat(count("select count(*) from receipt where organization_id = ?", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from term_acceptance where student_id = ? and account_id = ?", s, account)).isEqualTo(terms);

        var gone = login(email);
        var unknown = login("ninguem@aluno.example");
        assertThat(gone.getStatus()).isEqualTo(unknown.getStatus()).isEqualTo(401);
        assertThat(json.readTree(gone.getContentAsString()).get("code")).isEqualTo(json.readTree(unknown.getContentAsString()).get("code"));
        assertThat(call(at("POST", "/auth/password-reset", json.createObjectNode().put("email", email).put("challengeToken", "t")), null).getResponse().getStatus()).isEqualTo(200);
        assertThat(count("select count(*) from email_message where lower(to_email) = ? or to_email like '%.invalid'", email)).isZero();

        UUID back = entered(c, t, "Aluno Que Voltou", email);
        assertThat(linked(back)).isEqualTo(account(email)).isNotEqualTo(account);
        assertKept(email);
    }

    @Test
    @DisplayName("CA1: convite nunca aceito é cancelado e o login some; o acesso que já tinha acabado pelo prazo também")
    void pendingAndExpired() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String waiting = "convite@aluno.example", late = "prazo@aluno.example";
        UUID never = invited(c, t, "Nunca Entrou", waiting);
        UUID invitedAccount = account(waiting);
        anonymize(c, never);
        assertThat(accepting(codes(waiting).getLast())).isEqualTo(410);
        assertErased(invitedAccount);

        UUID s = student(enrollAdult(c, offer(t, t.unitId()), "Ex Aluno", late));
        acceptMailed(late);
        end(c, s);
        adminJdbc().update("update enrollment_modality set ended_at = ended_at - interval '13 months', started_at = started_at - interval '14 months' where student_id = ?", s);
        assertThat(retention.runOnce()).isEqualTo(1);
        UUID expired = account(late);
        anonymize(c, s);
        assertErased(expired);
    }

    @Test
    @DisplayName("CA3: qualquer outro uso preserva o login: responsável, equipe mesmo encerrada, plataforma e outra academia (ativo, pendente ou só o cadastro), sem mudar nada nela")
    void keepsTheLoginInUse() throws Exception {
        Tenant a = tenant(), b = tenant();
        var ca = coordinator(a);
        var cb = coordinator(b);

        String parent = "pai@familia.example", cpf = cpf();
        var o = offer(a, a.unitId());
        UUID trains = student(enroll(ca, o, person("Responsável Fictício", BIRTH, cpf, parent)));
        acceptMailed(parent);
        UUID child = student(enrollChild(ca, o, "Filho Fictício", cpf, parent));
        accept(codes(parent).getLast());
        end(ca, trains);
        anonymize(ca, trains);
        assertThat(links(parent)).isEqualTo("GUARDIAN:ACTIVE,STUDENT:ENDED");
        assertKept(parent);
        Cookie family = login(parent).getCookie("SESSION");
        acceptTerms(family);
        assertThat(cards(family)).containsExactly(child);

        String staff = "equipe@aluno.example", former = "exequipe@aluno.example", platform = "plataforma@aluno.example";
        UUID one = entered(ca, a, "Aluno Equipe", staff), two = entered(ca, a, "Aluno Ex-equipe", former), three = entered(ca, a, "Aluno Plataforma", platform);
        role(account(staff), a.orgId(), "TEACHER", "ACTIVE");
        role(account(former), b.orgId(), "TEACHER", "ENDED");
        adminJdbc().update("insert into platform_staff (account_id, role, active) values (?, 'SUPPORT', false)", account(platform));

        String active = "ativo@aluno.example", pending = "pendente@aluno.example", record = "cadastro@aluno.example";
        UUID four = entered(ca, a, "Aluno Ativo", active), five = entered(ca, a, "Aluno Pendente", pending), six = entered(ca, a, "Aluno Cadastro", record);
        entered(cb, b, "Aluno Ativo", active);
        invited(cb, b, "Aluno Pendente", pending);
        entered(cb, b, "Aluno Cadastro", record);
        adminJdbc().update("update account_link set status = 'ENDED' where account_id = ? and organization_id = ?", account(record), b.orgId());

        String elsewhere = contents(b.orgId());
        for (UUID s : List.of(one, two, three, four, five, six)) anonymize(ca, s);
        assertThat(contents(b.orgId())).isEqualTo(elsewhere);
        for (String email : List.of(staff, former, active, pending, record)) assertKept(email);
        assertThat(row(account(platform))).containsEntry("status", "ACTIVE").containsEntry("email", platform);
        assertThat(count("select count(*) from account_link where organization_id = ? and role = 'STUDENT' and status <> 'ENDED'", a.orgId())).isZero();
        assertThat(links(staff)).isEqualTo("STUDENT:ENDED,TEACHER:ACTIVE");
    }

    @Test
    @DisplayName("CA3, CA9: a auditoria e a resposta da academia são iguais com e sem a pessoa em outra academia")
    void neverTellsAboutTheOther() throws Exception {
        Tenant alone = tenant(), shared = tenant(), other = tenant();
        var c1 = coordinator(alone);
        var c2 = coordinator(shared);
        UUID s1 = entered(c1, alone, "Aluno Fictício", "so@aluno.example"), s2 = entered(c2, shared, "Aluno Fictício", "dois@aluno.example");
        entered(coordinator(other), other, "Aluno Fictício", "dois@aluno.example");
        UUID gone = account("so@aluno.example");
        List<String> before1 = trail(alone.orgId()), before2 = trail(shared.orgId());

        anonymize(c1, s1);
        anonymize(c2, s2);

        assertErased(gone);
        assertKept("dois@aluno.example");
        List<String> told1 = new ArrayList<>(trail(alone.orgId())), told2 = new ArrayList<>(trail(shared.orgId()));
        before1.forEach(told1::remove);
        before2.forEach(told2::remove);
        assertThat(told2).isEqualTo(told1).anyMatch(l -> l.startsWith("student.anonymized")).anyMatch(l -> l.startsWith("link.ended"));
        assertThat(contents(shared.orgId())).doesNotContain(other.orgId().toString());
    }

    @Test
    @DisplayName("CA4: a última academia a anonimizar apaga o login; as duas ao mesmo tempo também")
    void theLastOneErases() throws Exception {
        Tenant a = tenant(), b = tenant();
        var ca = coordinator(a);
        var cb = coordinator(b);
        String email = "duas@aluno.example", same = "juntas@aluno.example";
        UUID inA = entered(ca, a, "Aluno Duas", email), inB = entered(cb, b, "Aluno Duas", email);
        UUID account = account(email);
        anonymize(ca, inA);
        assertKept(email);
        anonymize(cb, inB);
        assertErased(account);

        UUID first = entered(ca, a, "Aluno Juntas", same), second = entered(cb, b, "Aluno Juntas", same);
        UUID both = account(same);
        pool.getHikariConfigMXBean().setMaximumPoolSize(4); // nos testes o pool é de uma conexão
        try (var flows = Executors.newFixedThreadPool(2); Connection holder = adminJdbc().getDataSource().getConnection()) {
            holder.setAutoCommit(false);
            try (var st = holder.prepareStatement("select 1 from account where id = ? for update")) {
                st.setObject(1, both);
                assertThat(st.executeQuery().next()).isTrue();
            }
            Future<Integer> one = flows.submit(() -> anonymizing(ca, first).getStatus());
            queued(1, one);
            Future<Integer> two = flows.submit(() -> anonymizing(cb, second).getStatus());
            queued(2, two);
            holder.rollback();
            assertThat(one.get(30, TimeUnit.SECONDS)).isEqualTo(200);
            assertThat(two.get(30, TimeUnit.SECONDS)).isEqualTo(200);
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
        assertErased(both);
    }

    @Test
    @DisplayName("CA10: erro ao conferir a outra academia nunca é lido como sem uso: nada muda, nem aluno, nem vínculo, nem pedido, nem login")
    void failureRollsEverythingBack() throws Exception {
        Tenant a = tenant(), b = tenant();
        var ca = coordinator(a);
        var cb = coordinator(b);
        String email = "erro@aluno.example";
        UUID s = entered(ca, a, "Aluno Erro", email), elsewhere = entered(cb, b, "Aluno Erro", email);
        anonymize(cb, elsewhere); // em B não sobra uso: sem o erro, o login seria apagado
        quick(cb, b.unitId(), quickRow("Outra Pessoa", null)); // uma linha para a política avaliar
        UUID request = request(a, s, account(email), "OPEN");
        String beforeA = contents(a.orgId()), beforeB = contents(b.orgId());
        var login = row(account(email));

        // A leitura de student no escopo de B falha dentro do banco: divisão por zero.
        adminJdbc().execute("create policy broken_read on student as restrictive for select using (case when current_setting('app.organization_id', true) = '" + b.orgId()
                + "' then 1 / (length(id::text) - 36) = 1 else true end)");
        try {
            assertThat(anonymizing(ca, s).getStatus()).isGreaterThanOrEqualTo(400);
        } finally {
            adminJdbc().execute("drop policy broken_read on student");
        }

        assertThat(contents(a.orgId())).isEqualTo(beforeA);
        assertThat(contents(b.orgId())).isEqualTo(beforeB);
        assertThat(row(account(email))).isEqualTo(login);
        assertKept(email);
        UUID account = account(email);

        anonymize(ca, s); // a mesma conexão, sem o erro, segue com o escopo certo
        assertErased(account);
        assertThat(adminJdbc().queryForObject("select status from portal_request where id = ?", String.class, request)).isEqualTo("CLOSED");
    }

    @Test
    @DisplayName("RN-ACE-10: as tentativas de login perdem o e-mail e o aparelho, e continuam contando na trava por IP; as de outra pessoa não mudam")
    void keepsTheIpLock() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "tentativas@aluno.example";
        UUID s = entered(c, t, "Aluno Tentativas", email);
        String insert = "insert into login_attempt (email, ip, device, occurred_at, result) values (?, '203.0.113.9', 'Navegador', ?::timestamptz, 'WRONG_PASSWORD')";
        for (int i = 0; i < 3; i++) adminJdbc().update(insert, email, PortalClock.stamp());
        adminJdbc().update(insert, "vizinho@aluno.example", PortalClock.stamp());

        anonymize(c, s);

        assertThat(count("select count(*) from login_attempt where email = ?", email)).isZero();
        assertThat(count("select count(*) from login_attempt where ip = '203.0.113.9' and result = 'WRONG_PASSWORD'")).isEqualTo(4);
        assertThat(count("select count(*) from login_attempt where ip = '203.0.113.9' and device is null")).isEqualTo(3);
        assertThat(count("select count(*) from login_attempt where email = 'vizinho@aluno.example' and device = 'Navegador'")).isEqualTo(1);
    }

    /** Cadastro de academia (RN-CAD-01) como o formulário o grava; {@code account} nulo quando o e-mail ainda não tinha conta. */
    private void signup(UUID account, String email, boolean activated, String expires) {
        adminJdbc().update("insert into signup (id, academy_name, holder_document, responsible_name, email, phone, account_id, city, uf, source, expires_at, activated_at) "
                + "values (?, 'Academia Fictícia', '11222333000181', 'Pessoa Fictícia', ?, '11912345678', ?, 'Cidade', 'SP', 'GOOGLE', ?::timestamptz + cast(? as interval), "
                + "case when ? then ?::timestamptz end)", UUID.randomUUID(), email, account, PortalClock.stamp(), expires, activated, PortalClock.stamp());
    }

    @Test
    @DisplayName("CA3: cadastro de academia em andamento preserva o login, pela conta ou só pelo e-mail, mesmo vencido; o de outra pessoa não conta")
    void keepsTheLoginOfAnOpenSignup() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String linked = "abrindo@aluno.example", mailed = "abrindo.email@aluno.example", late = "abrindo.vencido@aluno.example", none = "semcadastro@aluno.example";
        UUID one = entered(c, t, "Aluno Abrindo", linked), two = entered(c, t, "Aluno Abrindo Email", mailed), three = entered(c, t, "Aluno Abrindo Vencido", late),
                four = entered(c, t, "Aluno Sem Cadastro", none);
        UUID gone = account(none);
        signup(account(linked), "outro.endereco@academia.example", false, "7 days"); // o e-mail da conta mudou depois do formulário
        signup(null, "Abrindo.Email@Aluno.example", false, "7 days");
        signup(account(late), late, false, "-1 day");

        for (UUID s : List.of(one, two, three, four)) anonymize(c, s);

        for (String email : List.of(linked, mailed, late)) assertKept(email);
        assertErased(gone);
    }

    @Test
    @DisplayName("CA3: cadastro de academia já ativado não conta por si: vale o vínculo de Coordenador, mesmo encerrado")
    void anActivatedSignupFollowsTheLink() throws Exception {
        Tenant t = tenant(), opened = tenant();
        var c = coordinator(t);
        String owner = "abriu@aluno.example", none = "semvinculo@aluno.example";
        UUID one = entered(c, t, "Aluno Que Abriu", owner), two = entered(c, t, "Aluno Sem Vínculo", none);
        UUID gone = account(none);
        signup(account(owner), owner, true, "7 days");
        role(account(owner), opened.orgId(), "COORDINATOR", "ENDED");
        signup(gone, none, true, "7 days");

        anonymize(c, one);
        anonymize(c, two);

        assertKept(owner);
        assertErased(gone);
    }

    // ---------------------------------------------------------------- foto da conta

    private UUID withPhoto(String email, String name) {
        UUID account = account(email);
        storage.putAccountFile(account, name, new byte[] {(byte) 0x89, 'P', 'N', 'G', 1}, "image/png");
        adminJdbc().update("update account set photo = ? where id = ?", name, account);
        return account;
    }

    @Test
    @DisplayName("CA12: o arquivo da foto da conta sai junto com o login e fica quando o login fica")
    void deletesTheAccountPhotoWithTheLogin() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String erased = "foto@aluno.example", kept = "foto.equipe@aluno.example";
        UUID one = entered(c, t, "Aluno Foto", erased), two = entered(c, t, "Aluno Foto Equipe", kept);
        UUID gone = withPhoto(erased, "photo-some.png"), stays = withPhoto(kept, "photo-fica.png");
        role(stays, t.orgId(), "TEACHER", "ENDED");

        anonymize(c, one);
        anonymize(c, two);

        assertErased(gone);
        assertThatThrownBy(() -> storage.getAccountFile(gone, "photo-some.png")).isInstanceOf(FileStorage.NotFound.class);
        assertKept(kept);
        assertThat(row(stays)).containsEntry("photo", "photo-fica.png");
        assertThat(storage.getAccountFile(stays, "photo-fica.png")).isNotEmpty();
    }

    @Test
    @DisplayName("CA10, CA12: a transação que desfaz no commit, depois de apagar o login, não apaga o arquivo da foto")
    void keepsTheAccountPhotoWhenItRollsBack() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "foto.desfaz@aluno.example";
        UUID s = entered(c, t, "Aluno Foto Desfaz", email);
        UUID account = withPhoto(email, "photo-desfaz.png");
        var before = row(account);

        // Adiado: só falha no commit, com tudo já gravado.
        adminJdbc().execute("create function broken_commit() returns trigger language plpgsql as $$ begin raise exception 'broken commit'; end $$");
        adminJdbc().execute("create constraint trigger broken_commit after update on account deferrable initially deferred for each row "
                + "when (new.status = 'DEACTIVATED') execute function broken_commit()");
        try {
            assertThat(anonymizing(c, s).getStatus()).isGreaterThanOrEqualTo(400);
        } finally {
            adminJdbc().execute("drop trigger broken_commit on account");
            adminJdbc().execute("drop function broken_commit()");
        }
        assertThat(row(account)).isEqualTo(before);
        assertThat(storage.getAccountFile(account, "photo-desfaz.png")).isNotEmpty();

        anonymize(c, s);
        assertErased(account);
        assertThatThrownBy(() -> storage.getAccountFile(account, "photo-desfaz.png")).isInstanceOf(FileStorage.NotFound.class);
    }

    // ---------------------------------------------------------------- responsáveis

    @Test
    @DisplayName("CA5, CA6: só o responsável que ficou sem aluno perde o acesso e o login; cadastro e recibo não mudam, e o mesmo CPF volta com uma conta nova")
    void guardians() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String only = "mae@familia.example", both = "pai@familia.example", onlyCpf = cpf(), bothCpf = cpf();
        UUID brother = student(enrollChild(c, o, "Irmão Fictício", bothCpf, both));
        ObjectNode child = person("Filha Fictícia", "2015-01-01", null, null);
        child.remove("phone");
        child.putArray("guardians").add(guardian(onlyCpf, only, true)).add(guardian(bothCpf, both, false));
        JsonNode done = enroll(c, o, child);
        UUID s = student(done);
        acceptMailed(only);
        Cookie father = acceptMailed(both);
        String code = api(c, "POST", "/charges/" + done.at("/charges/0/id").asText() + "/payments", json.createObjectNode().put("method", "CASH"), 201).at("/receipt/code").asText();
        end(c, s);
        UUID gone = account(only);
        String record = "select id || name || cpf || phone from guardian where organization_id = ? and cpf = ?", receipt = "select payer_name || payer_cpf from receipt_pdf_data(?)";
        String recordBefore = adminJdbc().queryForObject(record, String.class, t.orgId(), onlyCpf), receiptBefore = adminJdbc().queryForObject(receipt, String.class, code);
        assertThat(receiptBefore).contains(onlyCpf);

        anonymize(c, s);

        assertErased(gone);
        assertThat(count("select count(*) from account_link where account_id = ? and role = 'GUARDIAN' and status = 'ENDED'", gone)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject(record, String.class, t.orgId(), onlyCpf)).isEqualTo(recordBefore);
        assertThat(adminJdbc().queryForObject(receipt, String.class, code)).isEqualTo(receiptBefore);
        assertThat(links(both)).isEqualTo("GUARDIAN:ACTIVE");
        assertKept(both);
        acceptTerms(father);
        assertThat(cards(father)).containsExactly(brother);

        assertThat(api(c, "GET", "/guardians/lookup?cpf=" + onlyCpf, null, 200).toString()).doesNotContain(".invalid");
        List<UUID> next = quick(c, t.unitId(), quickRow("Aluno Um", null), quickRow("Aluno Dois", null));
        JsonNode back = link(c, next.get(0), onlyCpf, only).at("/guardians/0");
        assertThat(recordBefore).startsWith(back.get("guardianId").asText());
        assertThat(back.get("email").asText()).isEqualTo(only);
        assertThat(account(only)).isNotEqualTo(gone);
        assertThat(codes(only)).hasSize(2);
        assertThat(links(only)).isEqualTo("GUARDIAN:PENDING");
        Cookie mother = acceptMailed(only);
        acceptTerms(mother);
        assertThat(cards(mother)).containsExactly(next.get(0));
        assertThat(count("select count(*) from guardian where organization_id = ? and cpf = ?", t.orgId(), onlyCpf)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: antigo pagador já desligado do aluno não perde nada; o responsável sem aluno que também treina perde só o acesso de responsável")
    void onlyTheOnesLinkedNow() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String past = "antigo@familia.example", trains = "treina@familia.example", cpf = cpf();
        UUID s = quick(c, t.unitId(), quickRow("Aluno Fictício", null)).get(0);
        String first = link(c, s, cpf(), past).at("/guardians/0/guardianId").asText();
        acceptMailed(past);
        UUID charge = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, due_on, plan_cents, amount_cents, status, description) "
                + "values (?, ?, ?, ?, ?, 'ONE_OFF', date '2026-01-01', 1000, 1000, 'PAID', 'Camiseta')", charge, t.orgId(), t.unitId(), s, UUID.fromString(first));
        api(c, "POST", "/students/" + s + "/guardians/" + first + "/unlink", json.createObjectNode().put("reason", "GUARDIAN_REMOVED"), 200);
        UUID pastAccount = account(past);
        var before = row(pastAccount);
        link(c, s, cpf, trains);
        acceptMailed(trains);
        UUID own = student(enroll(c, offer(t, t.unitId()), person("Responsável Fictício", BIRTH, cpf, trains)));
        accept(codes(trains).getLast());

        anonymize(c, s);

        assertThat(row(pastAccount)).isEqualTo(before);
        assertThat(links(trains)).isEqualTo("GUARDIAN:ENDED,STUDENT:ACTIVE");
        assertThat(linked(own)).isEqualTo(account(trains));
        assertKept(trains);
    }

    @Test
    @DisplayName("CA6: comprovante e pedido enviados antes pelo login apagado são recusados sem e-mail, e a busca não acha o endereço sem identificação")
    void nobodyWritesToTheErasedAddress() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId());
        String email = "some@familia.example";
        UUID child = student(enrollChild(c, o, "Filha Fictícia", cpf(), email));
        acceptMailed(email);
        UUID account = account(email), guardian = adminJdbc().queryForObject("select guardian_id from student_guardian where student_id = ?", UUID.class, child);
        // De outro aluno, que continua na academia e já não é ligado a este responsável.
        UUID stays = quick(c, t.unitId(), quickRow("Aluno Que Fica", "fica@aluno.example")).get(0), charge = UUID.randomUUID(), proof = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, payer_guardian_id, type, due_on, plan_cents, amount_cents, status, description) "
                + "values (?, ?, ?, ?, ?, 'ONE_OFF', date '2099-01-01', 1000, 1000, 'IN_REVIEW', 'Camiseta')", charge, t.orgId(), t.unitId(), stays, guardian);
        adminJdbc().update("insert into payment_proof (id, organization_id, charge_id, student_id, unit_id, file_key, content_type, sent_by_account_id, sent_at) "
                + "values (?, ?, ?, ?, ?, 'k', 'image/png', ?, ?::timestamptz)", proof, t.orgId(), charge, stays, t.unitId(), account, PortalClock.stamp());
        UUID request = request(t, stays, account, "OPEN");
        end(c, child);
        anonymize(c, child);
        assertErased(account);

        api(c, "POST", "/payment-proofs/" + proof + "/refuse", json.createObjectNode().put("reason", "UNREADABLE"), 200);
        api(c, "POST", "/portal-requests/" + request + "/refuse", json.createObjectNode().put("reason", "NO_VACANCY"), 200);

        assertThat(count("select count(*) from email_message where template in ('PROOF_REFUSED', 'PORTAL_REQUEST') or to_email like '%.invalid'")).isZero();
        assertThat(api(c, "GET", "/search?q=anonimizado.invalid", null, 200).get("chargesTotal").asInt()).isZero();
        assertThat(api(c, "GET", "/charges/" + charge, null, 200).toString()).doesNotContain(".invalid");
    }

    // ---------------------------------------------------------------- pedidos, mensagens e notificações

    private UUID request(Tenant t, UUID student, UUID by, String status) {
        UUID id = UUID.randomUUID();
        UUID modality = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), (int) count("select count(*) from portal_request"));
        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, target_modality_id, target_unit_id, note, response, status, requested_by_account_id, ip, decided_at) "
                + "values (?, ?, ?, ?, 'NEW_MODALITY', ?, ?, 'Texto da pessoa', ?, ?, ?, '127.0.0.1', case when ? = 'OPEN' then null else ?::timestamptz end)",
                id, t.orgId(), student, t.unitId(), modality, t.unitId(), "OPEN".equals(status) ? null : "Resposta", status, by, status, PortalClock.stamp());
        return id;
    }

    @Test
    @DisplayName("CA7: o pedido aberto do portal é fechado, sai da fila e fica na auditoria, sem e-mail; o decidido e o de outro aluno não mudam de situação")
    void closesOpenRequests() throws Exception {
        Tenant t = tenant();
        var c = coordinator(t);
        String email = "pedido@aluno.example";
        UUID s = entered(c, t, "Aluno Pedido", email), other = entered(c, t, "Outro Aluno", "outro@aluno.example");
        UUID open = request(t, s, account(email), "OPEN"), refused = request(t, s, account(email), "REFUSED"), stays = request(t, other, account("outro@aluno.example"), "OPEN");

        anonymize(c, s);

        String state = "select status || ':' || coalesce(note, '-') || ':' || coalesce(response, '-') from portal_request where id = ?";
        assertThat(adminJdbc().queryForObject(state, String.class, open)).isEqualTo("CLOSED:-:-");
        assertThat(adminJdbc().queryForObject(state, String.class, refused)).isEqualTo("REFUSED:-:-");
        assertThat(adminJdbc().queryForObject(state, String.class, stays)).isEqualTo("OPEN:Texto da pessoa:-");
        assertThat(api(c, "GET", "/portal-requests?status=OPEN", null, 200).toString()).contains(stays.toString()).doesNotContain(open.toString());
        assertThat(count("select count(*) from audit_log where action = 'portal_request.closed' and entity_id = ?", open.toString())).isEqualTo(1);
        assertThat(count("select count(*) from email_message where template = 'PORTAL_REQUEST'")).isZero();
    }

    private void notice(AccountPrincipal to, String type, String ref, UUID id, String params) {
        adminJdbc().update("insert into notification (id, organization_id, link_id, unit_id, type, ref_type, ref_id, params) values (?, ?, ?, ?, ?, ?, ?, ?::jsonb)",
                UUID.randomUUID(), to.organizationId(), to.activeLinkId(), to.units().iterator().next(), type, ref, id, params);
    }

    private String params(UUID ref) {
        return adminJdbc().queryForObject("select params::text from notification where ref_id = ?", String.class, ref);
    }

    private UUID paid(Tenant t, UUID student) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, due_on, plan_cents, amount_cents, status, description) "
                + "values (?, ?, ?, ?, 'ONE_OFF', date '2026-01-01', 1000, 1000, 'PAID', 'Camiseta')", id, t.orgId(), t.unitId(), student);
        return id;
    }

    /** Pagamento online de uma ou mais cobranças. */
    private UUID attempt(Tenant t, UUID... charges) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, expires_at) values (?, ?, ?, 'PIX', 1000, ?, now())",
                id, t.orgId(), t.unitId(), id.toString());
        for (UUID charge : charges) {
            adminJdbc().update("insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents) values (?, ?, ?, 1000)", t.orgId(), id, charge);
        }
        return id;
    }

    @Test
    @DisplayName("CA8: o nome sai das notificações do aluno, achadas pelo identificador; a de outro aluno com o mesmo nome não muda, nem a de outra academia")
    void forgetsTheNameInNotifications() throws Exception {
        Tenant t = tenant(), b = tenant();
        var c = coordinator(t);
        String name = "Nome Repetido", email = "repetido@aluno.example", saved = "{\"studentName\": \"Nome Repetido\", \"amountCents\": 1000}";
        UUID s = invited(c, t, name, email), twin = quick(c, t.unitId(), quickRow(name, null).put("confirmDuplicate", true)).get(0), far = quick(coordinator(b), b.unitId(), quickRow(name, null)).get(0);
        var admin = PostgresIT.linked(t.orgId(), Role.ADMINISTRATOR, "aviso-", t.unitId());
        var stranger = PostgresIT.linked(b.orgId(), Role.ADMINISTRATOR, "longe-", b.unitId());
        UUID mine = paid(t, s), his = paid(t, twin), theirs = paid(b, far), invite = adminJdbc().queryForObject("select id from account_invite where account_id = ?", UUID.class, account(email));
        notice(admin, "PAYMENT_RECEIVED", "charge", mine, saved);
        notice(admin, "PAYMENT_RECEIVED", "charge", his, saved);
        notice(admin, "STUDENT_MAJORITY", "student", s, "{\"studentName\": \"Nome Antigo\"}"); // o nome mudou depois do aviso
        notice(admin, "INVITE_PENDING", "invite", invite, "{\"personName\": \"Nome Repetido\"}");
        notice(stranger, "PAYMENT_RECEIVED", "charge", theirs, saved);
        UUID sibling = paid(t, quick(c, t.unitId(), quickRow("Irmão Fictício", null)).get(0));
        UUID together = attempt(t, mine, sibling), brothers = attempt(t, mine, sibling), single = attempt(t, mine);
        notice(admin, "PAYMENT_REFUSED", "payment_attempt", together, saved);
        notice(admin, "PAYMENT_REFUSED", "payment_attempt", brothers, "{\"studentName\": \"Irmão Fictício\"}");
        notice(admin, "PAYMENT_REFUSED", "payment_attempt", single, "{\"studentName\": \"Nome Antigo\"}");

        anonymize(c, s);

        assertThat(params(mine)).contains("\"studentName\": \"Aluno anonimizado\"", "\"amountCents\": 1000");
        assertThat(params(s)).isEqualTo("{\"studentName\": \"Aluno anonimizado\"}");
        assertThat(params(invite)).isEqualTo("{\"personName\": \"Aluno anonimizado\"}");
        assertThat(params(together)).contains("Aluno anonimizado");
        assertThat(params(brothers)).contains("Irmão Fictício");
        assertThat(params(single)).contains("Aluno anonimizado");
        assertThat(params(his)).contains(name);
        assertThat(params(theirs)).contains(name);
    }

    @Test
    @DisplayName("CA8: o corpo guardado que cita o aluno é apagado só na própria academia; na fila, de outra pessoa ou com nome que mais alguém tem, fica")
    void forgetsTheNameInMessages() throws Exception {
        Tenant t = tenant(), b = tenant();
        var c = coordinator(t);
        String email = "corpo@aluno.example", other = "conta@aluno.example";
        UUID s = entered(c, t, "João d'Ávila Fictício", email);
        String cites = "<p>O termo de " + org.springframework.web.util.HtmlUtils.htmlEscape("João d'Ávila Fictício", "UTF-8") + " está pendente.</p>";
        adminJdbc().update("update student set email = ? where id = ?", other, s); // a conta tem um endereço e a ficha outro (RN-ACE-28)
        message(t.orgId(), other, "SENT", null);
        message(t.orgId(), "falhou@familia.example", "FAILED", cites);
        message(t.orgId(), "fila@familia.example", "PENDING", cites);
        message(t.orgId(), "alheio@familia.example", "FAILED", "<p>Outro assunto.</p>");
        message(b.orgId(), "longe@familia.example", "FAILED", cites);
        assertThat(count("select count(*) from email_message where organization_id = ? and to_email = ?", t.orgId(), email)).isPositive();

        anonymize(c, s);

        assertThat(count("select count(*) from email_message where to_email in (?, ?)", email, other)).isZero();
        assertThat(messageBody("falhou@familia.example")).isNull();
        assertThat(messageBody("fila@familia.example")).isEqualTo(cites);
        assertThat(messageBody("alheio@familia.example")).isNotNull();
        assertThat(messageBody("longe@familia.example")).isEqualTo(cites);

        List<UUID> twins = quick(c, t.unitId(), quickRow("Ana Fictícia", null), quickRow("Ana Fictícia Souza", null));
        message(t.orgId(), "ana@familia.example", "FAILED", "<p>Aviso sobre Ana Fictícia Souza.</p>");
        anonymize(c, twins.get(0));
        assertThat(messageBody("ana@familia.example")).contains("Ana Fictícia Souza");
    }
}
