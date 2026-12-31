package br.com.ctcore.integration;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.List;
import java.util.UUID;

/** Caixa de saída em memória (D4): guarda as mensagens simuladas, no máximo {@value #LIMIT}; as mais antigas saem. */
public class Outbox {

    public static final int LIMIT = 1000;

    public enum Type { EMAIL, PUSH }

    /** {@code content} é o HTML do e-mail; {@code from}, {@code replyTo} e {@code text} só existem em e-mail. */
    public record Message(UUID id, Type type, String recipient, String subject, String content, Instant at, String from, String replyTo, String text) {
        public Message(UUID id, Type type, String recipient, String subject, String content, Instant at) {
            this(id, type, recipient, subject, content, at, null, null, null);
        }
    }

    private final Clock clock;
    private final ArrayDeque<Message> messages = new ArrayDeque<>();

    public Outbox(Clock clock) {
        this.clock = clock;
    }

    public synchronized Message add(Type type, String recipient, String subject, String content) {
        return keep(new Message(UUID.randomUUID(), type, recipient, subject, content, clock.instant()));
    }

    public synchronized Message add(OutgoingEmail mail) {
        return keep(new Message(UUID.randomUUID(), Type.EMAIL, mail.to(), mail.subject(), mail.html(), clock.instant(), mail.fromName(), mail.replyTo(), mail.text()));
    }

    private Message keep(Message m) {
        if (messages.size() >= LIMIT) messages.removeFirst();
        messages.addLast(m);
        return m;
    }

    /** Da mais antiga para a mais nova. */
    public synchronized List<Message> list() {
        return List.copyOf(messages);
    }

    public synchronized void clear() {
        messages.clear();
    }
}
