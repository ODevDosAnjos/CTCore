package br.com.ctcore.plan;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.benefit.Benefits;
import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.organization.OrganizationBase;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.LoggerFactory;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-PLA-04 (R3): mudar o valor do plano avisa quem paga por cada aluno afetado, uma vez, com o que mudou; nome sozinho ou transação desfeita não envia nada. */
class PlanRateNoticeIT extends OrganizationBase {
    private static final String NEXT = "O novo valor vale a partir da próxima cobrança gerada.";
    // Issue 1289: no e-mail de quem tem a próxima data conhecida, a frase diz de quem e a partir de quando; o portal segue com a genérica.
    private static final String FROM = ": o novo valor vale a partir da mensalidade com vencimento em 10/01/2100.";
    private static final String UPCOMING = "O novo valor vale também para as próximas mensalidades.";

    @Autowired ObjectMapper json;
    @Autowired Outbox outbox;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean br.com.ctcore.mail.EmailService emailSpy;

    /** {@code rows}: dois adultos e um menor, que paga pelo responsável. */
    private record Setup(Tenant t, UUID plan, UUID guardian, UUID[] rows) {}

    private Setup setup() {
        var t = tenant();
        UUID[] rows = new UUID[3];
        for (int i = 0; i < 3; i++) {
            String birth = i == 2 ? "2018-01-01" : "1990-01-01";
            UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno", birth);
            adminJdbc().update("update student set email = ? where id = ?", "rate-" + i + "-" + student + "@example.com", student);
            rows[i] = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 10, 15000);
        }
        UUID plan = adminJdbc().queryForObject("select plan_id from enrollment_modality where id = ?", UUID.class, rows[0]);
        br.com.ctcore.student.EnrollmentFixtures.classesEverySixDays(adminJdbc(), t.orgId(), adminJdbc().queryForObject("select modality_id from plan where id = ?", UUID.class, plan));
        adminJdbc().update("update enrollment_modality set plan_id = ? where id in (?, ?)", plan, rows[1], rows[2]);
        UUID minor = adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, rows[2]);
        return new Setup(t, plan, BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true), rows);
    }

    private UUID student(UUID row) {
        return adminJdbc().queryForObject("select student_id from enrollment_modality where id = ?", UUID.class, row);
    }

    private String address(UUID row) {
        return adminJdbc().queryForObject("select email from student where id = ?", String.class, student(row));
    }

    private String guardianAddress(Setup s) {
        return adminJdbc().queryForObject("select a.email from guardian g join account a on a.id = g.account_id where g.id = ?", String.class, s.guardian());
    }

    /** Aluno em outro plano da mesma modalidade. */
    private UUID elsewhere(Setup s, String name, String birth) {
        UUID student = BillingFixtures.student(adminJdbc(), s.t().orgId(), s.t().unitId(), name, birth);
        adminJdbc().update("update student set email = ? where id = ?", "rate-" + student + "@example.com", student);
        return BillingFixtures.modality(adminJdbc(), s.t().orgId(), s.t().unitId(), student, 10, 15000);
    }

    /** RN-MAT-15: a troca de plano pendente. */
    private void changesTo(UUID row, UUID plan) {
        adminJdbc().update("update enrollment_modality set next_plan_id = ? where id = ?", plan, row);
    }

    private void leaves(Setup s, UUID row) {
        changesTo(row, BillingFixtures.otherPlan(adminJdbc(), s.t().orgId(), s.t().unitId(), row, 9000));
    }

    /** Mensalidade a vencer do plano: R$ 150,00 menos o benefício ativo da modalidade. */
    private void charge(Setup s, UUID row) {
        var b = adminJdbc().queryForList("select id, type, value from benefit where enrollment_modality_id = ?", row).stream().findFirst().orElse(Map.of());
        long amount = b.isEmpty() ? 15000 : Benefits.monthlyValueCents((String) b.get("type"), (Long) b.get("value"), 15000);
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, plan_id, reference_month, due_on, plan_cents, benefit_id, "
                + "benefit_type, benefit_value, benefit_cents, amount_cents, period_start, period_end, full_months) "
                + "values (gen_random_uuid(), ?, ?, ?, 'MONTHLY', ?, ?, date '2100-01-01', date '" + BillingFixtures.FAR_DUE
                + "', 15000, ?, ?, ?, ?, ?, date '" + BillingFixtures.FAR_DUE + "', date '" + BillingFixtures.FAR_DUE + "' + 1, 1)", s.t().orgId(), s.t().unitId(), student(row), row, s.plan(), b.get("id"), b.get("type"), b.get("value"), 15000 - amount, amount);
    }

    /** Boleto a vencer da mensalidade, com o valor de hoje dela (o vencimento fica longe, porque a aplicação usa o relógio de verdade). */
    private void boleto(Setup s, UUID row) {
        UUID attempt = UUID.randomUUID();
        adminJdbc().update("insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, expires_at) values (?, ?, ?, 'BOLETO', 15000, ?, now())",
                attempt, s.t().orgId(), s.t().unitId(), attempt.toString());
        adminJdbc().update("insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents) select organization_id, ?, id, amount_cents from charge "
                + "where enrollment_modality_id = ?", attempt, row);
        adminJdbc().update("insert into provider_payment (provider_payment_id, reference, organization_id, unit_id, method, status, amount_cents, boleto_due_on, boleto_url) "
                + "values (?, ?, ?, ?, 'BOLETO', 'PENDING', 15000, date '2100-01-05', '/boleto')", "pay-" + attempt, attempt, s.t().orgId(), s.t().unitId());
    }

    /** O único aviso que chegou ao endereço, com espaço comum no lugar do não separável de "R$". */
    private String mail(String to) {
        var all = outbox.list().stream().filter(m -> m.type() == Outbox.Type.EMAIL && m.recipient().equalsIgnoreCase(to)).toList();
        assertThat(all).as(to).hasSize(1);
        assertThat(all.get(0).subject()).isEqualTo("O valor do seu plano mudou");
        return all.get(0).content().replace('\u00a0', ' ');
    }

    /** RN-PLA-07 (#653): o nome é gerado; a colisão é da modalidade, frequência e faixa etária. */
    private int put(Setup s, int frequency, long value) throws Exception {
        return put(s, frequency, value, "KEEP");
    }

    private int put(Setup s, int frequency, long value, String unpaid) throws Exception {
        Map<String, Object> b = new LinkedHashMap<>();
        b.put("unitId", s.t().unitId());
        b.put("modalityId", adminJdbc().queryForObject("select modality_id from plan where id = ?", UUID.class, s.plan()));
        b.put("valueCents", value);
        b.put("weeklyFrequency", frequency);
        b.put("unpaidCharges", unpaid);
        var coordinator = who(s.t(), Role.COORDINATOR); // conta de verdade: quem reajusta assina o cancelamento da mensalidade zerada
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", coordinator.accountId(), "coord-" + coordinator.accountId() + "@example.com");
        return call(MockMvcRequestBuilders.put("/api/v1/plans/" + s.plan()).contentType("application/json").content(json.writeValueAsString(b)), coordinator)
                .getResponse().getStatus();
    }

    private List<String> sent(Setup s) {
        return adminJdbc().queryForList("select to_email from email_message where template = 'PLAN_RATE_ADJUSTED' and organization_id = ?", String.class, s.t().orgId());
    }

    @Test
    @DisplayName("R2: falha no envio do aviso de reajuste vai ao log só com a classe da exceção, sem o endereço; #1174 CA15: não desfaz o reajuste nem cala os outros avisos")
    void failureLogsOnlyClass() throws Exception {
        var s = setup();
        org.mockito.Mockito.doThrow(new IllegalStateException("falha rate-0@example.com")).when(emailSpy)
                .sendContent(org.mockito.ArgumentMatchers.any(UUID.class), org.mockito.ArgumentMatchers.startsWith("rate-0-"), org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.any());
        Logger root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        root.addAppender(logs);
        try {
            assertThat(put(s, 2, 17000)).isEqualTo(200);
        } finally {
            root.detachAppender(logs);
            org.mockito.Mockito.reset(emailSpy);
        }
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("plan rate notice failed").contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("@example.com") || e.getThrowableProxy() != null);
        assertThat(adminJdbc().queryForObject("select value_cents from plan where id = ?", Long.class, s.plan())).isEqualTo(17000);
        assertThat(sent(s)).containsExactlyInAnyOrder(address(s.rows()[1]), guardianAddress(s));
    }

    @Test
    @DisplayName("CA7, CA16: 3 alunos ativos (um menor): 3 mensagens aos pagadores certos; só a frequência ou a transação desfeita não enviam")
    void notices() throws Exception {
        var s = setup();
        adminJdbc().update("update plan set value_cents = 15000 where id = ?", s.plan());

        assertThat(put(s, 2, 15000)).isEqualTo(200);
        assertThat(sent(s)).isEmpty();

        UUID other = BillingFixtures.otherPlan(adminJdbc(), s.t().orgId(), s.t().unitId(),
                adminJdbc().queryForObject("select id from enrollment_modality where plan_id = ? limit 1", UUID.class, s.plan()), 9000);
        adminJdbc().update("update plan set weekly_frequency = 3, age_range_id = null where id = ?", other);
        assertThat(put(s, 3, 17000)).isEqualTo(409);
        assertThat(sent(s)).isEmpty();

        assertThat(put(s, 2, 17000)).isEqualTo(200);
        var to = sent(s);
        assertThat(to).hasSize(3);
        assertThat(to.stream().filter(a -> a.startsWith("gen-"))).hasSize(1);
        assertThat(to.stream().filter(a -> a.startsWith("rate-2-"))).isEmpty();
        assertThat(adminJdbc().queryForList("select subject from email_message where template = 'PLAN_RATE_ADJUSTED' and organization_id = ?", String.class, s.t().orgId()))
                .allMatch("O valor do seu plano mudou"::equals);
    }

    @Test
    @DisplayName("#1174 CA10, CA15: com manter, quem entra no plano na próxima mensalidade é avisado e quem sai não; o texto é o de sempre, mesmo com mensalidade em aberto")
    void keepWarnsTheNextStudents() throws Exception {
        var s = setup();
        UUID first = elsewhere(s, "Entra Um", "1990-01-01"), second = elsewhere(s, "Entra Dois", "1990-01-01");
        changesTo(first, s.plan());
        changesTo(second, s.plan());
        leaves(s, s.rows()[0]);
        charge(s, s.rows()[1]);
        outbox.clear();

        assertThat(put(s, 2, 17000, "KEEP")).isEqualTo(200);
        assertThat(sent(s)).containsExactlyInAnyOrder(address(first), address(second), address(s.rows()[1]), guardianAddress(s));
        for (String to : sent(s)) assertThat(mail(to)).containsSubsequence("O valor do plano ", " passou a ser R$ 170,00.", FROM).doesNotContain("A mensalidade", UPCOMING, NEXT);
    }

    @Test
    @DisplayName("#1174 CA11, CA12: quem paga por dois menores e também treina recebe um e-mail só, com a mensalidade de cada um, de quanto para quanto; sem mensalidade em aberto, o texto é o de sempre")
    void oneNoticePerPayer() throws Exception {
        var s = setup();
        UUID sibling = elsewhere(s, "Bia", "2019-01-01");
        adminJdbc().update("update enrollment_modality set plan_id = ? where id = ?", s.plan(), sibling);
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, true)", s.t().orgId(), student(sibling), s.guardian());
        adminJdbc().update("update student set email = upper(?) where id = ?", guardianAddress(s), student(s.rows()[1])); // o mesmo endereço, com outra caixa
        charge(s, sibling);
        charge(s, s.rows()[2]);
        outbox.clear();

        assertThat(put(s, 2, 17000, "ADJUST")).isEqualTo(200);
        assertThat(sent(s)).hasSize(2);
        assertThat(mail(guardianAddress(s))).containsSubsequence("O valor do plano ", " passou a ser R$ 170,00.",
                "A mensalidade 01/2100 de Aluno, com vencimento em 10/01/2100, ainda não foi paga e também mudou: de R$ 150,00 para R$ 170,00.",
                "A mensalidade 01/2100 de Bia, com vencimento em 10/01/2100, ainda não foi paga e também mudou: de R$ 150,00 para R$ 170,00.", UPCOMING).doesNotContain(NEXT, FROM);
        assertThat(mail(address(s.rows()[0]))).contains("Aluno" + FROM).doesNotContain("A mensalidade", UPCOMING, NEXT);
    }

    @Test
    @DisplayName("#1174 CA13: mensalidade que o reajuste zera: o e-mail diz que ela foi cancelada e que não há nada a pagar")
    void canceledCharge() throws Exception {
        var s = setup();
        BillingFixtures.benefit(adminJdbc(), s.t().orgId(), s.t().unitId(), student(s.rows()[0]), s.rows()[0], "AMOUNT", 5000, null, "ACTIVE");
        charge(s, s.rows()[0]);
        outbox.clear();

        assertThat(put(s, 2, 4000, "ADJUST")).isEqualTo(200);
        assertThat(mail(address(s.rows()[0]))).containsSubsequence("O valor do plano ", " passou a ser R$ 40,00.",
                "A mensalidade 01/2100 de Aluno, com vencimento em 10/01/2100, foi cancelada: com o novo valor e o desconto do aluno, não há nada a pagar.", UPCOMING)
                .doesNotContain(NEXT, "ainda não foi paga");
    }

    @Test
    @DisplayName("#1187 CA12: quem tem boleto da mensalidade que mudou ou foi cancelada é avisado de que ele não vale; quem não tem, não")
    void oldBoleto() throws Exception {
        var s = setup();
        charge(s, s.rows()[0]);
        charge(s, s.rows()[1]);
        BillingFixtures.benefit(adminJdbc(), s.t().orgId(), s.t().unitId(), student(s.rows()[2]), s.rows()[2], "AMOUNT", 5000, null, "ACTIVE");
        charge(s, s.rows()[2]);
        boleto(s, s.rows()[0]);
        boleto(s, s.rows()[2]);
        outbox.clear();

        assertThat(put(s, 2, 4000, "ADJUST")).isEqualTo(200);
        String warning = "O boleto que você gerou com o valor antigo não vale mais. Não o pague: entre no portal e use Pagar. Se já pagou, não pague de novo: a academia vai conferir.";
        assertThat(mail(address(s.rows()[0]))).containsSubsequence("de R$ 150,00 para R$ 40,00.", warning, UPCOMING);
        assertThat(mail(address(s.rows()[1]))).contains("de R$ 150,00 para R$ 40,00.").doesNotContain("boleto");
        assertThat(mail(guardianAddress(s))).containsSubsequence("foi cancelada", warning);
    }

    @Test
    @DisplayName("#1174 CA14: aluno de saída do plano com mensalidade ajustada: o e-mail diz o que mudou nela e não fala das próximas")
    void leavingStudentWithAdjustedCharge() throws Exception {
        var s = setup();
        leaves(s, s.rows()[0]);
        charge(s, s.rows()[0]);
        outbox.clear();

        assertThat(put(s, 2, 17000, "ADJUST")).isEqualTo(200);
        assertThat(mail(address(s.rows()[0]))).containsSubsequence(" passou a ser R$ 170,00.", "de R$ 150,00 para R$ 170,00.").doesNotContain(NEXT, UPCOMING);
    }

    @Test
    @DisplayName("#1174 (4.3): bolsa de 99%: o reajuste de 10 centavos não muda o R$ 1,50 da mensalidade, e o e-mail não fala dela")
    void unchangedAmountHasNoLine() throws Exception {
        var s = setup();
        BillingFixtures.benefit(adminJdbc(), s.t().orgId(), s.t().unitId(), student(s.rows()[0]), s.rows()[0], "PERCENT", 99, null, "ACTIVE");
        charge(s, s.rows()[0]);
        charge(s, s.rows()[1]);
        outbox.clear();

        assertThat(put(s, 2, 15010, "ADJUST")).isEqualTo(200);
        assertThat(adminJdbc().queryForMap("select plan_cents, amount_cents from charge where enrollment_modality_id = ?", s.rows()[0]))
                .containsEntry("plan_cents", 15010L).containsEntry("amount_cents", 150L);
        assertThat(mail(address(s.rows()[0]))).contains("Aluno" + FROM).doesNotContain("A mensalidade", UPCOMING, NEXT);
        assertThat(mail(address(s.rows()[1]))).contains("de R$ 150,00 para R$ 150,10.", UPCOMING).doesNotContain(NEXT, FROM);
    }

    @Test
    @DisplayName("#1288: o reajuste grava no portal de quem paga o mesmo conteúdo do e-mail, sem o nome do aluno; textos iguais saem num aviso só")
    void portalNotices() throws Exception {
        var s = setup();
        UUID first = PortalNoticeFixtures.studentAccount(adminJdbc(), student(s.rows()[0]));
        UUID second = PortalNoticeFixtures.studentAccount(adminJdbc(), student(s.rows()[1]));
        PortalNoticeFixtures.guardianLinks(adminJdbc(), student(s.rows()[2]));
        UUID payer = adminJdbc().queryForObject("select account_id from guardian where id = ?", UUID.class, s.guardian());
        charge(s, s.rows()[2]);
        assertThat(put(s, 2, 15000)).isEqualTo(200);
        assertThat(PortalNoticeFixtures.count(adminJdbc())).isZero();

        assertThat(put(s, 2, 17000, "ADJUST")).isEqualTo(200);

        var rows = PortalNoticeFixtures.rows(adminJdbc(), "PLAN_PRICE_CHANGED");
        assertThat(rows).extracting(n -> n.get("account_id")).containsExactlyInAnyOrder(first, second, payer);
        assertThat(rows.stream().map(n -> n.get("notice_id")).distinct()).hasSize(2);
        assertThat(rows).allSatisfy(n -> {
            assertThat(n.get("title")).isEqualTo("O valor do plano mudou");
            assertThat((String) n.get("body")).doesNotContain("Aluno", "desconto do aluno");
        });
        assertThat(rows).filteredOn(n -> payer.equals(n.get("account_id"))).singleElement().satisfies(n -> assertThat(plain(n)).containsSubsequence("O valor do plano ",
                " passou a ser R$ 170,00.", "A mensalidade 01/2100, com vencimento em 10/01/2100, ainda não foi paga e também mudou: de R$ 150,00 para R$ 170,00.", UPCOMING)
                .doesNotContain(NEXT));
        assertThat(rows).filteredOn(n -> first.equals(n.get("account_id"))).singleElement().satisfies(n -> assertThat(plain(n)).endsWith(NEXT).doesNotContain("A mensalidade"));
    }

    private static String plain(Map<String, Object> notice) {
        return ((String) notice.get("body")).replace('\u00a0', ' ');
    }
}
