package br.com.ctcore.imports;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ImportTemplateIT extends ImportsBase {

    @Test
    @DisplayName("CA3: os seis tipos em CSV e XLSX, com nome de arquivo; tipo desconhecido 404 e formato 422")
    void downloads() throws Exception {
        var t = tenant();
        var coordinator = member(t, Role.COORDINATOR);
        for (ImportType type : ImportType.values()) {
            var csv = send(template(type, "csv", t.unitId()), coordinator);
            assertThat(csv.getStatus()).isEqualTo(200);
            assertThat(csv.getContentAsString(StandardCharsets.UTF_8)).isEqualTo("\uFEFF" + String.join(";", type.columns()) + "\r\n");
            assertThat(csv.getHeader("Content-Disposition")).contains("modelo-" + type.fileName() + ".csv");
            var xlsx = send(template(type, "xlsx", t.unitId()), member(t, Role.ADMINISTRATOR));
            assertThat(xlsx.getStatus()).isEqualTo(200);
            assertThat(xlsx.getContentAsByteArray()).startsWith('P', 'K');
        }
        assertThat(send(template("OUTRO", "csv", t.unitId()), coordinator).getStatus()).isEqualTo(404);
        assertThat(send(template(ImportType.PLANS, "pdf", t.unitId()), coordinator).getStatus()).isEqualTo(422);
    }

    @Test
    @DisplayName("CA1, CA2: sem sessão 401; Professor, Aluno, outra unidade e outra organização 403")
    void access() throws Exception {
        var t = tenant();
        var other = tenant();
        var request = template(ImportType.PLANS, "csv", t.unitId());
        assertThat(send(request, null).getStatus()).isEqualTo(401);
        for (var who : java.util.List.of(member(t, Role.TEACHER), member(t, Role.STUDENT), otherUnitAdmin(t), member(other, Role.COORDINATOR))) {
            assertThat(send(template(ImportType.PLANS, "csv", t.unitId()), who).getStatus()).isEqualTo(403);
        }
    }
}
