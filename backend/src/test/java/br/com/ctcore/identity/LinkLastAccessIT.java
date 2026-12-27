package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.InviteRules.Inviter;
import br.com.ctcore.integration.Outbox;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MvcResult;

/** RF-ACE-07 (#1191): the last access of the link, always through the real routes: no test here writes the column. */
@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})
class LinkLastAccessIT extends AuthBase {
    static final String SESSION = "/api/v1/auth/session";
    static final String EMAIL = "ana@x.com";

    @Autowired InviteService invites;

    private Instant at(UUID link) {
        Timestamp t = admin.queryForObject("select last_access_at from account_link where id = ?", Timestamp.class, link);
        return t == null ? null : t.toInstant();
    }

    private int use(Cookie session) throws Exception {
        return get(SESSION, session).andReturn().getResponse().getStatus();
    }

    private void later(Duration d) {
        clock.now = clock.now.plus(d);
    }

    /** What the panel reads: organizations active in the last 7 days. */
    private int activeOrganizations() {
        return admin.queryForObject("select active_organizations from platform_usage(?, ?, ?)", Integer.class, Timestamp.from(clock.now.minus(Duration.ofDays(7))),
                Timestamp.from(clock.now), Timestamp.from(clock.now));
    }

    private Instant inThePanel(UUID org) {
        Timestamp t = admin.queryForObject("select last_access_at from platform_organization_rows(?) where id = ?", Timestamp.class, Timestamp.from(clock.now), org);
        return t == null ? null : t.toInstant();
    }

