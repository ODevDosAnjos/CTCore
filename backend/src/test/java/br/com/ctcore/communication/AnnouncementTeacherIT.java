package br.com.ctcore.communication;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** Issue 904 (RN-COM-01): o Professor não envia comunicado, só lê o das turmas dele. */
class AnnouncementTeacherIT extends AnnouncementBase {
    @Test
    @DisplayName("CA1: toda rota de envio e de apoio ao envio responde 403 ao Professor, com a posição 0 ligada ou não, e nada é gravado")
    void teacherCannotSend() throws Exception {
        Tenant t = tenant();
        AccountPrincipal teacher = accountIn(t, Role.TEACHER, t.unitId());
        UUID klass = klass(t, "Turma do Prof", teacher(t, teacher));
        UUID scheduled = announcement(t, account(t, Role.COORDINATOR), "CLASS", t.unitId(), klass, "GENERAL", "Agendado", "2099-01-01T12:00:00Z", null);
        long before = count("select count(*) from announcement");
        Map<String, Object> draft = Map.of("targetKind", "CLASS", "classId", klass, "type", "GENERAL", "title", "T", "body", "B");
        for (String flags : new String[] {"{true,true,true,true,true}", "{false,true,true,true,false}"}) {
            adminJdbc().update("update unit_settings set teacher_permissions = '" + flags + "' where unit_id = ?", t.unitId());
            assertThat(post("/announcements", draft, teacher).getStatus()).as("POST " + flags).isEqualTo(403);
            assertThat(post("/announcements/preview", draft, teacher).getStatus()).as("preview " + flags).isEqualTo(403);
            for (String path : new String[] {"/announcements/targets", "/announcements/templates", "/announcements/daily-limit", "/announcements/authors"}) {
                assertThat(send(HttpMethod.GET, path, teacher).getStatus()).as(path + " " + flags).isEqualTo(403);
            }
            assertThat(send(HttpMethod.DELETE, "/announcements/" + scheduled, teacher).getStatus()).as("delete " + flags).isEqualTo(403);
        }
        assertThat(count("select count(*) from announcement")).isEqualTo(before);
    }

    @Test
    @DisplayName("CA8/CA9: o Professor lê (só leitura) o das turmas dele e o que já enviou, sem chave; o de outra organização e o de turma alheia não aparecem")
    void teacherReadsOwnScope() throws Exception {
        Tenant a = tenant(), b = tenant();
        AccountPrincipal coordinator = account(a, Role.COORDINATOR), teacher = account(a, Role.TEACHER), foreignTeacher = account(b, Role.TEACHER);
        UUID mine = klass(a, "Minha", teacher(a, teacher)), theirs = klass(a, "Alheia", teacher(a, null));
        announcement(a, coordinator, "CLASS", a.unitId(), mine, "GENERAL", "Da minha turma", null, "2026-10-05T15:00:00Z");
        announcement(a, coordinator, "CLASS", a.unitId(), theirs, "GENERAL", "Da turma alheia", null, "2026-10-05T14:00:00Z");
        sentToUnit(a, teacher, "Enviado antes", "2026-10-05T12:00:00Z");
        adminJdbc().update("update unit_settings set teacher_permissions = '{false,false,false,false,false}' where unit_id = ?", a.unitId());
        assertThat(titles("?sort=date,desc", teacher)).containsExactly("Da minha turma", "Enviado antes");
        assertThat(titles("", foreignTeacher)).isEmpty();
        assertThat(titles("", accountIn(a, Role.TEACHER, a.unitId()))).isEmpty();
    }

    private void body(UUID id, String text) {
        adminJdbc().update("update announcement set body = ? where id = ?", text, id);
    }

