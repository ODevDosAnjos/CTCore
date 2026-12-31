package br.com.ctcore.mail;

import java.util.List;
import org.springframework.web.util.HtmlUtils;

/**
 * RNF-28: one column up to 600 px, 18 px text and a full-width button when there is a link. RNF-22: ctcore brand color on the button, "feito com ctcore" in the
 * footer. RN-COM-10: the academy name on top and, on money e-mails, its data at the bottom. The HTML and the plain text come from the same parts.
 */
final class EmailLayout {
    static final String BRAND_COLOR = "#C8462C"; // the --brand token; e-mail cannot read CSS variables
    static final String FOOTER = "feito com ctcore";

    private EmailLayout() {}

    static String escape(String text) {
        return HtmlUtils.htmlEscape(text, "UTF-8");
    }

    private static String lines(String text) {
        return escape(text).replace("\n", "<br>");
    }

    /** @param text the message, already escaped; everything else comes without markup and is escaped here */
    static String html(Letterhead head, String text, List<EmailContent.Item> items, String closing, EmailContent.Button button) {
        StringBuilder out = new StringBuilder("<!doctype html><html><body style=\"margin:0;padding:16px;font-family:Arial,sans-serif;font-size:18px;line-height:1.5\">"
                + "<table role=\"presentation\" width=\"100%\" style=\"max-width:600px;margin:0 auto\"><tr><td style=\"font-size:18px\">");
        out.append("<p style=\"font-size:18px;font-weight:bold\">").append(escape(head.name())).append("</p>");
        // the text keeps the link and ends with a line break so tools that read the link as plain text stop at it
        out.append("<p style=\"font-size:18px\">").append(text).append("\n</p>");
        if (!items.isEmpty()) {
            out.append("<ul style=\"padding-left:20px\">");
            for (var item : items) {
                out.append("<li style=\"margin-bottom:16px\">").append(lines(item.text()));
                if (item.link() != null) {
                    out.append("<br><a href=\"").append(escape(item.link().url())).append("\" style=\"display:inline-block;padding:12px 0;color:")
                            .append(BRAND_COLOR).append("\">").append(escape(item.link().label())).append("</a>");
                }
                out.append("\n</li>");
            }
            out.append("</ul>");
        }
        if (closing != null) out.append("<p style=\"font-size:18px\">").append(lines(closing)).append("\n</p>");
        if (button != null) {
            out.append("<p><a href=\"").append(escape(button.url())).append("\" style=\"display:block;width:100%;box-sizing:border-box;padding:16px;background:")
                    .append(BRAND_COLOR).append(";color:#ffffff;font-size:18px;text-align:center;text-decoration:none;border-radius:8px\">")
                    .append(escape(button.label())).append("</a></p>");
        }
        if (!head.footer().isEmpty()) {
            out.append("<p style=\"font-size:14px;color:#595959\">").append(head.footer().stream().map(EmailLayout::escape).collect(java.util.stream.Collectors.joining("<br>")))
                    .append("\n</p>");
        }
        return out.append("<p style=\"font-size:14px;color:#595959\">").append(FOOTER).append("</p></td></tr></table></body></html>").toString();
    }

    /** The plain version; a button whose address the message already shows is not written again. */
    static String text(Letterhead head, String text, List<EmailContent.Item> items, String closing, EmailContent.Button button) {
        StringBuilder out = new StringBuilder(head.name()).append("\n\n").append(text);
        if (!items.isEmpty()) {
            out.append('\n');
            for (var item : items) {
                out.append("\n- ").append(item.text().replace("\n", "\n  "));
                if (item.link() != null) out.append("\n  ").append(item.link().label()).append(": ").append(item.link().url());
            }
        }
        if (closing != null) out.append("\n\n").append(closing);
        if (button != null && !text.contains(button.url())) out.append("\n\n").append(button.label()).append(": ").append(button.url());
        out.append('\n');
        head.footer().forEach(line -> out.append('\n').append(line));
        return out.append('\n').append(FOOTER).append('\n').toString();
    }
}
