package br.com.ctcore.student;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

/** RN-INA-06 (issues 110 e 1277): reativação manual, de um aluno e de vários, e prazo de bloqueio do zero. O relógio é 16/12/2026. */
@Import(PortalClock.class)
class ManualReactivationIT extends BlockBase {
    private int reactivate(AccountPrincipal who, UUID student, UUID row) throws Exception {
        return send(who, "POST", "/students/" + student + "/reactivation", "{\"modalityRowIds\":[\"" + row + "\"],\"reason\":\"AGREEMENT\",\"totalCents\":0}");
    }

    private void blockedAt(UUID row, String instant) {
        status(row, "BLOCKED_MANAGEMENT");
        adminJdbc().update("update enrollment_modality set blocked_at = ?::timestamptz where id = ?", OffsetDateTime.parse(instant), row);
    }

    @Test
    @DisplayName("CA3: reativada com débito, volta a Ativa e só é bloqueada de novo em D + prazo")
    void deadlineStartsOver() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "debito@aluno.example");
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        UUID row = setup(t, s, 0).row();
        UUID charge = charge(t, s, row, DUE_TO_BLOCK);
        adminJdbc().update("update charge set block_pause_days = 3, block_not_before = date '2027-03-01' where id = ?", charge);
        status(row, "BLOCKED_OVERDUE");
        AccountPrincipal coordinator = coordinator(t);

        assertThat(reactivate(coordinator, s, row)).isEqualTo(200);

        assertThat(situation(row)).isEqualTo("ACTIVE");
        // #1275: the date a late warning had pushed does not survive the reactivation.
        assertThat(adminJdbc().queryForObject("select block_not_before::text from charge where id = ?", String.class, charge)).isNull();
        assertThat(auditsOf("student.modality_reactivated", s.toString())).isEqualTo(1);
        assertThat(mails("MODALITY_REACTIVATED", "debito@aluno.example")).isZero(); // issue 1289: só no portal
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_REACTIVATED")).singleElement()
                .satisfies(n -> assertThat(n.get("account_id")).isEqualTo(account));
        assertThat(fetch(coordinator, "/students/" + s + "/enrollment").at("/modalities/0/blocksOn").asText()).isEqualTo("2027-01-15");
        assertThat(block("2027-01-14T15:00:00Z")).isZero();
        assertThat(block("2027-01-15T15:00:00Z")).isEqualTo(1);
    }

    @Test
    @DisplayName("#1277 (RN-INA-07 retirada): a bloqueada pela gestão volta na hora, sem esperar 2 dias")
    void noWait() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "sem-espera@aluno.example");
        UUID row = setup(t, s, 0).row();
        AccountPrincipal coordinator = coordinator(t);
        blockedAt(row, "2026-12-16T12:00:00Z");

        assertThat(reactivate(coordinator, s, row)).isEqualTo(200);

        assertThat(situation(row)).isEqualTo("ACTIVE");
    }

    private JsonNode batch(AccountPrincipal who, int status, UUID... students) throws Exception {
        return batch(who, status, 0, students);
    }

    private JsonNode batch(AccountPrincipal who, int status, long total, UUID... students) throws Exception {
        String ids = Stream.of(students).map(id -> "\"" + id + "\"").collect(Collectors.joining(","));
        var response = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/students/reactivation")
                .contentType("application/json").content("{\"studentIds\":[" + ids + "],\"reason\":\"AGREEMENT\",\"totalCents\":" + total + "}"), who).getResponse();
        assertThat(response.getStatus()).isEqualTo(status);
        return status == 200 ? body(response) : null;
    }

    private JsonNode preview(AccountPrincipal who, int status, UUID... students) throws Exception {
        String ids = Stream.of(students).map(id -> "\"" + id + "\"").collect(Collectors.joining(","));
        var response = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/students/reactivation/preview")
                .contentType("application/json").content("{\"studentIds\":[" + ids + "]}"), who).getResponse();
        assertThat(response.getStatus()).isEqualTo(status);
        return status == 200 ? body(response) : null;
    }

    @Test
    @DisplayName("#1277 (RF-INA-02): reativa as bloqueadas dos marcados, por atraso ou pela gestão; a ativa e a encerrada não mudam")
    void batchReactivates() throws Exception {
        Tenant t = connected();
        UUID a = adult(t, "lote-a@aluno.example"), b = adult(t, "lote-b@aluno.example"), c = adult(t, "lote-c@aluno.example");
        UUID rowA = setup(t, a, 0).row(), ended = setup(t, a, 1).row(), rowB = setup(t, b, 0).row(), active = setup(t, c, 0).row();
        status(rowA, "BLOCKED_OVERDUE");
        status(ended, "ENDED");
        status(rowB, "BLOCKED_MANAGEMENT");
        UUID charge = charge(t, a, rowA, DUE_TO_BLOCK);

        JsonNode seen = preview(coordinator(t), 200, a, b, c);
        assertThat(seen.get("lines")).hasSize(2);
        // A conta que a tela mostrou já não é a de agora: nada muda.
        batch(coordinator(t), 409, seen.get("totalCents").asLong() + 1, a, b, c);
        assertThat(situation(rowA)).isEqualTo("BLOCKED_OVERDUE");

        JsonNode done = batch(coordinator(t), 200, seen.get("totalCents").asLong(), a, b, c);

        assertThat(done.get("changed").asInt()).isEqualTo(2);
        assertThat(done.get("unchanged").asInt()).isEqualTo(1);
        assertThat(List.of(situation(rowA), situation(rowB), situation(active), situation(ended))).containsExactly("ACTIVE", "ACTIVE", "ACTIVE", "ENDED");
        assertThat(adminJdbc().queryForObject("select block_from::text from charge where id = ?", String.class, charge)).isEqualTo(TODAY.toString());
        assertThat(auditsOf("student.modality_reactivated", a.toString())).isEqualTo(1);
        assertThat(auditsOf("student.modality_reactivated", b.toString())).isEqualTo(1);
        // RN-COM-11 (#1289): a reativação fica no portal, sem e-mail.
        assertThat(mails("MODALITY_REACTIVATED", "lote-a@aluno.example")).isZero();
    }

    @Test
    @DisplayName("#1277: o lote de reativação é tudo ou nada, só da gestão e da própria organização")
    void batchRefused() throws Exception {
        Tenant t = connected(), other = connected();
        UUID a = adult(t, "lote-d@aluno.example"), foreign = adult(other, "lote-e@aluno.example");
        UUID row = setup(t, a, 0).row();
        setup(other, foreign, 0);
        status(row, "BLOCKED_OVERDUE");
        UUID anonymized = adult(t, "lote-f@aluno.example");
        setup(t, anonymized, 0);
        adminJdbc().update("update student set anonymized_at = now() where id = ?", anonymized);
        AccountPrincipal coordinator = coordinator(t);

        batch(coordinator, 404, a, foreign);
        batch(coordinator, 400, a, anonymized);
        batch(coordinator, 400, a, a);
        batch(coordinator, 400);
        batch(who(t, Role.TEACHER), 403, a);
        batch(manager(t, Role.ADMINISTRATOR), 404, a);
        batch(coordinator(other), 404, a);
        preview(coordinator, 404, a, foreign);
        preview(coordinator, 400, a, anonymized);
        preview(who(t, Role.TEACHER), 403, a);
        preview(coordinator(other), 404, a);
        assertThat(send(coordinator, "POST", "/students/reactivation", "{\"studentIds\":[\"" + a + "\"]}")).isEqualTo(400);
        assertThat(send(coordinator, "POST", "/students/reactivation", "{\"studentIds\":[\"" + a + "\"],\"reason\":\"AGREEMENT\"}")).isEqualTo(400);

        assertThat(situation(row)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(auditsOf("student.modality_reactivated", a.toString())).isZero();
    }

    @Test
    @DisplayName("CA2: modalidade ativa, perfil e isolamento são recusados sem mudança")
    void refused() throws Exception {
        Tenant t = connected(), other = connected();
        UUID s = adult(t, "nao@aluno.example");
        UUID row = setup(t, s, 0).row(), active = setup(t, s, 1).row();
        status(row, "BLOCKED_OVERDUE");

        assertThat(reactivate(coordinator(t), s, active)).isEqualTo(409);
        assertThat(reactivate(who(t, Role.TEACHER), s, row)).isEqualTo(403);
        assertThat(reactivate(manager(t, Role.ADMINISTRATOR), s, row)).isEqualTo(404);
        assertThat(reactivate(coordinator(other), s, row)).isEqualTo(404);
        assertThat(situation(row)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(auditsOf("student.modality_reactivated", s.toString())).isZero();
    }
}
