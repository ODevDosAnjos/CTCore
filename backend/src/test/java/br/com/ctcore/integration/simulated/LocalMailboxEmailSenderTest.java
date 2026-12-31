package br.com.ctcore.integration.simulated;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import br.com.ctcore.integration.Outbox;
import br.com.ctcore.integration.OutgoingEmail;
import br.com.ctcore.integration.SendResult;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/** Issue 1201: a caixa de e-mail falsa é simulada por um servidor local. */
@ExtendWith(OutputCaptureExtension.class)
class LocalMailboxEmailSenderTest {
    private static final String TO = "ana@ctcore.test";
    private static final String SUBJECT = "Você recebeu um convite";
    private static final String BODY = "<p>Olá, <a href=\"http://localhost:5173/convite/segredo\">criar senha</a></p>";

    private static final OutgoingEmail MAIL = new OutgoingEmail(UUID.randomUUID(), "Academia Leão", "contato@academia.example", TO, SUBJECT, BODY, "Olá, criar senha");

    private final Outbox outbox = new Outbox(Clock.systemUTC());
    private final List<byte[]> received = new CopyOnWriteArrayList<>();
    private final CountDownLatch release = new CountDownLatch(1);
    private HttpServer server;
    private volatile int status = 200;
    private volatile boolean hang;
    private LocalMailboxEmailSender sender;

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/send", ex -> {
            received.add(ex.getRequestBody().readAllBytes());
            try {
                if (hang) release.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            ex.sendResponseHeaders(status, -1);
            ex.close();
        });
        server.start();
        sender = new LocalMailboxEmailSender(new SimulatedEmailSender(outbox), "http://127.0.0.1:" + server.getAddress().getPort() + "/");
    }

    @AfterEach
    void stop() {
        release.countDown();
        server.stop(0);
    }

    private void assertFailsWithoutData(CapturedOutput output) {
        Throwable failure = catchThrowable(() -> sender.send(MAIL));
        assertThat(failure).isInstanceOf(IllegalStateException.class).hasNoCause();
        assertThat(failure.getMessage() + output).doesNotContain(TO).doesNotContain(SUBJECT).doesNotContain("segredo");
        assertThat(outbox.list()).isEmpty();
    }

    @Test
    void deliversRecipientSubjectAndHtmlAndKeepsTheOutbox(CapturedOutput output) throws Exception {
        assertThat(sender.send(MAIL)).isEqualTo(SendResult.SENT);
        JsonNode sent = new ObjectMapper().readTree(received.get(0));
        assertThat(sent.at("/To/0/Email").asText()).isEqualTo(TO);
        assertThat(sent.at("/From/Email").asText()).isEqualTo("avisos@ctcore.test");
        assertThat(sent.path("Subject").asText()).isEqualTo(SUBJECT);
        assertThat(sent.path("HTML").asText()).isEqualTo(BODY);
        assertThat(sent.path("Text").asText()).isEqualTo("Olá, criar senha");
        assertThat(sent.at("/From/Name").asText()).isEqualTo("Academia Leão");
        assertThat(sent.at("/ReplyTo/0/Email").asText()).isEqualTo("contato@academia.example");
        assertThat(outbox.list()).singleElement().satisfies(m -> assertThat(m.recipient()).isEqualTo(TO));
        assertThat(output.toString()).doesNotContain(TO).doesNotContain(SUBJECT).doesNotContain("segredo");
    }

    @Test
    void refusedMessageThrowsAndDoesNotHoldTheNextOne(CapturedOutput output) {
        status = 400;
        assertFailsWithoutData(output);
        status = 200;
        assertThat(sender.send(MAIL)).isEqualTo(SendResult.SENT);
    }

    @Test
    void stoppedMailboxThrows(CapturedOutput output) {
        server.stop(0);
        assertFailsWithoutData(output);
    }

    @Test
    void hungMailboxCostsOneWaitAndTheNextMessagesGiveUpAtOnce(CapturedOutput output) {
        hang = true;
        assertFailsWithoutData(output);
        long t0 = System.nanoTime();
        for (int i = 0; i < 50; i++) assertFailsWithoutData(output);
        assertThat((System.nanoTime() - t0) / 1_000_000).isLessThan(1000);
        assertThat(received).hasSize(1);
    }
}
