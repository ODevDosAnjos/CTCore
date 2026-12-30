package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** Issue 1268 (RN-PRO-02, RN-TUR-05): o servidor escolhe a unidade do professor; o corpo não a muda nem a vaza, e sem unidade não se alcança nada. */
class TeacherSingleUnitIT extends TeacherPeopleBase {
    private Map<String, Object> classBody(UUID unit, UUID modality, UUID head) {
        return Map.of("unitId", unit, "modalityId", modality, "headTeacherId", head, "notifyClass", false,
                "schedule", List.of(Map.of("weekday", 1, "startsAt", "19:00", "endsAt", "20:00")));
    }

    @Test
    @DisplayName("Criar grava a unidade da academia; a de outra academia no corpo não entra nem aparece")
    void createIgnoresTheUnitsSent() throws Exception {
        var t = tenant();
        var foreign = tenant();
        for (UUID[] sent : new UUID[][] {{}, {foreign.unitId()}}) {
            var response = send(HttpMethod.POST, "/teachers", input("Ana Ficticia " + sent.length, email(), sent), coordinator(t));
            var row = body(response, 201);
            assertThat(teacherUnits(UUID.fromString(row.get("id").asText()))).containsExactly(t.unitId());
            assertThat(response.getContentAsString()).doesNotContain(foreign.unitId().toString());
        }
        assertThat(adminJdbc().queryForObject("select count(*) from teacher_unit where unit_id = ?", Integer.class, foreign.unitId())).isZero();
    }

    @Test
    @DisplayName("Salvar com unidades no corpo não muda o cadastro nem o acesso, e a sessão aberta segue")
    void savingKeepsTheUnit() throws Exception {
        var t = tenant();
        var foreign = tenant();
        var ana = person(t, "Ana", t.unitId());
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId());
        String session = session(ana.account(), link);
        var response = put(ana.teacher(), input("Ana Maria", ana.email(), foreign.unitId()), coordinator(t));
        body(response, 200);
        assertThat(response.getContentAsString()).doesNotContain(foreign.unitId().toString());
        assertThat(teacherUnits(ana.teacher())).containsExactly(t.unitId());
        assertThat(linkUnits(link)).containsExactly(t.unitId());
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'link.units_changed'", Integer.class, t.orgId())).isZero();
    }

    @Test
    @DisplayName("Administrador sem unidade não cadastra (403) nem alcança o professor (404): sem unidade nunca vale como \"tudo\"")
    void administratorWithoutUnit() throws Exception {
        var t = tenant();
        var ana = person(t, "Ana", t.unitId());
        var loose = administrator(t);
        assertThat(send(HttpMethod.POST, "/teachers", input("Beto Ficticio", email()), loose).getStatus()).isEqualTo(403);
        assertThat(put(ana.teacher(), input("Invadido", ana.email()), loose).getStatus()).isEqualTo(404);
        assertThat(adminJdbc().queryForObject("select count(*) from teacher where organization_id = ?", Integer.class, t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA13: turma criada enquanto o professor é inativado: a segunda operação é recusada")
    void classWhileDeactivating() throws Exception {
        var t = tenant();
        UUID judo = modality(t, "Judô", t.unitId());
        var coord = coordinator(t);
        UUID ana = teacher(t, "Ana", email(), t.unitId());
        teaches(t, ana, judo);
        var created = crossing("teacher", ana, () -> deactivate(ana, coord).getStatus(),
                () -> send(HttpMethod.POST, "/classes", classBody(t.unitId(), judo, ana), coord).getStatus());
        assertThat(List.of(created.first(), created.second())).containsExactly(200, 400);
        assertThat(adminJdbc().queryForObject("select count(*) from training_class where unit_id = ? and status = 'ACTIVE'", Integer.class, t.unitId())).isZero();
    }

    @Test
    @DisplayName("CA23: editar: 401, 403 e 404, sem mudar unidade, vínculo nem sessão")
    void permissionsAndIsolation() throws Exception {
        var t = tenant();
        var other = tenant();
        var ana = person(t, "Ana", t.unitId());
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId());
        String session = session(ana.account(), link);
        record Case(AccountPrincipal who, int status) {}
        for (Case k : List.of(new Case(null, 401), new Case(who(t, Role.TEACHER), 403), new Case(who(t, Role.STUDENT), 403), new Case(who(t, Role.GUARDIAN), 403),
                new Case(administrator(t), 404), new Case(coordinator(other), 404), new Case(administrator(other, other.unitId()), 404))) {
            assertThat(put(ana.teacher(), input("Ana", ana.email()), k.who()).getStatus()).isEqualTo(k.status());
        }
        assertThat(teacherUnits(ana.teacher())).isEqualTo(Set.of(t.unitId()));
        assertThat(linkUnits(link)).isEqualTo(Set.of(t.unitId()));
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
    }
}
