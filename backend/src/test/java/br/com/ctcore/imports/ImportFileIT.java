package br.com.ctcore.imports;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.storage.FileStorage;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class ImportFileIT extends ImportsBase {
    @Autowired FileStorage storage;

    private static byte[] csv(int rows) {
        return ("Nome;CPF\n" + "Ana;1\n".repeat(rows)).getBytes(StandardCharsets.UTF_8);
    }

    private int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    @Test
    @DisplayName("CA4, CA5, CA10: o arquivo aceito fica em import_file com a unidade, no armazenamento, e é auditado sem dado pessoal")
    void accepted() throws Exception {
        var t = tenant();
        var admin = member(t, Role.ADMINISTRATOR);
        var r = send(upload(csv(5000), "STUDENTS", t.unitId()), admin);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        assertThat(r.getContentAsString()).contains("\"rows\":5000");
        var xlsx = send(upload(SpreadsheetsTest.xlsxWith(3), "PLANS", t.unitId()), admin);
        assertThat(xlsx.getStatus()).as(xlsx.getContentAsString()).isEqualTo(201);
        List<String> names = adminJdbc().queryForList("select storage_name from import_file where organization_id = ? and unit_id = ?", String.class, t.orgId(),
                t.unitId());
        assertThat(names).hasSize(2);
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            names.forEach(n -> assertThat(storage.get(n)).isNotEmpty());
        }
        assertThat(adminJdbc().queryForList("select after_data::text from audit_log where organization_id = ? and action = 'import_file.uploaded'", String.class,
                t.orgId())).hasSize(2).allSatisfy(a -> assertThat(a).doesNotContain("planilha", "Ana"));
    }

    @Test
    @DisplayName("CA4, CA10: recusa com 422 e o motivo, sem guardar nem auditar")
    void refused() throws Exception {
        var t = tenant();
        var admin = member(t, Role.ADMINISTRATOR);
        for (byte[] bad : List.of(csv(5001), csv(0), new byte[0], "%PDF-1.7\nx".getBytes(StandardCharsets.UTF_8), new byte[FileStorage.MAX_BYTES + 1])) {
            var r = send(upload(bad, "STUDENTS", t.unitId()), admin);
            assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("\"file\"");
        }
        assertThat(send(upload(csv(1), "OUTRO", t.unitId()), admin).getStatus()).isEqualTo(422);
        assertThat(count("select count(*) from import_file where organization_id = ?", t.orgId())).isZero();
        assertThat(count("select count(*) from audit_log where organization_id = ? and action like 'import%'", t.orgId())).isZero();
    }

    @Test
    @DisplayName("CA1, CA2: Professor, outra unidade e outra organização não enviam")
    void access() throws IOException, Exception {
        var t = tenant();
        var other = tenant();
        for (var who : List.of(member(t, Role.TEACHER), otherUnitAdmin(t), member(other, Role.COORDINATOR))) {
            assertThat(send(upload(csv(1), "STUDENTS", t.unitId()), who).getStatus()).isEqualTo(403);
        }
        assertThat(send(upload(csv(1), "STUDENTS", t.unitId()), null).getStatus()).isEqualTo(401);
        assertThat(count("select count(*) from import_file")).isZero();
    }

    @Test
    @DisplayName("#1196 CA15: envio sem o arquivo responde 400 em file, sem guardar nada")
    void missingFile() throws Exception {
        var t = tenant();
        var r = send(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart("/api/v1/imports/files").param("type", "STUDENTS")
                .param("unitId", t.unitId().toString()), member(t, Role.ADMINISTRATOR));
        assertThat(r.getStatus()).isEqualTo(400);
        assertThat(r.getContentAsString()).contains("\"VALIDATION_ERROR\"", "\"file\"");
        assertThat(count("select count(*) from import_file")).isZero();
    }
}
