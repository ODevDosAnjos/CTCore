package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-ALU-06 e RN-ALU-07 (#1179): na matrícula, o alcance do Administrador é o da unidade da nova modalidade, não o do aluno. Até concluir ele não lê a
 * ficha, e a recusa por unidade vem antes de qualquer resposta que dependa do aluno. Banco e armazenamento reais.
 */
class EnrollmentOtherUnitIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    record Offer(UUID unit, UUID modality, UUID klass, UUID plan) {}

    /** Unidades A (a do tenant) e B, um Administrador só da B, um aluno com modalidade só na A e uma oferta livre em cada unidade. */
    private record World(Tenant t, UUID a, UUID b, AccountPrincipal adminB, UUID student, EnrollmentFixtures.Enrolled inA, Offer offerA, Offer offerB) {}

    private World world(String statusInA) {
        Tenant t = tenant();
        UUID a = t.unitId(), b = unit(t);
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), a, "Aluno da A");
        var inA = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, a, statusInA, 0, null);
        return new World(t, a, b, as(t, Role.ADMINISTRATOR, b), student, inA, offer(t, a, 1), offer(t, b, 2));
    }

    private AccountPrincipal as(Tenant t, Role role, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    private UUID unit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Unidade B', ?)", id, t.orgId(), "u" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), id);
        return id;
    }

    /** Modalidade `kind` oferecida na unidade, com turma e plano (R$ 200,00) ativos. */
    private Offer offer(Tenant t, UUID unit, int kind) {
        var db = adminJdbc();
        UUID modality = EnrollmentFixtures.modality(db, t.orgId(), kind);
        UUID klass = EnrollmentFixtures.klass(db, t.orgId(), unit, modality, EnrollmentFixtures.teacher(db, t.orgId(), null));
        UUID plan = UUID.randomUUID();
        db.update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), unit, modality, EnrollmentFixtures.planAgeRange(db, t.orgId(), plan), "P" + plan, "p" + plan);
        return new Offer(unit, modality, klass, plan);
    }

    private void fee(UUID unit, long cents) {
        adminJdbc().update("update unit_settings set enrollment_fee_enabled = true, enrollment_fee_cents = ? where unit_id = ?", cents, unit);
    }

    private static String modality(Offer o, String extra) {
        return "{\"unitId\":\"" + o.unit() + "\",\"modalityId\":\"" + o.modality() + "\",\"primaryClassId\":\"" + o.klass() + "\",\"otherClassIds\":[],\"planId\":\"" + o.plan() + "\"" + extra + "}";
    }

    private static String request(Offer... offers) {
        List<String> list = new ArrayList<>();
        for (Offer o : offers) list.add(modality(o, ""));
        return "{\"modalities\":[" + String.join(",", list) + "],\"units\":[]}";
    }

    private MockHttpServletResponse send(HttpMethod method, String path, String body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(method, "/api/v1" + path);
        if (body != null) request.contentType("application/json").content(body);
        return call(request, who).getResponse();
    }

    private MockHttpServletResponse post(UUID student, String path, String body, AccountPrincipal who) throws Exception {
        return send(HttpMethod.POST, "/students/" + student + path, body, who);
    }

    private MockHttpServletResponse warnings(UUID student, UUID klass, AccountPrincipal who) throws Exception {
        return send(HttpMethod.GET, "/students/" + student + "/enrollment/class-warnings?classId=" + klass, null, who);
    }

    private MockHttpServletResponse proof(UUID student, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.multipart("/api/v1/students/" + student + "/enrollment/origin-proof")
                .file(new MockMultipartFile("file", "comprovante.bin", "application/octet-stream", "%PDF-1.7 fictício".getBytes(StandardCharsets.ISO_8859_1))), who).getResponse();
    }

    private JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    private static void status(String what, MockHttpServletResponse r, int expected) throws Exception {
        assertThat(r.getStatus()).as(what + " " + r.getContentAsString()).isEqualTo(expected);
    }

    private int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    /** Tudo o que uma matrícula, um comprovante ou uma edição gravaria. */
    private String written() {
        return adminJdbc().queryForMap("select (select count(*) from student) s, (select count(*) from enrollment) e, (select count(*) from enrollment_modality) m, (select count(*) from charge) c, "
                + "(select count(*) from benefit) b, (select count(*) from enrollment_start) es, (select count(*) from student_graduation) g, "
                + "(select count(*) from audit_log where action like 'student.%' or action like 'charge.%' or action like 'enrollment.%') a").toString();
    }

    @Test
    @DisplayName("#1179 CA1: a prévia de aluno que treina só na A, pedida pelo Administrador da B, traz valores, taxa e débito só da B")
    void previewOnlyOwnUnit() throws Exception {
        World w = world("ACTIVE");
        fee(w.a(), 7000);
        fee(w.b(), 5000);
        BillingFixtures.oneOff(adminJdbc(), w.t().orgId(), w.a(), w.student(), 9900, "OPEN");
        BillingFixtures.oneOff(adminJdbc(), w.t().orgId(), w.b(), w.student(), 3000, "OPEN");
        String before = written();

        var r = ok(post(w.student(), "/enrollment/preview", request(w.offerB()), w.adminB()), 200);

        assertThat(r.get("modalities")).hasSize(1);
        assertThat(r.at("/modalities/0/monthlyCents").asLong()).isEqualTo(20000);
        assertThat(r.get("units")).hasSize(1);
        assertThat(r.at("/units/0/unitId").asText()).isEqualTo(w.b().toString());
        assertThat(r.at("/units/0/feeCents").asLong()).isEqualTo(5000);
        assertThat(r.at("/openDebt/count").asInt()).isEqualTo(1);
        assertThat(r.at("/openDebt/totalCents").asLong()).isEqualTo(3000);
        assertThat(r.toString()).doesNotContain(w.a().toString(), "Aluno da A");
        assertThat(written()).isEqualTo(before);
    }

    @Test
    @DisplayName("#1179 CA2, CA11: conclui na mesma matrícula, com cobrança e auditoria na B; depois lê a matrícula, mas não altera a linha da A")
    void concludesAndReadsAfter() throws Exception {
        World w = world("ACTIVE");

        var r = ok(post(w.student(), "/enrollment/conclude", request(w.offerB()), w.adminB()), 201);

        assertThat(r.at("/enrollment/modalities")).hasSize(2);
        assertThat(count("select count(*) from enrollment where student_id = ?", w.student())).isEqualTo(1);
        assertThat(count("select count(*) from charge where student_id = ? and unit_id = ? and origin = 'ENROLLMENT'", w.student(), w.b())).isEqualTo(1);
        assertThat(count("select count(*) from charge where student_id = ? and unit_id <> ?", w.student(), w.b())).isZero();
        assertThat(count("select count(*) from audit_log where action = 'student.modality_added' and entity_id = ? and unit_id = ?", w.student().toString(), w.b())).isEqualTo(1);

        String student = "/students/" + w.student(), rowA = student + "/modalities/" + w.inA().row();
        for (JsonNode m : ok(send(HttpMethod.GET, student + "/enrollment", null, w.adminB()), 200).get("modalities")) {
            assertThat(m.get("canEdit").asBoolean()).isEqualTo(m.at("/unit/id").asText().equals(w.b().toString()));
        }
        status("turma", send(HttpMethod.PUT, rowA + "/class", "{\"primaryClassId\":\"" + w.inA().klass() + "\",\"otherClassIds\":[]}", w.adminB()), 403);
        status("plano", send(HttpMethod.PUT, rowA + "/plan", "{\"planId\":\"" + w.inA().plan() + "\"}", w.adminB()), 403);
        status("encerrar", send(HttpMethod.POST, rowA + "/end", "{\"reason\":\"OTHER\",\"reasonText\":\"mudou de cidade\",\"charges\":[]}", w.adminB()), 403);
        assertThat(adminJdbc().queryForObject("select status from enrollment_modality where id = ?", String.class, w.inA().row())).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("#1179 CA1, CA2: POST /students/{id}/modalities segue a mesma regra da conclusão")
    void addsModality() throws Exception {
        World w = world("ACTIVE");
        assertThat(ok(post(w.student(), "/modalities", request(w.offerB()), w.adminB()), 201).get("modalities")).hasSize(2);
        assertThat(count("select count(*) from enrollment where student_id = ?", w.student())).isEqualTo(1);
    }

    @Test
    @DisplayName("#1179 CA4: avisos da turma da B e comprovante de origem, aceito na conclusão")
    void warningsAndProof() throws Exception {
        World w = world("ACTIVE");
        UUID level = UUID.randomUUID();
        adminJdbc().update("update organization_modality set graduation_enabled = true, require_origin_proof = true where organization_id = ? and modality_id = ?", w.t().orgId(), w.offerB().modality());
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, 0, 'Branca', '#FFFFFF', 4, false)",
                level, w.t().orgId(), w.offerB().modality());

        assertThat(ok(warnings(w.student(), w.offerB().klass(), w.adminB()), 200).get("ageOutOfRange").asBoolean(true)).isFalse();
        var stored = ok(proof(w.student(), w.adminB()), 201);
        assertThat(stored.properties()).hasSize(1);
        String origin = ",\"origin\":{\"levelId\":\"" + level + "\",\"degree\":1,\"proofKey\":\"" + stored.get("proofKey").asText() + "\"}";
        ok(post(w.student(), "/enrollment/conclude", "{\"modalities\":[" + modality(w.offerB(), origin) + "],\"units\":[]}", w.adminB()), 201);
        assertThat(count("select count(*) from student_graduation where student_id = ? and origin and has_proof", w.student())).isEqualTo(1);
    }

    @Test
    @DisplayName("#1179 CA5 (RN-MAT-19): ex-aluno da A concluído na B reabre a mesma matrícula e paga a taxa da B")
    void formerStudent() throws Exception {
        World w = world("ENDED");
        fee(w.b(), 5000);
        UUID enrollment = adminJdbc().queryForObject("select id from enrollment where student_id = ?", UUID.class, w.student());

        var r = ok(post(w.student(), "/enrollment/conclude", request(w.offerB()), w.adminB()), 201);

        assertThat(r.at("/enrollment/id").asText()).isEqualTo(enrollment.toString());
        assertThat(r.at("/enrollment/reopenedAt").isNull()).isFalse();
        assertThat(count("select count(*) from charge where student_id = ? and unit_id = ? and type = 'ENROLLMENT_FEE' and amount_cents = 5000", w.student(), w.b())).isEqualTo(1);
    }

    @Test
    @DisplayName("#1179 CA6, CA7, CA9: unidade fora do alcance é 403 em toda rota, também quando o aluno já tem a modalidade lá (nunca 409); nada é gravado")
    void otherUnitIsAlwaysForbidden() throws Exception {
        World w = world("ACTIVE");
        // O mesmo tipo de modalidade que cada aluno já tem ativo na A: sem a unidade primeiro, a resposta seria 409.
        Offer repeated = offer(w.t(), w.a(), 0);
        UUID both = BillingFixtures.student(adminJdbc(), w.t().orgId(), w.a(), "Aluno das duas");
        EnrollmentFixtures.enroll(adminJdbc(), w.t().orgId(), both, w.a(), "ACTIVE", 0, null);
        EnrollmentFixtures.enroll(adminJdbc(), w.t().orgId(), both, w.b(), "ACTIVE", 3, null);
        String before = written();

        for (UUID student : new UUID[] {w.student(), both}) {
            for (String path : new String[] {"/enrollment/preview", "/enrollment/conclude", "/modalities"}) {
                String who = (student.equals(both) ? "das duas " : "só da A ") + path;
                status("A, " + who, post(student, path, request(w.offerA()), w.adminB()), 403);
                status("A e B, " + who, post(student, path, request(w.offerB(), w.offerA()), w.adminB()), 403);
                status("repetida na A, " + who, post(student, path, request(repeated), w.adminB()), 403);
            }
            status("avisos da A", warnings(student, w.offerA().klass(), w.adminB()), 403);
        }
        assertThat(written()).isEqualTo(before);
        // Aluno que não existe responde igual ao que existe: a unidade vem antes.
        for (String path : new String[] {"/enrollment/preview", "/enrollment/conclude", "/modalities"}) {
            status("inexistente " + path, post(UUID.randomUUID(), path, request(w.offerA()), w.adminB()), 403);
        }
        status("avisos, inexistente", warnings(UUID.randomUUID(), w.offerA().klass(), w.adminB()), 403);
    }

    @Test
    @DisplayName("#1179 CA8: aluno de outra organização é 404 em todas as rotas da matrícula; unidade de outra organização, também")
    void otherOrganization() throws Exception {
        World w = world("ACTIVE");
        Tenant other = tenant();
        UUID foreign = BillingFixtures.student(adminJdbc(), other.orgId(), other.unitId(), "De outra organização");
        Offer foreignOffer = offer(other, other.unitId(), 2);
        String before = written();
        for (AccountPrincipal who : new AccountPrincipal[] {w.adminB(), as(w.t(), Role.COORDINATOR, w.a())}) {
            for (String path : new String[] {"/enrollment/preview", "/enrollment/conclude", "/modalities"}) status(path, post(foreign, path, request(w.offerB()), who), 404);
            status("avisos", warnings(foreign, w.offerB().klass(), who), 404);
            status("comprovante", proof(foreign, who), 404);
            for (String path : new String[] {"/enrollment/preview", "/enrollment/conclude", "/modalities"}) status("unidade " + path, post(w.student(), path, request(foreignOffer), who), 404);
        }
        assertThat(written()).isEqualTo(before);
    }

    @Test
    @DisplayName("#1179 CA10: antes de concluir, a ficha continua 404 para o Administrador da B, mesmo depois da prévia; nenhuma cobrança da A aparece")
    void recordStaysClosed() throws Exception {
        World w = world("ACTIVE");
        BillingFixtures.charge(adminJdbc(), w.t().orgId(), w.a(), w.student(), w.inA().row(), LocalDate.of(2026, 1, 1), null, 15000, "OPEN");
        String student = "/students/" + w.student();
        String edit = "{\"name\":\"Outro Nome\",\"birthDate\":\"1990-01-01\",\"postalCode\":\"01001000\",\"street\":\"Rua\",\"number\":\"1\",\"district\":\"Centro\",\"city\":\"Cidade\",\"state\":\"SP\",\"cpf\":\"52998224725\",\"email\":\"outro@aluno.example\",\"phone\":\"11987654321\"}";
        for (int round = 0; round < 2; round++) {
            for (String path : new String[] {"", "/record", "/history", "/enrollment", "/graduations"}) status(path, send(HttpMethod.GET, student + path, null, w.adminB()), 404);
            status("editar", send(HttpMethod.PUT, student, edit, w.adminB()), 404);
            assertThat(ok(send(HttpMethod.GET, "/charges?studentId=" + w.student(), null, w.adminB()), 200).get("items")).isEmpty();
            if (round == 0) ok(post(w.student(), "/enrollment/preview", request(w.offerB()), w.adminB()), 200);
        }
    }

    @Test
    @DisplayName("#1179 CA12: Professor, Aluno e Responsável 403; sem sessão 401")
    void profiles() throws Exception {
        World w = world("ACTIVE");
        String before = written();
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN, null}) {
            AccountPrincipal who = role == null ? null : as(w.t(), role, w.b());
            int expected = role == null ? 401 : 403;
            for (String path : new String[] {"/enrollment/preview", "/enrollment/conclude", "/modalities"}) status(role + path, post(w.student(), path, request(w.offerB()), who), expected);
            status(role + " avisos", warnings(w.student(), w.offerB().klass(), who), expected);
            status(role + " comprovante", proof(w.student(), who), expected);
        }
        assertThat(written()).isEqualTo(before);
    }

    @Test
    @DisplayName("#1179: aluno novo com a segunda modalidade em unidade fora do alcance continua 403, sem gravar o aluno")
    void newStudentOutOfReach() throws Exception {
        World w = world("ACTIVE");
        String before = written();
        String person = "{\"name\":\"Pessoa Nova\",\"birthDate\":\"1990-01-01\",\"postalCode\":\"01001000\",\"street\":\"Rua\",\"number\":\"1\",\"district\":\"Centro\",\"city\":\"Cidade\","
                + "\"state\":\"SP\",\"cpf\":\"52998224725\",\"email\":\"nova@aluno.example\",\"phone\":\"11987654321\"}";
        for (Offer[] offers : new Offer[][] {{w.offerA()}, {w.offerB(), w.offerA()}}) {
            String body = request(offers);
            status("prévia", send(HttpMethod.POST, "/enrollments/preview", "{\"birthDate\":\"1990-01-01\"," + body.substring(1), w.adminB()), 403);
            status("conclusão", send(HttpMethod.POST, "/enrollments/conclude", "{\"student\":" + person + "," + body.substring(1), w.adminB()), 403);
        }
        assertThat(written()).isEqualTo(before);
    }
}
