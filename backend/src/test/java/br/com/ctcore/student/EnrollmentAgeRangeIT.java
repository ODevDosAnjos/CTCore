package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-MAT-23 (issue 1281): a faixa etária da turma só avisa. Sem a confirmação do que a gestão viu (turma, idade e faixa), a conclusão, a adição de
 * modalidade, a troca de turma e a transferência dão 409 e nada é gravado; com ela, gravam e a auditoria guarda quem confirmou. Hoje é 16/12/2026.
 */
@Import(PortalClock.class)
class EnrollmentAgeRangeIT extends OrganizationBase {
    private static final LocalDate ADULT = LocalDate.of(1990, 1, 1); // 36 anos

    @Autowired ObjectMapper json;

    record Offer(UUID unit, UUID modality, UUID free, UUID kids, UUID adults, UUID plan) {}

    private AccountPrincipal as(Tenant t, Role role, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@draft.example");
        return p;
    }

    private AccountPrincipal admin(Tenant t, UUID... units) {
        return as(t, Role.ADMINISTRATOR, units);
    }

    private UUID range(Tenant t, int min, Integer max) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, ?, ?, ?, ?)", id, t.orgId(), "Faixa " + id,
                "faixa " + id, min, max);
        return id;
    }

    private UUID klass(Tenant t, UUID unit, UUID modality, UUID range) {
        UUID id = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), unit, modality, EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), null));
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, id);
        return id;
    }

    /** Na unidade: turma sem faixa, turma infantil (0 a 12) e turma adulta (18 sem teto), e um plano ativo. */
    private Offer offer(Tenant t, UUID unit, UUID modality) {
        UUID plan = UUID.randomUUID();
        Offer o = new Offer(unit, modality, klass(t, unit, modality, null), klass(t, unit, modality, range(t, 0, 12)), klass(t, unit, modality, range(t, 18, null)), plan);
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), unit, modality, EnrollmentFixtures.planAgeRange(adminJdbc(), t.orgId(), plan), "P" + plan, "p" + plan);
        return o;
    }

    private UUID secondUnit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", id, t.orgId(), "u" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), id);
        return id;
    }

    private UUID student(Tenant t, LocalDate birth) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Fictício', 'aluno ficticio', ?, '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, t.orgId(), t.unitId(), birth);
        return id;
    }

    /** O que a gestão viu e confirma (RN-MAT-23). */
    private static String confirmation(UUID klass, int age, int min, Integer max) {
        return "{\"classId\":\"" + klass + "\",\"studentAge\":" + age + ",\"minAge\":" + min + ",\"maxAge\":" + max + "}";
    }

    private static String modality(Offer o, UUID primary, UUID other, String... confirmations) {
        return "{\"unitId\":\"" + o.unit() + "\",\"modalityId\":\"" + o.modality() + "\",\"primaryClassId\":\"" + primary + "\",\"otherClassIds\":["
                + (other == null ? "" : "\"" + other + "\"") + "],\"planId\":\"" + o.plan() + "\",\"ageConfirmations\":[" + String.join(",", confirmations) + "]}";
    }

    private static String enrollment(String modality) {
        return "{\"modalities\":[" + modality + "],\"units\":[]}";
    }

    private static String change(UUID primary, UUID other, String... confirmations) {
        return "{\"primaryClassId\":\"" + primary + "\",\"otherClassIds\":[" + (other == null ? "" : "\"" + other + "\"") + "],\"ageConfirmations\":["
                + String.join(",", confirmations) + "]}";
    }

    private static String transfer(Offer to, UUID primary, UUID other, String... confirmations) {
        return "{\"unitId\":\"" + to.unit() + "\",\"planId\":\"" + to.plan() + "\",\"primaryClassId\":\"" + primary + "\",\"otherClassIds\":["
                + (other == null ? "" : "\"" + other + "\"") + "],\"ageConfirmations\":[" + String.join(",", confirmations) + "]}";
    }

    private MockHttpServletResponse post(String path, String body, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.post(path), body, who);
    }

    private MockHttpServletResponse put(String path, String body, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.put(path), body, who);
    }

    private MockHttpServletResponse send(MockHttpServletRequestBuilder request, String body, AccountPrincipal who) throws Exception {
        return call(request.contentType("application/json").content(body), who).getResponse();
    }

    private JsonNode ok(MockHttpServletResponse r, int status) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        return json.readTree(r.getContentAsString());
    }

    /** 409 com o código próprio e, em cada campo, o texto do aviso. */
    private void unconfirmed(MockHttpServletResponse r, String field, String message) throws Exception {
        JsonNode body = ok(r, 409);
        assertThat(body.get("code").asText()).isEqualTo("AGE_RANGE_NOT_CONFIRMED");
        assertThat(body.get("fields").findValuesAsText("field")).contains(field);
        assertThat(body.get("fields").findValuesAsText("message")).contains(message);
    }

    private int rows(String table) {
        return adminJdbc().queryForObject("select count(*) from " + table, Integer.class);
    }

    /** Os registros da ação com a faixa confirmada: JSON de {@code ageRangeConfirmed}, ou nulo quando a auditoria não o leva. */
    private List<String> audited(String action, UUID student) {
        return adminJdbc().queryForList("select after_data -> 'ageRangeConfirmed' from audit_log where action = ? and entity_id = ?", String.class, action,
                student.toString());
    }

    private List<UUID> authors(String action, UUID student) {
        return adminJdbc().queryForList("select actor_id from audit_log where action = ? and entity_id = ?", UUID.class, action, student.toString());
    }

    private static final String KIDS = "Fora da faixa etária da turma: 36 anos, faixa 0 a 12";

    @Test
    @DisplayName("RN-MAT-23: conclusão e adição sem a confirmação dão 409 e nada é gravado; a prévia devolve o aviso; com a confirmação gravam e a auditoria guarda quem confirmou")
    void enrollment() throws Exception {
        var t = tenant();
        var a = admin(t, t.unitId());
        Offer o = offer(t, t.unitId(), EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0));
        Offer second = offer(t, t.unitId(), EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 1));
        UUID adult = student(t, ADULT);
        String base = "/api/v1/students/" + adult;

        unconfirmed(post(base + "/enrollment/conclude", enrollment(modality(o, o.kids(), null)), a), "primaryClassId", KIDS);
        unconfirmed(post(base + "/enrollment/conclude", enrollment(modality(o, o.free(), o.kids())), a), "otherClassIds", KIDS);
        unconfirmed(post(base + "/modalities", "{\"modalities\":[" + modality(o, o.kids(), null) + "]}", a), "primaryClassId", KIDS);
        unconfirmed(post(base + "/modalities", "{\"modalities\":[" + modality(o, o.adults(), o.kids()) + "]}", a), "otherClassIds", KIDS);
        assertThat(rows("enrollment") + rows("enrollment_modality") + rows("charge")).as("nada é gravado").isZero();

        JsonNode preview = ok(post(base + "/enrollment/preview", enrollment(modality(o, o.free(), o.kids())), a), 200);
        assertThat(preview.get("ageWarnings")).hasSize(1);
        assertThat(preview.at("/ageWarnings/0/classId").asText()).isEqualTo(o.kids().toString());
        assertThat(preview.at("/ageWarnings/0/studentAge").asInt()).isEqualTo(36);
        assertThat(preview.at("/ageWarnings/0/minAge").asInt()).isZero();
        assertThat(preview.at("/ageWarnings/0/maxAge").asInt()).isEqualTo(12);
        assertThat(ok(post(base + "/enrollment/preview", enrollment(modality(o, o.free(), o.adults())), a), 200).get("ageWarnings")).isEmpty();

        JsonNode done = ok(post(base + "/enrollment/conclude", enrollment(modality(o, o.kids(), null, confirmation(o.kids(), 36, 0, 12))), a), 201);
        assertThat(done.at("/summary/ageWarnings/0/classId").asText()).isEqualTo(o.kids().toString());
        assertThat(audited("student.modality_added", adult)).singleElement()
                .satisfies(v -> assertThat(json.readTree(v)).isEqualTo(json.readTree("[" + confirmation(o.kids(), 36, 0, 12) + "]")));
        assertThat(authors("student.modality_added", adult)).containsExactly(a.accountId());

        // Na adição, a turma dentro da faixa não leva o campo, mesmo com uma confirmação sobrando.
        var added = post(base + "/modalities", "{\"modalities\":[" + modality(second, second.adults(), null, confirmation(second.kids(), 36, 0, 12)) + "]}", a);
        assertThat(added.getStatus()).as(added.getContentAsString()).isEqualTo(200);
        assertThat(audited("student.modality_added", adult)).hasSize(2).containsOnlyOnce((String) null);
    }

    @Test
    @DisplayName("RN-MAT-23: a confirmação de outra turma, de outra idade ou da faixa editada depois do aviso não vale")
    void otherConfirmation() throws Exception {
        var t = tenant();
        var a = admin(t, t.unitId());
        Offer o = offer(t, t.unitId(), EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0));
        String base = "/api/v1/students/" + student(t, ADULT) + "/enrollment/conclude";

        unconfirmed(post(base, enrollment(modality(o, o.kids(), null, confirmation(o.adults(), 36, 0, 12))), a), "primaryClassId", KIDS);
        unconfirmed(post(base, enrollment(modality(o, o.kids(), null, confirmation(o.kids(), 35, 0, 12))), a), "primaryClassId", KIDS);
        adminJdbc().update("update age_range set max_age = 14 where id = (select age_range_id from training_class where id = ?)", o.kids());
        unconfirmed(post(base, enrollment(modality(o, o.kids(), null, confirmation(o.kids(), 36, 0, 12))), a), "primaryClassId",
                "Fora da faixa etária da turma: 36 anos, faixa 0 a 14");
        assertThat(rows("enrollment")).isZero();
    }

    @Test
    @DisplayName("RN-MAT-23: troca de turma e transferência pedem a confirmação; a turma em que o aluno já treina não pede de novo")
    void changes() throws Exception {
        var t = tenant();
        UUID u2 = secondUnit(t);
        var a = admin(t, t.unitId(), u2);
        UUID modality = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        Offer here = offer(t, t.unitId(), modality), there = offer(t, u2, modality);
        UUID adult = student(t, ADULT);
        UUID row = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), adult, t.unitId(), "ACTIVE", modality, here.free(), null, null).row();
        String base = "/api/v1/students/" + adult + "/modalities/" + row;

        unconfirmed(put(base + "/class", change(here.kids(), null), a), "primaryClassId", KIDS);
        unconfirmed(put(base + "/class", change(here.free(), here.kids()), a), "otherClassIds", KIDS);
        unconfirmed(post(base + "/transfer", transfer(there, there.kids(), null), a), "primaryClassId", KIDS);
        unconfirmed(post(base + "/transfer", transfer(there, there.free(), there.kids()), a), "otherClassIds", KIDS);
        assertThat(adminJdbc().queryForObject("select unit_id from enrollment_modality where id = ?", UUID.class, row)).isEqualTo(t.unitId());
        assertThat(adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, row)).isEqualTo(here.free());
        assertThat(audited("student.class_changed", adult)).isEmpty();

        ok(put(base + "/class", change(here.free(), here.kids(), confirmation(here.kids(), 36, 0, 12)), a), 200);
        assertThat(audited("student.class_changed", adult)).singleElement()
                .satisfies(v -> assertThat(json.readTree(v)).isEqualTo(json.readTree("[" + confirmation(here.kids(), 36, 0, 12) + "]")));
        assertThat(authors("student.class_changed", adult)).containsExactly(a.accountId());
        // Já treina na infantil: passar ela a principal, sem confirmar, é aceito e não leva o campo.
        ok(put(base + "/class", change(here.kids(), null), a), 200);
        assertThat(audited("student.class_changed", adult)).hasSize(2).containsOnlyOnce((String) null);

        ok(post(base + "/transfer", transfer(there, there.kids(), null, confirmation(there.kids(), 36, 0, 12)), a), 200);
        assertThat(audited("student.modality_transferred", adult)).singleElement()
                .satisfies(v -> assertThat(json.readTree(v)).isEqualTo(json.readTree("[" + confirmation(there.kids(), 36, 0, 12) + "]")));
        assertThat(authors("student.modality_transferred", adult)).containsExactly(a.accountId());
    }

    @Test
    @DisplayName("RN-MAT-23: turma de outra organização é 404 sem revelar a faixa; Professor e unidade fora do alcance são 403, mesmo com a confirmação")
    void isolation() throws Exception {
        var t = tenant();
        var other = tenant();
        var a = admin(t, t.unitId());
        Offer o = offer(t, t.unitId(), EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0));
        Offer theirs = offer(other, other.unitId(), EnrollmentFixtures.modality(adminJdbc(), other.orgId(), 0));
        String base = "/api/v1/students/" + student(t, ADULT);
        String foreign = enrollment(modality(o, theirs.kids(), null, confirmation(theirs.kids(), 36, 0, 12)));

        var missing = post(base + "/enrollment/conclude", foreign, a);
        assertThat(missing.getStatus()).as(missing.getContentAsString()).isEqualTo(404);
        assertThat(missing.getContentAsString()).doesNotContain("faixa");
        assertThat(ok(post(base + "/enrollment/preview", foreign, a), 200).get("ageWarnings")).isEmpty();

        String confirmed = enrollment(modality(o, o.kids(), null, confirmation(o.kids(), 36, 0, 12)));
        assertThat(post(base + "/enrollment/conclude", confirmed, as(t, Role.TEACHER, t.unitId())).getStatus()).isEqualTo(403);
        assertThat(post(base + "/enrollment/conclude", confirmed, admin(t, secondUnit(t))).getStatus()).isEqualTo(403);
        assertThat(rows("enrollment")).isZero();
    }

    @Test
    @DisplayName("RN-MAT-23: a idade é a do dia no fuso da unidade da turma: no dia do aniversário a turma passa a avisar")
    void birthdayInTheUnitTimezone() throws Exception {
        var t = tenant();
        var a = admin(t, t.unitId());
        UUID modality = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        Offer o = offer(t, t.unitId(), modality);
        UUID upTo12 = klass(t, t.unitId(), modality, range(t, 4, 12));
        String base = "/api/v1/students/" + student(t, LocalDate.of(2013, 12, 17)); // faz 13 anos amanhã em São Paulo; em Kiritimati já é dia 17

        assertThat(ok(post(base + "/enrollment/preview", enrollment(modality(o, upTo12, null)), a), 200).get("ageWarnings")).isEmpty();
        adminJdbc().update("update unit set timezone = 'Pacific/Kiritimati' where id = ?", t.unitId());
        assertThat(ok(post(base + "/enrollment/preview", enrollment(modality(o, upTo12, null)), a), 200).at("/ageWarnings/0/studentAge").asInt()).isEqualTo(13);
        unconfirmed(post(base + "/enrollment/conclude", enrollment(modality(o, upTo12, null, confirmation(upTo12, 12, 4, 12))), a), "primaryClassId",
                "Fora da faixa etária da turma: 13 anos, faixa 4 a 12");
    }
}
