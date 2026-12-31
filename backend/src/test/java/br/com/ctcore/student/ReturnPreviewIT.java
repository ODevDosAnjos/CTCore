package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-INA-05 e RN-PLA-10 (#1276): a conta à vista antes de confirmar, para a gestão e para o portal. */
@Import(PortalClock.class)
class ReturnPreviewIT extends ReturnBase {
    private int status(AccountPrincipal who, String path) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1" + path), who).getResponse().getStatus();
    }

    private JsonNode returns(AccountPrincipal who, String ids) throws Exception {
        return fetch(who, "/charges/return-preview?ids=" + ids).get("returns");
    }

    @Test
    @DisplayName("Reativação manual: uma linha por modalidade bloqueada, e o total que a gravação confere")
    void manualPreview() throws Exception {
        Tenant t = connected();
        Debtor d = debtor(t, "previa@conta.example");
        UUID muay = enrolled(t, d.student(), 1, "BLOCKED_MANAGEMENT");
        enrolled(t, d.student(), 2, "ACTIVE");
        AccountPrincipal coordinator = coordinator(t);
        String path = "/students/" + d.student() + "/reactivation";

        JsonNode preview = fetch(coordinator, path);

        assertThat(preview.get("lines")).hasSize(2);
        assertThat(preview.get("totalCents").asLong()).isEqualTo(2 * DAYS_CENTS);
        JsonNode line = preview.get("lines").get(0);
        assertThat(line.get("outcome").asText()).isEqualTo("CHARGED");
        assertThat(line.get("days").asInt()).isEqualTo(27);
        assertThat(line.get("until").asText()).isEqualTo(NEXT.toString());
        assertThat(line.get("dueOn").asText()).isEqualTo(TODAY.toString());
        assertThat(line.get("fullMonth").asBoolean()).isFalse();
        assertThat(born(d.student())).isEmpty();
        assertThat(situation(d.row())).isEqualTo("BLOCKED_OVERDUE");
        // Só uma marcada: o total enviado é o dela.
        assertThat(send(coordinator, "POST", path, "{\"modalityRowIds\":[\"" + muay + "\"],\"reason\":\"AGREEMENT\",\"totalCents\":" + DAYS_CENTS + "}")).isEqualTo(200);
        assertThat(born(d.student())).singleElement().satisfies(c -> assertThat(c.get("row")).isEqualTo(muay));
    }

    @Test
    @DisplayName("Pagamento: só lista quem volta; outra dívida segura até entrar na seleção; a da gestão só com o que está vencido")
    void paymentPreview() throws Exception {
        Tenant t = connected();
        Debtor d = debtor(t, "pagamento@conta.example");
        UUID october = monthly(d, d.row(), "2026-10-12", "2026-11-12"), november = monthly(d, d.row(), "2026-11-12", "2026-12-12");
        UUID muay = enrolled(t, d.student(), 1, "BLOCKED_MANAGEMENT");
        UUID ahead = monthly(d, muay, "2026-12-20", "2027-01-20");
        AccountPrincipal coordinator = coordinator(t);

        assertThat(returns(coordinator, october.toString())).isEmpty();
        assertThat(returns(coordinator, ahead.toString())).isEmpty();
        JsonNode both = returns(coordinator, october + "," + november);
        assertThat(both).hasSize(1);
        assertThat(both.get(0).get("modalityRowId").asText()).isEqualTo(d.row().toString());
        assertThat(both.get(0).get("amountCents").asLong()).isEqualTo(DAYS_CENTS);
        assertThat(born(d.student())).isEmpty();
    }

    @Test
    @DisplayName("Perfis e organizações: professor, aluno e responsável 403; outra organização 404")
    void isolation() throws Exception {
        Tenant t = connected(), other = connected();
        Debtor d = debtor(t, "isolada@conta.example");
        UUID debt = monthly(d, d.row(), "2026-11-12", "2026-12-12");
        String preview = "/students/" + d.student() + "/reactivation", ids = "/charges/return-preview?ids=" + debt;

        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(status(who(t, role), preview)).as(role.name()).isEqualTo(403);
            assertThat(status(who(t, role), ids)).as(role.name()).isEqualTo(403);
        }
        AccountPrincipal stranger = coordinator(other);
        assertThat(status(stranger, preview)).isEqualTo(404);
        assertThat(status(stranger, ids)).isEqualTo(404);
        assertThat(status(coordinator(t), "/charges/return-preview")).isEqualTo(400);
        assertThat(status(coordinator(t), ids + "," + UUID.randomUUID())).isEqualTo(404);
        assertThat(status(manager(t, Role.ADMINISTRATOR, t.unitId()), ids)).isEqualTo(200);
    }

    @Test
    @DisplayName("Portal: as opções do pagamento dizem o que volta, só para quem paga o aluno")
    void portalOptions() throws Exception {
        Tenant t = connected();
        UUID guardian = account("responsavel@volta.example");
        UUID kid = student(t, "Filho Fictício", "2015-05-05", null);
        guardian(t, guardian, "52998224725", true, kid);
        accepted(t, kid, guardian);
        Debtor d = new Debtor(t, kid, enrolled(t, kid, 0, "BLOCKED_OVERDUE"));
        UUID debt = monthly(d, d.row(), "2026-11-12", "2026-12-12");
        UUID fee = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), kid, 5000, "OPEN");
        AccountPrincipal payer = portal(t, guardian, Role.GUARDIAN);

        JsonNode options = fetch(payer, "/portal/payments/options?ids=" + debt);

        assertThat(options.get("returns")).hasSize(1);
        assertThat(options.get("returns").get(0).get("modality").asText()).isNotBlank();
        assertThat(options.get("returns").get(0).get("amountCents").asLong()).isEqualTo(DAYS_CENTS);
        assertThat(fetch(payer, "/portal/payments/options?ids=" + fee).get("returns")).isEmpty();
        AccountPrincipal stranger = portal(t, account("outro@volta.example"), Role.GUARDIAN);
        assertThat(status(stranger, "/portal/payments/options?ids=" + debt)).isEqualTo(404);
    }
}
