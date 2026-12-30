package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.storage.FileStorage;
import br.com.ctcore.isolation.OrganizationContext;
import com.fasterxml.jackson.databind.JsonNode;
import com.zaxxer.hikari.HikariDataSource;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;

/** RN-CPG-07 (issue 1278): desfazer o pagamento registrado errado. Relógio fixo em 08/12/2026 (12h em Brasília). */
class PayableUndoPaymentIT extends PayableBase {
    @Autowired FileStorage storage;
    @Autowired HikariDataSource pool;
    private final ExecutorService flows = Executors.newFixedThreadPool(2);

    @AfterEach
    void stopFlows() {
        flows.shutdownNow();
    }

    private static byte[] file(String text) {
        return ("%PDF-1.4 " + text).getBytes(StandardCharsets.ISO_8859_1);
    }

    private static byte[] download(String url) throws Exception {
        try (var http = HttpClient.newHttpClient()) {
            var response = http.send(HttpRequest.newBuilder(URI.create(url)).build(), HttpResponse.BodyHandlers.ofByteArray());
            assertThat(response.statusCode()).isEqualTo(200);
            return response.body();
        }
    }

    private JsonNode detail(UUID id, AccountPrincipal who) throws Exception {
        return ok(send(HttpMethod.GET, "/" + id, null, who), 200);
    }

