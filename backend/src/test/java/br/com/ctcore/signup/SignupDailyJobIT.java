package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.util.AopTestUtils;

/** RN-CAD-04 (issue 148): lembretes do 1º e do 5º dia e limpeza do 7º dia, com relógio fixo. */
class SignupDailyJobIT extends SignupBase {
    @Autowired SignupDailyJob job;
    @Autowired Outbox outbox;
    @Autowired PaymentGateway gateway;

    SimulatedPaymentGateway sim() {
        return (SimulatedPaymentGateway) AopTestUtils.getUltimateTargetObject(gateway);
    }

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

    @Test
    @DisplayName("RF-CAD-03: CA11: cadastro vencido sem pagamento some com suas linhas; Pix aprovado em cadastro vencido ativa antes de apagar")
    void erases() throws Exception {
        UUID id = confirmedSignup(null);
        pay(id, "k", payBody("PIX", null));
        assertThat(count("signup_charge")).isEqualTo(1);
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(count("signup") + count("signup_confirmation") + count("signup_acceptance") + count("signup_charge") + count("organization")).isZero();

        clock.now = java.time.Instant.parse("2026-12-16T15:00:00Z");
        UUID paid = confirmedSignup(null);
        pay(paid, "k", payBody("PIX", null));
        sim().approve(admin.queryForObject("select gateway_charge_id from signup_charge", String.class));
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(job.runOnce()).isZero();
        assertThat(count("organization")).isEqualTo(1);
        assertThat(count("signup")).isEqualTo(1);
        assertThat(admin.queryForObject("select status from subscription", String.class)).isEqualTo("ACTIVE");
    }
}
