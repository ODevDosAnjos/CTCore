package br.com.ctcore.mail;

import br.com.ctcore.documents.PlatformDocuments;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

/** RF-COM-03 (RN-COM-12): os textos da plataforma e o preenchimento dos campos automáticos. */
@Service
public class TextModels {
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final Pattern FIELD = Pattern.compile("\\{([^{}]*)}");

    public record Text(String subject, String body) {}

    public record Template(String title, String body) {}

    public record Templates(Map<String, Template> templates) {}

    private final MessageSource messages;

    private final PlatformDocuments documents;

    public TextModels(MessageSource messages, PlatformDocuments documents) {
        this.messages = messages;
        this.documents = documents;
    }

    /** RN-COM-04, RN-COM-12: o título e o texto inicial de cada tipo de comunicado. */
    public Templates announcementTemplates() {
        var out = new LinkedHashMap<String, Template>();
        for (TextModel m : TextModel.values()) {
            if (!m.name().startsWith("ANNOUNCEMENT_")) continue;
            Text t = platform(m);
            out.put(m.name().substring("ANNOUNCEMENT_".length()), new Template(t.subject(), t.body()));
        }
        // Issue 658 (D3): "Aula avulsa" tem texto fixo da plataforma e "Outro" começa vazio.
        out.put("EXTRA_CLASS", new Template(messages.getMessage("announcement.template.EXTRA_CLASS.title", null, PT_BR),
                messages.getMessage("announcement.template.EXTRA_CLASS.body", null, PT_BR)));
        out.put("OTHER", new Template("", ""));
        return new Templates(out);
    }

    public Text platform(TextModel model) {
        var current = documents.current(PlatformDocuments.Kind.valueOf(model.name()));
        return new Text(current.subject(), current.body());
    }

    /** Preenche os campos em uma só passada: o valor de um campo nunca é lido como modelo. Campo sem valor fica como está. */
    public static String fill(String text, Map<String, String> values) {
        Matcher m = FIELD.matcher(text);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String v = values.get(m.group(1));
            m.appendReplacement(out, Matcher.quoteReplacement(v != null ? v : m.group()));
        }
        return m.appendTail(out).toString();
    }

}
