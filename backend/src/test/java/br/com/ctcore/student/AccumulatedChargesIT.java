package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-INA-02, RN-INA-06 (issue 1277): cancelar as cobranças acumuladas de vários alunos marcados. O relógio é 16/12/2026. */
@Import(PortalClock.class)
class AccumulatedChargesIT extends BlockBase {
    private static String quoted(UUID... ids) {
        return Stream.of(ids).map(id -> "\"" + id + "\"").collect(Collectors.joining(","));
    }

    private JsonNode post(AccountPrincipal who, String action, String json, int status) throws Exception {
        var response = call(MockMvcRequestBuilders.post("/api/v1/students/accumulated-charges/" + action).contentType("application/json").content(json), who)
                .getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(status);
        return status == 200 ? body(response) : null;
    }

    private JsonNode preview(AccountPrincipal who, int status, UUID... students) throws Exception {
        return post(who, "preview", "{\"studentIds\":[" + quoted(students) + "]}", status);
    }

    private JsonNode cancel(AccountPrincipal who, long total, int status, UUID... students) throws Exception {
        return post(who, "cancel", "{\"studentIds\":[" + quoted(students) + "],\"totalCents\":" + total + ",\"reason\":\"AGREEMENT\"}", status);
    }

    private String statusOf(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }

    @Test
    @DisplayName("RN-INA-06: a prévia soma as vencidas em aberto de qualquer tipo; a cancelada, a paga e a que ainda vence ficam de fora")
    void previewAndCancel() throws Exception {
        Tenant t = connected();
        UUID a = adult(t, "acumulada-a@aluno.example"), b = adult(t, "acumulada-b@aluno.example"), none = adult(t, "acumulada-c@aluno.example");
        UUID rowA = setup(t, a, 0).row(), rowB = setup(t, b, 0).row();
        setup(t, none, 0);
        UUID monthly = charge(t, a, rowA, DUE_TO_BLOCK), older = charge(t, a, rowA, DUE_TO_BLOCK.minusMonths(1)), single = charge(t, b, rowB, DUE_TO_BLOCK);
        UUID oneOff = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), b, 4000, "OPEN");
        BillingFixtures.due(adminJdbc(), oneOff, DUE_TO_BLOCK);
        UUID later = charge(t, a, rowA, TODAY.plusDays(10));
        UUID paid = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), b, 7000, "PAID");
        AccountPrincipal coordinator = coordinator(t);

        JsonNode seen = preview(coordinator, 200, a, b, none);

        assertThat(seen.get("count").asInt()).isEqualTo(4);
        assertThat(seen.get("totalCents").asLong()).isEqualTo(49000);
        assertThat(seen.get("students")).hasSize(2);
        assertThat(seen.at("/students/0/studentId").asText()).isEqualTo(a.toString());
        assertThat(seen.at("/students/0/count").asInt()).isEqualTo(2);
        assertThat(seen.at("/students/0/totalCents").asLong()).isEqualTo(30000);

        cancel(coordinator, 45000, 409, a, b, none);
        assertThat(statusOf(monthly)).isEqualTo("OPEN");

        JsonNode done = cancel(coordinator, 49000, 200, a, b, none);

        assertThat(done.get("canceled").asInt()).isEqualTo(4);
        assertThat(done.get("students").asInt()).isEqualTo(2);
        assertThat(Stream.of(monthly, older, single, oneOff).map(this::statusOf)).containsOnly("CANCELED");
        assertThat(statusOf(later)).isEqualTo("OPEN");
        assertThat(statusOf(paid)).isEqualTo("PAID");
        assertThat(auditsOf("charge.canceled", monthly.toString())).isEqualTo(1);
        // Repetir o envio não cancela de novo: o total agora é zero.
        cancel(coordinator, 49000, 409, a, b, none);
    }

    @Test
    @DisplayName("RN-ACE-32: perfil, chave do Auxiliar, dados incompletos e outra organização são recusados sem mudança")
    void refused() throws Exception {
        Tenant t = connected(), other = connected();
        UUID a = adult(t, "recusada-a@aluno.example"), foreign = adult(other, "recusada-b@aluno.example");
        UUID charge = charge(t, a, setup(t, a, 0).row(), DUE_TO_BLOCK);
        setup(other, foreign, 0);
        AccountPrincipal coordinator = coordinator(t);
        AccountPrincipal withoutKey = manager(t, Role.ADMINISTRATOR, t.unitId()).withKeys(AdminKeys.NONE);

        preview(who(t, Role.TEACHER), 403, a);
        cancel(who(t, Role.TEACHER), 15000, 403, a);
        preview(withoutKey, 403, a);
        cancel(withoutKey, 15000, 403, a);
        preview(coordinator, 404, a, foreign);
        cancel(coordinator(other), 15000, 404, a);
        preview(coordinator, 400);
        preview(coordinator, 400, a, a);
        post(coordinator, "cancel", "{\"studentIds\":[" + quoted(a) + "],\"reason\":\"AGREEMENT\"}", 400);
        post(coordinator, "cancel", "{\"studentIds\":[" + quoted(a) + "],\"totalCents\":15000}", 400);
        // Sem unidade no vínculo, nada entra no alcance.
        assertThat(preview(manager(t, Role.ADMINISTRATOR), 200, a).get("count").asInt()).isZero();

        assertThat(statusOf(charge)).isEqualTo("OPEN");
        assertThat(preview(manager(t, Role.ADMINISTRATOR, t.unitId()), 200, a).get("totalCents").asLong()).isEqualTo(15000);
    }
}
