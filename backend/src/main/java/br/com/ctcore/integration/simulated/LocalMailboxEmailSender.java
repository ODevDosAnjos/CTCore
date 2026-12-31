package br.com.ctcore.integration.simulated;

import br.com.ctcore.integration.EmailSender;
import br.com.ctcore.integration.OutgoingEmail;
import br.com.ctcore.integration.SendResult;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Issue 1201: só no perfil {@code local}, entrega também na caixa de e-mail falsa do docker-compose, pela API HTTP dela. Não fala SMTP e recusa
 * endereço de outra máquina, então nenhuma configuração a faz enviar e-mail de verdade. Falha vira exceção, e a mensagem espera na fila do
 * EmailService. Destinatário, assunto e texto nunca vão para o log nem para a exceção (RNF-11).
 */
public class LocalMailboxEmailSender implements EmailSender {

    private static final Logger LOG = LoggerFactory.getLogger(LocalMailboxEmailSender.class);
    private static final Set<String> THIS_MACHINE = Set.of("localhost", "127.0.0.1", "[::1]");
    private static final Duration LIMIT = Duration.ofSeconds(2);
    /** Depois de uma falha de conexão, desiste na hora por este tempo: caixa travada não segura a subida nem as tarefas diárias. */
    private static final Duration PAUSE = Duration.ofSeconds(10);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final EmailSender simulated;
    private final URI endpoint;
    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(LIMIT).build();
    private volatile Long failedAt;

    public LocalMailboxEmailSender(EmailSender simulated, String baseUrl) {
        this.simulated = simulated;
        this.endpoint = endpoint(baseUrl);
    }

    private static URI endpoint(String baseUrl) {
        try {
            URI uri = URI.create(baseUrl.strip().replaceAll("/+$", "") + "/api/v1/send");
            if ("http".equals(uri.getScheme()) && uri.getHost() != null && THIS_MACHINE.contains(uri.getHost())) return uri;
        } catch (IllegalArgumentException e) {
            // cai na recusa abaixo
        }
        throw new IllegalStateException("Invalid ctcore.integrations.email.base-url (MAILBOX_URL): only http on localhost, 127.0.0.1 or [::1]");
    }

    @Override
    public SendResult send(OutgoingEmail mail) {
        Long failed = failedAt;
        if (failed != null && System.nanoTime() - failed < PAUSE.toNanos()) throw new IllegalStateException("local mailbox unavailable");
        int status = post(mail);
        if (status != 200) throw new IllegalStateException("local mailbox refused the message, status=" + status);
        return simulated.send(mail);
    }

    private int post(OutgoingEmail mail) {
        try {
            Map<String, Object> message = new LinkedHashMap<>();
            message.put("From", Map.of("Name", mail.fromName(), "Email", "avisos@ctcore.test"));
            message.put("To", List.of(Map.of("Email", mail.to())));
            if (mail.replyTo() != null) message.put("ReplyTo", List.of(Map.of("Email", mail.replyTo())));
            message.put("Subject", mail.subject());
            message.put("HTML", mail.html());
            if (mail.text() != null) message.put("Text", mail.text());
            String json = JSON.writeValueAsString(message);
            var request = HttpRequest.newBuilder(endpoint).timeout(LIMIT).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json)).build();
            int status = http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
            failedAt = null;
            return status;
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("message not serialized");
        } catch (IOException e) {
            failedAt = System.nanoTime();
            LOG.warn("local mailbox unavailable error={}; the message waits in the queue", e.getClass().getSimpleName());
            throw new IllegalStateException("local mailbox unavailable");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("interrupted");
        }
    }
}
