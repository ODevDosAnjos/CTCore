package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-COB-06 (#79): lista de cobranças em atraso. */
class OverdueChargesIT extends ChargeActionsBase {
    private UUID named(Tenant t, String name) {
        return BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), name, "1990-01-01");
    }

    private UUID overdue(Tenant t, UUID student, int daysAgo, long amount) {
        return charge(t, t.unitId(), student, today().minusDays(daysAgo), amount, "OPEN");
    }

    private JsonNode items(String query, br.com.ctcore.identity.AccountPrincipal who) throws Exception {
        return ok(send(HttpMethod.GET, "/charges/overdue" + query, null, who), 200).get("items");
    }

    @Test
    @DisplayName("CA13: só as 3 em atraso, com dias de atraso, valor gravado e pagador do menor; ordem padrão por dias de atraso decrescente")
    void onlyOverdue() throws Exception {
        Tenant t = tenant();
        var coordinator = account(t, Role.COORDINATOR);
        UUID adult = named(t, "adulto"), minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Menor Sintetico", "2018-01-01");
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        UUID a = overdue(t, adult, 3, 10000), b = overdue(t, minor, 12, 25000), c = overdue(t, adult, 1, 5000);
        adminJdbc().update("update charge set payer_guardian_id = ? where id = ?", guardian, b);
        charge(t, t.unitId(), adult, today().plusDays(2), 100, "OPEN");
        for (String status : new String[] {"PAID", "CANCELED", "IN_REVIEW"}) charge(t, t.unitId(), adult, today().minusDays(5), 100, status);

        // 913 CA7: o aviso de cobrança nova não é "último lembrete".
        adminJdbc().update("insert into charge_reminder (id, organization_id, charge_id, kind, channel, status, created_at) values (?, ?, ?, 'CHARGE_CREATED', 'EMAIL', 'SENT', now())", UUID.randomUUID(), t.orgId(), b);
        JsonNode list = ok(send(HttpMethod.GET, "/charges/overdue", null, coordinator), 200);
        assertThat(list.get("total").asInt()).isEqualTo(3);
        JsonNode items = list.get("items");
        assertThat(items).hasSize(3);
        assertThat(items.get(0).get("id").asText()).isEqualTo(b.toString());
        assertThat(items.get(1).get("id").asText()).isEqualTo(a.toString());
        assertThat(items.get(2).get("id").asText()).isEqualTo(c.toString());
        assertThat(items.get(0).get("daysLate").asInt()).isEqualTo(12);
        assertThat(items.get(0).get("amountCents").asLong()).isEqualTo(25000);
        assertThat(items.get(0).get("payer").get("name").asText()).isEqualTo("Responsável");
        assertThat(items.get(0).get("payer").get("phone").asText()).isEqualTo("11987654321");
        assertThat(items.get(0).get("student").get("name").asText()).isEqualTo("Menor Sintetico");
        assertThat(items.get(0).get("unit").get("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(items.get(1).get("payer").get("name").asText()).isEqualTo("adulto");
        assertThat(items.get(1).get("payer").get("phone").isNull()).isTrue();
        assertThat(items.get(0).get("lastReminder").isNull()).isTrue();
        assertThat(items.get(0).get("modality").isNull()).isTrue();
        assertThat(list.get("totalCents").asLong()).isEqualTo(40000);
    }

    @Test
    @DisplayName("CA15: modality traz a modalidade da matrícula; totalCents soma o filtro inteiro, não só a página")
    void modalityAndTotal() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = named(t, "modalidade");
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), s, 10, 16000);
        UUID withModality = overdue(t, s, 9, 16000);
        overdue(t, s, 8, 500);
        adminJdbc().update("update charge set enrollment_modality_id = ? where id = ?", row, withModality);
        String name = adminJdbc().queryForObject("select m.name from enrollment_modality em join modality m on m.id = em.modality_id where em.id = ?", String.class, row);
        JsonNode page = ok(send(HttpMethod.GET, "/charges/overdue?sort=daysLate,desc", null, admin), 200);
        assertThat(page.get("items")).hasSize(2);
        assertThat(page.get("items").get(0).get("modality").get("name").asText()).isEqualTo(name);
        assertThat(page.get("total").asInt()).isEqualTo(2);
        assertThat(page.get("totalCents").asLong()).isEqualTo(16500);
        assertThat(ok(send(HttpMethod.GET, "/charges/overdue?q=nada", null, admin), 200).get("totalCents").asLong()).isZero();
    }

    @Test
    @DisplayName("CA7, CA11: totals com alunos distintos e faixas; faixa filtra lista e totais; faixa inválida é 400; Administrador só vê o alcance dele")
    void totalsAndFaixa() throws Exception {
        Tenant t = tenant();
        var coordinator = account(t, Role.COORDINATOR);
        UUID a = named(t, "tres"), b = named(t, "um");
        overdue(t, a, 10, 10000);
        overdue(t, a, 10, 10000);
        overdue(t, a, 10, 10000);
        overdue(t, b, 40, 5000);
        overdue(t, b, 30, 700);
        JsonNode all = ok(send(HttpMethod.GET, "/charges/overdue", null, coordinator), 200).get("totals");
        assertThat(all.get("count").asInt()).isEqualTo(5);
        assertThat(all.get("amountCents").asLong()).isEqualTo(35700);
        assertThat(all.get("students").asInt()).isEqualTo(2);
        assertThat(all.get("upTo30").get("count").asInt()).isEqualTo(4);
        assertThat(all.get("upTo30").get("amountCents").asLong()).isEqualTo(30700);
        assertThat(all.get("over30").get("count").asInt()).isEqualTo(1);
        assertThat(all.get("over30").get("amountCents").asLong()).isEqualTo(5000);
        JsonNode over = ok(send(HttpMethod.GET, "/charges/overdue?faixa=OVER_30", null, coordinator), 200);
        assertThat(over.get("items")).hasSize(1);
        assertThat(over.get("total").asInt()).isEqualTo(1);
        assertThat(over.get("totals").get("count").asInt()).isEqualTo(1);
        assertThat(over.get("totals").get("upTo30").get("count").asInt()).isZero();
        assertThat(ok(send(HttpMethod.GET, "/charges/overdue?faixa=UP_TO_30", null, coordinator), 200).get("totals").get("count").asInt()).isEqualTo(4);
        assertThat(send(HttpMethod.GET, "/charges/overdue?faixa=XX", null, coordinator).getStatus()).isEqualTo(400);
        // Administrador sem alcance a nenhuma unidade: totals zerados.
        var admin = account(t, Role.ADMINISTRATOR);
        var nobody = new br.com.ctcore.identity.AccountPrincipal(admin.accountId(), admin.sessionId(), admin.activeLinkId(), t.orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        assertThat(ok(send(HttpMethod.GET, "/charges/overdue?faixa=OVER_30", null, nobody), 200).get("totals").get("count").asInt()).isZero();
    }

    @Test
    @DisplayName("RF-INI-01 (923): CA4, CA5: faixa BLOCKING_SOON traz só mensalidade com bloqueio entre hoje e hoje + 5, de unidade com conta")
    void blockingSoon() throws Exception {
        Tenant t = tenant();
        var coordinator = account(t, Role.COORDINATOR);
        adminJdbc().update("update organization_settings set deactivation_days = 30 where organization_id = ?", t.orgId());
        UUID s = named(t, "bloqueio");
        // Bloqueio em 30 dias: atraso de 30 é hoje, 25 é hoje + 5, 24 é hoje + 6 e 31 já passou.
        for (int late : new int[] {30, 25, 24, 31}) BillingFixtures.monthly(adminJdbc(), overdue(t, s, late, late));
        overdue(t, s, 27, 999);
        assertThat(items("?faixa=BLOCKING_SOON", coordinator)).isEmpty();
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");

        JsonNode body = ok(send(HttpMethod.GET, "/charges/overdue?faixa=BLOCKING_SOON&sort=amount,asc", null, coordinator), 200);
        assertThat(body.get("items").findValues("amountCents")).extracting(JsonNode::asInt).containsExactly(25, 30);
        assertThat(body.get("total").asInt()).isEqualTo(2);
        assertThat(body.get("totals").get("count").asInt()).isEqualTo(2);

        // RN-INA-03 (#1198 CA16): a modalidade que não está ativa não tem mais o que bloquear, e a cobrança segue em atraso.
        for (String status : new String[] {"BLOCKED_OVERDUE", "BLOCKED_MANAGEMENT", "ENDED"}) {
            adminJdbc().update("update enrollment_modality set status = ?, ended_at = case when ? = 'ENDED' then now() end where student_id = ?", status, status, s);
            assertThat(items("?faixa=BLOCKING_SOON", coordinator)).as(status).isEmpty();
            assertThat(items("", coordinator)).as(status).hasSize(5);
        }
    }

    @Test
    @DisplayName("CA14: dias até o bloqueio: 5 aos 25 dias, 0 aos 40, nulo para avulsa e para unidade sem conta conectada")
    void daysToBlock() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = named(t, "bloqueio");
        UUID near = overdue(t, s, 25, 100), far = overdue(t, s, 40, 200), oneOff = overdue(t, s, 30, 300);
        for (UUID id : new UUID[] {near, far}) BillingFixtures.monthly(adminJdbc(), id);
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
        JsonNode items = items("?sort=amount,asc", admin);
        assertThat(items.get(0).get("daysToBlock").asInt()).isEqualTo(5);
        assertThat(items.get(1).get("daysToBlock").asInt()).isZero();
        assertThat(items.get(2).get("daysToBlock").isNull()).as(oneOff.toString()).isTrue();
        // RN-PAG-18 (RF-PAG-01): desconectar e expirar tiram a data de bloqueio; reconectar devolve.
        for (String reason : new String[] {"DISCONNECTED", "TOKEN_EXPIRED"}) {
            br.com.ctcore.db.AccountFixtures.lose(t.unitId(), reason);
            assertThat(items("?sort=amount,asc", admin).get(0).get("daysToBlock").isNull()).as(reason).isTrue();
            br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
            assertThat(items("?sort=amount,asc", admin).get(0).get("daysToBlock").asInt()).as("reconectada").isEqualTo(5);
        }
        br.com.ctcore.db.AccountFixtures.forget(t.unitId());
        assertThat(items("?sort=amount,asc", admin).get(0).get("daysToBlock").isNull()).isTrue();
        // RN-PAG-01a (issue 1006): sem pagamento online, o atraso bloqueia.
        adminJdbc().update("update unit_settings set payment_account_id = null, payment_online_disabled = true where unit_id = ?", t.unitId());
        assertThat(items("?sort=amount,asc", admin).get(0).get("daysToBlock").asInt()).isEqualTo(5);
    }

    @Test
    @DisplayName("CA15: lastReminder traz o mais recente de qualquer resultado, com status e motivo (e-mail com problema)")
    void lastReminder() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID with = overdue(t, named(t, "comlembrete"), 4, 100), without = overdue(t, named(t, "semlembrete"), 4, 200);
        String insert = "insert into charge_reminder (id, organization_id, charge_id, kind, channel, status, reason, created_at) values (?, ?, ?, 'MANUAL', ?, ?, ?, ?::timestamptz)";
        adminJdbc().update("insert into charge_reminder (id, organization_id, charge_id, kind, offset_days, channel, status, created_at) values (?, ?, ?, 'SCHEDULED', 3, 'EMAIL', 'SENT', '2026-10-01T12:00:00Z')",
                UUID.randomUUID(), t.orgId(), with);
        adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), with, "SMS", "SENT", null, "2026-10-02T12:00:00Z");
        adminJdbc().update(insert, UUID.randomUUID(), t.orgId(), with, "SMS", "SKIPPED", "SMS_LIMIT", "2026-10-03T12:00:00Z");
        JsonNode items = items("?sort=amount,asc", admin);
        assertThat(items.get(0).get("id").asText()).isEqualTo(with.toString());
        assertThat(items.get(0).get("lastReminder").get("channel").asText()).isEqualTo("SMS");
        assertThat(items.get(0).get("lastReminder").get("at").asText()).startsWith("2026-10-03");
        assertThat(items.get(0).get("lastReminder").get("status").asText()).isEqualTo("SKIPPED");
        assertThat(items.get(0).get("lastReminder").get("reason").asText()).isEqualTo("SMS_LIMIT");
        assertThat(items.get(1).get("id").asText()).isEqualTo(without.toString());
        assertThat(items.get(1).get("lastReminder").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA16: filtros por unidade e nome sem acento nem caixa; unidade de outra organização dá 404; ordem e página; sort inválido dá 400")
    void filtersAndOrder() throws Exception {
        Tenant t = tenant(), other = tenant();
        var coordinator = account(t, Role.COORDINATOR);
        UUID anna = named(t, "ana paula"), bruno = named(t, "bruno");
        UUID second = adminJdbc().queryForObject("select gen_random_uuid()", UUID.class);
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Segunda', ?)", second, t.orgId(), "seg-" + second);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), second);
        UUID a = overdue(t, anna, 10, 300), b = overdue(t, bruno, 20, 100);
        UUID c = charge(t, second, bruno, today().minusDays(15), 200, "OPEN");

        assertThat(items("?q=ANÁ", coordinator)).hasSize(1).first().satisfies(i -> assertThat(i.get("id").asText()).isEqualTo(a.toString()));
        assertThat(items("?unitId=" + second, coordinator)).hasSize(1).first().satisfies(i -> assertThat(i.get("id").asText()).isEqualTo(c.toString()));
        assertThat(send(HttpMethod.GET, "/charges/overdue?unitId=" + other.unitId(), null, coordinator).getStatus()).isEqualTo(404);
        assertThat(items("?sort=amount,asc", coordinator)).extracting(i -> i.get("id").asText()).containsExactly(b.toString(), c.toString(), a.toString());
        assertThat(items("?sort=student,asc", coordinator).get(0).get("id").asText()).isEqualTo(a.toString());
        assertThat(items("?sort=daysLate,asc", coordinator).get(0).get("id").asText()).isEqualTo(a.toString());
        JsonNode paged = ok(send(HttpMethod.GET, "/charges/overdue?size=25&page=2", null, coordinator), 200);
        assertThat(paged.get("items")).isEmpty();
        assertThat(paged.get("total").asInt()).isEqualTo(3);
        assertThat(send(HttpMethod.GET, "/charges/overdue?sort=dueOn,asc", null, coordinator).getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("Administrador só vê as unidades dele; sem unidade no alcance a lista é vazia")
    void administratorReach() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID second = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Segunda', ?)", second, t.orgId(), "seg-" + second);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), second);
        UUID s = named(t, "alcance");
        UUID mine = overdue(t, s, 5, 100);
        charge(t, second, s, today().minusDays(6), 200, "OPEN");
        assertThat(items("", admin)).extracting(i -> i.get("id").asText()).containsExactly(mine.toString());
        assertThat(items("?unitId=" + second, admin)).isEmpty();
        // RNF-51: várias unidades; a de fora do alcance some do resultado, sem erro
        assertThat(items("?unitId=" + second + "," + t.unitId(), admin)).extracting(i -> i.get("id").asText()).containsExactly(mine.toString());
        assertThat(items("?unitId=" + second + "," + t.unitId(), account(t, Role.COORDINATOR))).hasSize(2);
        String many = String.join(",", java.util.stream.Stream.generate(() -> UUID.randomUUID().toString()).limit(51).toList());
        assertThat(send(HttpMethod.GET, "/charges/overdue?unitId=" + many, null, admin).getStatus()).isEqualTo(400);
        var nobody = new br.com.ctcore.identity.AccountPrincipal(admin.accountId(), admin.sessionId(), admin.activeLinkId(), t.orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        assertThat(items("", nobody)).isEmpty();
    }

    @Test
    @DisplayName("Issue 1057 CA5: menor sem pagador gravado aparece em Em atraso com o nome e o telefone do responsável")
    void minorPayerIsGuardian() throws Exception {
        Tenant t = tenant();
        var coordinator = account(t, Role.COORDINATOR);
        UUID minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Menor Sintetico", "2018-01-01");
        adminJdbc().update("update student set phone = '11911111111' where id = ?", minor);
        BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        overdue(t, minor, 3, 10000);
        JsonNode payer = ok(send(HttpMethod.GET, "/charges/overdue", null, coordinator), 200).get("items").get(0).get("payer");
        assertThat(payer.get("name").asText()).isEqualTo("Responsável");
        assertThat(payer.get("phone").asText()).isEqualTo("11987654321");
    }

    @Test
    @DisplayName("#1186 CA4: parcela de avulsa e de taxa renegociadas não têm dias para bloquear nem entram em BLOCKING_SOON; a de mensalidade tem")
    void installmentsOfLooseCharges() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "conta-sintetica");
        UUID s = named(t, "parcelas");
        UUID oneOff = open(t, s, 100), fee = open(t, s, 200), monthly = open(t, s, 300);
        adminJdbc().update("update charge set type = 'ENROLLMENT_FEE' where id = ?", fee);
        BillingFixtures.monthly(adminJdbc(), monthly);
        for (UUID id : new UUID[] {oneOff, fee, monthly}) {
            ok(send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(id), null, today().plusDays(1).toString(), 1, "DUE_DATE_CHANGE"), admin), 201);
        }
        adminJdbc().update("update charge set due_on = ? where type = 'INSTALLMENT'", today().minusDays(25));

        JsonNode items = items("?sort=amount,asc", admin);
        assertThat(items).hasSize(3);
        assertThat(items.get(0).get("daysToBlock").isNull()).as("avulsa").isTrue();
        assertThat(items.get(1).get("daysToBlock").isNull()).as("taxa").isTrue();
        assertThat(items.get(2).get("daysToBlock").asInt()).isEqualTo(5);
        assertThat(items("?faixa=BLOCKING_SOON", admin).findValues("amountCents")).extracting(JsonNode::asInt).containsExactly(300);
    }
}
