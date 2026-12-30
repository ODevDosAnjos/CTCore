package br.com.ctcore.plan;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PLA-03: criar, editar, desativar e ativar plano, opções, impacto, histórico, perfis, alcance e isolamento, com banco real. */
class PlanWriteIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    @AfterEach
    void clean() {
        // Truncate em cascata: o delete tabela a tabela quebrava quando outro IT deixava matrícula apontando para um plano.
        br.com.ctcore.db.PostgresIT.truncateCascade(adminJdbc(), "plan", "training_class", "teacher", "unit_modality", "organization_modality");
    }

    private MockHttpServletResponse post(String path, Object body, AccountPrincipal who) throws Exception {
        var req = MockMvcRequestBuilders.post("/api/v1/plans" + path);
        if (body != null) req = req.contentType("application/json").content(json.writeValueAsString(body));
        return call(req, who).getResponse();
    }

    private MockHttpServletResponse put(UUID id, Map<String, Object> body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/plans/" + id).contentType("application/json").content(json.writeValueAsString(body)), who).getResponse();
    }

    private MockHttpServletResponse get(String path, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/plans" + path), who).getResponse();
    }

    private JsonNode body(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString());
    }

    /** Por padrão a modalidade ativa e oferecida tem turma de segunda a sábado (RN-PLA-02); sem turma, use bareModality. */
    private UUID modality(Tenant t, UUID unit, String name, boolean active, boolean offered) {
        UUID id = bareModality(t, unit, name, active, offered);
        if (active && offered) classes(t, unit, id, "ACTIVE", 1, 2, 3, 4, 5, 6);
        return id;
    }

    /** RN-PLA-02: uma turma da modalidade na unidade, com um horário em cada dia dado (1 = segunda ... 7 = domingo). */
    private void classes(Tenant t, UUID unit, UUID modality, String status, int... weekdays) {
        UUID teacher = UUID.randomUUID();
        UUID klass = UUID.randomUUID();
        String label = "T" + klass.toString().substring(0, 8);
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key) values (?, ?, ?, ?)", teacher, t.orgId(), label, Modalities.normalize(label));
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), teacher, unit);
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0) on conflict do nothing",
                t.orgId(), teacher, modality);
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, ?)",
                klass, t.orgId(), unit, label, Modalities.normalize(label), modality, teacher, status);
        for (int d : weekdays) {
            adminJdbc().update("insert into training_class_schedule (organization_id, class_id, weekday, starts_at, ends_at) values (?, ?, ?, ?, ?)",
                    t.orgId(), klass, d, java.time.LocalTime.of(18, 0), java.time.LocalTime.of(19, 0));
        }
    }

    private UUID bareModality(Tenant t, UUID unit, String name, boolean active, boolean offered) {
        UUID id = adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, name);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, ?) on conflict do nothing", t.orgId(), id, active);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, ?) on conflict do nothing", t.orgId(), unit, id, offered);
        return id;
    }

    private UUID unit(Tenant t, String name, boolean active) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, ?, ?, ?)", id, t.orgId(), name, "u" + id.toString().substring(0, 12), active);
        return id;
    }

    /** CA3: o nome enviado é ignorado; o servidor gera o nome (RN-PLA-07). */
    private Map<String, Object> valid(UUID unit, UUID modality, Integer freq) {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("unitId", unit);
        b.put("modalityId", modality);
        b.put("name", "Qualquer coisa");
        b.put("valueCents", 15000);
        b.put("weeklyFrequency", freq);
        b.put("validOtherUnits", false);
        return b;
    }

    private static Map<String, Object> withOther(Map<String, Object> b) {
        b.put("validOtherUnits", true);
        return b;
    }

    private static Map<String, Object> withAge(Map<String, Object> b, UUID ageRange) {
        b.put("ageRangeId", ageRange);
        return b;
    }

    /** Faixa padrão da organização (Infantil, Juvenil, Adulto). */
    private UUID ageRange(Tenant t, String name) {
        return adminJdbc().queryForObject("select id from age_range where organization_id = ? and name = ?", UUID.class, t.orgId(), name);
    }

    private UUID created(Tenant t, UUID unit, UUID modality, Integer freq) throws Exception {
        var r = post("", valid(unit, modality, freq), who(t, Role.COORDINATOR));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return UUID.fromString(body(r).get("id").asText());
    }

    private void assertField(MockHttpServletResponse r, int status, String field) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(status);
        assertThat(body(r).get("fields").findValuesAsText("field")).contains(field);
    }

    private int planCount(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from plan where organization_id = ?", Integer.class, t.orgId());
    }

    private int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }

    @Test
    @DisplayName("RN-PLA-01, RN-PLA-07: CA1, CA3: cria plano ativo com nome gerado (o enviado é ignorado), histórico de hoje e auditoria sem presença")
    void create() throws Exception {
        var t = tenant();
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        var r = post("", valid(t.unitId(), jj, 2), who(t, Role.COORDINATOR));
        assertThat(r.getStatus()).isEqualTo(201);
        var b = body(r);
        assertThat(b.get("name").asText()).isEqualTo("Jiu-Jitsu · 2x por semana");
        assertThat(b.get("ageRange").isNull()).isTrue();
        assertThat(b.get("valueCents").asLong()).isEqualTo(15000);
        assertThat(b.get("status").asText()).isEqualTo("ACTIVE");
        assertThat(b.get("studentsUsing").asInt()).isZero();
        assertThat(b.get("unit").get("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(r.getContentAsString().toLowerCase()).doesNotContain("attend", "presen", "lesson", "qualquer coisa");
        var h = adminJdbc().queryForList("select value_cents, starts_on from plan_value_history where plan_id = ?", UUID.fromString(b.get("id").asText()));
        assertThat(h).hasSize(1);
        assertThat(h.get(0).get("value_cents")).isEqualTo(15000L);
        assertThat(h.get(0).get("starts_on").toString()).isEqualTo(LocalDate.now(java.time.ZoneId.of("America/Sao_Paulo")).toString());
        assertThat(audits(t, "plan.created")).isEqualTo(1);
        String after = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.created'", String.class, t.orgId());
        assertThat(after).contains("Jiu-Jitsu · 2x por semana", "15000").doesNotContain("password", "token", "card", "Qualquer coisa");
        assertThat(adminJdbc().queryForObject("select unit_id from audit_log where organization_id = ? and action = 'plan.created'", UUID.class, t.orgId())).isEqualTo(t.unitId());
        assertThat(adminJdbc().queryForObject("select name_key from plan where id = ?", String.class, UUID.fromString(b.get("id").asText())))
                .isEqualTo("jiu-jitsu · 2x por semana");

        var one = post("", valid(t.unitId(), jj, 1), who(t, Role.COORDINATOR));
        assertThat(one.getStatus()).as(one.getContentAsString()).isEqualTo(201);
        assertThat(body(one).get("name").asText()).isEqualTo("Jiu-Jitsu · 1x por semana");
    }

    @Test
    @DisplayName("RN-PLA-02: CA2: options devolve classDays (dias distintos de segunda a sábado com turma ativa, só da unidade e da organização)")
    void classDaysOption() throws Exception {
        var t = tenant();
        UUID second = unit(t, "Zona Sul", true);
        UUID jj = bareModality(t, t.unitId(), "Jiu-Jitsu", true, true);
        bareModality(t, second, "Jiu-Jitsu", true, true);
        UUID judo = bareModality(t, t.unitId(), "Judô", true, true);
        classes(t, t.unitId(), jj, "ACTIVE", 1, 3);
        classes(t, t.unitId(), jj, "ACTIVE", 3, 5, 7); // quarta repetida e domingo não contam
        classes(t, t.unitId(), jj, "INACTIVE", 2, 4, 6); // inativa não conta
        classes(t, second, jj, "ACTIVE", 1, 2, 3, 4); // outra unidade não conta
        var other = tenant();
        UUID jjOther = bareModality(other, other.unitId(), "Jiu-Jitsu", true, true);
        classes(other, other.unitId(), jjOther, "ACTIVE", 1, 2, 3, 4, 5, 6); // outra organização não conta
        var options = body(get("/options", who(t, Role.COORDINATOR)));
        Map<String, Integer> days = new LinkedHashMap<>();
        for (JsonNode u : options.get("units")) {
            for (JsonNode m : u.get("modalities")) days.put(u.get("id").asText() + "|" + m.get("id").asText(), m.get("classDays").asInt());
        }
        assertThat(days).containsEntry(t.unitId() + "|" + jj, 3).containsEntry(t.unitId() + "|" + judo, 0).containsEntry(second + "|" + jj, 4);
    }

    @Test
    @DisplayName("RN-PLA-02: CA1, CA3: frequência até classDays dá 201; acima dá 400 em weeklyFrequency sem gravar; Livre sempre dá 201; 6x com turma em 6 dias")
    void createFrequencyLimit() throws Exception {
        var t = tenant();
        var c = who(t, Role.COORDINATOR);
        UUID jj = bareModality(t, t.unitId(), "Jiu-Jitsu", true, true);
        classes(t, t.unitId(), jj, "ACTIVE", 1, 3, 5);
        assertField(post("", valid(t.unitId(), jj, 4), c), 400, "weeklyFrequency");
        assertThat(planCount(t)).isZero();
        assertThat(post("", valid(t.unitId(), jj, 3), c).getStatus()).isEqualTo(201);
        assertThat(post("", valid(t.unitId(), jj, null), c).getStatus()).isEqualTo(201);
        UUID judo = bareModality(t, t.unitId(), "Judô", true, true); // sem turma: só Livre
        assertField(post("", valid(t.unitId(), judo, 1), c), 400, "weeklyFrequency");
        assertThat(post("", valid(t.unitId(), judo, null), c).getStatus()).isEqualTo(201);
        UUID boxe = modality(t, t.unitId(), "Boxe", true, true); // turmas em seis dias
        var six = post("", valid(t.unitId(), boxe, 6), c);
        assertThat(six.getStatus()).as(six.getContentAsString()).isEqualTo(201);
        assertThat(body(six).get("name").asText()).isEqualTo("Boxe · 6x por semana");
    }

    @Test
    @DisplayName("RN-PLA-02: CA4: PUT que muda a frequência para acima do limite dá 400; plano antigo acima do limite muda só o valor com 200")
    void updateFrequencyLimit() throws Exception {
        var t = tenant();
        var c = who(t, Role.COORDINATOR);
        UUID jj = bareModality(t, t.unitId(), "Jiu-Jitsu", true, true);
        classes(t, t.unitId(), jj, "ACTIVE", 1, 3);
        UUID id = created(t, t.unitId(), jj, 2);
        assertField(put(id, valid(t.unitId(), jj, 3), c), 400, "weeklyFrequency");
        assertThat(adminJdbc().queryForObject("select weekly_frequency from plan where id = ?", Integer.class, id)).isEqualTo(2);
        adminJdbc().update("update plan set weekly_frequency = 5 where id = ?", id); // plano antigo acima do limite
        var priced = valid(t.unitId(), jj, 5);
        priced.put("valueCents", 20000);
        assertThat(put(id, priced, c).getStatus()).isEqualTo(200);
        assertThat(put(id, valid(t.unitId(), jj, null), c).getStatus()).isEqualTo(200);
        assertField(put(id, valid(t.unitId(), jj, 4), c), 400, "weeklyFrequency");
    }

    @Test
    @DisplayName("RN-PLA-07: CA2: faixa etária entra no nome e no retrato; editar a frequência gera o nome novo e a auditoria guarda antes e depois")
    void ageRangeName() throws Exception {
        var t = tenant();
        UUID judo = modality(t, t.unitId(), "Judô", true, true);
        UUID infantil = ageRange(t, "Infantil");
        var c = who(t, Role.COORDINATOR);
        var r = post("", withAge(valid(t.unitId(), judo, null), infantil), c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(body(r).get("name").asText()).isEqualTo("Judô · Livre · Infantil");
        assertThat(body(r).get("ageRange").get("id").asText()).isEqualTo(infantil.toString());
        assertThat(body(r).get("ageRange").get("name").asText()).isEqualTo("Infantil");
        UUID id = UUID.fromString(body(r).get("id").asText());
        assertThat(body(get("/" + id, c)).get("ageRange").get("name").asText()).isEqualTo("Infantil");

        var e = put(id, withAge(valid(t.unitId(), judo, 3), infantil), c);
        assertThat(e.getStatus()).as(e.getContentAsString()).isEqualTo(200);
        assertThat(body(e).get("name").asText()).isEqualTo("Judô · 3x por semana · Infantil");
        String before = adminJdbc().queryForObject("select before_data::text from audit_log where organization_id = ? and action = 'plan.updated'", String.class, t.orgId());
        String after = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.updated'", String.class, t.orgId());
        assertThat(before).contains("Judô · Livre · Infantil");
        assertThat(after).contains("Judô · 3x por semana · Infantil");
        assertThat(adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.created'", String.class, t.orgId()))
                .contains("Judô · Livre · Infantil", infantil.toString());

        var none = put(id, valid(t.unitId(), judo, 3), c);
        assertThat(body(none).get("name").asText()).isEqualTo("Judô · 3x por semana");
        assertThat(body(none).get("ageRange").isNull()).isTrue();
    }

    @Test
    @DisplayName("RN-PLA-03, RN-PLA-07: CA4, CA5: entrada inválida (faixa de outra organização ou inexistente, frequência 0 ou 7) dá 400 no campo e nada é gravado")
    void invalid() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID theirAge = ageRange(other, "Infantil");
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        UUID off = modality(t, t.unitId(), "Judô", false, true);
        UUID notOffered = modality(t, t.unitId(), "Boxe", true, false);
        UUID closed = unit(t, "Fechada", false);
        modality(t, closed, "Jiu-Jitsu", true, true);
        var c = who(t, Role.COORDINATOR);
        for (UUID age : new UUID[] {theirAge, UUID.randomUUID()}) {
            assertField(post("", withAge(valid(t.unitId(), jj, 2), age), c), 400, "ageRangeId");
        }
        for (Object value : new Object[] {0, -5, 100000000, null, 150.5, "abc"}) {
            var b = valid(t.unitId(), jj, 2);
            b.put("valueCents", value);
            assertThat(post("", b, c).getStatus()).as(String.valueOf(value)).isEqualTo(400);
        }
        for (int freq : new int[] {0, 7}) {
            assertField(post("", valid(t.unitId(), jj, freq), c), 400, "weeklyFrequency");
        }
        assertField(post("", valid(t.unitId(), null, 2), c), 400, "modalityId");
        assertField(post("", valid(t.unitId(), off, 2), c), 400, "modalityId");
        assertField(post("", valid(t.unitId(), notOffered, 2), c), 400, "modalityId");
        assertField(post("", valid(closed, jj, 2), c), 400, "unitId");
        assertField(post("", valid(null, jj, 2), c), 400, "unitId");
        assertField(post("", valid(UUID.randomUUID(), jj, 2), c), 400, "unitId");
        assertThat(planCount(t)).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from plan_value_history where organization_id = ?", Integer.class, t.orgId())).isZero();

        UUID id = created(t, t.unitId(), jj, 2);
        assertField(put(id, withAge(valid(t.unitId(), jj, 2), theirAge), c), 400, "ageRangeId");
        assertField(put(id, valid(t.unitId(), jj, 7), c), 400, "weeklyFrequency");
        assertThat(adminJdbc().queryForObject("select concat_ws('|', name, weekly_frequency, age_range_id) from plan where id = ?", String.class, id))
                .isEqualTo("Jiu-Jitsu · 2x por semana|2");
    }

    @Test
    @DisplayName("RN-PLA-07: CA6: mesma modalidade, frequência e faixa entre ativos da unidade dá 409 sem campo; outra faixa, outra unidade, outra modalidade ou primeiro desativado dão 201")
    void uniqueOffer() throws Exception {
        var t = tenant();
        UUID second = unit(t, "Zona Sul", true);
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        UUID judo = modality(t, t.unitId(), "Judô", true, true);
        modality(t, second, "Jiu-Jitsu", true, true);
        UUID infantil = ageRange(t, "Infantil");
        var c = who(t, Role.COORDINATOR);
        UUID first = created(t, t.unitId(), jj, 2);
        var taken = post("", valid(t.unitId(), jj, 2), c);
        assertThat(taken.getStatus()).isEqualTo(409);
        assertThat(body(taken).get("code").asText()).isEqualTo("CONFLICT");
        assertThat(body(taken).path("fields").size()).isZero();
        assertThat(planCount(t)).isEqualTo(1);
        assertThat(post("", withAge(valid(t.unitId(), jj, 2), infantil), c).getStatus()).isEqualTo(201);
        assertThat(post("", withAge(valid(t.unitId(), jj, 2), infantil), c).getStatus()).isEqualTo(409);
        assertThat(post("", valid(t.unitId(), jj, null), c).getStatus()).isEqualTo(201);
        assertThat(post("", valid(t.unitId(), jj, null), c).getStatus()).isEqualTo(409);
        assertThat(post("", valid(t.unitId(), judo, 2), c).getStatus()).isEqualTo(201);
        assertThat(post("", valid(second, jj, 2), c).getStatus()).isEqualTo(201);
        assertThat(post("/" + first + "/deactivate", null, c).getStatus()).isEqualTo(200);
        assertThat(post("", valid(t.unitId(), jj, 2), c).getStatus()).isEqualTo(201);
        assertThat(planCount(t)).isEqualTo(6);
    }

    @Test
    @DisplayName("CA4, CA7, CA12: edita; histórico só com valor novo; unidade e modalidade não mudam; desativado 409; escolhas da RN-PLA-05 na auditoria; editar para a combinação de outro ativo dá 409 e nada muda")
    void update() throws Exception {
        var t = tenant();
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        UUID judo = modality(t, t.unitId(), "Judô", true, true);
        UUID id = created(t, t.unitId(), jj, 2);
        var c = who(t, Role.COORDINATOR);

        var r = put(id, valid(t.unitId(), jj, null), c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(body(r).get("name").asText()).isEqualTo("Jiu-Jitsu · Livre");
        assertThat(body(r).get("weeklyFrequency").isNull()).isTrue();
        assertThat(adminJdbc().queryForObject("select count(*) from plan_value_history where plan_id = ?", Integer.class, id)).isEqualTo(1);
        String noChoices = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.updated'", String.class, t.orgId());
        assertThat(noChoices).doesNotContain("unpaidCharges", "adjustedCharges");

        var priced = valid(t.unitId(), jj, 3);
        priced.put("valueCents", 18000);
        priced.put("unpaidCharges", "ADJUST");
        assertThat(put(id, priced, c).getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForList("select value_cents from plan_value_history where plan_id = ? order by created_at", Long.class, id)).containsExactly(15000L, 18000L);
        String audit = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.updated' order by occurred_at desc limit 1", String.class, t.orgId());
        assertThat(audit).contains("18000", "ADJUST").doesNotContain("paidFutureDifference", "createdCharges");
        String old = adminJdbc().queryForObject("select before_data::text from audit_log where organization_id = ? and action = 'plan.updated' order by occurred_at desc limit 1", String.class, t.orgId());
        assertThat(old).contains("15000");

        var defaults = valid(t.unitId(), jj, 3);
        defaults.put("valueCents", 20000);
        assertThat(put(id, defaults, c).getStatus()).isEqualTo(200);
        audit = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.updated' order by occurred_at desc limit 1", String.class, t.orgId());
        assertThat(audit).contains("KEEP");

        var bad = valid(t.unitId(), jj, 3);
        bad.put("valueCents", 21000);
        bad.put("unpaidCharges", "DELETE");
        assertField(put(id, bad, c), 400, "unpaidCharges");
        assertThat(adminJdbc().queryForObject("select value_cents from plan where id = ?", Long.class, id)).isEqualTo(20000L);

        assertField(put(id, valid(t.unitId(), judo, 3), c), 400, "modalityId");
        assertField(put(id, valid(unit(t, "Outra", true), jj, 3), c), 400, "unitId");

        UUID third = created(t, t.unitId(), jj, 2);
        var clash = valid(t.unitId(), jj, 3);
        clash.put("valueCents", 30000);
        assertThat(put(third, clash, c).getStatus()).isEqualTo(409);
        assertThat(adminJdbc().queryForObject("select concat_ws('|', name, weekly_frequency, value_cents) from plan where id = ?", String.class, third))
                .isEqualTo("Jiu-Jitsu · 2x por semana|2|15000");

        assertThat(post("/" + id + "/deactivate", null, c).getStatus()).isEqualTo(200);
        assertThat(put(id, valid(t.unitId(), jj, 3), c).getStatus()).isEqualTo(409);
        assertThat(put(third, valid(t.unitId(), jj, 3), c).getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("RN-ORG-13: CA5, CA14: vale em outras unidades só com a configuração plan; opções só do alcance, só modalidades ativas e com as faixas etárias da organização")
    void crossUnit() throws Exception {
        var t = tenant();
        UUID second = unit(t, "Zona Sul", true);
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        modality(t, t.unitId(), "Judô", false, true);
        modality(t, t.unitId(), "Boxe", true, false);
        modality(t, second, "Jiu-Jitsu", true, true);
        UUID infantil = ageRange(t, "Infantil");
        var c = who(t, Role.COORDINATOR);
        var r = post("", withOther(valid(t.unitId(), jj, 2)), c);
        assertThat(body(r).get("validOtherUnits").asBoolean()).isTrue();
        UUID id = UUID.fromString(body(r).get("id").asText());

        Integer[] freq = {1, 3};
        String[] modes = {"allowed", "denied"};
        for (int i = 0; i < modes.length; i++) {
            String mode = modes[i];
            adminJdbc().update("update organization_settings set cross_unit_training = ? where organization_id = ?", mode, t.orgId());
            assertThat(body(post("", withOther(valid(t.unitId(), jj, freq[i])), c)).get("validOtherUnits").asBoolean()).as(mode).isFalse();
            assertThat(body(put(id, withOther(valid(t.unitId(), jj, 2)), c)).get("validOtherUnits").asBoolean()).as(mode).isFalse();
            assertThat(body(get("/options", c)).get("crossUnitTraining").asText()).isEqualTo(mode);
        }

        adminJdbc().update("update organization_settings set cross_unit_training = 'plan' where organization_id = ?", t.orgId());
        var options = body(get("/options", c));
        assertThat(options.get("crossUnitTraining").asText()).isEqualTo("plan");
        assertThat(options.get("units").findValuesAsText("name")).contains("Zona Sul", "Unit");
        assertThat(options.get("ageRanges").findValuesAsText("name")).containsExactly("Infantil", "Juvenil", "Adulto");
        assertThat(options.get("ageRanges").findValuesAsText("id")).contains(infantil.toString()).containsExactlyInAnyOrderElementsOf(
                adminJdbc().queryForList("select id::text from age_range where organization_id = ?", String.class, t.orgId()));
        JsonNode mine = null;
        for (JsonNode u : options.get("units")) if (u.get("id").asText().equals(t.unitId().toString())) mine = u;
        assertThat(mine.get("modalities").findValuesAsText("name")).containsExactly("Jiu-Jitsu");
        var admin = body(get("/options", who(t, Role.ADMINISTRATOR)));
        assertThat(admin.get("units")).hasSize(1);
        assertThat(admin.get("units").get(0).get("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(admin.get("ageRanges").findValuesAsText("name")).containsExactly("Infantil", "Juvenil", "Adulto");
    }

    @Test
    @DisplayName("CA6: impacto devolve alunos afetados e NEXT_CHARGE; valor inválido ou ausente 400; não grava auditoria")
    void impact() throws Exception {
        var t = tenant();
        UUID id = created(t, t.unitId(), modality(t, t.unitId(), "Jiu-Jitsu", true, true), 2);
        var c = who(t, Role.COORDINATOR);
        var r = get("/" + id + "/value-impact?valueCents=18000", c);
        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(body(r).get("studentsAffected").asInt()).isZero();
        assertThat(body(r).get("effectiveFrom").asText()).isEqualTo("NEXT_CHARGE");
        for (String q : new String[] {"", "?valueCents=", "?valueCents=0", "?valueCents=-1", "?valueCents=100000000", "?valueCents=abc", "?valueCents=1.5"}) {
            assertField(get("/" + id + "/value-impact" + q, c), 400, "valueCents");
        }
        assertThat(get("/" + UUID.randomUUID() + "/value-impact?valueCents=100", c).getStatus()).isEqualTo(404);
        assertThat(audits(t, "plan.updated")).isZero();
    }

    @Test
    @DisplayName("CA8, CA12, #653 CA7: desativar e ativar são idempotentes e auditados; ativo com a mesma combinação impede reativar (409); não há exclusão")
    void activation() throws Exception {
        var t = tenant();
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        UUID id = created(t, t.unitId(), jj, 2);
        var c = who(t, Role.COORDINATOR);
        assertThat(body(post("/" + id + "/deactivate", null, c)).get("status").asText()).isEqualTo("INACTIVE");
        assertThat(post("/" + id + "/deactivate", null, c).getStatus()).isEqualTo(200);
        assertThat(audits(t, "plan.deactivated")).isEqualTo(1);
        assertThat(body(get("?status=INACTIVE", c)).get("items").findValuesAsText("id")).contains(id.toString());

        UUID twin = created(t, t.unitId(), jj, 2);
        var refused = post("/" + id + "/activate", null, c);
        assertThat(refused.getStatus()).isEqualTo(409);
        assertThat(body(refused).path("fields").size()).isZero();
        assertThat(adminJdbc().queryForObject("select status from plan where id = ?", String.class, id)).isEqualTo("INACTIVE");
        assertThat(post("/" + twin + "/deactivate", null, c).getStatus()).isEqualTo(200);
        assertThat(body(post("/" + id + "/activate", null, c)).get("status").asText()).isEqualTo("ACTIVE");
        assertThat(post("/" + id + "/activate", null, c).getStatus()).isEqualTo(200);
        assertThat(audits(t, "plan.activated")).isEqualTo(1);

        int status = call(MockMvcRequestBuilders.delete("/api/v1/plans/" + id), c).getResponse().getStatus();
        assertThat(status).isIn(404, 405);
        assertThat(planCount(t)).isEqualTo(2);
    }

    @Test
    @DisplayName("CA10, #653 CA15: Administrador só age nas unidades dele; Professor, Aluno e Responsável 403 (também com faixa etária); anônimo 401")
    void permissions() throws Exception {
        var t = tenant();
        UUID second = unit(t, "Zona Sul", true);
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        modality(t, second, "Jiu-Jitsu", true, true);
        UUID age = ageRange(t, "Infantil");
        UUID mine = created(t, t.unitId(), jj, 2);
        UUID theirs = created(t, second, jj, 2);
        var admin = who(t, Role.ADMINISTRATOR);

        assertThat(post("", withAge(valid(second, jj, 3), age), admin).getStatus()).isEqualTo(403);
        assertThat(put(theirs, valid(second, jj, 3), admin).getStatus()).isEqualTo(404);
        assertThat(post("/" + theirs + "/deactivate", null, admin).getStatus()).isEqualTo(404);
        assertThat(post("/" + theirs + "/activate", null, admin).getStatus()).isEqualTo(404);
        assertThat(get("/" + theirs + "/value-impact?valueCents=100", admin).getStatus()).isEqualTo(404);
        assertThat(post("", withAge(valid(t.unitId(), jj, 3), age), admin).getStatus()).isEqualTo(201);
        assertThat(put(mine, valid(t.unitId(), jj, 1), admin).getStatus()).isEqualTo(200);
        assertThat(post("/" + mine + "/deactivate", null, admin).getStatus()).isEqualTo(200);
        assertThat(post("/" + mine + "/activate", null, admin).getStatus()).isEqualTo(200);

        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var who = who(t, role);
            assertThat(post("", withAge(valid(t.unitId(), jj, 2), age), who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(put(mine, withAge(valid(t.unitId(), jj, 2), age), who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(get("/options", who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(get("/" + mine + "/value-impact?valueCents=100", who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(post("/" + mine + "/deactivate", null, who).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(post("/" + mine + "/activate", null, who).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(post("", valid(t.unitId(), jj, 2), null).getStatus()).isEqualTo(401);
        assertThat(put(mine, valid(t.unitId(), jj, 2), null).getStatus()).isEqualTo(401);
        assertThat(get("/options", null).getStatus()).isEqualTo(401);
        assertThat(get("/" + mine + "/value-impact?valueCents=100", null).getStatus()).isEqualTo(401);
        assertThat(post("/" + mine + "/deactivate", null, null).getStatus()).isEqualTo(401);
        assertThat(post("/" + mine + "/activate", null, null).getStatus()).isEqualTo(401);
        assertThat(adminJdbc().queryForObject("select weekly_frequency from plan where id = ?", Integer.class, mine)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA11: plano de outra organização dá 404 e nada muda; RLS em plan e plan_value_history; histórico só acrescenta")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID theirs = created(b, b.unitId(), modality(b, b.unitId(), "Jiu-Jitsu", true, true), 2);
        UUID jjA = modality(a, a.unitId(), "Jiu-Jitsu", true, true);
        var ca = who(a, Role.COORDINATOR);
        assertThat(put(theirs, valid(a.unitId(), jjA, 2), ca).getStatus()).isEqualTo(404);
        assertThat(post("/" + theirs + "/deactivate", null, ca).getStatus()).isEqualTo(404);
        assertThat(post("/" + theirs + "/activate", null, ca).getStatus()).isEqualTo(404);
        assertThat(get("/" + theirs + "/value-impact?valueCents=100", ca).getStatus()).isEqualTo(404);
        assertThat(post("", valid(b.unitId(), jjA, 2), ca).getStatus()).isIn(400, 403);
        assertThat(adminJdbc().queryForObject("select name from plan where id = ?", String.class, theirs)).isEqualTo("Jiu-Jitsu · 2x por semana");
        assertThat(adminJdbc().queryForObject("select status from plan where id = ?", String.class, theirs)).isEqualTo("ACTIVE");
        assertThat(planCount(a)).isZero();

        created(a, a.unitId(), jjA, 2);
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            for (String table : List.of("plan", "plan_value_history")) {
                try (var rows = sql.executeQuery("select count(*) from " + table + " where organization_id = '" + b.orgId() + "'")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).as(table).isZero();
                }
                try (var rows = sql.executeQuery("select count(*) from " + table)) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).as(table).isEqualTo(1);
                }
            }
            assertThat(sql.executeUpdate("update plan set name = 'x' where organization_id = '" + b.orgId() + "'")).isZero();
            assertThatRefused(sql, "update plan_value_history set value_cents = 1");
            assertThatRefused(sql, "delete from plan_value_history");
            assertThatRefused(sql, "insert into plan_value_history (organization_id, plan_id, value_cents, starts_on) select organization_id, id, 100, now() from plan where organization_id = '" + b.orgId() + "'");
            app.rollback();
        }
    }

    @Test
    @DisplayName("RN-PLA-05: tela antiga que ainda envia paidFutureDifference salva o plano; nada é cobrado da mensalidade paga e a chave não vai à auditoria")
    void oldClientStillSaves() throws Exception {
        var t = tenant();
        UUID s = br.com.ctcore.billing.BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", "1990-01-01");
        UUID row = br.com.ctcore.billing.BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, 10, 15000);
        UUID plan = adminJdbc().queryForObject("select plan_id from enrollment_modality where id = ?", UUID.class, row);
        UUID modality = adminJdbc().queryForObject("select modality_id from plan where id = ?", UUID.class, plan);
        br.com.ctcore.student.EnrollmentFixtures.classesEverySixDays(adminJdbc(), t.orgId(), modality);
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, plan_id, reference_month, due_on, plan_cents, amount_cents, status) "
                + "values (gen_random_uuid(), ?, ?, ?, 'MONTHLY', ?, ?, date '2099-01-01', date '2099-01-10', 15000, 15000, 'PAID')", t.orgId(), t.unitId(), s, row, plan);
        var body = valid(t.unitId(), modality, 2);
        body.put("valueCents", 18000);
        body.put("ageRangeId", adminJdbc().queryForObject("select age_range_id from plan where id = ?", UUID.class, plan));
        body.put("paidFutureDifference", true);

        var coordinator = who(t, Role.COORDINATOR); // conta de verdade: uma cobrança nova levaria o autor dela
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", coordinator.accountId(), "coord-" + coordinator.accountId() + "@example.com");

        var r = put(plan, body, coordinator);

        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from charge where organization_id = ?", Integer.class, t.orgId())).isEqualTo(1);
        String after = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'plan.updated'", String.class, t.orgId());
        assertThat(after).contains("18000").doesNotContain("paidFutureDifference", "createdCharges");
    }

    private static void assertThatRefused(Statement sql, String statement) throws SQLException {
        // a failed statement aborts the transaction: a savepoint keeps the checks independent
        sql.execute("savepoint s");
        try {
            int rows = sql.executeUpdate(statement);
            assertThat(rows).as(statement).isZero();
        } catch (SQLException e) {
            assertThat(e.getMessage()).as(statement).containsAnyOf("permission denied", "row-level security");
            sql.execute("rollback to savepoint s");
        }
    }

    @Test
    @DisplayName("CA1, T1: o teto do valor existe no banco e a migração preencheu o histórico dos planos existentes")
    void schema() {
        var t = tenant();
        UUID jj = modality(t, t.unitId(), "Jiu-Jitsu", true, true);
        UUID id = UUID.randomUUID();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> adminJdbc().update(
                "insert into plan (id, organization_id, unit_id, modality_id, name, name_key, value_cents) values (?, ?, ?, ?, 'Teto', ?, 100000000)",
                id, t.orgId(), t.unitId(), jj, Modalities.normalize("Teto"))).hasMessageContaining("plan_value_cents_max");
        assertThat(adminJdbc().queryForObject("select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'plan_value_history' and column_name in ('plan_id', 'value_cents', 'starts_on', 'created_by')", Integer.class)).isEqualTo(4);
    }
}
