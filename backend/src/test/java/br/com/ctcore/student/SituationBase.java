package br.com.ctcore.student;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Dados e chamadas comuns dos testes de situação por modalidade (issue 109); as bloqueadas são gravadas direto no banco (quem bloqueia é a #111 e a #110). */
abstract class SituationBase extends PortalRequestBase {
    static final LocalDate TODAY = PortalClock.today("America/Sao_Paulo");

    @AfterEach
    void cleanSituation() {
        var db = adminJdbc();
        PostgresIT.truncateCascade(db, "provider_payment", "payment_duplicate", "payment_attempt_charge", "payment_attempt", "portal_request", "benefit");
        BillingFixtures.clean(db);
    }

    void status(UUID row, String status) {
        adminJdbc().update("update enrollment_modality set status = ?, ended_at = case when ? = 'ENDED' then ?::timestamptz end where id = ?",
                status, status, PortalClock.stamp(), row);
    }

    UUID charge(Tenant t, UUID student, UUID row, LocalDate dueOn) {
        UUID id = BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student, row, dueOn.withDayOfMonth(1), null, 15000, "OPEN");
        adminJdbc().update("update charge set due_on = ? where id = ?", dueOn, id);
        return id;
    }

    AccountPrincipal coordinator(Tenant t) {
        AccountPrincipal p = who(t, Role.COORDINATOR); // conta sem vínculo: as escritas não pedem as duas etapas
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    JsonNode fetch(AccountPrincipal who, String path) throws Exception {
        return body(call(MockMvcRequestBuilders.get("/api/v1" + path), who).getResponse());
    }

    int send(AccountPrincipal who, String method, String path, String json) throws Exception {
        var builder = method.equals("PUT") ? MockMvcRequestBuilders.put("/api/v1" + path) : MockMvcRequestBuilders.post("/api/v1" + path);
        var response = call(builder.contentType("application/json").content(json), who).getResponse();
        return response.getStatus();
    }

    int end(AccountPrincipal who, UUID student, UUID row) throws Exception {
        return send(who, "POST", "/students/" + student + "/modalities/" + row + "/end", "{\"reason\":\"SCHEDULE\"}");
    }
}
