package br.com.ctcore.integration;

import java.util.UUID;

/**
 * One e-mail ready to leave (RN-COM-10). {@code id} is the same in every try of a message, so a provider can drop a repeated one; {@code replyTo} and
 * {@code text} may be null. The address and the text never go to logs (RNF-11).
 */
public record OutgoingEmail(UUID id, String fromName, String replyTo, String to, String subject, String html, String text) {
    @Override
    public String toString() {
        return "OutgoingEmail[id=" + id + "]";
    }
}
