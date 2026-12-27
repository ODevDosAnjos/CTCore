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

/** Issue 1184 (RN-PRO-02, RN-TUR-05): o acesso do professor acompanha as unidades do cadastro, e a unidade com turma ativa não sai. */
class TeacherUnitsIT extends TeacherPeopleBase {
    private Map<String, Object> judoka(String name, String email, UUID judo, UUID... units) {
        Map<String, Object> m = input(name, email, units);
        m.put("modalities", List.of(Map.of("modalityId", judo)));
        return m;
    }

    private Map<String, Object> classBody(UUID unit, UUID modality, UUID head) {
        return Map.of("unitId", unit, "modalityId", modality, "headTeacherId", head, "capacity", 20, "notifyClass", false,
                "schedule", List.of(Map.of("weekday", 1, "startsAt", "19:00", "endsAt", "20:00")));
    }

    private int activeClasses(UUID unit) {
        return adminJdbc().queryForObject("select count(*) from training_class where unit_id = ? and status = 'ACTIVE'", Integer.class, unit);
    }

    @Test
    @DisplayName("CA8: unidade nova entra no acesso na hora, sem novo login; a auditoria registra a mudança do vínculo")
    void gainedUnit() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var ana = person(t, "Ana", t.unitId());
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId());
        String session = session(ana.account(), link);
        body(put(ana.teacher(), input("Ana", ana.email(), t.unitId(), b), coordinator(t)), 200);
        assertThat(seen(session, link)).containsExactlyInAnyOrder(t.unitId().toString(), b.toString());
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'link.units_changed'", Integer.class, t.orgId())).isEqualTo(1);
        body(put(ana.teacher(), input("Ana Maria", ana.email(), t.unitId(), b), coordinator(t)), 200);
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'link.units_changed'", Integer.class, t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA9: unidade tirada sai do acesso e derruba só a sessão aberta nesse vínculo")
    void lostUnit() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b), student = link(t, ana.account(), Role.STUDENT, "ACTIVE");
        String teaching = session(ana.account(), link), studying = session(ana.account(), student);
        body(put(ana.teacher(), input("Ana", ana.email(), t.unitId()), coordinator(t)), 200);
        assertThat(linkUnits(link)).containsExactly(t.unitId());
        assertThat(status(link)).isEqualTo("ACTIVE");
        assertThat(as(teaching, "/auth/session").getStatus()).isEqualTo(401);
        assertThat(as(studying, "/auth/session").getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA10: o convite pendente acompanha as unidades e continua válido")
    void pendingInvite() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B"), c = unit(t, "C");
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "PENDING", t.unitId(), b);
        String code = invite(t, ana.account(), link);
        body(put(ana.teacher(), input("Ana", ana.email(), b, c), coordinator(t)), 200);
        assertThat(linkUnits(link)).containsExactlyInAnyOrder(b, c);
        assertThat(inviteStatus(code)).isEqualTo(200);
    }

    @Test
    @DisplayName("CA11: acesso dado só em parte das unidades não cresce sozinho; sem unidade, o vínculo acaba, e o convite também")
    void partialAccess() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B"), c = unit(t, "C");
        var coord = coordinator(t);
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId());
        body(put(ana.teacher(), input("Ana", ana.email(), t.unitId(), b, c), coord), 200);
        assertThat(linkUnits(link)).containsExactlyInAnyOrder(t.unitId(), c);

        var beto = person(t, "Beto", t.unitId(), b);
        UUID his = link(t, beto.account(), Role.TEACHER, "ACTIVE", t.unitId());
        String session = session(beto.account(), his);
        assertThat(body(put(beto.teacher(), input("Beto", beto.email(), b), coord), 200).get("access").asText()).isEqualTo("ENDED");
        assertThat(status(his)).isEqualTo("ENDED");
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(401);

        var caio = person(t, "Caio", t.unitId(), b);
        UUID invited = link(t, caio.account(), Role.TEACHER, "PENDING", t.unitId());
        String code = invite(t, caio.account(), invited);
        body(put(caio.teacher(), input("Caio", caio.email(), b), coord), 200);
        assertThat(status(invited)).isEqualTo("ENDED");
        assertThat(inviteStatus(code)).isEqualTo(410);
    }

    @Test
    @DisplayName("CA12: unidade com turma ativa (titular ou auxiliar) dá 409 com a lista e nada muda; turma desativada, substituição e Evento não impedem nem mudam")
    void unitInUse() throws Exception {
        var t = tenant();
        UUID b = unit(t, "Zona Sul");
        UUID judo = modality(t, "Judô", t.unitId(), b);
        var coord = coordinator(t);
        var ana = person(t, "Ana", t.unitId(), b);
        UUID beto = teacher(t, "Beto", email(), b);
        teaches(t, ana.teacher(), judo);
        teaches(t, beto, judo);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b);
        String session = session(ana.account(), link);
        klass(t, b, "Judô Adulto", judo, ana.teacher(), "ACTIVE");
        UUID kids = klass(t, b, "Judô Kids", judo, beto, "ACTIVE", ana.teacher());
        klass(t, b, "Judô Antiga", judo, ana.teacher(), "INACTIVE");
        klass(t, t.unitId(), "Judô Manhã", judo, ana.teacher(), "ACTIVE");
        String lesson = "insert into lesson (id, organization_id, unit_id, class_id, lesson_date, starts_at, ends_at, teacher_id, substitute, title, modality_id) "
                + "values (?, ?, ?, ?, current_date + 5, '19:00', '20:00', ?, ?, ?, ?)";
        UUID covers = UUID.randomUUID(), event = UUID.randomUUID();
        adminJdbc().update(lesson, covers, t.orgId(), b, kids, ana.teacher(), true, null, null);
        adminJdbc().update(lesson, event, t.orgId(), b, null, ana.teacher(), false, "Aulão", judo);

        var refused = body(put(ana.teacher(), judoka("Outro Nome", ana.email(), judo, t.unitId()), coord), 409);
        assertThat(refused.get("code").asText()).isEqualTo("TEACHER_UNIT_IN_USE");
        assertThat(refused.get("fields").findValuesAsText("field")).containsOnly("class");
        assertThat(refused.get("fields").findValuesAsText("message")).containsExactly("Judô Adulto · Zona Sul", "Judô Kids · Zona Sul");
        assertThat(teacherUnits(ana.teacher())).containsExactlyInAnyOrder(t.unitId(), b);
        assertThat(linkUnits(link)).containsExactlyInAnyOrder(t.unitId(), b);
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);

        adminJdbc().update("update training_class set head_teacher_id = ? where name = 'Judô Adulto'", beto);
        adminJdbc().update("delete from training_class_assistant");
        body(put(ana.teacher(), judoka("Ana", ana.email(), judo, t.unitId()), coord), 200);
        assertThat(adminJdbc().queryForList("select teacher_id from lesson where id in (?, ?)", UUID.class, covers, event)).containsOnly(ana.teacher());
    }

    @Test
    @DisplayName("CA13: turma criada enquanto a unidade sai do cadastro: os dois terminam e nenhuma turma ativa fica com titular de fora")
    void unitLeavesWhileClassIsCreated() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        UUID judo = modality(t, "Judô", t.unitId(), b);
        var coord = coordinator(t);
        UUID ana = teacher(t, "Ana", email(), t.unitId(), b);
        teaches(t, ana, judo);
        String email = adminJdbc().queryForObject("select email from teacher where id = ?", String.class, ana);
        var r = crossing("teacher", ana, () -> put(ana, judoka("Ana", email, judo, t.unitId()), coord).getStatus(),
                () -> send(HttpMethod.POST, "/classes", classBody(b, judo, ana), coord).getStatus());
        assertThat(List.of(r.first(), r.second())).containsExactly(200, 400);
        assertThat(activeClasses(b)).isZero();
    }

    @Test
    @DisplayName("CA13: com a turma nova gravada antes, a unidade não sai")
    void classIsCreatedFirst() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        UUID judo = modality(t, "Judô", t.unitId(), b);
        var coord = coordinator(t);
        UUID ana = teacher(t, "Ana", email(), t.unitId(), b);
        teaches(t, ana, judo);
        String email = adminJdbc().queryForObject("select email from teacher where id = ?", String.class, ana);
        var r = crossing("teacher", ana, () -> send(HttpMethod.POST, "/classes", classBody(b, judo, ana), coord).getStatus(),
                () -> put(ana, judoka("Ana", email, judo, t.unitId()), coord).getStatus());
        assertThat(List.of(r.first(), r.second())).containsExactly(201, 409);
        assertThat(teacherUnits(ana)).contains(b);
    }

    @Test
    @DisplayName("CA13: turma editada para ele enquanto a unidade sai, e turma criada enquanto ele é inativado: a segunda é recusada")
    void otherCrossings() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        UUID judo = modality(t, "Judô", t.unitId(), b);
        var coord = coordinator(t);
        UUID ana = teacher(t, "Ana", email(), t.unitId(), b), beto = teacher(t, "Beto", email(), b);
        teaches(t, ana, judo);
        teaches(t, beto, judo);
        String email = adminJdbc().queryForObject("select email from teacher where id = ?", String.class, ana);
        UUID klass = klass(t, b, "Judô", judo, beto, "ACTIVE");
        var edited = crossing("teacher", ana, () -> put(ana, judoka("Ana", email, judo, t.unitId()), coord).getStatus(),
                () -> send(HttpMethod.PUT, "/classes/" + klass, classBody(b, judo, ana), coord).getStatus());
        assertThat(List.of(edited.first(), edited.second())).containsExactly(200, 400);

        var created = crossing("teacher", ana, () -> deactivate(ana, coord).getStatus(),
                () -> send(HttpMethod.POST, "/classes", classBody(t.unitId(), judo, ana), coord).getStatus());
        assertThat(List.of(created.first(), created.second())).containsExactly(200, 400);
        assertThat(activeClasses(t.unitId())).isZero();
    }

    @Test
    @DisplayName("CA14: a gestão da unidade tirada do cadastro continua ligada, com a sessão dela")
    void managementStays() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var ana = person(t, "Ana", t.unitId(), b);
        link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b);
        UUID managing = link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", b);
        String session = session(ana.account(), managing);
        body(put(ana.teacher(), input("Ana", ana.email(), t.unitId()), coordinator(t)), 200);
        assertThat(status(managing)).isEqualTo("ACTIVE");
        assertThat(linkUnits(managing)).containsExactly(b);
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA15: o Administrador só mexe nas unidades dele: a de fora fica no cadastro e no acesso")
    void administratorReach() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B"), c = unit(t, "C");
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b);
        String session = session(ana.account(), link);
        body(put(ana.teacher(), input("Ana", ana.email(), t.unitId()), administrator(t, t.unitId())), 200);
        assertThat(linkUnits(link)).containsExactlyInAnyOrder(t.unitId(), b);
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
        body(put(ana.teacher(), input("Ana", ana.email(), c), administrator(t, t.unitId(), c)), 200);
        assertThat(teacherUnits(ana.teacher())).containsExactlyInAnyOrder(b, c);
        assertThat(linkUnits(link)).containsExactlyInAnyOrder(b, c);
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("Unidade já desativada que sai do cadastro ao salvar não derruba a sessão")
    void inactiveUnitLeavesQuietly() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b);
        adminJdbc().update("update unit set active = false where id = ?", b);
        String session = session(ana.account(), link);
        body(put(ana.teacher(), input("Ana", ana.email(), t.unitId()), coordinator(t)), 200);
        assertThat(linkUnits(link)).containsExactly(t.unitId());
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA23: editar: 401, 403 e 404, sem mudar unidade, vínculo nem sessão")
    void permissionsAndIsolation() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID b = unit(t, "B"), c = unit(t, "C");
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b);
        String session = session(ana.account(), link);
        record Case(AccountPrincipal who, UUID unit, int status) {}
        for (Case k : List.of(new Case(null, b, 401), new Case(who(t, Role.TEACHER), b, 403), new Case(who(t, Role.STUDENT), b, 403), new Case(who(t, Role.GUARDIAN), b, 403),
                new Case(administrator(t, c), c, 404), new Case(coordinator(other), other.unitId(), 404), new Case(administrator(other, other.unitId()), other.unitId(), 404))) {
            assertThat(put(ana.teacher(), input("Ana", ana.email(), k.unit()), k.who()).getStatus()).isEqualTo(k.status());
        }
        assertThat(teacherUnits(ana.teacher())).isEqualTo(Set.of(t.unitId(), b));
        assertThat(linkUnits(link)).isEqualTo(Set.of(t.unitId(), b));
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("#1185 CA8 (RN-PRO-05): o Administrador tira o professor da única unidade que administra: 204, cadastro e vínculo ficam com a outra, a sessão cai e ele deixa de ver o cadastro")
    void leavesOnlyUnitOfAdministrator() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var admin = administrator(t, t.unitId());
        var ana = person(t, "Ana", t.unitId(), b);
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b);
        String session = session(ana.account(), link);
        var gone = put(ana.teacher(), input("Ana", ana.email()), admin);
        assertThat(gone.getStatus()).as(gone.getContentAsString()).isEqualTo(204);
        assertThat(gone.getContentAsString()).isEmpty();
        assertThat(teacherUnits(ana.teacher())).containsExactly(b);
        assertThat(linkUnits(link)).containsExactly(b);
        assertThat(status(link)).isEqualTo("ACTIVE");
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(401);
        var audit = json.readTree(adminJdbc().queryForObject("select jsonb_build_object('before', before_data::jsonb, 'after', after_data::jsonb)::text from audit_log "
                + "where organization_id = ? and action = 'teacher.updated'", String.class, t.orgId()));
        assertThat(audit.get("before").toString()).contains(t.unitId().toString(), b.toString());
        assertThat(audit.get("after").toString()).contains(b.toString()).doesNotContain(t.unitId().toString());
        assertThat(send(HttpMethod.GET, "/teachers/" + ana.teacher(), null, admin).getStatus()).isEqualTo(404);
        assertThat(body(send(HttpMethod.GET, "/teachers/" + ana.teacher(), null, coordinator(t)), 200).get("units").findValuesAsText("id")).containsExactly(b.toString());

        var beto = person(t, "Beto", t.unitId(), b);
        UUID his = link(t, beto.account(), Role.TEACHER, "ACTIVE", t.unitId());
        assertThat(put(beto.teacher(), input("Beto", beto.email()), admin).getStatus()).isEqualTo(204);
        assertThat(status(his)).isEqualTo("ENDED");
        assertThat(teacherUnits(beto.teacher())).containsExactly(b);
    }

    @Test
    @DisplayName("#1185 CA9 (RN-TUR-05): com turma ativa na unidade, sair de todas dá 409 com a lista e nada muda")
    void onlyUnitInUse() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B"), judo = modality(t, "Judô", t.unitId(), b);
        var ana = person(t, "Ana", t.unitId(), b);
        UUID beto = teacher(t, "Beto", email(), t.unitId(), b);
        teaches(t, ana.teacher(), judo);
        teaches(t, beto, judo);
        klass(t, t.unitId(), "Judô Kids", judo, beto, "ACTIVE", ana.teacher());
        UUID link = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b);
        var admin = administrator(t, t.unitId());
        for (UUID id : List.of(ana.teacher(), beto)) {
            String email = adminJdbc().queryForObject("select email from teacher where id = ?", String.class, id);
            var refused = body(put(id, judoka("Outro Nome", email, judo), admin), 409);
            assertThat(refused.get("code").asText()).isEqualTo("TEACHER_UNIT_IN_USE");
            assertThat(teacherUnits(id)).containsExactlyInAnyOrder(t.unitId(), b);
        }
        assertThat(linkUnits(link)).containsExactlyInAnyOrder(t.unitId(), b);
    }

    @Test
    @DisplayName("#1185 CA10: sem unidade continua 400 ao criar, para o Coordenador, para quem alcança todas e quando a outra unidade está desativada")
    void emptyUnitsStillRefused() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var ana = person(t, "Ana", t.unitId(), b);
        var admin = administrator(t, t.unitId());
        record Case(HttpMethod method, String path, AccountPrincipal who) {}
        String edit = "/teachers/" + ana.teacher();
        for (Case k : List.of(new Case(HttpMethod.POST, "/teachers", admin), new Case(HttpMethod.POST, "/teachers", coordinator(t)), new Case(HttpMethod.PUT, edit, coordinator(t)),
                new Case(HttpMethod.PUT, edit, administrator(t, t.unitId(), b)))) {
            var refused = body(send(k.method(), k.path(), input("Ana", ana.email()), k.who()), 400);
            assertThat(refused.get("fields").findValuesAsText("field")).containsExactly("unitIds");
        }
        adminJdbc().update("update unit set active = false where id = ?", b);
        assertThat(body(put(ana.teacher(), input("Ana", ana.email()), admin), 400).get("fields").findValuesAsText("field")).containsExactly("unitIds");
        assertThat(teacherUnits(ana.teacher())).containsExactlyInAnyOrder(t.unitId(), b);
    }
}
