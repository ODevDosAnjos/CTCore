package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.params.provider.Arguments.arguments;

import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.payment.PaymentConfirmations.Result;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * Issue 1005 (RN-PAG-14, D8): o estorno feito no provedor é refletido nas cobranças e nos recibos, sem alerta. Issue 1173 (RN-PAG-19): ele sai primeiro do dinheiro do
 * mesmo pagamento que não virou baixa.
 */
class ProviderRefundIT extends PaymentOnlineBase {
    private List<String> receipts(UUID charge) {
        return adminJdbc().queryForList("select coalesce(r.suffix, '') || ':' || coalesce(r.amount_cents, p.amount_cents) from receipt r join payment p on p.id = r.payment_id where p.charge_id = ? order by r.suffix",
                String.class, charge);
    }

    private Paying approved(Tenant t, UUID... charges) {
        var a = start(t, "PIX", charges);
        sim().approve(a.providerId());
        confirmations.apply(t.orgId(), a.id());
        return a;
    }

    @Test
    @DisplayName("CA15: total deixa a cobrança Estornada e o recibo cancelado; repetir o aviso não estorna de novo")
    void total() {
        var t = connected();
        UUID c = charge(t, "Maria Souza", 10000, "OPEN");
        var a = approved(t, c);
        sim().refund(a.providerId());
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.APPLIED);
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.DUPLICATE);
        assertThat(chargeStatus(c)).isEqualTo("REFUNDED");
        assertThat(attemptStatus(a.id())).isEqualTo("REFUNDED");
        assertThat(count("select count(*) from payment_refund where origin = 'PROVIDER' and kind = 'TOTAL' and reason_code is null and refunded_by_account_id is null")).isEqualTo(1);
        assertThat(receipts(c)).containsExactly(":10000");
        assertThat(count("select count(*) from payment_alert")).isZero();
    }

    @Test
    @DisplayName("CA15: parcial em tentativa de duas cobranças abate em ordem de vencimento, com recibo de sufixo no líquido; o aviso repetido não estorna de novo")
    void partial() {
        var t = connected();
        UUID later = charge(t, "Maria Souza", 10000, "OPEN");
        UUID sooner = charge(t, "João Lima", 5000, "OPEN");
        adminJdbc().update("update charge set due_on = date '2026-12-20' where id = ?", later);
        adminJdbc().update("update charge set due_on = date '2026-12-10' where id = ?", sooner);
        var a = approved(t, later, sooner);
        sim().refund(a.providerId(), 7000, UUID.randomUUID().toString());
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.APPLIED);
        assertThat(confirmations.apply(t.orgId(), a.id())).isEqualTo(Result.DUPLICATE);
        assertThat(chargeStatus(sooner)).isEqualTo("REFUNDED");
        assertThat(chargeStatus(later)).isEqualTo("PAID");
        assertThat(receipts(later)).containsExactly(":10000", "A:8000");
        assertThat(attemptStatus(a.id())).isEqualTo("APPROVED");
        sim().refund(a.providerId(), 1000, UUID.randomUUID().toString());
        confirmations.apply(t.orgId(), a.id());
        assertThat(receipts(later)).containsExactly(":10000", "A:8000", "B:7000");
        assertThat(count("select count(*) from payment_alert")).isZero();
    }

    @Test
    @DisplayName("CA15: aprovação e estorno parcial vistos na mesma consulta: baixa e estorno de uma vez")
    void refundedBeforeFirstSight() {
        var t = connected();
        UUID c = charge(t, "Ana Reis", 9000, "OPEN");
        var a = start(t, "PIX", c);
        sim().approve(a.providerId());
        sim().refund(a.providerId(), 4000, UUID.randomUUID().toString());
        confirmations.apply(t.orgId(), a.id());
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(receipts(c)).containsExactly(":9000", "A:5000");
    }

    @Test
    @DisplayName("CA10, CA15: o segundo pagamento devolvido fecha o caso e não mexe na cobrança nem na tentativa")
    void refundOfTheDuplicate() {
        var t = connected();
        UUID c = charge(t, "Pedro Luz", 6000, "OPEN");
        var a = approved(t, c);
        String second = sim().pay(a.link().providerId(), PaymentMethod.PIX, PaymentStatus.APPROVED).id();
        confirmations.apply(t.orgId(), a.id());
        sim().refund(second);
        confirmations.apply(t.orgId(), a.id());
        assertThat(chargeStatus(c)).isEqualTo("PAID");
        assertThat(attemptStatus(a.id())).isEqualTo("APPROVED");
        assertThat(count("select count(*) from payment_refund")).isZero();
        assertThat(count("select count(*) from payment_duplicate where status = 'REFUNDED'")).isEqualTo(1);
    }

    // ---- issue 1173: primeiro o que não virou baixa, depois as cobranças quitadas ----

    /** Um link com as cobranças em ordem de vencimento; as primeiras foram pagas no balcão antes da aprovação, e cada uma vira um caso de duplicidade. */
    private record Link(Tenant t, Paying pay, UUID[] charges) {
        String payment() {
            return pay.providerId();
        }
    }

    /** O provedor já aprovou; o aviso ({@link #notice}) ainda não foi processado. */
    private Link link(int atCounter, long... cents) {
        var t = connected();
        UUID[] charges = new UUID[cents.length];
        for (int i = 0; i < cents.length; i++) {
            charges[i] = charge(t, "Aluno " + i, cents[i], "OPEN");
            adminJdbc().update("update charge set due_on = date '2026-12-10' + ? where id = ?", i, charges[i]);
        }
        var pay = start(t, "CREDIT_CARD", charges);
        for (int i = 0; i < atCounter; i++) payAtCounter(charges[i]);
        sim().approve(pay.providerId());
        return new Link(t, pay, charges);
    }

    private Link settled(int atCounter, long... cents) {
        var l = link(atCounter, cents);
        notice(l);
        return l;
    }

    /** CA8: processa o aviso; o mesmo aviso outra vez é DUPLICATE e não muda caso, cobrança, pagamento, recibo, estorno, auditoria nem notificação. */
    private void notice(Link l) {
        assertThat(confirmations.apply(l.t().orgId(), l.pay().id())).isEqualTo(Result.APPLIED);
        String before = everything();
        assertThat(confirmations.apply(l.t().orgId(), l.pay().id())).isEqualTo(Result.DUPLICATE);
        assertThat(everything()).isEqualTo(before);
    }

    private String everything() {
        return adminJdbc().queryForObject("select concat_ws(' ', (select md5(string_agg(d::text, ',' order by d.id)) from payment_duplicate d), "
                + "(select md5(string_agg(c::text, ',' order by c.id)) from charge c), (select md5(string_agg(p::text, ',' order by p.id)) from payment p), "
                + "(select count(*) from receipt), (select count(*) from payment_refund), (select count(*) from audit_log), (select count(*) from notification))", String.class);
    }

    private void refund(Link l, long cents) {
        sim().refund(l.payment(), cents, UUID.randomUUID().toString());
        notice(l);
    }

    /** A gestão fecha o caso da cobrança {@code i} pela rota. */
    private void resolve(Link l, int i, String resolution) throws Exception {
        UUID id = adminJdbc().queryForObject("select id from payment_duplicate where charge_id = ? and provider_id = ?", UUID.class, l.charges()[i], l.payment());
        assertThat(call(MockMvcRequestBuilders.post("/api/v1/billing/payment-cases/" + id + "/resolve").contentType("application/json")
                .content("{\"resolution\":\"" + resolution + "\"}"), linked(l.t().orgId(), Role.COORDINATOR, "payon-", l.t().unitId())).getResponse().getStatus()).isEqualTo(204);
    }

    private String cases(String payment, String column) {
        return String.join(" | ", adminJdbc().queryForList("select " + column + " from payment_duplicate d join charge c on c.id = d.charge_id where d.provider_id = ? "
                + "order by c.due_on, c.id", String.class, payment));
    }

    /**
     * Situação e recibos de cada cobrança ({@code PAID :12000 A:10000}; a do balcão não tem recibo) e situação e devolvido de cada caso do pagamento
     * ({@code OPEN 3000/8000}), em ordem de vencimento. A conta fecha: o devolvido nos casos mais o estornado nas cobranças é o que o provedor devolveu.
     */
    private void expect(Link l, String payment, String charges, String cases, long returned) {
        assertThat(Arrays.stream(l.charges()).map(c -> (chargeStatus(c) + " " + String.join(" ", receipts(c))).strip()).collect(Collectors.joining(" | "))).as("cobranças")
                .isEqualTo(charges);
        assertThat(cases(payment, "d.status")).as("situação dos casos").isEqualTo(cases.replaceAll(" \\d+/\\d+", ""));
        assertThat(cases(payment, "d.status || ' ' || d.refunded_cents || '/' || d.amount_cents")).as("devolvido dos casos").isEqualTo(cases);
        assertThat(adminJdbc().queryForObject("select (select coalesce(sum(refunded_cents), 0) from payment_duplicate where provider_id = ?) + (select coalesce(sum(f.amount_cents), 0) "
                + "from payment_refund f join payment p on p.id = f.payment_id where p.external_id like ? || ':%')", Long.class, payment, payment)).as("casos mais cobranças")
                .isEqualTo(returned);
        assertThat(count("select count(*) from payment_alert where kind = 'DIVERGENCE'")).as("alertas de divergência").isZero();
    }

    private static long[] cents(long... values) {
        return values;
    }

    static Stream<Arguments> table() {
        return Stream.of(
                arguments("1: igual ao caso", 1, cents(8000, 12000), cents(8000), "PAID | PAID :12000", "REFUNDED 8000/8000"),
                arguments("2: menor que o caso", 1, cents(8000, 12000), cents(3000), "PAID | PAID :12000", "OPEN 3000/8000"),
                arguments("3: depois da 2, o resto do caso", 1, cents(8000, 12000), cents(3000, 5000), "PAID | PAID :12000", "REFUNDED 8000/8000"),
                arguments("4: maior que o caso", 1, cents(8000, 12000), cents(10000), "PAID | PAID :12000 A:10000", "REFUNDED 8000/8000"),
                arguments("5: tudo", 1, cents(8000, 12000), cents(20000), "PAID | REFUNDED :12000", "REFUNDED 8000/8000"),
                arguments("6: depois da 1, o restante", 1, cents(8000, 12000), cents(8000, 12000), "PAID | REFUNDED :12000", "REFUNDED 8000/8000"),
                arguments("7: duplicado maior que a outra", 1, cents(9000, 4000), cents(9000), "PAID | PAID :4000", "REFUNDED 9000/9000"),
                arguments("8a: dois casos, o valor do segundo", 2, cents(8000, 5000, 12000), cents(5000), "PAID | PAID | PAID :12000", "OPEN 0/8000 | REFUNDED 5000/5000"),
                arguments("8b: dois casos, o valor do primeiro", 2, cents(8000, 5000, 12000), cents(8000), "PAID | PAID | PAID :12000", "REFUNDED 8000/8000 | OPEN 0/5000"),
                arguments("8c: dois casos, mais que o primeiro", 2, cents(8000, 5000, 12000), cents(9000), "PAID | PAID | PAID :12000", "REFUNDED 8000/8000 | OPEN 1000/5000"),
                arguments("8d: dois casos, os dois", 2, cents(8000, 5000, 12000), cents(13000), "PAID | PAID | PAID :12000", "REFUNDED 8000/8000 | REFUNDED 5000/5000"),
                arguments("8e: dois casos, mais que os dois", 2, cents(8000, 5000, 12000), cents(15000), "PAID | PAID | PAID :12000 A:10000",
                        "REFUNDED 8000/8000 | REFUNDED 5000/5000"),
                arguments("17: sem caso, em ordem de vencimento", 0, cents(5000, 10000), cents(7000), "REFUNDED :5000 | PAID :10000 A:8000", ""),
                // A de valor zero vence antes: é a primeira que o abatimento encontra.
                arguments("18: cobrança de valor zero", 0, cents(0, 5000), cents(5000), "PAID :0 | REFUNDED :5000", ""),
                arguments("18, em parte", 0, cents(0, 5000), cents(2000), "PAID :0 | PAID :5000 A:3000", ""));
    }

    @ParameterizedTest(name = "linha {0}")
    @MethodSource("table")
    @DisplayName("#1173 CA1 a CA5, CA7, CA8 e CA11: a devolução sai primeiro do caso, e só o que passar dele chega às cobranças quitadas")
    void refundTable(String line, int atCounter, long[] cents, long[] refunds, String charges, String cases) {
        var l = settled(atCounter, cents);
        for (long part : refunds) refund(l, part);
        expect(l, l.payment(), charges, cases, Arrays.stream(refunds).sum());
        assertThat(attemptStatus(l.pay().id())).isEqualTo(Arrays.stream(refunds).sum() == Arrays.stream(cents).sum() ? "REFUNDED" : "APPROVED");
    }

    @Test
    @DisplayName("#1173 CA6 (linhas 9 e 9b): o caso que a gestão marcou como devolvido antes do aviso absorve a devolução, na frente dos abertos, e segue fechado por ela")
    void markedBeforeTheNotice() throws Exception {
        var one = settled(1, 8000, 12000);
        resolve(one, 0, "REFUNDED");
        refund(one, 8000);
        expect(one, one.payment(), "PAID | PAID :12000", "REFUNDED 8000/8000", 8000);
        assertThat(count("select count(*) from payment_duplicate where resolved_by_account_id is not null")).isEqualTo(1);

        var other = settled(2, 8000, 5000, 12000);
        resolve(other, 0, "REFUNDED");
        refund(other, 5000);
        expect(other, other.payment(), "PAID | PAID | PAID :12000", "REFUNDED 0/8000 | REFUNDED 5000/5000", 5000);
        refund(other, 8000);
        expect(other, other.payment(), "PAID | PAID | PAID :12000", "REFUNDED 8000/8000 | REFUNDED 5000/5000", 13000);

        var later = settled(2, 8000, 5000, 12000);
        resolve(later, 1, "REFUNDED");
        refund(later, 6000);
        expect(later, later.payment(), "PAID | PAID | PAID :12000", "OPEN 1000/8000 | REFUNDED 5000/5000", 6000);

        var tie = settled(2, 5000, 5000, 12000);
        resolve(tie, 1, "REFUNDED");
        refund(tie, 5000);
        expect(tie, tie.payment(), "PAID | PAID | PAID :12000", "OPEN 0/5000 | REFUNDED 5000/5000", 5000);
    }

    @Test
    @DisplayName("#1173 CA6: devolvido tudo, o caso que a gestão já tinha marcado também fica como devolvido por inteiro")
    void markedBeforeTheTotal() throws Exception {
        var l = settled(1, 8000, 12000);
        resolve(l, 0, "REFUNDED");
        refund(l, 20000);
        expect(l, l.payment(), "PAID | REFUNDED :12000", "REFUNDED 8000/8000", 20000);
    }

    @Test
    @DisplayName("#1173 CA10 (linha 10): o caso usado como crédito já tem destino: a devolução é da cobrança quitada")
    void creditedCase() throws Exception {
        var l = settled(1, 8000, 12000);
        resolve(l, 0, "CREDITED");
        refund(l, 8000);
        expect(l, l.payment(), "PAID | PAID :12000 A:4000", "CREDITED 0/8000", 8000);
    }

    @Test
    @DisplayName("#1173 CA12 (linha 11): o segundo pagamento do link devolvido em parte fecha só o caso dele de valor igual; cobranças, caso do outro pagamento e tentativa não mudam")
    void partOfTheSecondPayment() {
        var l = settled(1, 8000, 12000);
        String second = sim().pay(l.pay().link().providerId(), PaymentMethod.PIX, PaymentStatus.APPROVED).id();
        notice(l);
        sim().refund(second, 12000, UUID.randomUUID().toString());
        notice(l);
        expect(l, second, "PAID | PAID :12000", "OPEN 0/8000 | REFUNDED 12000/12000", 12000);
        expect(l, l.payment(), "PAID | PAID :12000", "OPEN 0/8000", 0);
        assertThat(attemptStatus(l.pay().id())).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("#1173 CA7 e CA11 (linhas 12 e 13): contestação perdida fecha o caso e reabre a cobrança quitada, sem tropeçar na de valor zero; ganha, nada muda")
    void disputeDecided() {
        var lost = settled(1, 8000, 12000);
        sim().dispute(lost.payment());
        notice(lost);
        expect(lost, lost.payment(), "PAID | PAID :12000", "OPEN 0/8000", 0);
        sim().resolveDispute(lost.payment(), true);
        notice(lost);
        expect(lost, lost.payment(), "PAID | OPEN :12000", "REFUNDED 8000/8000", 20000);
        assertThat(adminJdbc().queryForList("select origin || ' ' || amount_cents from payment_refund", String.class)).containsExactly("CHARGEBACK 12000");

        var won = settled(1, 8000, 12000);
        sim().dispute(won.payment());
        notice(won);
        sim().resolveDispute(won.payment(), false);
        notice(won);
        expect(won, won.payment(), "PAID | PAID :12000", "OPEN 0/8000", 0);

        var zero = settled(0, 0, 5000);
        sim().dispute(zero.payment());
        notice(zero);
        sim().resolveDispute(zero.payment(), true);
        notice(zero);
        expect(zero, zero.payment(), "PAID :0 | OPEN :5000", "", 5000);
    }

    @Test
    @DisplayName("#1173 CA9 (linha 14): o aviso da devolução falhou e ela só aparece com a contestação, durante ela ou na volta dela: é abatida do mesmo jeito")
    void refundSeenWithTheDispute() {
        var l = settled(1, 8000, 12000);
        says(l.pay(), 20000, PaymentStatus.DISPUTED, 3000);
        notice(l);
        expect(l, l.payment(), "PAID | PAID :12000", "OPEN 3000/8000", 3000);
        says(l.pay(), 20000, PaymentStatus.DISPUTED, 4000);
        notice(l);
        expect(l, l.payment(), "PAID | PAID :12000", "OPEN 4000/8000", 4000);
        says(l.pay(), 20000, PaymentStatus.APPROVED, 9000);
        notice(l);
        expect(l, l.payment(), "PAID | PAID :12000 A:11000", "REFUNDED 8000/8000", 9000);
    }

    @Test
    @DisplayName("#1173: o aviso de que a academia ganhou a contestação falhou, e o seguinte já é a devolução total: a cobrança fica estornada e o alerta da contestação se resolve")
    void refundedAfterAnUnseenWin() {
        var l = settled(1, 8000, 12000);
        sim().dispute(l.payment());
        notice(l);
        sim().resolveDispute(l.payment(), false);
        refund(l, 20000);
        expect(l, l.payment(), "PAID | REFUNDED :12000", "REFUNDED 8000/8000", 20000);
        assertThat(attemptStatus(l.pay().id())).isEqualTo("REFUNDED");
        assertThat(count("select count(*) from payment_alert where resolved_at is null")).isZero();
    }

    @Test
    @DisplayName("#1173: o aviso da contestação falhou, e o seguinte já diz que o banco devolveu a quem pagou: a cobrança quitada volta a ficar em aberto")
    void lostDisputeNeverSeen() {
        var l = settled(1, 8000, 12000);
        sim().dispute(l.payment());
        sim().resolveDispute(l.payment(), true);
        notice(l);
        expect(l, l.payment(), "PAID | OPEN :12000", "REFUNDED 8000/8000", 20000);
        assertThat(attemptStatus(l.pay().id())).isEqualTo("CHARGED_BACK");
        assertThat(count("select count(*) from payment_alert where resolved_at is null")).isZero();
    }

    @Test
    @DisplayName("#1173 (linha 16): aprovação e devolução vistas na mesma consulta: o caso abre e fecha, e a cobrança quitada não muda")
    void refundedBeforeFirstSightWithACase() {
        var l = link(1, 8000, 12000);
        refund(l, 8000);
        expect(l, l.payment(), "PAID | PAID :12000", "REFUNDED 8000/8000", 8000);
    }

    @Test
    @DisplayName("#1173: caso de uma gravação que falhou, fechado à mão antes de a nova tentativa dar a baixa, não absorve a devolução: o dinheiro está na cobrança")
    void markedCaseOfASettledCharge() throws Exception {
        var l = link(0, 10000);
        adminJdbc().execute("alter table payment add constraint payment_broken check (false) not valid");
        try {
            assertThatThrownBy(() -> confirmations.apply(l.t().orgId(), l.pay().id())).hasMessageContaining("payment_broken");
        } finally {
            adminJdbc().execute("alter table payment drop constraint payment_broken");
        }
        resolve(l, 0, "REFUNDED");
        notice(l);
        refund(l, 3000);
        expect(l, l.payment(), "PAID :10000 A:7000", "REFUNDED 0/10000", 3000);
        refund(l, 7000);
        expect(l, l.payment(), "REFUNDED :10000 A:7000", "REFUNDED 0/10000", 10000);
    }

    @Test
    @DisplayName("#1173: cada parte abatida do caso vai para a auditoria como ação do sistema, com o devolvido antes e depois, sem o id do provedor")
    void auditsEachPart() {
        var l = settled(1, 8000, 12000);
        refund(l, 3000);
        refund(l, 5000);
        String rows = "select concat_ws(' ', action, actor_type, before_data->>'status', before_data->>'refundedCents', after_data->>'status', after_data->>'refundedCents') "
                + "from audit_log where entity_type = 'payment_duplicate'";
        assertThat(adminJdbc().queryForList(rows, String.class))
                .containsExactlyInAnyOrder("payment_case.refunded SYSTEM 0 3000", "payment_case.resolved SYSTEM OPEN 3000 REFUNDED 8000");
        assertThat(count("select count(*) from audit_log where entity_type = 'payment_duplicate' and concat(before_data, after_data) like ?", "%" + l.payment() + "%")).isZero();
    }
}