    private String mailedCode(String path) {
        List<Outbox.Message> mails = outbox.list();
        var m = Pattern.compile(path + "/(\\S+)").matcher(mails.get(mails.size() - 1).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    @Test
    @DisplayName("RF-ACE-07, RF-PNL-01, RF-PNL-02: CA1: quem tem um vínculo só grava o acesso ao entrar com a senha, e o painel mostra; senha errada não grava")
    void passwordLogin() throws Exception {
        UUID org = org();
        UUID link = link(account(EMAIL), org, "COORDINATOR", "ACTIVE");
        login(EMAIL, "Errada123");
        assertThat(at(link)).isNull();
        assertThat(activeOrganizations()).isZero();
        assertThat(inThePanel(org)).isNull();

        sessionOf(EMAIL);

        assertThat(at(link)).isEqualTo(clock.now);
        assertThat(activeOrganizations()).isEqualTo(1);
        assertThat(inThePanel(org)).isEqualTo(clock.now);
    }

    @Test
    @DisplayName("RF-ACE-07, RN-ACE-17: CA2: com as duas etapas, só o código grava")
    void onlyAfterTheCode() throws Exception {
        UUID id = account(EMAIL);
        UUID link = link(id, org(), "ADMINISTRATOR", "ACTIVE");
        enableTwoFactor(id, EMAIL);
        MvcResult first = login(EMAIL, PASSWORD);
        assertThat(first.getResponse().getStatus()).isEqualTo(200);
        assertThat(at(link)).isNull();
        sessionOf(EMAIL);
        assertThat(at(link)).isEqualTo(clock.now);
    }

    @Test
    @DisplayName("RF-ACE-07: CA2: aceitar o convite e criar a senha nova pelo link também gravam")
    void inviteAndReset() throws Exception {
        var issued = invites.invite(new Inviter(account("coord@x.com"), Role.COORDINATOR, Set.of()), org(), "nova@x.com", "Nova", Role.ADMINISTRATOR, Set.of(), null);
        assertThat(post("/api/v1/auth/invitations/" + issued.code() + "/accept", Map.of("password", PASSWORD), null).andReturn().getResponse().getStatus()).isEqualTo(200);
        assertThat(at(issued.linkId())).isEqualTo(clock.now);

        later(Duration.ofDays(1));
        post("/api/v1/auth/password-reset", Map.of("email", "nova@x.com", "challengeToken", "t"), null);
        assertThat(post("/api/v1/auth/password-reset/" + mailedCode("redefinir-senha"), Map.of("password", "Novasenha1"), null).andReturn().getResponse().getStatus()).isEqualTo(200);
        assertThat(at(issued.linkId())).isEqualTo(clock.now);
    }

    @Test
    @DisplayName("RF-ACE-07, RN-ACE-03: CA3: com dois vínculos, entrar não grava nenhum; escolher e trocar gravam só o escolhido")
    void severalLinks() throws Exception {
        UUID id = account(EMAIL);
        UUID a = link(id, org("Alfa"), "ADMINISTRATOR", "ACTIVE"), b = link(id, org("Beta"), "TEACHER", "ACTIVE");
        Cookie session = sessionOf(EMAIL);
        later(Duration.ofMinutes(20));
        assertThat(use(session)).isEqualTo(200);
        assertThat(at(a)).isNull();
        assertThat(at(b)).isNull();

        put("/api/v1/auth/session/link", Map.of("linkId", a), session);
        Instant chosen = clock.now;
        assertThat(at(a)).isEqualTo(chosen);
        assertThat(at(b)).isNull();
        later(Duration.ofMinutes(1));
        put("/api/v1/auth/session/link", Map.of("linkId", b), session);
        assertThat(at(a)).isEqualTo(chosen);
        assertThat(at(b)).isEqualTo(clock.now);
    }

    @Test
    @DisplayName("RF-ACE-07: CA4: o uso da sessão aberta grava no máximo a cada 15 minutos; vencida ou de vínculo encerrado, não grava")
    void openSession() throws Exception {
        UUID link = link(account(EMAIL), org(), "COORDINATOR", "ACTIVE");
        Cookie session = sessionOf(EMAIL);
        Instant entered = clock.now;
        later(Duration.ofMinutes(14));
        assertThat(use(session)).isEqualTo(200);
        assertThat(at(link)).isEqualTo(entered);
        later(Duration.ofMinutes(2));
        assertThat(use(session)).isEqualTo(200);
        Instant used = clock.now;
        assertThat(at(link)).isEqualTo(used);

        admin.update("update account_link set status = 'ENDED' where id = ?", link);
        later(Duration.ofMinutes(20));
        use(session);
        assertThat(at(link)).isEqualTo(used);

        admin.update("update account_link set status = 'ACTIVE' where id = ?", link);
        later(Duration.ofHours(13));
        assertThat(use(session)).isEqualTo(401);
        assertThat(at(link)).isEqualTo(used);
    }

    @Test
    @DisplayName("RF-ACE-07: CA5: com o vínculo travado por outra transação, entrar, usar e escolher respondem sem esperar; o uso seguinte grava")
    void neverWaitsForTheLink() throws Exception {
        UUID link = link(account(EMAIL), org(), "TEACHER", "ACTIVE"); // Coordenador sem duas etapas não escolhe vínculo (403)
        Instant entered;
        Cookie session;
        var pool = Executors.newSingleThreadExecutor();
        try (Connection other = admin.getDataSource().getConnection()) {
            other.setAutoCommit(false);
            try (var hold = other.prepareStatement("update account_link set announcement_email = false where id = ?")) {
                hold.setObject(1, link);
                assertThat(hold.executeUpdate()).isEqualTo(1);
                session = soon(pool, () -> sessionOf(EMAIL));
                later(Duration.ofMinutes(20));
                assertThat(soon(pool, () -> use(session))).isEqualTo(200);
                assertThat(soon(pool, () -> put("/api/v1/auth/session/link", Map.of("linkId", link), session).andReturn().getResponse().getStatus())).isEqualTo(200);
            } finally {
                other.rollback();
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(at(link)).isNull();
        later(Duration.ofMinutes(2));
        entered = clock.now;
        assertThat(use(session)).isEqualTo(200);
        assertThat(at(link)).isEqualTo(entered);
    }

    /** Fails, instead of hanging, when the request waits for the lock. */
    private static <T> T soon(java.util.concurrent.ExecutorService pool, Callable<T> work) throws Exception {
        return pool.submit(work).get(20, TimeUnit.SECONDS);
    }

    @Test
    @DisplayName("RF-PNL-01, RF-PNL-02: CA6: acesso de Aluno grava o vínculo dele e não conta como uso da gestão; Professor conta no uso, não no último acesso da gestão")
    void whoCountsAsManagement() throws Exception {
        UUID school = org("Alfa"), other = org("Beta");
        UUID student = link(account("aluno@x.com"), school, "STUDENT", "ACTIVE");
        sessionOf("aluno@x.com");
        assertThat(at(student)).isEqualTo(clock.now);
        assertThat(activeOrganizations()).isZero();
        assertThat(inThePanel(school)).isNull();

        link(account("prof@x.com"), other, "TEACHER", "ACTIVE");
        sessionOf("prof@x.com");
        assertThat(activeOrganizations()).isEqualTo(1);
        assertThat(inThePanel(other)).isNull();
    }

    @Test
    @DisplayName("RF-ACE-07: CA6: a sessão da equipe da plataforma, sem vínculo, entra e não grava vínculo nenhum")
    void platformStaff() throws Exception {
        UUID owner = account("dono@x.com");
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", owner);
        link(account(EMAIL), org(), "COORDINATOR", "ACTIVE");
        Cookie session = sessionOf("dono@x.com");
        later(Duration.ofMinutes(20));
        assertThat(use(session)).isEqualTo(200);
        assertThat(count("select count(*) from account_link where last_access_at is not null")).isZero();
    }
}
