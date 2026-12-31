package br.com.ctcore.student;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

/** RF-INA-02, RN-INA-06 (issues 110 e 1277): bloqueio pela gestão, de um aluno e de vários. */
@Import(PortalClock.class)
class ManualDeactivationIT extends BlockBase {
    private static final String REASON = "\"reason\":\"STUDENT_REQUEST\"";

    private String body(String reason, UUID... rows) {
        return "{\"modalityRowIds\":[" + quoted(rows) + "]," + reason + "}";
    }

    private static String quoted(UUID... ids) {
        return List.of(ids).stream().map(id -> "\"" + id + "\"").collect(Collectors.joining(","));
    }

    private int blockOne(AccountPrincipal who, UUID student, String json) throws Exception {
        return send(who, "POST", "/students/" + student + "/block", json);
    }

    private int batch(AccountPrincipal who, UUID... students) throws Exception {
        return send(who, "POST", "/students/block", "{\"studentIds\":[" + quoted(students) + "]," + REASON + "}");
    }

    @Test
    @DisplayName("CA1: bloqueia só a escolhida, com motivo, ator, data e um e-mail; bloqueadas as duas, o aluno fica Inativo")
    void oneThenBoth() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "gestao@aluno.example");
        UUID first = setup(t, s, 0).row(), second = setup(t, s, 1).row();
        AccountPrincipal coordinator = coordinator(t);

        assertThat(blockOne(coordinator, s, body(REASON, first))).isEqualTo(200);

        assertThat(situation(first)).isEqualTo("BLOCKED_MANAGEMENT");
        assertThat(situation(second)).isEqualTo("ACTIVE");
        assertThat(adminJdbc().queryForObject("select reason_code || ' ' || actor_id from audit_log where action = 'student.modality_inactivated' and entity_id = ?",
                String.class, s.toString())).isEqualTo("STUDENT_REQUEST " + coordinator.accountId());
        assertThat(mails("MODALITY_BLOCKED", "gestao@aluno.example")).isEqualTo(1);
        JsonNode enrollment = fetch(coordinator, "/students/" + s + "/enrollment");
        assertThat(enrollment.get("status").asText()).isEqualTo("ACTIVE");
        JsonNode blocked = null;
        for (JsonNode m : enrollment.get("modalities")) {
            if (m.get("id").asText().equals(first.toString())) blocked = m;
        }
        assertThat(blocked.get("blockedAt").asText()).startsWith("2026-12-16");

        assertThat(blockOne(coordinator, s, body(REASON, second))).isEqualTo(200);
        assertThat(fetch(coordinator, "/students/" + s + "/enrollment").get("status").asText()).isEqualTo("INACTIVE");
    }

    @Test
    @DisplayName("CA2: pedido inválido, situação errada, perfil e isolamento não mudam nada")
    void refused() throws Exception {
        Tenant t = connected(), other = connected();
        UUID s = adult(t, "recusa@aluno.example");
        UUID row = setup(t, s, 0).row(), blocked = setup(t, s, 1).row();
        status(blocked, "BLOCKED_OVERDUE");
        AccountPrincipal coordinator = coordinator(t);

        assertThat(blockOne(coordinator, s, "{\"modalityRowIds\":[\"" + row + "\"]}")).isEqualTo(400);
        assertThat(blockOne(coordinator, s, body("\"reason\":\"OTHER\",\"reasonText\":\"ab\"", row))).isEqualTo(400);
        assertThat(blockOne(coordinator, s, body(REASON))).isEqualTo(400);
        // RN-INA-13 (#1277): viagem e lesão são motivos de pausa, não de bloqueio.
        assertThat(blockOne(coordinator, s, body("\"reason\":\"TRAVEL\"", row))).isEqualTo(400);
        assertThat(blockOne(coordinator, s, body("\"reason\":\"INJURY\"", row))).isEqualTo(400);
        assertThat(blockOne(coordinator, s, body(REASON, row, blocked))).isEqualTo(409);
        assertThat(blockOne(coordinator, s, body(REASON, UUID.randomUUID()))).isEqualTo(404);
        assertThat(blockOne(who(t, Role.TEACHER), s, body(REASON, row))).isEqualTo(403);
        assertThat(blockOne(manager(t, Role.ADMINISTRATOR), s, body(REASON, row))).isEqualTo(404);
        assertThat(blockOne(coordinator(other), s, body(REASON, row))).isEqualTo(404);

        assertThat(situation(row)).isEqualTo("ACTIVE");
        assertThat(auditsOf("student.modality_inactivated", s.toString())).isZero();
        assertThat(mails("MODALITY_BLOCKED", "recusa@aluno.example")).isZero();
    }

    @Test
    @DisplayName("CA7: o lote bloqueia os que têm ativa e conta o sem mudança; vínculo sem academia e aluno de outra organização recusam tudo")
    void batchAllOrNothing() throws Exception {
        Tenant t = connected(), other = connected();
        UUID a = adult(t, "a@aluno.example"), b = adult(t, "b@aluno.example"), none = adult(t, "c@aluno.example");
        UUID rowA = setup(t, a, 0).row(), rowB = setup(t, b, 0).row(), rowNone = setup(t, none, 0).row();
        status(rowNone, "BLOCKED_OVERDUE");
        UUID foreign = adult(other, "d@aluno.example");
        setup(other, foreign, 0);
        AccountPrincipal admin = manager(t, Role.ADMINISTRATOR, t.unitId());

        assertThat(batch(admin, a, b, foreign)).isEqualTo(404);
        assertThat(batch(admin, a, a)).isEqualTo(400);
        assertThat(batch(admin)).isEqualTo(400);
        assertThat(batch(who(t, Role.TEACHER), a)).isEqualTo(403);
        assertThat(batch(manager(t, Role.ADMINISTRATOR), a, b)).isEqualTo(404);
        assertThat(batch(coordinator(other), a)).isEqualTo(404);
        assertThat(situation(rowA)).isEqualTo("ACTIVE");
        assertThat(situation(rowB)).isEqualTo("ACTIVE");

        UUID anonymized = adult(t, "e@aluno.example");
        setup(t, anonymized, 0);
        adminJdbc().update("update student set anonymized_at = now() where id = ?", anonymized);
        var refused = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/students/block")
                .contentType("application/json").content("{\"studentIds\":[" + quoted(a, anonymized) + "]," + REASON + "}"), admin).getResponse();
        assertThat(refused.getStatus()).isEqualTo(400);
        assertThat(refused.getContentAsString()).contains("studentIds[1]");
        assertThat(situation(rowA)).isEqualTo("ACTIVE");

        var response = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/students/block")
                .contentType("application/json").content("{\"studentIds\":[" + quoted(a, b, none) + "]," + REASON + "}"), admin).getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(body(response).get("changed").asInt()).isEqualTo(2);
        assertThat(body(response).get("unchanged").asInt()).isEqualTo(1);
        assertThat(situation(rowA)).isEqualTo("BLOCKED_MANAGEMENT");
        assertThat(situation(rowB)).isEqualTo("BLOCKED_MANAGEMENT");
        assertThat(situation(rowNone)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(mails("MODALITY_BLOCKED", "a@aluno.example")).isEqualTo(1);
    }

    @Test
    @DisplayName("#1288 (D3): bloquear avisa no portal os dois responsáveis do menor, não só o financeiro, sem o nome do aluno")
    void portalNotice() throws Exception {
        Tenant t = connected();
        UUID minor = student(t, "Criança Sintética", "2016-01-01", null);
        UUID financial = account("pai-" + UUID.randomUUID() + "@resp.example"), other = account("mae-" + UUID.randomUUID() + "@resp.example");
        guardian(t, financial, "52998224725", true, minor);
        guardian(t, other, "11144477735", false, minor);
        PortalNoticeFixtures.guardianLinks(adminJdbc(), minor);
        Setup m = setup(t, minor, 0);

        assertThat(blockOne(coordinator(t), minor, body(REASON, m.row()))).isEqualTo(200);

        String modality = adminJdbc().queryForObject("select name from modality where id = ?", String.class, m.modality());
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_BLOCKED")).hasSize(2).allSatisfy(n -> {
            assertThat(n.get("account_id")).isIn(financial, other);
            assertThat(n.get("modality_id")).isEqualTo(m.modality());
            assertThat(n.get("title")).isEqualTo("Modalidade bloqueada");
            assertThat(n.get("body")).isEqualTo("A modalidade " + modality + " foi bloqueada.");
        }).extracting(n -> n.get("account_id")).doesNotHaveDuplicates();
    }
}
