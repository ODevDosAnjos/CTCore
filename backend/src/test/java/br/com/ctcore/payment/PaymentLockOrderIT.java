package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.awaitility.Awaitility.await;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * Issue 1173 (PAG-02): o dinheiro trava sempre na mesma ordem: tentativa ou comprovante, aluno, cobrança (por id), contador de recibo. Em cada fluxo, outra sessão segura uma
 * linha, espera o fluxo parar atrás dela e pede a seguinte da ordem: se o fluxo já a segura, é trava em cruz, e o banco derruba um dos dois (era o 500).
 */
class PaymentLockOrderIT extends PortalPaymentBase {
    private static final String ATTEMPT = "select 1 from payment_attempt where id = ? for update", STUDENT = "select 1 from student where id = ? for update",
            CHARGE = "select 1 from charge where id = ? for update",
            COUNTER = "insert into receipt_counter (unit_id, organization_id, last_number) select id, organization_id, 1 from unit where id = ? "
                    + "on conflict (unit_id) do update set last_number = receipt_counter.last_number + 1";

    @Autowired HikariDataSource pool;

    /** As duas cobranças da família, com ids de ordem conhecida: o banco põe {@code low} antes de {@code high}; o {@code UUID} do Java compara com sinal e inverte. */
    private record Pair(Fx f, UUID low, UUID high) {
        Tenant t() {
            return f.t();
        }
    }

    private Pair pair(String email) {
        Fx f = family(email);
        return new Pair(f, renamed(f.a(), '1'), renamed(f.b(), 'f'));
    }

    private static UUID renamed(UUID charge, char first) {
        UUID id = UUID.fromString(first + charge.toString().substring(1));
        adminJdbc().update("update charge set id = ? where id = ?", id, charge);
        return id;
    }

    /** O link das duas, já pago na página; o aviso do provedor ainda não chegou. */
    private String paid(Pair p) throws Exception {
        UUID attempt = UUID.randomUUID();
        assertThat(pay(p.f().who(), attempt, p.low(), p.high()).getStatus()).isEqualTo(201);
        return onPage(attempt, PaymentMethod.PIX, PaymentStatus.APPROVED);
    }

    private MockHttpServletResponse counter(AccountPrincipal who, UUID charge) throws Exception {
        return post("/charges/" + charge + "/payments", "{\"method\":\"CASH\"}", who);
    }

    private MockHttpServletResponse post(String path, String body, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1" + path).contentType("application/json").content(body), who).getResponse();
    }

    private int proof(AccountPrincipal who, UUID... charges) throws Exception {
        byte[] png = Arrays.copyOf(new byte[] {(byte) 0x89, 'P', 'N', 'G'}, 100);
        var request = MockMvcRequestBuilders.multipart("/api/v1/portal/charges/proof").file(new MockMultipartFile("file", "comprovante.png", "image/png", png));
        for (UUID c : charges) request.param("chargeIds", c.toString());
        return call(request, who).getResponse().getStatus();
    }

    private static String status(UUID charge) {
        return adminJdbc().queryForObject("select status from charge where id = ?", String.class, charge);
    }

    private static int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    private static Connection holding(String sql, UUID id) throws SQLException {
        Connection other = adminJdbc().getDataSource().getConnection();
        other.setAutoCommit(false);
        try (var st = other.createStatement()) {
            st.execute("set local lock_timeout = '3s'");
        }
        lock(other, sql, id);
        return other;
    }

    private static void lock(Connection other, String sql, UUID id) throws SQLException {
        try (var st = other.prepareStatement(sql)) {
            st.setObject(1, id);
            st.execute();
        }
    }

    /** Espera {@code flow} entrar na fila: {@code sessions} sessões da aplicação paradas numa trava do banco. */
    private static void queued(int sessions, Future<?> flow) throws Exception {
        await("fluxo parado na trava").atMost(Duration.ofSeconds(20)).pollInterval(Duration.ofMillis(20)).until(() -> flow.isDone()
                || count("select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'") >= sessions);
        if (flow.isDone()) throw new AssertionError("o fluxo terminou sem esperar a trava: " + flow.get());
    }

    /** A outra sessão segura {@code first}, espera o fluxo parar atrás dela, pede {@code then} e desfaz tudo; devolve a resposta do fluxo. */
    private static int crossing(String first, UUID held, String then, UUID asked, Callable<Integer> flow) throws Exception {
        try (var flows = Executors.newSingleThreadExecutor(); Connection other = holding(first, held)) {
            Future<Integer> running = flows.submit(flow);
            queued(1, running);
            assertThatCode(() -> lock(other, then, asked)).as("a trava seguinte está livre: o fluxo ainda não a segura").doesNotThrowAnyException();
            other.rollback();
            return running.get(30, TimeUnit.SECONDS);
        }
    }

