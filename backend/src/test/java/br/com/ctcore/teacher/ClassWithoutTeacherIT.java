package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** Issue 1185 (RN-PRO-05): a turma ativa cujo titular foi inativado aparece nos Inícios, na lista, na ficha e no sino, com a mesma conta. */
class ClassWithoutTeacherIT extends TeacherPeopleBase {
    private static final String LIST = "/classes?withoutActiveHead=true";

    /** Ana é titular de três turmas (Manhã, Noite e Tarde) na unidade da academia; Beto também ensina Judô. */
    private record Setup(Tenant t, UUID judo, Person ana, UUID beto, UUID x1, UUID x2, UUID y1) {}

    private Setup setup() {
        var t = tenant();
        UUID judo = modality(t, "Judô", t.unitId());
        var ana = person(t, "Ana", t.unitId());
        UUID beto = teacher(t, "Beto", email(), t.unitId());
        teaches(t, ana.teacher(), judo);
        teaches(t, beto, judo);
        return new Setup(t, judo, ana, beto, klass(t, t.unitId(), "Judô Manhã", judo, ana.teacher(), "ACTIVE"),
                klass(t, t.unitId(), "Judô Noite", judo, ana.teacher(), "ACTIVE"), klass(t, t.unitId(), "Judô Tarde", judo, ana.teacher(), "ACTIVE"));
    }

    private JsonNode get(String path, AccountPrincipal who) throws Exception {
        return body(send(HttpMethod.GET, path, null, who), 200);
    }

    private JsonNode replaceAndDeactivate(UUID teacher, UUID klass, UUID next, AccountPrincipal who) throws Exception {
        return body(send(HttpMethod.POST, "/teachers/" + teacher + "/deactivate",
                Map.of("reason", "RESIGNED", "replacements", List.of(Map.of("classId", klass, "teacherId", next))), who), 200);
    }

    private static List<String> ids(JsonNode list) {
        List<String> ids = new ArrayList<>();
        list.get("items").forEach(i -> ids.add(i.get("id").asText()));
        return ids;
    }

    /** Contagem por unidade no Início. */
    private Map<String, Long> home(String who, AccountPrincipal principal) throws Exception {
        Map<String, Long> counts = new LinkedHashMap<>();
        get("/home/" + who, principal).get("units").forEach(u -> counts.put(u.get("id").asText(), u.get("classesWithoutHeadCount").asLong()));
        return counts;
    }

    private Map<String, Object> newHead(Setup s, UUID head) {
        return Map.of("modalityId", s.judo(), "headTeacherId", head, "notifyClass", false,
                "schedule", List.of(Map.of("weekday", 1, "startsAt", "19:00", "endsAt", "20:00")));
    }

    /** Turmas avisadas ao vínculo, em ordem de nome. */
    private List<String> told(AccountPrincipal who) {
        return adminJdbc().queryForList("select params::jsonb ->> 'className' from notification where link_id = ? and type = 'CLASS_WITHOUT_TEACHER' order by 1", String.class, who.activeLinkId());
    }

    private int notices(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from notification where organization_id = ? and type = 'CLASS_WITHOUT_TEACHER'", Integer.class, t.orgId());
    }

