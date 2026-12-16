package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.storage.FileStorage;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;

/** RF-LGP-01 (RN-LGP-04): "Baixar dados" do aluno pelo portal e pela ficha, com banco real. */
class StudentDataExportIT extends StudentDataExportBase {
    @Autowired FileStorage storage;

    @Test
    @DisplayName("CA1, CA4: o Aluno baixa as seis seções, em centavos e com IP mascarado, sem nada interno")
    void portalAdult() throws Exception {
        Tenant a = tenant();
        UUID acc = account("aluno@pad.example"), other = account("resp-de-fora@pad.example");
        UUID student = full(a, "Aluno Sintético", acc);
        guardian(a, other, "11144477735", true, student);
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 1, 2, 3};
        try (var ignored = OrganizationContext.open(ScopedAudit.system(a.orgId()))) {
            storage.put("student-foto.png", png, "image/png");
        }
        adminJdbc().update("update student set photo = 'student-foto.png', cpf = '52998224725', email = 'aluno@pad.example', phone = '11999990000' where id = ?", student);

        MockHttpServletResponse r = download(PORTAL, portal(a, acc, Role.STUDENT));

        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(r.getHeader("Content-Disposition")).startsWith("attachment").contains("meus-dados-ctcore.json");
        JsonNode all = body(r), s = all.path("students");
        assertThat(s).hasSize(1);
        JsonNode item = s.get(0);
        assertThat(item.path("registration").path("name").asText()).isEqualTo("Aluno Sintético");
        assertThat(item.path("registration").path("cpf").asText()).isEqualTo("52998224725");
        assertThat(item.path("registration").path("photo").path("contentType").asText()).isEqualTo("image/png");
        assertThat(Base64.getDecoder().decode(item.path("registration").path("photo").path("base64").asText())).isEqualTo(png);
        assertThat(item.path("enrollments")).hasSize(1);
        assertThat(item.path("enrollments").get(0).path("modalities")).hasSize(1);
        assertThat(item.path("enrollments").get(0).path("modalities").get(0).path("status").asText()).isEqualTo("ACTIVE");
        assertThat(item.path("graduations")).hasSize(1);
        assertThat(item.path("graduations").get(0).path("level").asText()).isEqualTo("Faixa Azul");
        assertThat(item.path("graduations").get(0).path("degree").asInt()).isEqualTo(2);
        assertThat(item.path("charges")).hasSize(2);
        assertThat(item.path("charges").get(0).path("amountCents").asLong()).isEqualTo(15000);
        assertThat(item.path("payments")).hasSize(1);
        assertThat(item.path("payments").get(0).path("amountCents").asLong()).isEqualTo(15000);
        assertThat(item.path("payments").get(0).path("feePassedCents").asLong()).isEqualTo(120);
        assertThat(item.path("acceptances").path("terms")).hasSize(1);
        assertThat(item.path("acceptances").path("terms").get(0).path("ip").asText()).isEqualTo("203.0.113");
        assertThat(item.path("acceptances").path("modalityConfirmations").get(0).path("ip").asText()).isEqualTo("203.0.113");
        assertThat(item.path("acceptances").path("modalityConfirmations").get(0).path("planValueCents").asLong()).isEqualTo(15000);
        // CA4: nada interno, nada de conta, de responsável nem IP inteiro.
        String text = r.getContentAsString();
        assertThat(text).doesNotContain("203.0.113.77", "203.0.113.78", "OBS-INTERNA", "EXT-SEGREDO", "MOTIVO-INTERNO", "11144477735", "11987654321", "Responsável",
                acc.toString(), other.toString());
        assertThat(text.toLowerCase()).doesNotContain("password", "hash", "token", "secret", "observation", "reason", "accountid", "signed", "x-amz");
    }

    @Test
    @DisplayName("CA2: o Responsável baixa os dois filhos e nenhum aluno que não é ligado a ele")
    void guardianTwoChildren() throws Exception {
        Tenant a = tenant();
        UUID acc = account("resp@pad.example"), otherGuardian = account("outro-resp@pad.example");
        UUID s1 = student(a, "Filho Um", "2015-01-01", null), s2 = student(a, "Filho Dois", "2016-01-01", null);
        UUID stranger = student(a, "Filho Um", "2015-01-01", null), adult = student(a, "Adulto Ao Lado", "1990-01-01", null);
        guardian(a, acc, "11144477735", true, s1, s2);
        guardian(a, otherGuardian, "52998224725", true, stranger);

        JsonNode s = students(download(PORTAL, portal(a, acc, Role.GUARDIAN)));

        assertThat(s).hasSize(2);
        assertThat(List.of(s.get(0).path("registration").path("name").asText(), s.get(1).path("registration").path("name").asText())).containsExactly("Filho Dois", "Filho Um");
        assertThat(s.toString()).doesNotContain("Adulto Ao Lado");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = ? and entity_id in (?, ?)", Integer.class, AUDIT, s1.toString(), s2.toString())).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = ? and entity_id in (?, ?)", Integer.class, AUDIT, stranger.toString(), adult.toString())).isZero();
    }

    @Test
    @DisplayName("CA3: com vínculo em duas organizações, a sessão da A não traz nada da B")
    void sessionOrganization() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID acc = account("duas@pad.example");
        full(a, "Aluno Da A", acc);
        full(b, "Aluno Da B", acc);

        MockHttpServletResponse r = download(PORTAL, portal(a, acc, Role.STUDENT));

        assertThat(students(r)).hasSize(1);
        assertThat(r.getContentAsString()).contains("Aluno Da A").doesNotContain("Aluno Da B");
        assertThat(body(r).path("organization").asText()).startsWith("Synthetic " + a.orgId());
        assertThat(audits(AUDIT, a.orgId())).isEqualTo(1);
        assertThat(audits(AUDIT, b.orgId())).isZero();
    }

    @Test
    @DisplayName("CA5: o Coordenador baixa o aluno pela ficha, igual ao do portal; o Administrador só o da sua unidade")
    void ficha() throws Exception {
        Tenant a = tenant();
        UUID acc = account("aluno@pad.example");
        UUID student = full(a, "Aluno Sintético", acc);

        MockHttpServletResponse r = ficha(student, staff(a, Role.COORDINATOR, a.unitId()));

        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(r.getHeader("Content-Disposition")).startsWith("attachment").contains("dados-do-aluno-ctcore.json");
        assertThat(students(r)).hasSize(1);
        assertThat(students(r)).isEqualTo(students(download(PORTAL, portal(a, acc, Role.STUDENT))));
        assertThat(ficha(student, staff(a, Role.ADMINISTRATOR, a.unitId())).getStatus()).isEqualTo(200);
        assertThat(ficha(student, staff(a, Role.ADMINISTRATOR, secondUnit(a))).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA5: aluno em duas unidades: o Administrador de uma recebe só as cobranças e os pagamentos dela; o Coordenador e o portal, as duas")
    void fichaTwoUnits() throws Exception {
        Tenant a = tenant();
        UUID acc = account("aluno@pad.example");
        UUID student = full(a, "Aluno Sintético", acc), unitB = secondUnit(a);
        UUID chargeB = charge(a, student, "PAID", 9900);
        adminJdbc().update("update charge set unit_id = ? where id = ?", unitB, chargeB);
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, fee_passed_cents, method, origin, paid_at) "
                + "values (?, ?, ?, ?, ?, 9900, 0, 'PIX_MP', 'PORTAL', now())", UUID.randomUUID(), a.orgId(), chargeB, student, unitB);

        JsonNode admin = students(ficha(student, staff(a, Role.ADMINISTRATOR, a.unitId()))).get(0);
        assertThat(admin.path("charges").findValuesAsText("amountCents")).containsExactly("15000", "15000");
        assertThat(admin.path("payments").findValuesAsText("amountCents")).containsExactly("15000");
        for (JsonNode whole : List.of(students(ficha(student, staff(a, Role.COORDINATOR, a.unitId()))).get(0), students(download(PORTAL, portal(a, acc, Role.STUDENT))).get(0))) {
            assertThat(whole.path("charges").findValuesAsText("amountCents")).containsExactlyInAnyOrder("15000", "15000", "9900");
            assertThat(whole.path("payments").findValuesAsText("amountCents")).containsExactlyInAnyOrder("15000", "9900");
        }
    }

    @Test
    @DisplayName("CA8: uma auditoria por aluno com o perfil e o IP, sem o conteúdo; o histórico mostra o evento e a última alteração não muda")
    void audit() throws Exception {
        Tenant a = tenant();
        UUID acc = account("resp@pad.example");
        UUID s1 = student(a, "Filho Um", "2015-01-01", null), s2 = student(a, "Filho Dois", "2016-01-01", null);
        guardian(a, acc, "11144477735", true, s1, s2);
        AccountPrincipal coordinator = staff(a, Role.COORDINATOR, a.unitId());
        String before = body(download("/api/v1/students/" + s1 + "/record", coordinator)).path("lastChange").toString();

        assertThat(download(PORTAL, portal(a, acc, Role.GUARDIAN)).getStatus()).isEqualTo(200);
        assertThat(ficha(s1, coordinator).getStatus()).isEqualTo(200);

        assertThat(audits(AUDIT, a.orgId())).isEqualTo(3);
        var rows = adminJdbc().queryForList("select actor_profile, ip, before_data, after_data, entity_id from audit_log where action = ? and organization_id = ? order by occurred_at, id", AUDIT, a.orgId());
        assertThat(rows).extracting(m -> m.get("actor_profile")).containsExactly("GUARDIAN", "GUARDIAN", "COORDINATOR");
        assertThat(rows).allSatisfy(m -> {
            assertThat(m.get("ip")).isNotNull();
            assertThat(m.get("before_data")).isNull();
            assertThat(m.get("after_data")).isNull();
        });
        JsonNode history = body(download("/api/v1/students/" + s1 + "/history", coordinator)).path("items");
        assertThat(history.toString()).contains(AUDIT);
        assertThat(body(download("/api/v1/students/" + s1 + "/record", coordinator)).path("lastChange").toString()).isEqualTo(before);
    }
}
