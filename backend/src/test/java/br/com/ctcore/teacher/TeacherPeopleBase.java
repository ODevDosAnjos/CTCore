package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.SessionCookie;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.HashMap;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1184: professor com conta, vínculos e sessão de verdade (o cookie, e não o principal pronto, que traria as unidades de antes). */
abstract class TeacherPeopleBase extends OrganizationBase {
    @Autowired ObjectMapper json;
    @Autowired HikariDataSource pool;

    record Person(UUID teacher, UUID account, String email) {}

    static String email() {
        return "prof-" + UUID.randomUUID() + "@synthetic.example";
    }

    UUID unit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, t.orgId(), name, "u" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    private final Map<UUID, AccountPrincipal> coordinators = new HashMap<>();

    /** Um por organização: o banco só aceita um Coordenador ativo. */
    AccountPrincipal coordinator(Tenant t) {
        return coordinators.computeIfAbsent(t.orgId(), org -> linked(org, Role.COORDINATOR, "coord-"));
    }

    AccountPrincipal administrator(Tenant t, UUID... units) {
        return linked(t.orgId(), Role.ADMINISTRATOR, "adm-", units);
    }

    UUID account(String email, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status, password_hash) values (?, ?, ?, 'ACTIVE', 'x')", id, email, name);
        return id;
    }

    /** Cadastro ativo, sem conta. */
    UUID teacher(Tenant t, String name, String email, UUID... units) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, email) values (?, ?, ?, ?, ?)", id, t.orgId(), name, Modalities.normalize(name), email);
        for (UUID unit : units) adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, unit);
        return id;
    }

    /** Cadastro ligado a uma conta ativa, ainda sem vínculo. */
    Person person(Tenant t, String name, UUID... units) {
        String email = email();
        UUID id = teacher(t, name, email, units), account = account(email, name);
        adminJdbc().update("update teacher set account_id = ? where id = ?", account, id);
        return new Person(id, account, email);
    }

    UUID link(Tenant t, UUID account, Role role, String status, UUID... units) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", id, account, t.orgId(), role.name(), status);
        for (UUID unit : units) adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", id, t.orgId(), unit);
        return id;
    }

    /** Convite aberto do vínculo; devolve o código do link. */
    String invite(Tenant t, UUID account, UUID link) {
        String code = "code-" + UUID.randomUUID();
        adminJdbc().update("insert into account_invite (account_id, link_id, organization_id, code_hash, expires_at) values (?, ?, ?, ?, now() + interval '1 day')",
                account, link, t.orgId(), Codes.hash(code));
        return code;
    }

    int inviteStatus(String code) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/auth/invitations/" + code), null).getResponse().getStatus();
    }

    String session(UUID account, UUID link) {
        String token = "s-" + UUID.randomUUID();
        adminJdbc().update("insert into account_session (account_id, token_hash, active_link_id, expires_at) values (?, ?, ?, now() + interval '1 hour')", account, Codes.hash(token), link);
        return token;
    }

    MockHttpServletResponse as(String token, String path) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get("/api/v1" + path).secure(true).cookie(new Cookie(SessionCookie.NAME, token))).andReturn().getResponse();
    }

    /** Unidades do vínculo como a própria sessão as vê. */
    List<String> seen(String token, UUID link) throws Exception {
        for (JsonNode l : body(as(token, "/auth/session"), 200).get("links")) {
            if (l.get("id").asText().equals(link.toString())) {
                List<String> ids = new ArrayList<>();
                l.get("unitIds").forEach(u -> ids.add(u.asText()));
                return ids;
            }
        }
        return List.of();
    }

    String status(UUID link) {
        return adminJdbc().queryForObject("select status from account_link where id = ?", String.class, link);
    }

    String teacherStatus(UUID id) {
        return adminJdbc().queryForObject("select status from teacher where id = ?", String.class, id);
    }

    Set<UUID> linkUnits(UUID link) {
        return Set.copyOf(adminJdbc().queryForList("select unit_id from account_link_unit where link_id = ?", UUID.class, link));
    }

    Set<UUID> teacherUnits(UUID id) {
        return Set.copyOf(adminJdbc().queryForList("select unit_id from teacher_unit where teacher_id = ?", UUID.class, id));
    }

    MockHttpServletResponse send(HttpMethod method, String path, Object body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.request(method, "/api/v1" + path).contentType("application/json").content(body == null ? "" : json.writeValueAsString(body)), who).getResponse();
    }

    JsonNode body(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    Map<String, Object> input(String name, String email, UUID... units) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("email", email);
        m.put("unitIds", List.of(units)); // vai de propósito: o servidor escolhe a unidade e ignora (issue 1268)
        m.put("modalities", List.of());
        return m;
    }

    MockHttpServletResponse put(UUID teacher, Map<String, Object> input, AccountPrincipal who) throws Exception {
        return send(HttpMethod.PUT, "/teachers/" + teacher, input, who);
    }

    JsonNode preview(UUID teacher, AccountPrincipal who) throws Exception {
        return body(send(HttpMethod.GET, "/teachers/" + teacher + "/deactivation", null, who), 200);
    }

    MockHttpServletResponse deactivate(UUID teacher, AccountPrincipal who) throws Exception {
        return send(HttpMethod.POST, "/teachers/" + teacher + "/deactivate", Map.of("reason", "RESIGNED"), who);
    }

    UUID modality(Tenant t, String name, UUID... offeredBy) {
        UUID id = adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, name);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active, graduation_enabled) values (?, ?, true, false) "
                + "on conflict (organization_id, modality_id) do update set active = true, graduation_enabled = false", t.orgId(), id);
        for (UUID unit : offeredBy) adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true) "
                + "on conflict (unit_id, modality_id) do update set offered = true", t.orgId(), unit, id);
        return id;
    }

    void teaches(Tenant t, UUID teacher, UUID modality) {
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id) values (?, ?, ?)", t.orgId(), teacher, modality);
    }

    UUID klass(Tenant t, UUID unit, String name, UUID modality, UUID head, String status, UUID... assistants) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, ?)",
                id, t.orgId(), unit, name, Modalities.normalize(name), modality, head, status);
        for (UUID a : assistants) adminJdbc().update("insert into training_class_assistant (organization_id, class_id, teacher_id) values (?, ?, ?)", t.orgId(), id, a);
        return id;
    }

    record Results<A, B>(A first, B second) {}

    /**
     * Uma terceira sessão segura uma linha; o primeiro fluxo para nela com a transação aberta, e o segundo só entra depois que o banco mostra o
     * primeiro parado. A linha é solta com os dois na fila: nada depende de tempo.
     */
    <A, B> Results<A, B> crossing(String table, UUID row, Callable<A> first, Callable<B> second) throws Exception {
        var flows = Executors.newFixedThreadPool(2);
        pool.getHikariConfigMXBean().setMaximumPoolSize(2); // nos testes o pool é de uma conexão, e um fluxo esperaria o outro fora do banco
        try {
            Future<A> a;
            Future<B> b;
            try (Connection other = adminJdbc().getDataSource().getConnection()) {
                other.setAutoCommit(false);
                try (var st = other.prepareStatement("select 1 from " + table + " where id = ? for update")) {
                    st.setObject(1, row);
                    st.execute();
                }
                try {
                    a = flows.submit(first);
                    queued(1, a);
                    b = flows.submit(second);
                    queued(2, b);
                } finally {
                    other.rollback();
                }
            }
            return new Results<>(a.get(60, TimeUnit.SECONDS), b.get(60, TimeUnit.SECONDS));
        } finally {
            flows.shutdownNow();
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
    }

    private static void queued(int sessions, Future<?> flow) throws Exception {
        await("fluxo parado na trava").atMost(Duration.ofSeconds(30)).pollInterval(Duration.ofMillis(20)).until(() -> flow.isDone()
                || adminJdbc().queryForObject("select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'", Integer.class) == sessions);
        if (flow.isDone()) throw new AssertionError("o fluxo terminou sem esperar a trava: " + flow.get());
    }
}