    @Test
    @DisplayName("CA1, CA5: o Início do Coordenador conta por unidade as turmas que ficaram sem titular, e a lista filtrada traz as mesmas")
    void coordinatorHomeMatchesList() throws Exception {
        var s = setup();
        var coord = coordinator(s.t());
        assertThat(home("coordinator", coord)).containsValue(0L).doesNotContainValue(1L);
        assertThat(ids(get(LIST, coord))).isEmpty();
        replaceAndDeactivate(s.ana().teacher(), s.x1(), s.beto(), coord);

        assertThat(home("coordinator", coord)).isEqualTo(Map.of(s.t().unitId().toString(), 2L));
        var list = get(LIST, coord);
        assertThat(ids(list)).containsExactlyInAnyOrder(s.x2().toString(), s.y1().toString());
        assertThat(list.get("total").asLong()).isEqualTo(2);
        list.get("items").forEach(i -> {
            assertThat(i.get("withoutActiveHead").asBoolean()).isTrue();
            assertThat(i.get("head").get("name").asText()).isEqualTo("Ana");
        });
        assertThat(get("/classes?withoutActiveHead=false", coord).get("total").asLong()).isEqualTo(3);
        assertThat(get("/classes/" + s.x2(), coord).get("withoutActiveHead").asBoolean()).isTrue();
        assertThat(get("/classes/" + s.x1(), coord).get("withoutActiveHead").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("CA2: o Administrador conta e lista as da unidade dele; sem unidade no vínculo ou em outra organização, nada; Professor 403")
    void reachAndIsolation() throws Exception {
        var s = setup();
        var other = tenant();
        deactivate(s.ana().teacher(), coordinator(s.t()));
        var admin = administrator(s.t(), s.t().unitId());
        assertThat(home("administrator", admin)).isEqualTo(Map.of(s.t().unitId().toString(), 3L));
        assertThat(ids(get(LIST, admin))).containsExactlyInAnyOrder(s.x1().toString(), s.x2().toString(), s.y1().toString());
        var nowhere = administrator(s.t());
        assertThat(home("administrator", nowhere)).isEmpty();
        assertThat(ids(get(LIST, nowhere))).isEmpty();
        assertThat(home("coordinator", coordinator(other))).isEqualTo(Map.of(other.unitId().toString(), 0L));
        assertThat(ids(get(LIST, coordinator(other)))).isEmpty();
        assertThat(send(HttpMethod.GET, LIST, null, who(s.t(), Role.TEACHER)).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.GET, LIST, null, null).getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("CA3: turma desativada com titular inativo não conta, não é marcada e não entra no filtro")
    void inactiveClassDoesNotCount() throws Exception {
        var t = tenant();
        UUID judo = modality(t, "Judô", t.unitId());
        var ana = person(t, "Ana", t.unitId());
        UUID old = klass(t, t.unitId(), "Judô Antiga", judo, ana.teacher(), "INACTIVE");
        var coord = coordinator(t);
        assertThat(deactivate(ana.teacher(), coord).getStatus()).isEqualTo(200);
        assertThat(home("coordinator", coord)).isEqualTo(Map.of(t.unitId().toString(), 0L));
        assertThat(ids(get(LIST, coord))).isEmpty();
        assertThat(ids(get(LIST + "&status=INACTIVE", coord))).isEmpty();
        assertThat(get("/classes/" + old, coord).get("withoutActiveHead").asBoolean()).isFalse();
        assertThat(notices(t)).isZero();
    }

    @Test
    @DisplayName("CA4: a turma sai do Início e da lista quando ganha titular ou é desativada")
    void leavesWhenSolved() throws Exception {
        var s = setup();
        var coord = coordinator(s.t());
        deactivate(s.ana().teacher(), coord);
        assertThat(ids(get(LIST, coord))).hasSize(3);
        body(send(HttpMethod.PUT, "/classes/" + s.x1(), newHead(s, s.beto()), coord), 200);
        body(send(HttpMethod.POST, "/classes/" + s.y1() + "/deactivate", null, coord), 200);
        assertThat(ids(get(LIST, coord))).containsExactly(s.x2().toString());
        assertThat(home("coordinator", coord)).isEqualTo(Map.of(s.t().unitId().toString(), 1L));
    }

    @Test
    @DisplayName("CA6: uma notificação por turma sem titular, para os Administradores da unidade; Coordenador só com \"receber tudo\"; quem foi inativado não recebe")
    void notifiesUnitAdministrators() throws Exception {
        var s = setup();
        UUID own = link(s.t(), s.ana().account(), Role.ADMINISTRATOR, "ACTIVE", s.t().unitId());
        var x = administrator(s.t(), s.t().unitId());
        var y = administrator(s.t()); // sem unidade no vínculo: não recebe
        var coord = coordinator(s.t());
        replaceAndDeactivate(s.ana().teacher(), s.x1(), s.beto(), coord);

        assertThat(told(x)).containsExactly("Judô Noite", "Judô Tarde");
        assertThat(told(y)).isEmpty();
        assertThat(told(coord)).isEmpty();
        assertThat(adminJdbc().queryForObject("select count(*) from notification where link_id = ?", Integer.class, own)).isZero();
        var items = get("/notifications", x).get("items");
        var item = items.get(0).get("params").get("className").asText().equals("Judô Noite") ? items.get(0) : items.get(1);
        assertThat(item.get("type").asText()).isEqualTo("CLASS_WITHOUT_TEACHER");
        assertThat(item.get("refId").isNull()).isTrue();
        assertThat(item.get("unitId").asText()).isEqualTo(s.t().unitId().toString());
        assertThat(item.get("params").get("classId").asText()).isEqualTo(s.x2().toString());
        assertThat(item.get("params").get("teacherName").asText()).isEqualTo("Ana");

        adminJdbc().update("insert into notification_preference (organization_id, link_id, receive_all) values (?, ?, true)", s.t().orgId(), coord.activeLinkId());
        adminJdbc().update("update training_class set head_teacher_id = ? where id in (?, ?)", s.beto(), s.x2(), s.y1());
        assertThat(deactivate(s.beto(), coord).getStatus()).isEqualTo(200);
        assertThat(told(coord)).containsExactly("Judô Manhã", "Judô Noite", "Judô Tarde");
    }

    @Test
    @DisplayName("CA7: a mesma turma avisa de novo quando perde o titular seguinte; inativação recusada não avisa")
    void notifiesAgain() throws Exception {
        var s = setup();
        var x = administrator(s.t(), s.t().unitId());
        var coord = coordinator(s.t());
        assertThat(send(HttpMethod.POST, "/teachers/" + s.ana().teacher() + "/deactivate", Map.of("reason", "NOPE"), coord).getStatus()).isEqualTo(400);
        assertThat(deactivate(s.ana().teacher(), administrator(s.t())).getStatus()).isEqualTo(404); // Administrador sem unidade não alcança ninguém
        assertThat(notices(s.t())).isZero();

        deactivate(s.ana().teacher(), coord);
        assertThat(told(x)).containsExactly("Judô Manhã", "Judô Noite", "Judô Tarde");
        assertThat(deactivate(s.ana().teacher(), coord).getStatus()).isEqualTo(409);
        assertThat(told(x)).hasSize(3);

        adminJdbc().update("update training_class set head_teacher_id = ? where id = ?", s.beto(), s.x1());
        assertThat(deactivate(s.beto(), coord).getStatus()).isEqualTo(200);
        assertThat(told(x)).containsExactly("Judô Manhã", "Judô Manhã", "Judô Noite", "Judô Tarde");
    }
}
