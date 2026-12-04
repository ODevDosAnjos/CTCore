package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-MAT-23 (#659, CA8): a turma principal ou o outro horário fora da faixa etária do aluno é recusado com 422 na conclusão, na prévia, na adição de
 * modalidade, na troca de turma e na transferência; turma sem faixa e aluno dentro da faixa passam. Datas de nascimento fixas e longe das bordas.
 */
class EnrollmentAgeRangeIT extends OrganizationBase {
    private static final LocalDate ADULT = LocalDate.of(1990, 1, 1);

    record Offer(UUID unit, UUID modality, UUID free, UUID kids, UUID adults, UUID plan) {}

    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "enrollment_draft", "charge", "enrollment_start", "benefit", "enrollment_modality_class", "enrollment_modality", "enrollment",
                "student", "plan", "training_class", "teacher", "unit_modality", "organization_modality");
        adminJdbc().update("delete from account where email like '%@draft.example'");
    }

    private AccountPrincipal admin(Tenant t, UUID... units) {
        AccountPrincipal p = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(units));
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@draft.example");
        return p;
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

    private UUID student(Tenant t, LocalDate birth) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Fictício', 'aluno ficticio', ?, '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, t.orgId(), t.unitId(), birth);
        return id;
    }

    private static String modality(Offer o, UUID primary, UUID other) {
        return "{\"unitId\":\"" + o.unit() + "\",\"modalityId\":\"" + o.modality() + "\",\"primaryClassId\":\"" + primary + "\",\"otherClassIds\":["
                + (other == null ? "" : "\"" + other + "\"") + "],\"planId\":\"" + o.plan() + "\"}";
    }

    private MockHttpServletResponse post(String path, String body, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.post(path), body, who);
    }

    private MockHttpServletResponse send(MockHttpServletRequestBuilder request, String body, AccountPrincipal who) throws Exception {
        return call(request.contentType("application/json").content(body), who).getResponse();
    }

    private static void refused(MockHttpServletResponse r, String field) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(422);
        assertThat(r.getContentAsString()).contains(field).contains("faixa etária");
    }

    private int rows(String table) {
        return adminJdbc().queryForObject("select count(*) from " + table, Integer.class);
    }

    @Test
    @DisplayName("CA8: conclusão, prévia e adição de modalidade recusam turma infantil para adulto (principal e outro horário); sem faixa e dentro da faixa passam")
    void enrollment() throws Exception {
        var t = tenant();
        var a = admin(t, t.unitId());
        Offer o = offer(t, t.unitId(), EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0));
        UUID adult = student(t, ADULT);
        String base = "/api/v1/students/" + adult;
        refused(post(base + "/enrollment/conclude", "{\"modalities\":[" + modality(o, o.kids(), null) + "],\"units\":[]}", a), "primaryClassId");
        refused(post(base + "/enrollment/conclude", "{\"modalities\":[" + modality(o, o.free(), o.kids()) + "],\"units\":[]}", a), "otherClassIds");
        refused(post(base + "/enrollment/preview", "{\"modalities\":[" + modality(o, o.kids(), null) + "],\"units\":[]}", a), "primaryClassId");
        refused(post(base + "/enrollment/preview", "{\"modalities\":[" + modality(o, o.free(), o.kids()) + "],\"units\":[]}", a), "otherClassIds");
        refused(post(base + "/modalities", "{\"modalities\":[" + modality(o, o.kids(), null) + "]}", a), "primaryClassId");
        refused(post(base + "/modalities", "{\"modalities\":[" + modality(o, o.adults(), o.kids()) + "]}", a), "otherClassIds");
        assertThat(rows("enrollment") + rows("enrollment_modality") + rows("charge")).as("nada é gravado").isZero();

        assertThat(post(base + "/enrollment/preview", "{\"modalities\":[" + modality(o, o.free(), o.adults()) + "],\"units\":[]}", a).getStatus()).isEqualTo(200);
        var done = post(base + "/enrollment/conclude", "{\"modalities\":[" + modality(o, o.free(), o.adults()) + "],\"units\":[]}", a);
        assertThat(done.getStatus()).as(done.getContentAsString()).isEqualTo(201);
    }

    @Test
    @DisplayName("CA8: troca de turma e transferência recusam turma infantil para adulto; sem faixa e dentro da faixa passam")
    void changes() throws Exception {
        var t = tenant();
        UUID u2 = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", u2, t.orgId(), "u" + u2.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), u2);
        var a = admin(t, t.unitId(), u2);
        UUID modality = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        Offer here = offer(t, t.unitId(), modality), there = offer(t, u2, modality);
        UUID adult = student(t, ADULT);
        UUID row = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), adult, t.unitId(), "ACTIVE", modality, here.free(), null, null).row();
        String base = "/api/v1/students/" + adult + "/modalities/" + row;

        refused(send(MockMvcRequestBuilders.put(base + "/class"), "{\"primaryClassId\":\"" + here.kids() + "\",\"otherClassIds\":[]}", a), "primaryClassId");
        refused(send(MockMvcRequestBuilders.put(base + "/class"), "{\"primaryClassId\":\"" + here.free() + "\",\"otherClassIds\":[\"" + here.kids() + "\"]}", a),
                "otherClassIds");
        String transfer = "{\"unitId\":\"" + u2 + "\",\"planId\":\"" + there.plan() + "\",\"primaryClassId\":\"%s\",\"otherClassIds\":[%s]}";
        refused(post(base + "/transfer", transfer.formatted(there.kids(), ""), a), "primaryClassId");
        refused(post(base + "/transfer", transfer.formatted(there.free(), "\"" + there.kids() + "\""), a), "otherClassIds");
        assertThat(adminJdbc().queryForObject("select unit_id from enrollment_modality where id = ?", UUID.class, row)).isEqualTo(t.unitId());
        assertThat(adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, row)).isEqualTo(here.free());

        var changed = send(MockMvcRequestBuilders.put(base + "/class"), "{\"primaryClassId\":\"" + here.adults() + "\",\"otherClassIds\":[]}", a);
        assertThat(changed.getStatus()).as(changed.getContentAsString()).isEqualTo(200);
        var moved = post(base + "/transfer", transfer.formatted(there.free(), "\"" + there.adults() + "\""), a);
        assertThat(moved.getStatus()).as(moved.getContentAsString()).isEqualTo(200);
    }
}
