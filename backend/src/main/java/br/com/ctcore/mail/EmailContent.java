package br.com.ctcore.mail;

import java.util.List;

/** The text of an e-mail before the layout, without markup: the layout escapes it in the HTML version and keeps it as it is in the plain one. */
public record EmailContent(String text, List<Item> items, String closing, Button button) {
    /** A link written by the system, never by a person. */
    public record Button(String label, String url) {}

    /** One line of a list (a charge, a receipt), with its own link or none. */
    public record Item(String text, Button link) {}

    public static EmailContent of(String text) {
        return new EmailContent(text, List.of(), null, null);
    }

    public static EmailContent of(String text, Button button) {
        return new EmailContent(text, List.of(), null, button);
    }
}