    @Test
    @DisplayName("Issue 1188 CA1/CA4: o Professor recebe o texto sem os sinais, como titular, auxiliar e no de várias turmas; a gestão recebe body nulo")
    void teacherReadsTheText() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR), teacher = account(t, Role.TEACHER);
        UUID me = teacher(t, teacher), another = teacher(t, null);
        UUID mine = klass(t, "Minha", me), assisted = klass(t, "Auxiliar", another);
        adminJdbc().update("insert into training_class_assistant (organization_id, class_id, teacher_id) values (?, ?, ?)", t.orgId(), assisted, me);
        body(announcement(t, coordinator, "CLASS", t.unitId(), mine, "GENERAL", "Titular", null, "2026-10-05T15:00:00Z"),
                "**Atenção** <b>\n\n- item 1\nVeja [o site](https://exemplo.test/x)");
        body(announcement(t, coordinator, "CLASS", t.unitId(), assisted, "GENERAL", "Auxiliar", null, "2026-10-05T14:00:00Z"), "Texto da auxiliar");
        UUID classes = announcement(t, coordinator, "CLASSES", t.unitId(), null, "NO_CLASS_DAY", "Recesso", null, "2026-10-05T13:00:00Z");
        body(classes, "Texto do recesso");
        adminJdbc().update("insert into announcement_class (organization_id, announcement_id, class_id) values (?, ?, ?)", t.orgId(), classes, mine);

        assertThat(ok(send(HttpMethod.GET, "/announcements?sort=date,desc", teacher), 200).get("items").findValuesAsText("body"))
                .containsExactly("Atenção <b>\n\n- item 1\nVeja o site (https://exemplo.test/x)", "Texto da auxiliar", "Texto do recesso");
        for (AccountPrincipal who : new AccountPrincipal[] {coordinator, accountIn(t, Role.ADMINISTRATOR, t.unitId())}) {
            assertThat(ok(send(HttpMethod.GET, "/announcements", who), 200).get("items")).as(who.role().name()).hasSize(3).allMatch(i -> i.get("body").isNull());
        }
    }

    @Test
    @DisplayName("Issue 1188 CA2: agendado para a turma dele ou criado por ele não aparece nem conta no total; depois do envio, aparece. A gestão continua vendo")
    void scheduledIsHidden() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR), teacher = account(t, Role.TEACHER);
        UUID klass = klass(t, "Minha", teacher(t, teacher));
        UUID toClass = announcement(t, coordinator, "CLASS", t.unitId(), klass, "GENERAL", "Agendado para a turma", "2099-01-01T12:00:00Z", null);
        scheduledToUnit(t, teacher, "Agendado por ele");
        assertThat(ok(send(HttpMethod.GET, "/announcements", teacher), 200).get("total").asInt()).isZero();
        assertThat(titles("", teacher)).isEmpty();
        assertThat(ok(send(HttpMethod.GET, "/announcements", coordinator), 200).get("items")).hasSize(2).allMatch(i -> i.get("editable").asBoolean());
        adminJdbc().update("update announcement set sent_at = '2026-10-05T15:00:00Z', recipient_count = 1 where id = ?", toClass);
        assertThat(titles("", teacher)).containsExactly("Agendado para a turma");
    }

    @Test
    @DisplayName("Issue 1188 CA3: o texto não chega ao Professor de outra organização ou de outra turma, nem por filtro; Aluno e Responsável 403, anônimo 401; a leitura para editar segue 403")
    void textStaysInReach() throws Exception {
        Tenant a = tenant(), b = tenant();
        AccountPrincipal coordinator = account(a, Role.COORDINATOR), teacher = account(a, Role.TEACHER), otherClass = account(a, Role.TEACHER), foreign = account(b, Role.TEACHER);
        UUID klass = klass(a, "Minha", teacher(a, teacher));
        klass(a, "Outra", teacher(a, otherClass));
        klass(b, "Da B", teacher(b, foreign));
        UUID id = announcement(a, coordinator, "CLASS", a.unitId(), klass, "GENERAL", "Reservado", null, "2026-10-05T15:00:00Z");
        body(id, "Segredo da turma");
        for (String flags : new String[] {"{true,true,true,true,true}", "{false,false,false,false,false}"}) {
            adminJdbc().update("update unit_settings set teacher_permissions = '" + flags + "'");
            for (AccountPrincipal who : new AccountPrincipal[] {otherClass, foreign}) {
                for (String query : new String[] {"", "?classId=" + klass}) {
                    var response = send(HttpMethod.GET, "/announcements" + query, who);
                    assertThat(ok(response, 200).get("total").asInt()).as(query + flags).isZero();
                    assertThat(response.getContentAsString()).doesNotContain("Segredo da turma");
                }
            }
            assertThat(send(HttpMethod.GET, "/announcements/" + id, teacher).getStatus()).isEqualTo(403);
        }
        for (Role role : new Role[] {Role.STUDENT, Role.GUARDIAN}) assertThat(send(HttpMethod.GET, "/announcements", account(a, role)).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.GET, "/announcements", null).getStatus()).isEqualTo(401);
    }
}