    @Test
    @DisplayName("#1173 CA15: confirmação online de duas cobranças: parada na segunda, ainda não segura o contador de recibo")
    void confirmation() throws Exception {
        Pair p = pair("um@portal.example");
        String payment = paid(p);
        assertThat(crossing(CHARGE, p.high(), COUNTER, p.t().unitId(), () -> notice(payment))).isEqualTo(200);
        assertThat(status(p.low())).isEqualTo("PAID");
        assertThat(status(p.high())).isEqualTo("PAID");
    }

    @Test
    @DisplayName("#1173 CA15: devolução do provedor em duas cobranças: trava por id, não por vencimento")
    void providerRefund() throws Exception {
        Pair p = pair("dois@portal.example");
        adminJdbc().update("update charge set due_on = due_on - 1 where id = ?", p.high());
        String payment = paid(p);
        assertThat(notice(payment)).isEqualTo(200);
        sim().refund(payment);
        assertThat(crossing(CHARGE, p.low(), CHARGE, p.high(), () -> notice(payment))).isEqualTo(200);
        assertThat(status(p.low())).isEqualTo("REFUNDED");
        assertThat(status(p.high())).isEqualTo("REFUNDED");
    }

    @Test
    @DisplayName("#1173 CA15: baixa no balcão: parada no aluno (encerramento em curso), ainda não segura a cobrança")
    void counterPayment() throws Exception {
        Pair p = pair("tres@portal.example");
        var admin = manager(p.t(), Role.ADMINISTRATOR, p.t().unitId());
        assertThat(crossing(STUDENT, p.f().kidA(), CHARGE, p.low(), () -> counter(admin, p.low()).getStatus())).isEqualTo(201);
        assertThat(status(p.low())).isEqualTo("PAID");
    }

    @Test
    @DisplayName("#1173 CA15: comprovante de uma cobrança: parado no aluno, ainda não segura a cobrança")
    void oneProof() throws Exception {
        Pair p = pair("quatro@portal.example");
        assertThat(crossing(STUDENT, p.f().kidA(), CHARGE, p.low(), () -> proof(p.f().who(), p.low()))).isEqualTo(201);
        assertThat(status(p.low())).isEqualTo("IN_REVIEW");
    }

    @Test
    @DisplayName("#1173 CA15: comprovante de várias cobranças: trava na ordem do banco, e não na do UUID do Java, que é a inversa neste par")
    void severalProofs() throws Exception {
        Pair p = pair("cinco@portal.example");
        assertThat(p.low()).isGreaterThan(p.high());
        assertThat(crossing(CHARGE, p.low(), CHARGE, p.high(), () -> proof(p.f().who(), p.low(), p.high()))).isEqualTo(201);
        assertThat(status(p.low())).isEqualTo("IN_REVIEW");
        assertThat(status(p.high())).isEqualTo("IN_REVIEW");
    }

    @Test
    @DisplayName("#1173 CA15: \"Pagar\" de novo com o valor mudado: parado na tentativa viva (confirmação em curso), ainda não segura a cobrança")
    void payAgain() throws Exception {
        Pair p = pair("seis@portal.example");
        UUID live = UUID.randomUUID();
        assertThat(pay(p.f().who(), live, p.low(), p.high()).getStatus()).isEqualTo(201);
        adminJdbc().update("update charge set amount_cents = amount_cents + 100 where id = ?", p.low());
        assertThat(crossing(ATTEMPT, live, CHARGE, p.low(), () -> pay(p.f().who(), UUID.randomUUID(), p.low(), p.high()).getStatus())).isEqualTo(201);
        assertThat(adminJdbc().queryForObject("select status from payment_attempt where id = ?", String.class, live)).isEqualTo("CANCELED");
    }

    @Test
    @DisplayName("#1173 CA15: renegociação: parada no aluno, ainda não segura a cobrança")
    void renegotiation() throws Exception {
        Pair p = pair("sete@portal.example");
        var admin = manager(p.t(), Role.ADMINISTRATOR, p.t().unitId());
        String body = "{\"chargeIds\":[\"" + p.low() + "\"],\"firstDueOn\":\"2100-02-10\",\"installments\":2,\"reason\":\"OTHER\",\"reasonText\":\"Acordo\"}";
        assertThat(crossing(STUDENT, p.f().kidA(), CHARGE, p.low(), () -> post("/charges/renegotiate", body, admin).getStatus())).isEqualTo(201);
        assertThat(status(p.low())).isEqualTo("RENEGOTIATED");
    }

