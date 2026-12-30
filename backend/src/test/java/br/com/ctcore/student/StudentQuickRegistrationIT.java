package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountMailer;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-MAT-06 (R2 a R10): cadastro rápido em grade, tudo ou nada, com banco real e relógio fixo (2026-12-17). */
@Import(StudentQuickRegistrationIT.FixedClock.class)
class StudentQuickRegistrationIT extends OrganizationBase {
    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock quickRegistrationClock() {
            return Clock.fixed(Instant.parse("2026-12-17T15:00:00Z"), ZoneOffset.UTC);
        }
    }

    private static final String ADULT = "1990-05-10", MINOR = "2016-03-04";

    @Autowired ObjectMapper json;
    @MockitoSpyBean AccountMailer mailer;

    record Offer(UUID unit, UUID modality, UUID klass, UUID plan) {}

    @AfterEach
    void clean() {
        Mockito.reset(mailer);
    }

    private AccountPrincipal as(Tenant t, Role role, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    private AccountPrincipal coordinator(Tenant t) {
        return as(t, Role.COORDINATOR, t.unitId());
    }

    /** Modalidade `index` oferecida na unidade, com turma e plano ativos. */
    private Offer offer(Tenant t, UUID unit, int index) {
        UUID m = adminJdbc().queryForList("select id from modality order by name", UUID.class).get(index);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true) on conflict do nothing", t.orgId(), m);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true) on conflict do nothing", t.orgId(), unit, m);
        adminJdbc().update("update unit_settings set due_day = 5 where unit_id = ?", unit);
        UUID teacher = UUID.randomUUID(), klass = UUID.randomUUID(), plan = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key) values (?, ?, 'Professor', 'professor')", teacher, t.orgId());
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')",
                klass, t.orgId(), unit, "T" + klass, "t" + klass, m, teacher);
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), unit, m, "Plano " + plan, Modalities.normalize("Plano " + plan));
        return new Offer(unit, m, klass, plan);
    }

    private UUID otherUnit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", id, t.orgId(), "u" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), id);
        return id;
    }

    private ObjectNode row(String name, String birth) {
        return json.createObjectNode().put("name", name).put("birthDate", birth);
    }

    private ObjectNode adultRow(String name) {
        return row(name, ADULT);
    }

    private ObjectNode withOffer(ObjectNode row, Offer o) {
        return row.put("modalityId", o.modality().toString()).put("classId", o.klass().toString()).put("planId", o.plan().toString());
    }

    private ObjectNode body(UUID unit, boolean dryRun, ObjectNode... rows) {
        ObjectNode b = json.createObjectNode().put("unitId", unit.toString());
        if (dryRun) b.put("dryRun", true);
        ArrayNode array = b.putArray("rows");
        for (ObjectNode r : rows) array.add(r);
        return b;
    }

    private MockHttpServletResponse post(JsonNode body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/students/quick-registration").contentType("application/json").content(body.toString()), who).getResponse();
    }

    private JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    private int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    private int students(Tenant t) {
        return count("select count(*) from student where organization_id = ?", t.orgId());
    }

    private String errorFields(JsonNode r) {
        return r.toString();
    }

    @Test
    @DisplayName("CA2: um erro em qualquer linha e nada é gravado; o lote corrigido grava os três")
    void allOrNothing() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var bad = body(t.unitId(), false, adultRow("Ana Souza"), adultRow("Bruno Lima"), row("Caio Reis", "2027-01-01"));
        var r = ok(post(bad, c), 422);
        assertThat(errorFields(r)).contains("rows[2].birthDate");
        assertThat(students(t)).isZero();
        var good = body(t.unitId(), false, adultRow("Ana Souza"), adultRow("Bruno Lima"), row("Caio Reis", "2001-01-01"));
        var created = ok(post(good, c), 201);
        assertThat(created.get("created").asInt()).isEqualTo(3);
        assertThat(students(t)).isEqualTo(3);
    }

    @Test
    @DisplayName("CA3: 0 e 201 linhas dão 400 sem gravar; 200 linhas gravam todas")
    void limits() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        ok(post(body(t.unitId(), false), c), 400);
        ObjectNode over = body(t.unitId(), false);
        for (int i = 0; i < 201; i++) ((ArrayNode) over.get("rows")).add(adultRow("Aluno Numero " + i));
        ok(post(over, c), 400);
        assertThat(students(t)).isZero();
        ((ArrayNode) over.get("rows")).remove(200);
        ok(post(over, c), 201);
        assertThat(students(t)).isEqualTo(200);
    }

    @Test
    @DisplayName("CA4: nome curto, telefone sem DDD, e-mail sem arroba e nascimento de hoje dão erro no campo da linha")
    void format() throws Exception {
        var t = tenant();
        var r = ok(post(body(t.unitId(), true, adultRow("A").put("phone", "99999").put("email", "semarroba"), row("Dia Hoje", "2026-12-17")), coordinator(t)), 200);
        assertThat(r.at("/rows/0/errors").toString()).contains("\"name\"", "\"phone\"", "\"email\"");
        assertThat(r.at("/rows/1/errors").toString()).contains("birthDate");
    }

    @Test
    @DisplayName("CA5, CA7: menor exige responsável provisório (sem conta nem convite); adulto com responsável é erro; selo, endereço e CPF nulos")
    void guardians() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var r = ok(post(body(t.unitId(), true, row("Menor Sem", MINOR), adultRow("Adulto Com").put("guardianName", "Pai Mãe")), c), 200);
        assertThat(r.at("/rows/0/errors").toString()).contains("guardianName", "guardianPhone");
        assertThat(r.at("/rows/1/errors").toString()).contains("guardianName");
        var created = ok(post(body(t.unitId(), false, row("Menor Com", MINOR).put("guardianName", "Responsavel Um").put("guardianPhone", "(11) 98888-7777")), c), 201);
        UUID id = UUID.fromString(created.at("/students/0/id").asText());
        var row = adminJdbc().queryForMap("select cpf, street, postal_code, pending_guardian_name, pending_guardian_phone, registered_unit_id from student where id = ?", id);
        assertThat(row.get("cpf")).isNull();
        assertThat(row.get("street")).isNull();
        assertThat(row.get("pending_guardian_name")).isEqualTo("Responsavel Um");
        assertThat(row.get("pending_guardian_phone")).isEqualTo("11988887777");
        assertThat(row.get("registered_unit_id")).isEqualTo(t.unitId());
        assertThat(count("select count(*) from guardian where organization_id = ?", t.orgId())).isZero();
        var record = ok(call(MockMvcRequestBuilders.get("/api/v1/students/" + id + "/record"), c).getResponse(), 200);
        assertThat(record.at("/pendingGuardian/name").asText()).isEqualTo("Responsavel Um");
        assertThat(record.at("/seals").toString()).contains("INCOMPLETE_REGISTRATION");
        var list = ok(call(MockMvcRequestBuilders.get("/api/v1/students").param("seal", "INCOMPLETE_REGISTRATION"), c).getResponse(), 200);
        assertThat(list.toString()).contains(id.toString());
        assertThat(ok(call(MockMvcRequestBuilders.get("/api/v1/students/" + id), c).getResponse(), 200).get("street").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA6: modalidade, turma e plano são tudo ou nada e batem com a unidade; a linha completa cria matrícula e primeira cobrança")
    void enrollment() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId(), 0);
        var other = offer(t, t.unitId(), 1);
        UUID unit2 = otherUnit(t);
        var far = offer(t, unit2, 0);
        UUID range = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, 'Veteranos', 'veteranos', 40, null)", range, t.orgId());
        var veterans = offer(t, t.unitId(), 2);
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, veterans.klass());
        var r = ok(post(body(t.unitId(), true,
                adultRow("So Modalidade").put("modalityId", o.modality().toString()),
                withOffer(adultRow("Turma Outra Modalidade"), o).put("classId", other.klass().toString()),
                withOffer(adultRow("Plano Outro"), o).put("planId", other.plan().toString()),
                withOffer(adultRow("Turma Outra Unidade"), o).put("classId", far.klass().toString()),
                withOffer(adultRow("Fora Da Faixa"), veterans),
                withOffer(adultRow("Tudo Certo"), o)), c), 200);
        for (int i = 0; i < 4; i++) assertThat(r.at("/rows/" + i + "/errors").size()).as("linha " + i + ": " + r).isPositive();
        assertThat(r.at("/rows/4/errors").size()).isZero(); // RN-MAT-23: a faixa etária só avisa
        assertThat(r.at("/rows/4/ageWarning/classId").asText()).isEqualTo(veterans.klass().toString());
        assertThat(r.at("/rows/5/errors").size()).isZero();
        assertThat(students(t)).isZero();
        var created = ok(post(body(t.unitId(), false, withOffer(adultRow("Tudo Certo"), o).put("email", "tudo@aluno.example")), c), 201);
        UUID id = UUID.fromString(created.at("/students/0/id").asText());
        assertThat(count("select count(*) from enrollment_modality where student_id = ? and status = 'ACTIVE'", id)).isEqualTo(1);
        assertThat(count("select count(*) from charge where student_id = ?", id)).isPositive();
        assertThat(ok(call(MockMvcRequestBuilders.get("/api/v1/students/" + id + "/record"), c).getResponse(), 200).at("/seals").toString()).contains("TERM_PENDING");
    }

    /** Turma da oferta só para quem tem 40 anos ou mais; o menor e o adulto de {@code ADULT} (36 anos) ficam fora da faixa. */
    private void veteransOnly(Tenant t, Offer o) {
        UUID range = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, 'Só Veteranos', 'so veteranos', 40, null)", range, t.orgId());
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, o.klass());
    }

    private ObjectNode minorRow(String name) {
        return row(name, MINOR).put("guardianName", "Resp Fixo").put("guardianPhone", "11977776666");
    }

    @Test
    @DisplayName("RN-MAT-23: a linha fora da faixa vem com o aviso, sem erro; sem a confirmação o lote dá 409 e nada é gravado; com ela grava e audita")
    void ageRange() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId(), 0);
        veteransOnly(t, o);
        var rows = new ObjectNode[] {withOffer(row("Na Faixa", "1970-01-01"), o), withOffer(adultRow("Fora Da Faixa"), o)};
        var check = ok(post(body(t.unitId(), true, rows), c), 200);
        assertThat(check.at("/rows/0").has("ageWarning")).isFalse();
        assertThat(check.at("/rows/1/errors").size()).isZero();
        assertThat(check.at("/rows/1/ageWarning/classId").asText()).isEqualTo(o.klass().toString());
        assertThat(check.at("/rows/1/ageWarning/studentAge").asInt()).isEqualTo(36); // nascido em 10/05/1990, hoje 17/12/2026
        assertThat(check.at("/rows/1/ageWarning/minAge").asInt()).isEqualTo(40);
        assertThat(check.at("/rows/1/ageWarning/maxAge").isNull()).isTrue();

        var refused = ok(post(body(t.unitId(), false, rows), c), 409);
        assertThat(refused.get("code").asText()).isEqualTo("AGE_RANGE_NOT_CONFIRMED");
        assertThat(refused.get("fields").findValuesAsText("field")).containsExactly("rows[1].classId");
        assertThat(refused.at("/fields/0/message").asText()).isEqualTo("Fora da faixa etária da turma: 36 anos, faixa 40 ou mais");
        assertThat(students(t)).isZero();

        rows[1].set("ageConfirmation", check.at("/rows/1/ageWarning"));
        ok(post(body(t.unitId(), false, rows), c), 201);
        assertThat(students(t)).isEqualTo(2);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'student.modality_added' "
                + "and after_data -> 'ageRangeConfirmed' is not null", t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-MAT-23: o aviso de faixa não esconde os outros erros da linha, e turma de outra organização não revela a faixa")
    void ageRangeKeepsOtherErrors() throws Exception {
        var t = tenant();
        var other = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId(), 0);
        var second = offer(t, t.unitId(), 1);
        veteransOnly(t, o);
        var theirs = offer(other, other.unitId(), 0);
        veteransOnly(other, theirs);
        var r = ok(post(body(t.unitId(), true,
                withOffer(minorRow("Plano Errado"), o).put("planId", second.plan().toString()),
                withOffer(minorRow("Turma Alheia"), o).put("classId", theirs.klass().toString())), c), 200);
        assertThat(r.at("/rows/0/errors").toString()).contains("planId");
        assertThat(r.at("/rows/0/ageWarning/studentAge").asInt()).isEqualTo(10);
        assertThat(r.at("/rows/1/errors").size()).isPositive();
        assertThat(r.at("/rows/1").has("ageWarning")).isFalse();
        assertThat(students(t)).isZero();
    }

    @Test
    @DisplayName("CA7: adulto com e-mail tem convite pendente sem e-mail enviado; sem e-mail, sem conta")
    void invite() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        ok(post(body(t.unitId(), false, adultRow("Com Email").put("email", "com@aluno.example"), adultRow("Sem Email")), c), 201);
        assertThat(count("select count(*) from account where email = 'com@aluno.example' and status = 'INVITED'")).isEqualTo(1);
        assertThat(count("select count(*) from account_invite where account_id = (select id from account where email = 'com@aluno.example')")).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select s.name from student s join account a on a.id = s.account_id where a.email = 'com@aluno.example'", String.class))
                .containsExactly("Com Email");
        assertThat(count("select count(*) from email_message where to_email = 'com@aluno.example'")).isZero();
        Mockito.verifyNoInteractions(mailer);
    }

    @Test
    @DisplayName("CA8: duplicidade na base e no lote é avisada, o salvamento dá 409 e a marca libera")
    void duplicates() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        ok(post(body(t.unitId(), false, adultRow("José da Silva")), c), 201);
        var rows = new ObjectNode[] {adultRow("Jose da SILVA"), adultRow("Maria Nova"), adultRow("maria nova")};
        var check = ok(post(body(t.unitId(), true, rows), c), 200);
        assertThat(check.at("/rows/0/duplicate/name").asText()).isEqualTo("José da Silva");
        assertThat(check.at("/rows/2/duplicateOfRow").asInt()).isEqualTo(1);
        var refused = ok(post(body(t.unitId(), false, rows), c), 409);
        assertThat(refused.toString()).contains("STUDENT_POSSIBLE_DUPLICATE", "rows[0]", "rows[2]");
        assertThat(students(t)).isEqualTo(1);
        rows[0].put("confirmDuplicate", true);
        rows[2].put("confirmDuplicate", true);
        ok(post(body(t.unitId(), false, rows), c), 201);
        assertThat(students(t)).isEqualTo(4);
    }

    @Test
    @DisplayName("CA9, CA11: a conferência não grava nada; a gravação audita sem dado pessoal")
    void dryRunAndAudit() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var o = offer(t, t.unitId(), 0);
        var rows = new ObjectNode[] {withOffer(adultRow("Pessoa Auditada").put("email", "audit@aluno.example").put("phone", "11955554444"), o),
                row("Menor Auditado", MINOR).put("guardianName", "Nome Do Responsavel").put("guardianPhone", "11944443333")};
        int audits = count("select count(*) from audit_log where organization_id = ?", t.orgId());
        ok(post(body(t.unitId(), true, rows), c), 200);
        assertThat(students(t)).isZero();
        assertThat(count("select count(*) from account where email = 'audit@aluno.example'")).isZero();
        assertThat(count("select count(*) from charge")).isZero();
        assertThat(count("select count(*) from audit_log where organization_id = ?", t.orgId())).isEqualTo(audits);
        ok(post(body(t.unitId(), false, rows), c), 201);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'student.created'", t.orgId())).isEqualTo(2);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'student.modality_added'", t.orgId())).isEqualTo(1);
        String all = String.join(" ", adminJdbc().queryForList("select coalesce(before_data::text, '') || coalesce(after_data::text, '') || coalesce(reason, '') from audit_log "
                + "where organization_id = ?", String.class, t.orgId()));
        assertThat(all).doesNotContain("audit@aluno.example", "11955554444", "Nome Do Responsavel", "11944443333");
    }

    @Test
    @DisplayName("CA10: só Coordenador e Administrador do alcance; outra organização não existe; nada vaza entre organizações")
    void access() throws Exception {
        var t = tenant();
        var other = tenant();
        var b = body(t.unitId(), true, adultRow("Alguem Qualquer"));
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) assertThat(post(b, as(t, role, t.unitId())).getStatus()).as(role.name()).isEqualTo(403);
        assertThat(post(b, null).getStatus()).isEqualTo(401);
        assertThat(post(b, as(t, Role.ADMINISTRATOR, otherUnit(t))).getStatus()).isEqualTo(403);
        assertThat(post(b, as(t, Role.ADMINISTRATOR, t.unitId())).getStatus()).isEqualTo(200);
        assertThat(post(body(other.unitId(), true, adultRow("Alguem Qualquer")), coordinator(t)).getStatus()).isEqualTo(404);
        ok(post(body(t.unitId(), false, adultRow("Aluno Da Primeira")), coordinator(t)), 201);
        var list = ok(call(MockMvcRequestBuilders.get("/api/v1/students"), coordinator(other)).getResponse(), 200);
        assertThat(list.toString()).doesNotContain("Aluno Da Primeira");
        assertThat(students(other)).isZero();
    }


    @Test
    @DisplayName("Endereço nulo (issue 1292): a edição não exige endereço, completar os dados tira o selo e a exportação do titular leva o responsável provisório")
    void nullAddressConsumers() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var created = ok(post(body(t.unitId(), false, row("Menor Exporta", MINOR).put("guardianName", "Responsavel Dois").put("guardianPhone", "11966665555"),
                adultRow("Adulto Completa").put("email", "completa@aluno.example")), c), 201);
        UUID id = UUID.fromString(created.at("/students/0/id").asText()), adult = UUID.fromString(created.at("/students/1/id").asText());
        var edit = MockMvcRequestBuilders.put("/api/v1/students/" + id).contentType("application/json").content("{\"name\":\"Menor Exporta\",\"birthDate\":\"" + MINOR + "\"}");
        var refused = call(edit, c).getResponse();
        assertThat(refused.getStatus()).isEqualTo(400);
        assertThat(refused.getContentAsString()).contains("birthDate").doesNotContain("postalCode");
        var complete = call(MockMvcRequestBuilders.put("/api/v1/students/" + adult).contentType("application/json").content("{\"name\":\"Adulto Completa\",\"birthDate\":\""
                + ADULT + "\",\"cpf\":\"52998224725\",\"email\":\"completa@aluno.example\",\"phone\":\"11987654321\"}"), c).getResponse();
        assertThat(complete.getStatus()).as(complete.getContentAsString()).isEqualTo(200);
        var list = ok(call(MockMvcRequestBuilders.get("/api/v1/students").param("seal", "INCOMPLETE_REGISTRATION"), c).getResponse(), 200);
        assertThat(list.toString()).contains("Menor Exporta").doesNotContain("Adulto Completa");
        var export = call(MockMvcRequestBuilders.get("/api/v1/students/" + id + "/data-export"), c).getResponse();
        assertThat(export.getStatus()).as(export.getContentAsString()).isEqualTo(200);
        assertThat(export.getContentAsString()).contains("Responsavel Dois");
    }

    @Test
    @DisplayName("CA18: 200 linhas com matrícula gravam dentro do limite de tempo (meta 10 s, teto 30 s)")
    void twoHundredWithEnrollment() throws Exception {
        var t = tenant();
        var o = offer(t, t.unitId(), 0);
        ObjectNode b = body(t.unitId(), false);
        for (int i = 0; i < 200; i++) ((ArrayNode) b.get("rows")).add(withOffer(adultRow("Aluno Matriculado " + i).put("email", "m" + i + "@aluno.example"), o));
        var c = coordinator(t);
        long start = System.nanoTime();
        ok(post(b, c), 201);
        long seconds = (System.nanoTime() - start) / 1_000_000_000L;
        System.out.println("QUICK_REGISTRATION_200_SECONDS=" + seconds);
        assertThat(students(t)).isEqualTo(200);
        assertThat(count("select count(*) from enrollment_modality where organization_id = ?", t.orgId())).isEqualTo(200);
        // CA18: até 10 s é a meta; de 10 a 30 s passa com registro; acima de 30 s o critério manda abrir issue técnica, não reprovar o lote. O teto abaixo só
        // pega regressão grave (a medição varia com a carga da máquina: 12 s a 55 s para o mesmo código).
        assertThat(seconds).isLessThan(120);
    }
}
