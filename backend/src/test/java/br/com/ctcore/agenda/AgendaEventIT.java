package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 909 (RF-AGE-04, RN-AGE-14): Seminário, Reunião e Outro em /agenda/events, com banco real. */
class AgendaEventIT extends NoClassDayBase {
    private static final String EVENTS = "/api/v1/agenda/events";

    private Map<String, Object> event(Tenant t, String kind, String title, int plusDays) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("unitId", t.unitId());
        m.put("kind", kind);
        m.put("title", title);
        m.put("date", TODAY.plusDays(plusDays).toString());
        m.put("startsAt", "10:00");
        m.put("endsAt", "12:00");
        m.put("notes", "Observação");
        return m;
    }

    private JsonNode create(Map<String, Object> b, AccountPrincipal who) throws Exception {
        return body(send(MockMvcRequestBuilders.post(EVENTS), b, who), 201);
    }

    @Test
    @DisplayName("CA3: Coordenador cria Seminário e ele aparece na Agenda; fim antes do início, início no passado e título vazio dão 400 com o campo")
    void createsAndValidates() throws Exception {
        var t = tenant();
        var coord = who(t, Role.COORDINATOR);
        JsonNode e = create(event(t, "SEMINAR", "Seminário de guarda", 5), coord);
        assertThat(e.get("kind").asText()).isEqualTo("SEMINAR");
        assertThat(e.get("canEdit").asBoolean()).isTrue();
        String from = TODAY.toString(), to = TODAY.plusDays(10).toString();
        JsonNode agenda = body(get("/api/v1/agenda?from=" + from + "&to=" + to + "&unitId=" + t.unitId(), coord), 200);
        assertThat(agenda.get("events")).hasSize(1);
        assertThat(agenda.get("events").get(0).get("title").asText()).isEqualTo("Seminário de guarda");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'agenda_event.created' and entity_id = ?", Integer.class, e.get("id").asText())).isEqualTo(1);

        Map<String, Object> badEnd = event(t, "SEMINAR", "x", 5);
        badEnd.put("endsAt", "09:00");
        Map<String, Object> past = event(t, "OTHER", "x", -1);
        Map<String, Object> blank = event(t, "OTHER", "  ", 5);
        Map<String, Object> badKind = event(t, "EXAME", "x", 5);
        Map<String, Object> longTitle = event(t, "OTHER", "x".repeat(81), 5);
        Map<String, Map<String, Object>> cases = new LinkedHashMap<>();
        cases.put("endsAt", badEnd);
        cases.put("date", past);
        cases.put("title", blank);
        cases.put("kind", badKind);
        cases.put("title ", longTitle);
        cases.forEach((field, b) -> {
            try {
                var r = send(MockMvcRequestBuilders.post(EVENTS), b, coord);
                assertThat(r.getStatus()).as(field).isEqualTo(400);
                assertThat(field(r)).isEqualTo(field.trim());
            } catch (Exception ex) {
                throw new AssertionError(ex);
            }
        });
        assertThat(adminJdbc().queryForObject("select count(*) from agenda_event", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA3, CA12: Professor 403, Aluno e Responsável 403, outra organização 404; nada é gravado")
    void access() throws Exception {
        var t = tenant();
        var other = tenant();
        for (Role r : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(send(MockMvcRequestBuilders.post(EVENTS), event(t, "MEETING", "Reunião", 5), who(t, r)).getStatus()).as(r.name()).isEqualTo(403);
        }
        assertThat(send(MockMvcRequestBuilders.post(EVENTS), event(t, "OTHER", "Outro", 5), null).getStatus()).isEqualTo(401);
        assertThat(send(MockMvcRequestBuilders.post(EVENTS), event(t, "OTHER", "Outro", 5), who(other, Role.COORDINATOR)).getStatus()).isEqualTo(404);
        var admin = admin(t, t.unitId());
        assertThat(send(MockMvcRequestBuilders.post(EVENTS), event(secondUnit(t), "OTHER", "Outra unidade", 5), admin).getStatus()).isEqualTo(404);
        assertThat(adminJdbc().queryForObject("select count(*) from agenda_event", Integer.class)).isZero();

        UUID id = UUID.fromString(create(event(t, "OTHER", "Churrasco", 5), admin).get("id").asText());
        for (Role r : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(send(MockMvcRequestBuilders.put(EVENTS + "/" + id), event(t, "OTHER", "Mudou", 6), who(t, r)).getStatus()).as(r.name()).isEqualTo(403);
            assertThat(send(MockMvcRequestBuilders.delete(EVENTS + "/" + id), null, who(t, r)).getStatus()).as(r.name()).isEqualTo(403);
        }
        var foreign = who(other, Role.COORDINATOR);
        assertThat(send(MockMvcRequestBuilders.get(EVENTS + "/" + id), null, foreign).getStatus()).isEqualTo(404);
        assertThat(send(MockMvcRequestBuilders.put(EVENTS + "/" + id), event(t, "OTHER", "Mudou", 6), foreign).getStatus()).isEqualTo(404);
        assertThat(send(MockMvcRequestBuilders.delete(EVENTS + "/" + id), null, foreign).getStatus()).isEqualTo(404);
        assertThat(adminJdbc().queryForObject("select title from agenda_event where id = ?", String.class, id)).isEqualTo("Churrasco");
    }

    @Test
    @DisplayName("Editar e apagar auditam sem dado sensível; o Professor da unidade vê a Reunião na Agenda e Professor de outra unidade não")
    void updateDeleteAndVisibility() throws Exception {
        var t = tenant();
        var coord = who(t, Role.COORDINATOR);
        UUID id = UUID.fromString(create(event(t, "MEETING", "Reunião da equipe", 5), coord).get("id").asText());
        Map<String, Object> edit = event(t, "MEETING", "Reunião de planejamento", 6);
        assertThat(body(send(MockMvcRequestBuilders.put(EVENTS + "/" + id), edit, coord), 200).get("title").asText()).isEqualTo("Reunião de planejamento");
        String range = "?from=" + TODAY + "&to=" + TODAY.plusDays(10);
        var teacherHere = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.TEACHER, java.util.Set.of(t.unitId()));
        assertThat(body(get("/api/v1/agenda" + range + "&unitId=" + t.unitId(), teacherHere), 200).get("events")).hasSize(1);
        assertThat(body(get("/api/v1/agenda" + range + "&unitId=" + t.unitId(), teacherHere), 200).get("events").get(0).get("canEdit").asBoolean()).isFalse();
        var second = secondUnit(t);
        var teacherElsewhere = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.TEACHER, java.util.Set.of(second.unitId()));
        assertThat(body(get("/api/v1/agenda" + range + "&unitId=" + second.unitId(), teacherElsewhere), 200).get("events")).isEmpty();
        assertThat(get("/api/v1/agenda" + range + "&unitId=" + t.unitId(), teacherElsewhere).getStatus()).isEqualTo(404);

        assertThat(send(MockMvcRequestBuilders.delete(EVENTS + "/" + id), null, coord).getStatus()).isEqualTo(204);
        assertThat(adminJdbc().queryForObject("select count(*) from agenda_event", Integer.class)).isZero();
        List<String> actions = adminJdbc().queryForList("select action from audit_log where entity_id = ? order by occurred_at", String.class, id.toString());
        assertThat(actions).containsExactly("agenda_event.created", "agenda_event.updated", "agenda_event.deleted");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where entity_id = ? and (before_data::text like '%Observa%' or after_data::text like '%Observa%')",
                Integer.class, id.toString())).isZero();
    }
}