    @Test
    @DisplayName("#1173 CA15: encerrar a modalidade cancelando duas cobranças: trava por id, não na ordem das decisões")
    void endOfModality() throws Exception {
        Fx f = family("oito@portal.example");
        var admin = manager(f.t(), Role.ADMINISTRATOR, f.t().unitId());
        UUID row = BillingFixtures.modality(adminJdbc(), f.t().orgId(), f.t().unitId(), f.kidA(), 10, 15000);
        UUID low = renamed(monthly(f, row, "2099-11-01"), '1'), high = renamed(monthly(f, row, "2099-12-01"), 'f');
        String body = "{\"reason\":\"FINANCIAL\",\"charges\":[{\"chargeId\":\"" + high + "\",\"action\":\"CANCEL\",\"reason\":\"DUPLICATE\"},{\"chargeId\":\"" + low
                + "\",\"action\":\"CANCEL\",\"reason\":\"DUPLICATE\"}]}";
        assertThat(crossing(CHARGE, low, CHARGE, high, () -> post("/students/" + f.kidA() + "/modalities/" + row + "/end", body, admin).getStatus())).isEqualTo(200);
        assertThat(status(low)).isEqualTo("CANCELED");
        assertThat(status(high)).isEqualTo("CANCELED");
    }

    private UUID monthly(Fx f, UUID row, String month) {
        return BillingFixtures.charge(adminJdbc(), f.t().orgId(), f.t().unitId(), f.kidA(), row, LocalDate.parse(month), null, 15000, "OPEN");
    }

