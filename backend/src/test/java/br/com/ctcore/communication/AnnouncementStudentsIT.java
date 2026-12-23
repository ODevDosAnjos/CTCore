package br.com.ctcore.communication;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** Issue 799 (CA4, CA5): comunicado aos alunos selecionados: destinatários, tudo ou nada, permissão e isolamento. */
class AnnouncementStudentsIT extends AnnouncementBase {
    private static Map<String, Object> to(UUID unit, UUID... students) {
        return Map.of("targetKind", "STUDENTS", "unitId", unit, "studentIds", List.of(students), "type", "GENERAL", "title", "Aviso", "body", "Texto",
                "channels", List.of("EMAIL"));
    }

    @Test
    @DisplayName("CA4: só os marcados recebem (adulto) ou os responsáveis deles; a lista mostra o destino STUDENTS")
    void recipients() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID teacher = teacher(t, null);
        UUID klass = klass(t, "Turma", teacher);
        UUID marked = enrolled(t, klass, teacher, "1990-01-01", "marcado@example.com", "ACTIVE");
        enrolled(t, klass, teacher, "1990-01-01", "fora@example.com", "ACTIVE");
        var preview = ok(post("/announcements/preview", to(t.unitId(), marked), coordinator), 200);
        assertThat(preview.get("students").asInt()).isEqualTo(1);
        assertThat(preview.get("recipients").asInt()).isEqualTo(1);
        var created = ok(post("/announcements", to(t.unitId(), marked), coordinator), 201);
        assertThat(created.get("recipients").asInt()).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select to_email from email_message", String.class)).containsExactly("marcado@example.com");
        var item = ok(send(HttpMethod.GET, "/announcements", coordinator), 200).get("items").get(0);
        assertThat(item.get("target").get("kind").asText()).isEqualTo("STUDENTS");
        assertThat(item.get("target").get("name").isNull()).isTrue();
        assertThat(count("select count(*) from announcement_student where student_id = ?", marked)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: um sem modalidade ativa na unidade dá 400 em studentIds[n] e nada é gravado; outra organização 404; Professor e unidade fora do alcance 403")
    void refusals() throws Exception {
        Tenant t = tenant(), other = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID teacher = teacher(t, null);
        UUID klass = klass(t, "Turma", teacher);
        UUID marked = enrolled(t, klass, teacher, "1990-01-01", null, "ACTIVE");
        UUID outsider = student(t, "1990-01-01");
        var r = post("/announcements", to(t.unitId(), marked, outsider), coordinator);
        var fields = ok(r, 400).get("fields").get(0);
        assertThat(fields.get("field").asText()).isEqualTo("studentIds[1]");
        assertThat(fields.get("message").asText()).startsWith("Aluno Sintetico:");
        assertThat(post("/announcements", to(t.unitId(), marked, student(other, "1990-01-01")), coordinator).getStatus()).isEqualTo(404);
        assertThat(post("/announcements", to(t.unitId(), marked), accountIn(t, Role.TEACHER, t.unitId())).getStatus()).isEqualTo(403);
        assertThat(post("/announcements", to(t.unitId(), marked), accountIn(t, Role.ADMINISTRATOR, secondUnit(t))).getStatus()).isEqualTo(403);
        assertThat(count("select count(*) from announcement")).isZero();
        assertThat(count("select count(*) from email_message")).isZero();
    }
}
