package br.com.ctcore.communication;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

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
            assertThat(call(MockMvcRequestBuilders.multipart("/api/v1/announcements/image").file(new MockMultipartFile("file", "a.png", "image/png", new byte[] {1})), teacher)
                    .getResponse().getStatus()).as("image " + flags).isEqualTo(403);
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
}