    @Test
    @DisplayName("#1173 CA14: baixa no balcão e aviso do provedor ao mesmo tempo, com um e outro na frente da fila: 201 ou 409 e 200, um pagamento por cobrança e nenhum caso sem baixa")
    void counterMeetsTheNotice() throws Exception {
        pool.getHikariConfigMXBean().setMaximumPoolSize(4); // nos testes o pool é de uma conexão, e um pedido esperaria o outro fora do banco
        try {
            for (int round = 0; round < 10; round++) meet("corrida" + round + "@portal.example", round % 2 == 0);
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
    }

    private void meet(String email, boolean counterFirst) throws Exception {
        Pair p = pair(email);
        var admin = manager(p.t(), Role.ADMINISTRATOR, p.t().unitId());
        String payment = paid(p);
        Callable<String> atCounter = () -> {
            var r = counter(admin, p.high());
            return r.getStatus() == 409 ? "409 " + json(r).get("code").asText() : String.valueOf(r.getStatus());
        }, online = () -> String.valueOf(notice(payment));
        try (var flows = Executors.newFixedThreadPool(2); Connection other = holding(CHARGE, p.high())) {
            // Os dois entram na fila da mesma cobrança antes de ela ser liberada: assim correm mesmo juntos, na ordem escolhida.
            var first = flows.submit(counterFirst ? atCounter : online);
            queued(1, first);
            var second = flows.submit(counterFirst ? online : atCounter);
            queued(2, second);
            other.rollback();
            String one = first.get(30, TimeUnit.SECONDS), two = second.get(30, TimeUnit.SECONDS);
            assertThat(one + " | " + two).as("quem chegou primeiro | quem chegou depois").isEqualTo(counterFirst ? "201 | 200" : "200 | 409 CHARGE_NOT_PAYABLE");
        }
        for (UUID c : new UUID[] {p.low(), p.high()}) assertThat(count("select count(*) from payment where charge_id = ? and status = 'CONFIRMED'", c)).isEqualTo(1);
        assertThat(count("select count(*) from payment_duplicate where kind = 'UNMATCHED'")).isZero();
        assertThat(count("select count(*) from payment_duplicate where charge_id = ? and kind = 'DUPLICATE'", p.high())).isEqualTo(counterFirst ? 1 : 0);
    }

    /** Issue 1279: o lote das duas cobranças, pelo balcão. */
    private MockHttpServletResponse batch(AccountPrincipal who, UUID first, long firstCents, UUID second, long secondCents) throws Exception {
        return post("/charges/payments", "{\"requestId\":\"" + UUID.randomUUID() + "\",\"method\":\"CASH\",\"items\":[{\"chargeId\":\"" + first
                + "\",\"amountCents\":" + firstCents + "},{\"chargeId\":\"" + second + "\",\"amountCents\":" + secondCents + "}]}", who);
    }

    @Test
    @DisplayName("#1279 T12: pagamento em grupo: parado no aluno, ainda não segura nenhuma cobrança")
    void batchWaitsForTheStudent() throws Exception {
        Pair p = pair("nove@portal.example");
        var admin = manager(p.t(), Role.ADMINISTRATOR, p.t().unitId());
        assertThat(crossing(STUDENT, p.f().kidA(), CHARGE, p.low(), () -> batch(admin, p.low(), 10000, p.high(), 8000).getStatus())).isEqualTo(201);
        assertThat(status(p.low())).isEqualTo("PAID");
        assertThat(status(p.high())).isEqualTo("PAID");
    }

    @Test
    @DisplayName("#1279 T12: pagamento em grupo: parado na segunda cobrança, ainda não segura o contador de recibo")
    void batchWaitsForTheCharge() throws Exception {
        Pair p = pair("dez@portal.example");
        var admin = manager(p.t(), Role.ADMINISTRATOR, p.t().unitId());
        assertThat(crossing(CHARGE, p.high(), COUNTER, p.t().unitId(), () -> batch(admin, p.high(), 8000, p.low(), 10000).getStatus())).isEqualTo(201);
    }

    @Test
    @DisplayName("#1279 T12: pagamento em grupo de duas unidades: os contadores são travados na ordem das unidades, e não na das cobranças")
    void batchLocksCountersByUnit() throws Exception {
        Pair p = pair("onze@portal.example");
        UUID other = secondUnit(p.t());
        List<UUID> units = adminJdbc().queryForList("select id from unit where id in (?, ?) order by id", UUID.class, p.t().unitId(), other);
        // A cobrança da primeira unidade tem o id maior: quem seguisse a ordem das cobranças travaria o contador da segunda antes.
        UUID inFirst = inUnit(p, 'e', units.get(0)), inSecond = inUnit(p, '2', units.get(1));
        var admin = manager(p.t(), Role.ADMINISTRATOR, p.t().unitId(), other);
        assertThat(crossing(COUNTER, units.get(0), COUNTER, units.get(1), () -> batch(admin, inSecond, 100, inFirst, 100).getStatus())).isEqualTo(201);
    }

    /** Uma avulsa de R$ 1,00 de um aluno novo na unidade dada, com o id começando por {@code first}. */
    private UUID inUnit(Pair p, char first, UUID unit) {
        UUID student = BillingFixtures.student(adminJdbc(), p.t().orgId(), unit, "Aluno " + unit);
        return renamed(BillingFixtures.oneOff(adminJdbc(), p.t().orgId(), unit, student, 100, "OPEN"), first);
    }

    @Test
    @DisplayName("#1279 T12: lote no balcão e aviso do provedor ao mesmo tempo, com um e outro na frente: 201 ou 409 e 200, um pagamento por cobrança")
    void batchMeetsTheNotice() throws Exception {
        pool.getHikariConfigMXBean().setMaximumPoolSize(4);
        try {
            for (int round = 0; round < 6; round++) meetBatch("lote" + round + "@portal.example", round % 2 == 0);
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
    }

    private void meetBatch(String email, boolean counterFirst) throws Exception {
        Pair p = pair(email);
        var admin = manager(p.t(), Role.ADMINISTRATOR, p.t().unitId());
        String payment = paid(p);
        Callable<String> atCounter = () -> {
            var r = batch(admin, p.low(), 10000, p.high(), 8000);
            return r.getStatus() == 409 ? "409 " + json(r).get("code").asText() : String.valueOf(r.getStatus());
        }, online = () -> String.valueOf(notice(payment));
        try (var flows = Executors.newFixedThreadPool(2); Connection other = holding(CHARGE, p.high())) {
            var first = flows.submit(counterFirst ? atCounter : online);
            queued(1, first);
            var second = flows.submit(counterFirst ? online : atCounter);
            queued(2, second);
            other.rollback();
            String one = first.get(30, TimeUnit.SECONDS), two = second.get(30, TimeUnit.SECONDS);
            assertThat(one + " | " + two).as("quem chegou primeiro | quem chegou depois").isEqualTo(counterFirst ? "201 | 200" : "200 | 409 CHARGE_NOT_PAYABLE");
        }
        for (UUID c : new UUID[] {p.low(), p.high()}) assertThat(count("select count(*) from payment where charge_id = ? and status = 'CONFIRMED'", c)).isEqualTo(1);
    }

}
