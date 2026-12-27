package br.com.ctcore.integration;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.config.ClockConfig;
import br.com.ctcore.integration.simulated.LocalMailboxEmailSender;
import br.com.ctcore.integration.simulated.SimulatedChallengeVerifier;
import br.com.ctcore.integration.simulated.SimulatedEmailSender;
import br.com.ctcore.integration.real.HttpPostalCodeLookup;
import br.com.ctcore.integration.simulated.SimulatedMapLocator;
import br.com.ctcore.integration.simulated.SimulatedPostalCodeLookup;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import br.com.ctcore.integration.simulated.SimulatedPushSender;
import br.com.ctcore.integration.simulated.SimulatedSmsSender;
import br.com.ctcore.integration.simulated.SimulatedUsageMetrics;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class IntegrationWiringTest {

    private static final List<String> NAMES = List.of("payment", "email", "sms", "push", "challenge", "map", "metrics");

    private final ApplicationContextRunner runner =
            new ApplicationContextRunner().withUserConfiguration(ClockConfig.class, IntegrationConfig.class);

    private static String[] allOff() {
        return NAMES.stream().map(n -> "ctcore.integrations." + n + ".mode=off").toArray(String[]::new);
    }

    @Test
    void defaultIsOneSimulatedBeanPerPort() {
        runner.run(c -> {
            assertThat(c).hasSingleBean(PaymentGateway.class).hasSingleBean(EmailSender.class)
                    .hasSingleBean(SmsSender.class).hasSingleBean(PushSender.class)
                    .hasSingleBean(ChallengeVerifier.class).hasSingleBean(MapLocator.class)
                    .hasSingleBean(UsageMetrics.class);
            assertThat(c.getBean(PaymentGateway.class)).isInstanceOf(SimulatedPaymentGateway.class);
            assertThat(c.getBean(EmailSender.class)).isInstanceOf(SimulatedEmailSender.class);
            assertThat(c.getBean(SmsSender.class)).isInstanceOf(SimulatedSmsSender.class);
            assertThat(c.getBean(PushSender.class)).isInstanceOf(SimulatedPushSender.class);
            assertThat(c.getBean(ChallengeVerifier.class)).isInstanceOf(SimulatedChallengeVerifier.class);
            assertThat(c.getBean(MapLocator.class)).isInstanceOf(SimulatedMapLocator.class);
            assertThat(c.getBean(UsageMetrics.class)).isInstanceOf(SimulatedUsageMetrics.class);
        });
    }

    @Test
    void allOffIsNeutralAndNeverThrows() {
        runner.withPropertyValues(allOff()).run(c -> {
            assertThat(c.getBean(PaymentGateway.class).isEnabled()).isFalse();
            assertThat(c.getBean(EmailSender.class).isEnabled()).isFalse();
            assertThat(c.getBean(SmsSender.class).isEnabled()).isFalse();
            assertThat(c.getBean(PushSender.class).isEnabled()).isFalse();
            assertThat(c.getBean(ChallengeVerifier.class).isEnabled()).isFalse();
            assertThat(c.getBean(MapLocator.class).isEnabled()).isFalse();
            assertThat(c.getBean(UsageMetrics.class).isEnabled()).isFalse();

            org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () -> c.getBean(PaymentGateway.class).consult(PaymentGateway.Account.PLATFORM, "x"));
            org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () -> c.getBean(PaymentGateway.class).paymentsOf(PaymentGateway.Account.PLATFORM, "x"));
            org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () -> c.getBean(PaymentGateway.class).connectAccount(java.util.UUID.randomUUID()));
            org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () -> c.getBean(PaymentGateway.class).refund("x"));
            org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class, () -> c.getBean(PaymentGateway.class).resolveDispute("x", true));
            assertThat(c.getBean(EmailSender.class).send("a@b.c", "s", "b")).isEqualTo(SendResult.NOT_SENT);
            assertThat(c.getBean(SmsSender.class).send("1", "t")).isEqualTo(SendResult.NOT_SENT);
            assertThat(c.getBean(PushSender.class).send("1", "t", "b")).isEqualTo(SendResult.NOT_SENT);
            assertThat(c.getBean(ChallengeVerifier.class).verify("x")).isTrue();
            assertThat(c.getBean(MapLocator.class).locate("01001000")).isEmpty();
            c.getBean(UsageMetrics.class).record("e");
            assertThat(c.getBean(Outbox.class).list()).isEmpty();
        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"payment", "email", "sms", "push", "challenge", "map", "metrics"})
    void onlyOneOffKeepsTheOthersSimulated(String off) {
        runner.withPropertyValues("ctcore.integrations." + off + ".mode=off").run(c -> {
            boolean[] enabled = {
                    c.getBean(PaymentGateway.class).isEnabled(), c.getBean(EmailSender.class).isEnabled(),
                    c.getBean(SmsSender.class).isEnabled(), c.getBean(PushSender.class).isEnabled(),
                    c.getBean(ChallengeVerifier.class).isEnabled(), c.getBean(MapLocator.class).isEnabled(),
                    c.getBean(UsageMetrics.class).isEnabled()};
            for (int i = 0; i < NAMES.size(); i++) {
                assertThat(enabled[i]).as(NAMES.get(i)).isEqualTo(!NAMES.get(i).equals(off));
            }
        });
    }

    private ApplicationContextRunner email(String profile, String... properties) {
        return runner.withInitializer(c -> { if (profile != null) c.getEnvironment().setActiveProfiles(profile); }).withPropertyValues(properties);
    }

    /** 1201: the fake mailbox needs the local profile and an address of this machine. */
    @ParameterizedTest
    @ValueSource(strings = {"http://localhost:8025", "http://127.0.0.1:8025/", "http://[::1]:8025"})
    void localProfileDeliversToTheMailboxOfThisMachine(String url) {
        email("local", "ctcore.integrations.email.base-url=" + url)
                .run(c -> assertThat(c.getBean(EmailSender.class)).isInstanceOf(LocalMailboxEmailSender.class));
    }

    @Test
    void outsideTheLocalProfileTheMailboxAddressIsIgnored() {
        for (String profile : new String[] {null, "production", "homologacao"}) {
            for (String url : List.of("http://localhost:8025", "http://mail.example:8025")) {
                email(profile, "ctcore.integrations.email.base-url=" + url)
                        .run(c -> assertThat(c.getBean(EmailSender.class)).as("%s %s", profile, url).isInstanceOf(SimulatedEmailSender.class));
            }
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://mail.example:8025", "http://host.docker.internal:8025", "http://10.0.0.5:8025", "http://localhost.mail.example",
            "http://localhost:8025@mail.example", "https://localhost:8025", "smtp://localhost:1025", "localhost:8025", "http://"})
    void localProfileRefusesAnAddressOfAnotherMachine(String url) {
        email("local", "ctcore.integrations.email.base-url=" + url).run(c -> {
            assertThat(c).hasFailed();
            assertThat(c.getStartupFailure()).hasStackTraceContaining("ctcore.integrations.email.base-url");
        });
    }

    @Test
    void localProfileWithoutAddressOrTurnedOffHasNoMailbox() {
        email("local").run(c -> assertThat(c.getBean(EmailSender.class)).isInstanceOf(SimulatedEmailSender.class));
        email("local", "ctcore.integrations.email.base-url=").run(c -> assertThat(c.getBean(EmailSender.class)).isInstanceOf(SimulatedEmailSender.class));
        email("local", "ctcore.integrations.email.base-url=http://localhost:8025", "ctcore.integrations.email.mode=off")
                .run(c -> assertThat(c.getBean(EmailSender.class).isEnabled()).isFalse());
    }

    @Test
    void postalCodeIsSimulatedOffOrReal() {
        runner.run(c -> assertThat(c.getBean(PostalCodeLookup.class)).isInstanceOf(SimulatedPostalCodeLookup.class));
        runner.withPropertyValues("ctcore.integrations.postal-code.mode=off").run(c -> {
            assertThat(c.getBean(PostalCodeLookup.class).isEnabled()).isFalse();
            assertThat(c.getBean(PostalCodeLookup.class).find("01001000")).isEmpty();
        });
        runner.withPropertyValues("ctcore.integrations.postal-code.mode=real")
                .run(c -> assertThat(c.getBean(PostalCodeLookup.class)).isInstanceOf(HttpPostalCodeLookup.class));
        runner.withPropertyValues("ctcore.integrations.postal-code.mode=xyz").run(c -> {
            assertThat(c).hasFailed();
            assertThat(c.getStartupFailure()).hasStackTraceContaining("ctcore.integrations.postal-code.mode").hasStackTraceContaining("simulated, off, real");
        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"payment", "email", "sms", "push", "challenge", "map", "metrics"})
    void realAndInvalidModesFailStartupNamingKeyAndValues(String name) {
        for (String bad : List.of("real", "xyz")) {
            runner.withPropertyValues("ctcore.integrations." + name + ".mode=" + bad).run(c -> {
                assertThat(c).hasFailed();
                assertThat(c.getStartupFailure()).hasStackTraceContaining("ctcore.integrations." + name + ".mode")
                        .hasStackTraceContaining("simulated, off");
            });
        }
    }
}