    private static Map<String, Object> undoBody(String paidAt, String reason, String reasonText) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("paidAt", paidAt);
        body.put("reason", reason);
        body.put("reasonText", reasonText);
        return body;
    }

    private MockHttpServletResponse undo(UUID id, String paidAt, String reason, AccountPrincipal who) throws Exception {
        return send(HttpMethod.POST, "/" + id + "/undo-payment", undoBody(paidAt, reason, null), who);
    }

    /** Desfaz o pagamento que a tela mostra agora. */
    private JsonNode undone(UUID id, AccountPrincipal who) throws Exception {
        return ok(undo(id, detail(id, who).get("paidAt").asText(), "PAID_WRONG_VALUE", who), 200);
    }

    private void refused(MockHttpServletResponse r) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(409);
        assertThat(r.getContentAsString()).contains("PAYABLE_PAYMENT_CHANGED").contains("Nada foi salvo");
    }

    private int history() {
        return count("select count(*) from payable_undone_payment");
    }

    @Test
    @DisplayName("Desfazer reabre a conta e guarda valor, data, meio, comprovante, autor, quem desfez, quando e motivo; o comprovante original continua abrindo")
    void keepsTheUndonePayment() throws Exception {
        var t = tenant();
        var payer = staff(t, Role.COORDINATOR);
        var other = staff(t, Role.ADMINISTRATOR);
        adminJdbc().update("update account set name = 'Outra Sintética' where id = ?", other.accountId());
        UUID id = payable(t, "FIXED", 150000L, "2026-12-10", "PAYABLE");
        String paidAt = ok(pay(id, "2026-12-07", "BOLETO", file("original"), payer), 200).get("paidAt").asText();

        JsonNode reopened = ok(send(HttpMethod.POST, "/" + id + "/undo-payment", undoBody(paidAt, "OTHER", "  Conta de outra sala  "), other), 200);
        assertThat(reopened.get("status").asText()).isEqualTo("PAYABLE");
        for (String cleared : new String[] {"paidOn", "method", "receiptUrl", "paidBy", "paidAt"}) assertThat(reopened.get(cleared).isNull()).as(cleared).isTrue();
        assertThat(reopened.get("amountCents").asLong()).isEqualTo(150000);
        assertThat(reopened.get("dueOn").asText()).isEqualTo("2026-12-10");
        assertThat(reopened.get("recurrenceActive").asBoolean()).isTrue();
        assertThat(count("select count(*) from payable where id = ? and paid_on is null and payment_method is null and receipt_file_key is null and paid_by_account_id is null "
                + "and paid_at is null", id)).isOne();

        JsonNode rows = detail(id, payer).get("undonePayments");
        assertThat(rows).hasSize(1);
        JsonNode row = rows.get(0);
        assertThat(row.get("amountCents").asLong()).isEqualTo(150000);
        assertThat(row.get("paidOn").asText()).isEqualTo("2026-12-07");
        assertThat(row.get("method").asText()).isEqualTo("BOLETO");
        assertThat(row.get("paidBy").asText()).isEqualTo("Gestora Sintética");
        assertThat(row.get("paidAt").asText()).isEqualTo(paidAt);
        assertThat(row.get("reason").asText()).isEqualTo("OTHER");
        assertThat(row.get("reasonText").asText()).isEqualTo("Conta de outra sala");
        assertThat(row.get("undoneBy").asText()).isEqualTo("Outra Sintética");
        assertThat(row.get("undoneAt").asText()).isEqualTo(NOW.toString());
        assertThat(download(row.get("receiptUrl").asText())).isEqualTo(file("original"));
        assertThat(row.toString()).doesNotContain("receiptFileKey");
    }

    @Test
    @DisplayName("Pagar e desfazer duas vezes deixa duas linhas, da mais nova para a mais antiga, cada uma com o próprio comprovante; editar o valor não muda o histórico")
    void eachPaymentKeepsItsOwnReceipt() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 1000L, "2026-12-10", "PAYABLE");
        ok(pay(id, "2026-12-07", "PIX", file("primeiro"), who), 200);
        undone(id, who);
        // Relógio fixo: a primeira linha vai uma hora para trás, para a ordem ser conferível.
        adminJdbc().update("update payable_undone_payment set undone_at = undone_at - interval '1 hour'");
        ok(pay(id, "2026-12-08", "CASH", file("segundo"), who), 200);
        undone(id, who);
        var edit = body(t);
        edit.put("kind", "ONE_TIME");
        edit.put("amountCents", 9999);
        ok(send(HttpMethod.PUT, "/" + id, edit, who), 200);

        JsonNode rows = detail(id, who).get("undonePayments");
        assertThat(rows).hasSize(2);
        assertThat(List.of(rows.get(0).get("method").asText(), rows.get(1).get("method").asText())).containsExactly("CASH", "PIX");
        assertThat(rows.get(0).get("amountCents").asLong()).isEqualTo(1000);
        assertThat(rows.get(1).get("amountCents").asLong()).isEqualTo(1000);
        assertThat(download(rows.get(0).get("receiptUrl").asText())).isEqualTo(file("segundo"));
        assertThat(download(rows.get(1).get("receiptUrl").asText())).isEqualTo(file("primeiro"));
    }

    @Test
    @DisplayName("A conta reaberta é Vencida ou A pagar pela data da unidade: vencimento ontem vence; hoje e amanhã não; em UTC+14 o dia 08 já venceu")
    void overdueByTheUnitDate() throws Exception {
        var t = tenant();
        var ahead = tenant();
        adminJdbc().update("update unit set timezone = 'Pacific/Kiritimati' where id = ?", ahead.unitId());
        var who = staff(t, Role.COORDINATOR);
        var whoAhead = staff(ahead, Role.COORDINATOR);
        UUID inAhead = payable(ahead, "ONE_TIME", 100L, "2026-12-08", "PAID");
        var cases = Map.of(payable(t, "ONE_TIME", 100L, "2026-12-07", "PAID"), "OVERDUE", payable(t, "ONE_TIME", 100L, "2026-12-08", "PAID"), "PAYABLE",
                payable(t, "ONE_TIME", 100L, "2026-12-09", "PAID"), "PAYABLE", inAhead, "OVERDUE");
        for (var entry : cases.entrySet()) {
            UUID id = entry.getKey();
            var actor = id.equals(inAhead) ? whoAhead : who;
            // Conta paga direto no banco, sem paid_at: o pedido manda o que a tela recebeu (nulo).
            assertThat(detail(id, actor).get("paidAt").isNull()).isTrue();
            assertThat(ok(undo(id, null, "PAID_WRONG_ACCOUNT", actor), 200).get("status").asText()).isEqualTo(entry.getValue());
        }
    }

    @Test
    @DisplayName("Depois de desfazer, a conta aceita edição, novo pagamento e cancelamento, e o histórico continua")
    void behavesAsOpenAgain() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 1000L, "2026-12-10", "PAYABLE");
        ok(pay(id, "2026-12-07", "PIX", null, who), 200);
        undone(id, who);
        var edit = body(t);
        edit.put("kind", "ONE_TIME");
        ok(send(HttpMethod.PUT, "/" + id, edit, who), 200);
        ok(pay(id, "2026-12-08", "CARD", null, who), 200);
        undone(id, who);
        ok(send(HttpMethod.POST, "/" + id + "/cancel", Map.of("reason", "DUPLICATE"), who), 200);

        assertThat(status(id)).isEqualTo("CANCELED");
        assertThat(detail(id, who).get("undonePayments")).hasSize(2);
    }

    @Test
    @DisplayName("RNF-47: motivo ausente, fora da lista ou Outro sem texto dão 422 e nada muda; cada motivo da lista é aceito")
    void reasons() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 1000L, "2026-12-10", "PAYABLE");
        String paidAt = ok(pay(id, "2026-12-07", "PIX", null, who), 200).get("paidAt").asText();
        for (Object bad : new Object[] {null, "{}", undoBody(paidAt, null, null), undoBody(paidAt, "WRONG_VALUE", null), undoBody(paidAt, "OTHER", "ab"),
                undoBody(paidAt, "OTHER", null)}) {
            var r = send(HttpMethod.POST, "/" + id + "/undo-payment", bad, who);
            assertThat(r.getStatus()).as(String.valueOf(bad)).isEqualTo(422);
            assertThat(r.getContentAsString()).contains("\"field\":\"reason");
        }
        assertThat(send(HttpMethod.POST, "/" + id + "/undo-payment", undoBody("ontem", "PAID_WRONG_VALUE", null), who).getStatus()).isEqualTo(400);
        assertThat(status(id)).isEqualTo("PAID");
        assertThat(history()).isZero();

        for (String code : new String[] {"PAID_WRONG_ACCOUNT", "PAID_WRONG_VALUE", "PAID_WRONG_DATE_OR_METHOD"}) {
            UUID each = payable(t, "ONE_TIME", 100L, "2026-12-10", "PAYABLE");
            String at = ok(pay(each, "2026-12-07", "PIX", null, who), 200).get("paidAt").asText();
            ok(send(HttpMethod.POST, "/" + each + "/undo-payment", undoBody(at, code, "texto ignorado"), who), 200);
            assertThat(detail(each, who).at("/undonePayments/0/reason").asText()).isEqualTo(code);
            assertThat(detail(each, who).at("/undonePayments/0/reasonText").isNull()).isTrue();
        }
    }

    @Test
    @DisplayName("Conta em aberto, cancelada ou já desfeita: 409, sem linha; o pagamento refeito não é desfeito com o paidAt antigo, nem sem paidAt")
    void onlyThePaymentSeen() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        String any = NOW.toString();
        refused(undo(payable(t, "ONE_TIME", 100L, "2026-12-10", "PAYABLE"), any, "PAID_WRONG_VALUE", who));
        refused(undo(payable(t, "ONE_TIME", 100L, "2026-12-10", "CANCELED"), null, "PAID_WRONG_VALUE", who));
        assertThat(history()).isZero();

        UUID id = payable(t, "ONE_TIME", 100L, "2026-12-10", "PAYABLE");
        ok(pay(id, "2026-12-07", "PIX", null, who), 200);
        // Microssegundos, como no relógio de verdade: o texto que a tela recebeu tem de voltar igual, e o truncado em milissegundos não serve.
        adminJdbc().update("update payable set paid_at = timestamptz '2026-12-08 15:00:00.123457+00' where id = ?", id);
        String seen = detail(id, who).get("paidAt").asText();
        assertThat(seen).isEqualTo("2026-12-08T15:00:00.123457Z");
        refused(undo(id, "2026-12-08T15:00:00.123Z", "PAID_WRONG_VALUE", who));
        refused(undo(id, null, "PAID_WRONG_VALUE", who));
        ok(undo(id, seen, "PAID_WRONG_VALUE", who), 200);
        refused(undo(id, seen, "PAID_WRONG_VALUE", who));
        assertThat(history()).isOne();

        // Pago de novo: a janela aberta antes ainda manda o paidAt do pagamento antigo.
        ok(pay(id, "2026-12-08", "CASH", null, who), 200);
        refused(undo(id, seen, "PAID_WRONG_VALUE", who));
        assertThat(status(id)).isEqualTo("PAID");
        assertThat(adminJdbc().queryForObject("select payment_method from payable where id = ?", String.class, id)).isEqualTo("CASH");
        assertThat(history()).isOne();
        assertThat(audits(t, "payable.payment_undone")).isOne();
    }

    private static Connection holding(UUID id) throws SQLException {
        Connection other = adminJdbc().getDataSource().getConnection();
        other.setAutoCommit(false);
        try (var st = other.prepareStatement("select 1 from payable where id = ? for update")) {
            st.setObject(1, id);
            st.execute();
        }
        return other;
    }

    /** Espera {@code flow} entrar na fila: {@code sessions} sessões da aplicação paradas numa trava do banco. */
    private static void queued(int sessions, Future<?> flow) throws Exception {
        await("fluxo parado na trava").atMost(Duration.ofSeconds(20)).pollInterval(Duration.ofMillis(20)).until(() -> flow.isDone()
                || adminJdbc().queryForObject("select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'", Integer.class) == sessions);
        if (flow.isDone()) throw new AssertionError("o fluxo terminou sem esperar a trava: " + flow.get());
    }

    /** Os dois pedidos entram na fila da mesma conta, nesta ordem, antes de ela ser solta; as respostas voltam na mesma ordem. */
    private List<MockHttpServletResponse> together(UUID id, Callable<MockHttpServletResponse> first, Callable<MockHttpServletResponse> second) throws Exception {
        pool.getHikariConfigMXBean().setMaximumPoolSize(2); // nos testes o pool é de uma conexão, e um pedido esperaria o outro fora do banco
        try {
            Future<MockHttpServletResponse> a;
            Future<MockHttpServletResponse> b;
            try (Connection other = holding(id)) {
                try {
                    a = flows.submit(first);
                    queued(1, a);
                    b = flows.submit(second);
                    queued(2, b);
                } finally {
                    other.rollback();
                }
            }
            return List.of(a.get(60, TimeUnit.SECONDS), b.get(60, TimeUnit.SECONDS));
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
    }

    @Test
    @DisplayName("Dois pedidos ao mesmo tempo: um 200 e um 409, uma linha no histórico e uma auditoria")
    void twoClicks() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 100L, "2026-12-10", "PAYABLE");
        String paidAt = ok(pay(id, "2026-12-07", "PIX", file("um só"), who), 200).get("paidAt").asText();

        var r = together(id, () -> undo(id, paidAt, "PAID_WRONG_VALUE", who), () -> undo(id, paidAt, "PAID_WRONG_VALUE", who));

        assertThat(r.get(0).getStatus()).as(r.get(0).getContentAsString()).isEqualTo(200);
        refused(r.get(1));
        assertThat(history()).isOne();
        assertThat(audits(t, "payable.payment_undone")).isOne();
    }

    @Test
    @DisplayName("Outra pessoa refaz o pagamento enquanto o pedido espera a conta: 409, e o pagamento novo fica")
    void paidAgainWhileWaiting() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 100L, "2026-12-10", "PAYABLE");
        String seen = ok(pay(id, "2026-12-07", "PIX", null, who), 200).get("paidAt").asText();

        pool.getHikariConfigMXBean().setMaximumPoolSize(2);
        try (Connection other = holding(id)) {
            // A outra sessão troca o pagamento (como quem desfez e pagou de novo) e só confirma com o pedido já parado.
            try (var st = other.prepareStatement("update payable set payment_method = 'CASH', paid_at = paid_at + interval '1 minute' where id = ?")) {
                st.setObject(1, id);
                st.execute();
            }
            var request = flows.submit(() -> undo(id, seen, "PAID_WRONG_VALUE", who));
            queued(1, request);
            other.commit();
            refused(request.get(60, TimeUnit.SECONDS));
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }

        assertThat(status(id)).isEqualTo("PAID");
        assertThat(adminJdbc().queryForObject("select payment_method from payable where id = ?", String.class, id)).isEqualTo("CASH");
        assertThat(history()).isZero();
        assertThat(audits(t, "payable.payment_undone")).isZero();
    }

    @Test
    @DisplayName("Desfazer e cancelar ao mesmo tempo: quem chega depois vale sobre o que o primeiro gravou")
    void undoAndCancel() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        for (boolean undoFirst : new boolean[] {true, false}) {
            UUID id = payable(t, "ONE_TIME", 100L, "2026-12-10", "PAYABLE");
            String paidAt = ok(pay(id, "2026-12-07", "PIX", null, who), 200).get("paidAt").asText();
            Callable<MockHttpServletResponse> undo = () -> undo(id, paidAt, "PAID_WRONG_ACCOUNT", who);
            Callable<MockHttpServletResponse> cancel = () -> send(HttpMethod.POST, "/" + id + "/cancel", Map.of("reason", "DUPLICATE"), who);

            var r = together(id, undoFirst ? undo : cancel, undoFirst ? cancel : undo);

            assertThat(r.stream().map(MockHttpServletResponse::getStatus)).containsExactlyElementsOf(undoFirst ? List.of(200, 200) : List.of(409, 200));
            assertThat(status(id)).isEqualTo(undoFirst ? "CANCELED" : "PAYABLE");
            assertThat(count("select count(*) from payable_undone_payment where payable_id = ?", id)).isOne();
        }
    }

    @Test
    @DisplayName("Audita payable.payment_undone com antes, depois, motivo e pessoa, sem a chave do arquivo")
    void audits() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 1000L, "2026-12-10", "PAYABLE");
        String paidAt = ok(pay(id, "2026-12-07", "PIX", pdf(), who), 200).get("paidAt").asText();
        String key = adminJdbc().queryForObject("select receipt_file_key from payable where id = ?", String.class, id);
        ok(send(HttpMethod.POST, "/" + id + "/undo-payment", undoBody(paidAt, "OTHER", "Paguei duas vezes"), who), 200);

        var row = adminJdbc().queryForMap("select actor_id, entity_id, unit_id, reason_code, reason, before_data ->> 'status' as before_status, after_data ->> 'status' as after_status, "
                + "before_data ->> 'paidOn' as before_paid_on, before_data ->> 'method' as before_method, coalesce(before_data::text, '') || coalesce(after_data::text, '') as data "
                + "from audit_log where organization_id = ? and action = 'payable.payment_undone'", t.orgId());
        assertThat(row).containsEntry("actor_id", who.accountId()).containsEntry("entity_id", id.toString()).containsEntry("unit_id", t.unitId()).containsEntry("reason_code", "OTHER")
                .containsEntry("reason", "Paguei duas vezes").containsEntry("before_status", "PAID").containsEntry("after_status", "PAYABLE").containsEntry("before_paid_on", "2026-12-07")
                .containsEntry("before_method", "PIX");
        assertThat((String) row.get("data")).contains("hasReceipt").doesNotContain("payable-receipt").doesNotContain(key);
    }

    @Test
    @DisplayName("Comprovante sumido do armazenamento sai com receiptUrl nula, sem erro")
    void missingFile() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 1000L, "2026-12-10", "PAYABLE");
        ok(pay(id, "2026-12-07", "PIX", pdf(), who), 200);
        String key = adminJdbc().queryForObject("select receipt_file_key from payable where id = ?", String.class, id);
        undone(id, who);
        try (var ignored = OrganizationContext.open(who)) {
            storage.delete(key);
        }
        assertThat(detail(id, who).at("/undonePayments/0/receiptUrl").isNull()).isTrue();
    }

    @Test
    @DisplayName("RN-ASS-08: em Somente leitura desfazer é recusado com SUBSCRIPTION_READ_ONLY, nada muda, e o histórico continua legível")
    void readOnlySubscription() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        UUID id = payable(t, "ONE_TIME", 1000L, "2026-12-10", "PAYABLE");
        ok(pay(id, "2026-12-07", "PIX", null, who), 200);
        undone(id, who);
        String paidAt = ok(pay(id, "2026-12-08", "PIX", null, who), 200).get("paidAt").asText();
        adminJdbc().update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at, activated_at) "
                + "values (?, 'READ_ONLY', date '2026-12-01', date '2027-01-01', 1, now(), '2026-10-01T12:00:00Z')", t.orgId());

        var r = undo(id, paidAt, "PAID_WRONG_VALUE", who);

        assertThat(r.getStatus()).isEqualTo(403);
        assertThat(r.getContentAsString()).contains("SUBSCRIPTION_READ_ONLY");
        assertThat(status(id)).isEqualTo("PAID");
        assertThat(history()).isOne();
        assertThat(detail(id, who).get("undonePayments")).hasSize(1);
    }
}
