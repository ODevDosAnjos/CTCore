package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-CAD-04 (issue 148): lembretes do 1º e do 5º dia e limpeza do 7º dia, com relógio fixo. */
class SignupDailyJobIT extends SignupBase {
    @Autowired SignupDailyJob job;
    @Autowired Outbox outbox;
    @Test
    @DisplayName("RF-CAD-03: CA10: lembrete uma vez no 1º e uma vez no 5º dia, só com e-mail confirmado")
    void reminders() throws Exception {
        UUID id = confirmedSignup(null);
        outbox.clear();
        job.runOnce();
        assertThat(outbox.list()).isEmpty();
        clock.now = clock.now.plus(Duration.ofHours(25));
        job.runOnce();
        job.runOnce();
        assertThat(outbox.list()).hasSize(1);
        assertThat(outbox.list().get(0).content()).contains("/cadastro/aceite/" + id);
        clock.now = clock.now.plus(Duration.ofDays(4));
        job.runOnce();
        job.runOnce();
        assertThat(outbox.list()).hasSize(2);

        truncateCascade(admin, "signup");
        clock.now = clock.now.minus(Duration.ofDays(10));
        UUID unconfirmed = UUID.fromString(read(post("/api/v1/public/signup", body())).path("signupId").asText());
        outbox.clear();
        clock.now = clock.now.plus(Duration.ofHours(30));
        job.runOnce();
        assertThat(outbox.list()).isEmpty();
        assertThat(unconfirmed).isNotNull();
    }

    private long mailsTo(String email) {
        return outbox.list().stream().filter(m -> m.recipient().equals(email)).count();
    }

    @Test
    @DisplayName("RN-CAD-02, RN-CAD-04 (issue 1175): CA9: quem não pode mais virar academia não recebe lembrete: documento de academia que já nasceu ou conta recusada; confirmado, recebe")
    void noReminderForWhatIsRefused() throws Exception {
        UUID first = confirmedSignup(null);
        UUID second = confirmedSignup(DOCUMENT, "joana@exemplo.test", "Segunda Academia", null);
        confirmedSignup("52998224725", "clara@exemplo.test", "Academia da Clara", null);
        confirmedSignup("39053344705", "rita@exemplo.test", "Academia da Rita", null);
        admin.update("insert into account (email, status) values ('clara@exemplo.test', 'DEACTIVATED')");
        paidByCard(first, "k");
        outbox.clear();
        clock.now = clock.now.plus(Duration.ofHours(25));
        job.runOnce();
        assertThat(mailsTo("rita@exemplo.test")).isEqualTo(1);
        clock.now = clock.now.plus(Duration.ofDays(4));
        job.runOnce();
        assertThat(mailsTo("rita@exemplo.test")).isEqualTo(2);
        assertThat(mailsTo("joana@exemplo.test") + mailsTo("clara@exemplo.test")).isZero();
        admin.update("update signup set duplicate_confirmed = true where id = ?", second);
        job.runOnce();
        assertThat(mailsTo("joana@exemplo.test")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-CAD-04 (issue 1175): CA12: cadastro vencido com dinheiro a devolver fica, com o nome no painel; devolvido, é apagado")
    void keptWhileThereIsMoneyToReturn() throws Exception {
        UUID first = confirmedSignup(null);
        UUID second = confirmedSignup(DOCUMENT, "joana@exemplo.test", "Segunda Academia", null);
        String payment = onPage(second, "k", PaymentMethod.PIX, PaymentStatus.APPROVED); // sem aviso: a tarefa acha
        paidByCard(first, "k");
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(job.runOnce()).isZero();
        assertThat(job.runOnce()).isZero();
        String divergences = "select organization_name from platform_alerts(now(), now(), 1000000) where kind = 'DIVERGENCE'";
        assertThat(admin.queryForList(divergences, String.class)).containsExactly("Segunda Academia");
        sim().refund(payment);
        notices.receive(payment);
        assertThat(admin.queryForList(divergences, String.class)).isEmpty();
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(admin.queryForList("select id from signup", UUID.class)).containsExactly(first);
    }

    @Test
    @DisplayName("RF-CAD-03: CA11: cadastro vencido sem pagamento some com suas linhas; Pix aprovado em cadastro vencido ativa antes de apagar")
    void erases() throws Exception {
        UUID id = confirmedSignup(null);
        pay(id, "k", payBody());
        assertThat(count("signup_charge")).isEqualTo(1);
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(count("signup") + count("signup_confirmation") + count("signup_acceptance") + count("signup_charge") + count("organization")).isZero();

        clock.now = java.time.Instant.parse("2026-12-16T15:00:00Z");
        UUID paid = confirmedSignup(null);
        onPage(paid, "k", PaymentMethod.PIX, PaymentStatus.APPROVED); // sem aviso: a tarefa acha
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(job.runOnce()).isZero();
        assertThat(count("organization")).isEqualTo(1);
        assertThat(count("signup")).isEqualTo(1);
        assertThat(admin.queryForObject("select status from subscription", String.class)).isEqualTo("ACTIVE");
    }
}
