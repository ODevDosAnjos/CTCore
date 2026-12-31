package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-MAT-01, RN-MAT-24 (#900): prévia, conclusão e comprovante de quem ainda não é aluno, e a consulta de responsável, com banco real. */
class EnrollmentNewStudentIT extends OrganizationBase {
    private static final String CPF = "52998224725", GUARDIAN = "11144477735";

    @Autowired ObjectMapper json;

    record Offer(UUID unit, UUID modality, UUID klass, UUID plan) {}

    private AccountPrincipal as(Tenant t, Role role, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@new.example");
        return p;
    }

    private Offer offer(Tenant t) {
        UUID m = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        UUID klass = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), m, EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), null));
        UUID plan = UUID.randomUUID();
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), t.unitId(), m, EnrollmentFixtures.planAgeRange(adminJdbc(), t.orgId(), plan), "P" + plan, "p" + plan);
        return new Offer(t.unitId(), m, klass, plan);
    }

    private static String modalities(Offer o) {
        return "[{\"unitId\":\"" + o.unit() + "\",\"modalityId\":\"" + o.modality() + "\",\"primaryClassId\":\"" + o.klass()
                + "\",\"otherClassIds\":[],\"planId\":\"" + o.plan() + "\"}]";
    }

    private static String person(String name, String birth, String cpf, String extra) {
        return "{\"name\":\"" + name + "\",\"birthDate\":\"" + birth + "\",\"postalCode\":\"01001000\",\"street\":\"Rua das Flores\",\"number\":\"1\","
                + "\"district\":\"Centro\",\"city\":\"Cidade\",\"state\":\"SP\",\"cpf\":" + (cpf == null ? "null" : "\"" + cpf + "\"") + extra + "}";
    }

    private static String adult(String cpf) {
        return person("Pessoa Fictícia", "1990-01-01", cpf, ",\"email\":\"" + UUID.randomUUID() + "@new.example\",\"phone\":\"11987654321\"");
    }

    private static String child() {
        return person("Criança Fictícia", "2015-01-01", null, ",\"guardians\":[{\"name\":\"Responsável Fictício\",\"cpf\":\"" + GUARDIAN
                + "\",\"email\":\"resp@new.example\",\"phone\":\"11987654322\",\"financial\":true}]");
    }

    private static String body(String student, Offer o) {
        return "{\"student\":" + student + ",\"modalities\":" + modalities(o) + ",\"units\":[]}";
    }

    private MockHttpServletResponse post(String path, String body, AccountPrincipal who) throws Exception {
        String content = "/enrollments/conclude".equals(path) ? Confirmations.body(body, post("/enrollments/preview", Confirmations.newPreview(body), who)) : body;
        return call(MockMvcRequestBuilders.post("/api/v1" + path).contentType("application/json").content(content), who).getResponse();
    }

    private JsonNode tree(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    private int rows(String table) {
        return adminJdbc().queryForObject("select count(*) from " + table, Integer.class);
    }

    private int saved() {
        return rows("student") + rows("enrollment") + rows("charge") + rows("student_guardian");
    }

    @Test
    @DisplayName("CA5: prévia sem gravar; a conclusão cria aluno, matrícula e primeira cobrança, unidade da primeira modalidade e apaga o rascunho")
    void concludes() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        Offer o = offer(t);
        adminJdbc().update("insert into enrollment_draft (organization_id, cpf, step, data, updated_at, updated_by) values (?, ?, 'SUMMARY', '{}'::jsonb, now(), ?)",
                t.orgId(), CPF, c.accountId());

        var preview = tree(post("/enrollments/preview", "{\"birthDate\":\"1990-01-01\",\"modalities\":" + modalities(o) + ",\"units\":[]}", c), 200);
        assertThat(preview.at("/modalities/0/monthlyCents").asLong()).isEqualTo(20000);
        assertThat(saved()).isZero();

        var done = tree(post("/enrollments/conclude", body(adult(CPF), o), c), 201);
        assertThat(done.get("inviteStatus").asText()).isEqualTo("SENT");
        assertThat(rows("student s join account a on a.id = s.account_id and a.email = s.email")).isEqualTo(1);
        assertThat(rows("student")).isEqualTo(1);
        assertThat(rows("enrollment")).isEqualTo(1);
        assertThat(rows("charge")).isPositive();
        assertThat(rows("enrollment_draft")).isZero();
        assertThat(adminJdbc().queryForObject("select id::text || registered_unit_id::text from student", String.class))
                .isEqualTo(done.get("studentId").asText() + t.unitId());

        var again = tree(post("/enrollments/conclude", body(adult(CPF), o), c), 409);
        assertThat(again.toString()).contains("STUDENT_CPF_EXISTS");
        assertThat(rows("student")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA6: erro em qualquer parte não deixa aluno, matrícula nem cobrança e o rascunho continua")
    void allOrNothing() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        Offer o = offer(t);
        adminJdbc().update("insert into enrollment_draft (organization_id, cpf, step, data, updated_at, updated_by) values (?, ?, 'SUMMARY', '{}'::jsonb, now(), ?)",
                t.orgId(), CPF, c.accountId());
        UUID otherPlan = UUID.randomUUID();
        tree(post("/enrollments/conclude", body(adult(CPF), new Offer(o.unit(), o.modality(), o.klass(), otherPlan)), c), 404);

        UUID range = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, 'Infantil', 'infantil-x', 0, 12)", range, t.orgId());
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, o.klass());
        assertThat(tree(post("/enrollments/conclude", body(adult(CPF), o), c), 409).toString()).contains("AGE_RANGE_NOT_CONFIRMED", "primaryClassId", "faixa 0 a 12");
        JsonNode warned = tree(post("/enrollments/preview", "{\"birthDate\":\"1990-01-01\",\"modalities\":" + modalities(o) + "}", c), 200);
        assertThat(warned.at("/ageWarnings/0/classId").asText()).isEqualTo(o.klass().toString());
        adminJdbc().update("update training_class set age_range_id = null where id = ?", o.klass());

        adminJdbc().update("update organization_modality set graduation_enabled = true, require_origin_proof = true where organization_id = ?", t.orgId());
        UUID level = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, 0, 'Branca', '#FFFFFF', 4, false)",
                level, t.orgId(), o.modality());
        String withOrigin = body(adult(CPF), o).replace("\"otherClassIds\":[]", "\"otherClassIds\":[],\"origin\":{\"levelId\":\"" + level + "\",\"degree\":0}");
        assertThat(tree(post("/enrollments/conclude", withOrigin, c), 422).toString()).contains("proofKey");
        assertThat(saved()).isZero();
        assertThat(rows("enrollment_draft")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-MAT-23: aluno novo fora da faixa entra com a confirmação do aviso da prévia, e a auditoria a guarda")
    void confirmedAgeRange() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        Offer o = offer(t);
        UUID range = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, 'Infantil', 'infantil-y', 0, 12)", range, t.orgId());
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, o.klass());
        var warning = tree(post("/enrollments/preview", "{\"birthDate\":\"1990-01-01\",\"modalities\":" + modalities(o) + "}", c), 200).at("/ageWarnings/0");

        String confirmed = body(adult(CPF), o).replace("\"otherClassIds\":[]", "\"otherClassIds\":[],\"ageConfirmations\":[" + warning + "]");
        tree(post("/enrollments/conclude", confirmed, c), 201);
        assertThat(rows("enrollment_modality")).isEqualTo(1);
        assertThat(rows("audit_log where action = 'student.modality_added' and after_data -> 'ageRangeConfirmed' -> 0 ->> 'classId' = '" + o.klass() + "'")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA7: sem CPF, nome e nascimento iguais pedem confirmação; o responsável é criado uma vez só")
    void possibleDuplicate() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        Offer o = offer(t);
        assertThat(tree(post("/enrollments/conclude", body(child(), o), c), 201).get("inviteStatus").asText()).isEqualTo("MINOR");
        assertThat(tree(post("/enrollments/conclude", body(child(), o), c), 409).toString()).contains("STUDENT_POSSIBLE_DUPLICATE");
        tree(post("/enrollments/conclude", body(child().replace("\"name\":\"Criança Fictícia\"", "\"name\":\"Criança Fictícia\",\"confirmDuplicate\":true"), o), c), 201);
        assertThat(rows("student")).isEqualTo(2);
        assertThat(rows("guardian")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA8: Professor, Aluno e Responsável 403; Administrador fora do alcance não conclui nem faz prévia; organização B não usa unidade, turma ou plano de A")
    void isolation() throws Exception {
        var t = tenant();
        var other = tenant();
        Offer o = offer(t);
        String preview = "{\"birthDate\":\"1990-01-01\",\"modalities\":" + modalities(o) + "}";
        var proof = new MockMultipartFile("file", "a.png", "image/png", new byte[] {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 1});
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var p = as(t, role, t.unitId());
            assertThat(post("/enrollments/preview", preview, p).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(post("/enrollments/conclude", body(adult(CPF), o), p).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(call(MockMvcRequestBuilders.multipart("/api/v1/enrollments/origin-proof").file(proof), p).getResponse().getStatus()).isEqualTo(403);
            assertThat(call(MockMvcRequestBuilders.get("/api/v1/guardians/lookup").param("cpf", GUARDIAN), p).getResponse().getStatus()).isEqualTo(403);
        }
        var far = as(t, Role.ADMINISTRATOR, UUID.randomUUID());
        assertThat(post("/enrollments/preview", preview, far).getStatus()).isEqualTo(403);
        assertThat(post("/enrollments/conclude", body(adult(CPF), o), far).getStatus()).isEqualTo(403);
        var b = as(other, Role.COORDINATOR, other.unitId());
        assertThat(post("/enrollments/preview", preview, b).getStatus()).isEqualTo(404);
        assertThat(post("/enrollments/conclude", body(adult(CPF), o), b).getStatus()).isEqualTo(404);
        assertThat(saved()).isZero();

        var stored = tree(call(MockMvcRequestBuilders.multipart("/api/v1/enrollments/origin-proof").file(proof), as(t, Role.COORDINATOR, t.unitId())).getResponse(), 201);
        assertThat(stored.get("proofKey").asText()).startsWith("origin-proof-new-");
    }

    private static String withoutAddress(String body) {
        return body.replace("\"postalCode\":\"01001000\",\"street\":\"Rua das Flores\",\"number\":\"1\",", "")
                .replace("\"district\":\"Centro\",\"city\":\"Cidade\",\"state\":\"SP\",", "");
    }

    private static String sibling(String name) {
        return child().replace("Criança Fictícia", name);
    }

    private JsonNode lookup(AccountPrincipal who) throws Exception {
        return tree(call(MockMvcRequestBuilders.get("/api/v1/guardians/lookup").param("cpf", GUARDIAN), who).getResponse(), 200);
    }

    @Test
    @DisplayName("Issue 1292: \"mesmo endereço\" vem do aluno que tem endereço; sem nenhum, o endereço é nulo e o contato continua só no alcance")
    void guardianLookupWithoutAddress() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        Offer o = offer(t);
        tree(post("/enrollments/conclude", body(withoutAddress(sibling("Criança Um")), o), c), 201);
        JsonNode none = lookup(c);
        assertThat(none.get("address").isNull()).as(none.toString()).isTrue();
        assertThat(none.get("email").asText()).isEqualTo("resp@new.example");
        assertThat(none.get("phone").asText()).isEqualTo("11987654322");
        var far = lookup(as(t, Role.ADMINISTRATOR, UUID.randomUUID()));
        assertThat(far.get("name").asText()).isEqualTo("Responsável Fictício");
        assertThat(far.get("email").isNull() && far.get("phone").isNull() && far.get("address").isNull()).isTrue();

        // o mais novo sem endereço não esconde o do irmão que tem
        tree(post("/enrollments/conclude", body(sibling("Criança Dois"), o), c), 201);
        tree(post("/enrollments/conclude", body(withoutAddress(sibling("Criança Três")), o), c), 201);
        assertThat(lookup(c).at("/address/street").asText()).isEqualTo("Rua das Flores");
    }

    @Test
    @DisplayName("Issue 1292: matrícula sem endereço vai até o termo aceito no portal e o recibo, sem \"null\" nem vírgula solta")
    void enrollmentWithoutAddressUntilReceipt() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        Offer o = offer(t);
        adminJdbc().update("insert into terms_version (id, organization_id, kind, version, body, reaccept, published_by_account_id) values (?, ?, 'ENROLLMENT', 9, ?, true, ?)",
                UUID.randomUUID(), t.orgId(), "Texto do termo de teste, com mais de vinte caracteres.", c.accountId());

        UUID student = UUID.fromString(tree(post("/enrollments/conclude", body(withoutAddress(adult(CPF)), o), c), 201).get("studentId").asText());
        assertThat(adminJdbc().queryForObject("select count(*) from student where id = ? and postal_code is null and street is null and state is null", Integer.class, student))
                .isEqualTo(1);
        var list = tree(call(MockMvcRequestBuilders.get("/api/v1/students"), c).getResponse(), 200);
        assertThat(list.at("/items/0/seals").toString()).doesNotContain("INCOMPLETE_REGISTRATION");

        UUID account = adminJdbc().queryForObject("select account_id from student where id = ?", UUID.class, student);
        var portal = new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.STUDENT, Set.of());
        var term = tree(call(MockMvcRequestBuilders.get("/api/v1/portal/term"), portal).getResponse(), 200).at("/0/term");
        assertThat(term.get("body").asText()).contains("Endereço: não informado").doesNotContain("null").doesNotContain(", ,").doesNotContain(",\n");
        tree(post("/portal/students/" + student + "/term-acceptance", "{\"version\":9,\"imageUse\":false,\"hash\":\"" + term.get("hash").asText() + "\"}", portal), 201);

        UUID charge = adminJdbc().queryForObject("select id from charge where student_id = ? order by due_on limit 1", UUID.class, student);
        String code = tree(post("/charges/" + charge + "/payments", "{\"method\":\"PIX_KEY\"}", c), 201).at("/receipt/code").asText();
        var pdf = mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/receipts/" + code + "/pdf").secure(true)).andReturn().getResponse();
        assertThat(pdf.getStatus()).isEqualTo(200);
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdf.getContentAsByteArray())) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            assertThat(text).contains("Pessoa Fictícia").doesNotContain("null").doesNotContain(", ,");
            assertThat(text.strip().lines()).noneMatch(line -> line.isBlank() || line.strip().equals(",") || line.strip().endsWith(","));
        }
    }

    @Test
    @DisplayName("CA11: responsável já cadastrado devolve nome, e-mail, celular e endereço só com aluno dele no alcance")
    void guardianLookup() throws Exception {
        var t = tenant();
        var c = as(t, Role.COORDINATOR, t.unitId());
        Offer o = offer(t);
        tree(post("/enrollments/conclude", body(child(), o), c), 201);

        var seen = tree(call(MockMvcRequestBuilders.get("/api/v1/guardians/lookup").param("cpf", GUARDIAN), c).getResponse(), 200);
        assertThat(seen.get("name").asText()).isEqualTo("Responsável Fictício");
        assertThat(seen.get("email").asText()).isEqualTo("resp@new.example");
        assertThat(seen.at("/address/street").asText()).isEqualTo("Rua das Flores");
        var far = tree(call(MockMvcRequestBuilders.get("/api/v1/guardians/lookup").param("cpf", GUARDIAN), as(t, Role.ADMINISTRATOR, UUID.randomUUID())).getResponse(), 200);
        assertThat(far.get("name").asText()).isEqualTo("Responsável Fictício");
        assertThat(far.get("email").isNull() && far.get("phone").isNull() && far.get("address").isNull()).isTrue();
        var other = tenant();
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/guardians/lookup").param("cpf", GUARDIAN), as(other, Role.COORDINATOR, other.unitId())).getResponse()
                .getStatus()).isEqualTo(404);
    }
}
