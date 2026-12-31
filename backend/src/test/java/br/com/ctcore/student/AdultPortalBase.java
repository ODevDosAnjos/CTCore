package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import br.com.ctcore.deactivation.RetentionAccessJob;
import br.com.ctcore.identity.AccountMailer;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * Dados e chamadas do portal com aceite e sessão de verdade (issues 1172 e 1178): da matrícula ao portal, sempre pela API. Nenhum teste grava conta nem vínculo
 * por SQL: é a ligação feita pelo sistema que está em prova.
 */
@Import(PortalClock.class)
abstract class AdultPortalBase extends OrganizationBase {
    static final String PASSWORD = "Abcdefg1", BIRTH = "1990-01-01";

    @Autowired ObjectMapper json;
    @Autowired RetentionAccessJob retention;
    @Autowired HikariDataSource pool;
    @MockitoSpyBean AccountMailer mailer;
    private int people;

    record Offer(UUID unit, UUID modality, UUID klass, UUID plan) {}

    @AfterEach
    void clean() {
        Mockito.reset(mailer);
    }

    // ---------------------------------------------------------------- dados

    AccountPrincipal as(Tenant t, Role role, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units))
                .withKeys(AdminKeys.ALL); // RN-ACE-32
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    AccountPrincipal coordinator(Tenant t) {
        return as(t, Role.COORDINATOR, t.unitId());
    }

    Offer offer(Tenant t, UUID unit) {
        UUID m = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        UUID klass = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), unit, m, EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), null));
        UUID plan = UUID.randomUUID();
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), unit, m, EnrollmentFixtures.planAgeRange(adminJdbc(), t.orgId(), plan), "P" + plan, "p" + plan);
        return new Offer(unit, m, klass, plan);
    }

    /** CPF fictício com dígitos válidos, um por pessoa do teste. */
    String cpf() {
        String base = String.format("%09d", 610_000_100 + ++people);
        for (int size = 9; size < 11; size++) {
            int sum = 0;
            for (int i = 0; i < size; i++) sum += (base.charAt(i) - '0') * (size + 1 - i);
            int digit = sum * 10 % 11;
            base += digit == 10 ? 0 : digit;
        }
        return base;
    }

    ObjectNode person(String name, String birth, String cpf, String email) {
        return json.createObjectNode().put("name", name).put("birthDate", birth).put("postalCode", "01001000").put("street", "Rua Fictícia").put("number", "10")
                .put("district", "Centro").put("city", "Cidade").put("state", "SP").put("cpf", cpf).put("email", email).put("phone", "11987654321");
    }

    ObjectNode enrollment(Offer o) {
        ObjectNode b = json.createObjectNode();
        b.putArray("modalities").addObject().put("unitId", o.unit().toString()).put("modalityId", o.modality().toString())
                .put("primaryClassId", o.klass().toString()).put("planId", o.plan().toString()).putArray("otherClassIds");
        b.putArray("units");
        return b;
    }

    // ---------------------------------------------------------------- chamadas

    JsonNode tree(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    static MockHttpServletRequestBuilder at(String method, String path, JsonNode body) {
        var b = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), "/api/v1" + path);
        return body == null ? b : b.contentType("application/json").content(body.toString());
    }

    JsonNode api(AccountPrincipal who, String method, String path, JsonNode body, int status) throws Exception {
        return tree(call(at(method, path, body), who).getResponse(), status);
    }

    JsonNode web(Cookie session, String method, String path, JsonNode body, int status) throws Exception {
        return tree(call(at(method, path, body).cookie(session), null).getResponse(), status);
    }

    JsonNode enroll(AccountPrincipal who, Offer o, ObjectNode student) throws Exception {
        ObjectNode b = enrollment(o);
        b.set("student", student);
        String body = b.toString();
        var preview = call(at("POST", "/enrollments/preview", json.readTree(Confirmations.newPreview(body))), who).getResponse();
        return api(who, "POST", "/enrollments/conclude", json.readTree(Confirmations.body(body, preview)), 201);
    }

    JsonNode enrollAgain(AccountPrincipal who, Offer o, UUID student) throws Exception {
        String path = "/students/" + student + "/enrollment/";
        var preview = call(at("POST", path + "preview", enrollment(o)), who).getResponse();
        return api(who, "POST", path + "conclude", json.readTree(Confirmations.body(enrollment(o).toString(), preview)), 201);
    }

    JsonNode enrollAdult(AccountPrincipal who, Offer o, String name, String email) throws Exception {
        return enroll(who, o, person(name, BIRTH, cpf(), email));
    }

    JsonNode enrollChild(AccountPrincipal who, Offer o, String name, String guardianCpf, String guardianEmail) throws Exception {
        ObjectNode child = person(name, "2015-01-01", null, null);
        child.remove("phone");
        child.putArray("guardians").addObject().put("name", "Responsável Fictício").put("cpf", guardianCpf).put("email", guardianEmail)
                .put("phone", "11987654322").put("financial", true);
        return enroll(who, o, child);
    }

    ObjectNode quickRow(String name, String email) {
        return json.createObjectNode().put("name", name).put("birthDate", BIRTH).put("email", email);
    }

    List<UUID> quick(AccountPrincipal who, UUID unit, ObjectNode... rows) throws Exception {
        ObjectNode b = json.createObjectNode().put("unitId", unit.toString());
        var array = b.putArray("rows");
        for (ObjectNode r : rows) array.add(r);
        var check = call(at("POST", "/students/quick-registration", json.readTree(Confirmations.dryRun(b.toString()))), who).getResponse();
        List<UUID> ids = new ArrayList<>();
        var batch = json.readTree(Confirmations.batch(b.toString(), check)); // RN-MAT-26: confirma o que a conferência anunciou
        for (JsonNode s : api(who, "POST", "/students/quick-registration", batch, 201).get("students")) ids.add(id(s, "id"));
        return ids;
    }

    JsonNode edit(AccountPrincipal who, UUID student, String... fields) throws Exception {
        return api(who, "PUT", "/students/" + student, edited(who, student, fields), 200);
    }

    /** O corpo da edição com os dados atuais e os campos trocados ({@code nome, valor, nome, valor}). */
    ObjectNode edited(AccountPrincipal who, UUID student, String... fields) throws Exception {
        ObjectNode d = (ObjectNode) api(who, "GET", "/students/" + student, null, 200);
        ObjectNode put = json.createObjectNode();
        for (String f : List.of("name", "birthDate", "postalCode", "street", "number", "complement", "district", "city", "state", "cpf", "email", "phone", "gender",
                "referral", "emergencyName", "emergencyRelationship", "emergencyPhone")) put.set(f, d.get(f));
        if (put.get("postalCode").isNull()) { // cadastro rápido: a edição pede o que falta
            put.put("postalCode", "01001000").put("street", "Rua Fictícia").put("number", "1").put("district", "Centro").put("city", "São Paulo").put("state", "SP");
            if (put.get("cpf").isNull()) put.put("cpf", cpf());
            if (put.get("phone").isNull()) put.put("phone", "11987650000");
        }
        for (int i = 0; i < fields.length; i += 2) put.put(fields[i], fields[i + 1]);
        return put;
    }

    /** Os códigos dos convites enviados por e-mail, do mais antigo ao mais novo. */
    List<String> codes(String email) {
        return Mockito.mockingDetails(mailer).getInvocations().stream().filter(i -> i.getMethod().getName().equals("invite"))
                .filter(i -> email.equalsIgnoreCase((String) i.getArgument(1))).map(i -> (String) i.getArgument(2)).toList();
    }

    Cookie accept(String code) throws Exception {
        var r = call(at("POST", "/auth/invitations/" + code + "/accept", json.createObjectNode().put("password", PASSWORD)), null).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return r.getCookie("SESSION");
    }

    Cookie acceptMailed(String email) throws Exception {
        List<String> sent = codes(email);
        assertThat(sent).as("convite por e-mail para " + email).isNotEmpty();
        return accept(sent.getLast());
    }

    /** Escolhe o vínculo da conta por organização e perfil, como a tela de escolha. */
    void choose(Cookie session, UUID org, String role) throws Exception {
        for (JsonNode l : web(session, "GET", "/auth/session", null, 200).get("links")) {
            if (l.get("organizationId").asText().equals(org.toString()) && l.get("role").asText().equals(role)) {
                web(session, "PUT", "/auth/session/link", json.createObjectNode().put("linkId", l.get("id").asText()), 200);
                return;
            }
        }
        throw new AssertionError("sem vínculo " + role + " na organização");
    }

    List<UUID> acceptTerms(Cookie session) throws Exception {
        List<UUID> accepted = new ArrayList<>();
        for (JsonNode p : web(session, "GET", "/portal/term", null, 200)) {
            var body = json.createObjectNode().put("version", p.at("/term/version").asInt()).put("imageUse", false).put("hash", p.at("/term/hash").asText());
            var r = call(at("POST", "/portal/students/" + p.get("id").asText() + "/term-acceptance", body).cookie(session), null).getResponse();
            assertThat(r.getStatus()).as(r.getContentAsString()).isIn(200, 201);
            accepted.add(id(p, "id"));
        }
        return accepted;
    }

    List<UUID> cards(Cookie session) throws Exception {
        List<UUID> ids = new ArrayList<>();
        for (JsonNode s : web(session, "GET", "/portal/students", null, 200)) ids.add(id(s, "id"));
        return ids;
    }

    // ---------------------------------------------------------------- leituras

    static UUID id(JsonNode n, String field) {
        return UUID.fromString(n.get(field).asText());
    }

    static UUID student(JsonNode concluded) {
        return id(concluded, "studentId");
    }

    static String invite(JsonNode concluded) {
        return concluded.get("inviteStatus").asText();
    }

    UUID linked(UUID student) {
        return adminJdbc().queryForObject("select account_id from student where id = ?", UUID.class, student);
    }

    UUID account(String email) {
        return adminJdbc().queryForObject("select id from account where lower(email) = lower(?)", UUID.class, email);
    }

    String links(String email) {
        return adminJdbc().queryForObject("select coalesce(string_agg(l.role || ':' || l.status, ',' order by l.role), '') from account_link l where l.account_id = ?",
                String.class, account(email));
    }

    String access(AccountPrincipal who, UUID student) throws Exception {
        JsonNode record = api(who, "GET", "/students/" + student + "/record", null, 200);
        return record.hasNonNull("portalAccess") ? record.get("portalAccess").asText() : null;
    }

    JsonNode copyLink(AccountPrincipal who, UUID student, int status) throws Exception {
        return api(who, "POST", "/students/" + student + "/portal-invite/link", json.createObjectNode(), status);
    }

    static String code(JsonNode link) {
        return link.get("link").asText().replaceAll(".*/convite/", "");
    }

    List<String> granted(UUID student) {
        return adminJdbc().queryForList("select coalesce(before_data::text, '') || coalesce(after_data::text, '') from audit_log where action = 'student.access_granted' "
                + "and entity_type = 'student' and entity_id = ?", String.class, student.toString());
    }

    /** Encerra a modalidade cancelando as cobranças em aberto, como a tela. */
    void end(AccountPrincipal who, UUID student, String rowId) throws Exception {
        String path = "/students/" + student + "/modalities/" + rowId;
        ObjectNode b = json.createObjectNode().put("reason", "CITY_CHANGE");
        var charges = b.putArray("charges");
        for (JsonNode open : api(who, "GET", path + "/end-preview", null, 200).get("openCharges")) {
            charges.addObject().put("chargeId", open.get("id").asText()).put("action", "CANCEL").put("reason", "ENTERED_BY_MISTAKE");
        }
        var r = call(at("POST", path + "/end", b), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isBetween(200, 204);
    }

    // ---------------------------------------------------------------- acesso pela ficha (issue 1178)

    int invitation(String code) throws Exception {
        return call(at("GET", "/auth/invitations/" + code, null), null).getResponse().getStatus();
    }

    int accepting(String code) throws Exception {
        return call(at("POST", "/auth/invitations/" + code + "/accept", json.createObjectNode().put("password", PASSWORD)), null).getResponse().getStatus();
    }

    long count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Long.class, args);
    }

    List<String> audited(UUID student, String action) {
        return adminJdbc().queryForList("select coalesce(before_data::text, '') || '|' || coalesce(after_data::text, '') from audit_log where action = ? "
                + "and entity_type = 'student' and entity_id = ? order by occurred_at, id", String.class, action, student.toString());
    }

    /**
     * Duas chamadas disputam o convite: outra sessão segura a linha dele, as duas entram na fila na ordem dada e só então ela é solta. Devolve os dois status.
     */
    int[] racing(String invitedEmail, Callable<Integer> first, Callable<Integer> second) throws Exception {
        pool.getHikariConfigMXBean().setMaximumPoolSize(4); // nos testes o pool é de uma conexão, e um pedido esperaria o outro fora do banco
        try (var flows = Executors.newFixedThreadPool(2); Connection other = adminJdbc().getDataSource().getConnection()) {
            other.setAutoCommit(false);
            try (var st = other.prepareStatement("select 1 from account_invite where account_id = ? and used_at is null and canceled_at is null for update")) {
                st.setObject(1, account(invitedEmail));
                assertThat(st.executeQuery().next()).as("convite aberto").isTrue();
            }
            Future<Integer> one = flows.submit(first);
            queued(1, one);
            Future<Integer> two = flows.submit(second);
            queued(2, two);
            other.rollback();
            return new int[] {one.get(30, TimeUnit.SECONDS), two.get(30, TimeUnit.SECONDS)};
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
    }

    static void queued(int sessions, Future<?> flow) throws Exception {
        await("fluxo parado na trava").atMost(Duration.ofSeconds(20)).pollInterval(Duration.ofMillis(20)).until(() -> flow.isDone() || adminJdbc().queryForObject(
                "select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'", Integer.class) >= sessions);
        if (flow.isDone()) throw new AssertionError("o fluxo terminou sem esperar a trava: " + flow.get());
    }
}
