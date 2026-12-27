package br.com.ctcore.documents;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.TextModel;
import br.com.ctcore.terms.Terms;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RF-PNL-07: os modelos de texto da plataforma, com versões imutáveis. A versão 1 de matrícula, imagem e e-mails é o texto do código (D2). */
@Service
public class PlatformDocuments {
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final Pattern FIELD = Pattern.compile("\\{([^{}]*)}");
    static final int MIN_BODY = 20;

    public enum Kind {
        TERMS(50000), DPA(50000), PRIVACY(50000), ENROLLMENT(20000), IMAGE_USE(20000), WELCOME(2000), ANNOUNCEMENT_CANCELED_CLASS(2000),
        ANNOUNCEMENT_TEACHER_CHANGE(2000), ANNOUNCEMENT_SCHEDULE_CHANGE(2000), ANNOUNCEMENT_NO_CLASS_DAY(2000), ANNOUNCEMENT_GENERAL(2000);

        final int maxBody;

        Kind(int maxBody) {
            this.maxBody = maxBody;
        }

        /** O modelo de e-mail deste documento, ou nulo. */
        TextModel email() {
            return Arrays.stream(TextModel.values()).filter(m -> m.name().equals(name())).findFirst().orElse(null);
        }

        boolean term() {
            return this == ENROLLMENT || this == IMAGE_USE;
        }

        static Kind parse(String value) {
            return Arrays.stream(values()).filter(k -> k.name().equals(value)).findFirst().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        }
    }

    /** {@code publishedAt} nulo: o texto inicial, que não tem linha no banco. */
    public record Document(Kind kind, int version, Instant publishedAt, String subject, String body) {}

    public record Summary(Kind kind, int version, Instant publishedAt) {}

    public record Detail(Kind kind, int version, Instant publishedAt, String subject, String body, List<String> fields) {}

    public record Input(String subject, String body, Integer baseVersion) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final AuditService audit;
    private final MessageSource messages;
    private final Clock clock;

    public PlatformDocuments(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, AuditService audit,
            MessageSource messages, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.audit = audit;
        this.messages = messages;
        this.clock = clock;
    }

    /** A versão em vigor. */
    public Document current(Kind kind) {
        return jdbc.sql("select version, published_at, subject, body from platform_document where kind = :k order by version desc limit 1").param("k", kind.name())
                .query((rs, n) -> new Document(kind, rs.getInt(1), rs.getObject(2, OffsetDateTime.class).toInstant(), rs.getString(3), rs.getString(4)))
                .optional().orElseGet(() -> initial(kind));
    }

    private Document initial(Kind kind) {
        if (kind.email() != null) {
            return new Document(kind, 1, null, messages.getMessage("text." + kind.name() + ".subject", null, PT_BR),
                    messages.getMessage("text." + kind.name() + ".body", null, PT_BR));
        }
        String body = switch (kind) {
            case ENROLLMENT -> Terms.ENROLLMENT_TEMPLATE;
            case IMAGE_USE -> Terms.IMAGE_USE_TEMPLATE;
            default -> throw new IllegalStateException("version 1 of " + kind + " comes from the migration");
        };
        return new Document(kind, 1, null, null, body);
    }

    List<Summary> list(AccountPrincipal who) {
        staff.requireOwner(who);
        return Arrays.stream(Kind.values()).map(this::current).map(d -> new Summary(d.kind(), d.version(), d.publishedAt())).toList();
    }

    Detail detail(AccountPrincipal who, String kind) {
        staff.requireOwner(who);
        return detail(current(Kind.parse(kind)));
    }

    private static Detail detail(Document d) {
        TextModel email = d.kind().email();
        return new Detail(d.kind(), d.version(), d.publishedAt(), d.subject(), d.body(), email == null ? List.of() : email.fields);
    }

    Detail publish(AccountPrincipal who, String kindName, Input in) {
        staff.requireOwner(who);
        Kind kind = Kind.parse(kindName);
        TextModel email = kind.email();
        String body = strip(in == null ? null : in.body());
        String subject = email == null ? null : strip(in == null ? null : in.subject());
        if (in == null || in.baseVersion() == null) throw new ApiValidationException("baseVersion", "obrigatório");
        return transactions.provision(null, () -> {
            Document current = current(kind);
            if (in.baseVersion() != current.version()) throw new ApiStatusException(ErrorCode.TERMS_VERSION_CONFLICT);
            validate(kind, subject, body, current);
            if (body.equals(current.body()) && java.util.Objects.equals(subject, current.subject())) {
                throw new ApiValidationException("body", "igual ao texto atual");
            }
            int next = current.version() + 1;
            try {
                jdbc.sql("insert into platform_document (kind, version, subject, body, published_by_account_id, published_at) "
                        + "values (:k, :v, :s, :b, :by, :at)").param("k", kind.name()).param("v", next).param("s", subject, java.sql.Types.VARCHAR)
                        .param("b", body).param("by", who.accountId()).param("at", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).update();
            } catch (DuplicateKeyException e) {
                throw new ApiStatusException(ErrorCode.TERMS_VERSION_CONFLICT);
            }
            audit.record(new AuditEntry(staff.actor(who), "platform-document.published", "platform_document", kind.name() + ":" + next, null, null,
                    Map.of("kind", kind.name(), "version", next), null, null));
            return detail(current(kind));
        });
    }

    private static void validate(Kind kind, String subject, String body, Document current) {
        if (kind.email() == null) {
            if (body.length() < MIN_BODY || body.length() > kind.maxBody) throw new ApiValidationException("body", "de 20 a " + kind.maxBody + " caracteres");
            if (kind.term() && (body.indexOf('{') >= 0 || body.indexOf('}') >= 0)) throw new ApiValidationException("body", "não use chaves { }");
            return;
        }
        if (subject.isEmpty() || subject.length() > 150) throw new ApiValidationException("subject", "de 1 a 150 caracteres");
        if (body.length() > kind.maxBody) throw new ApiValidationException("body", "no máximo 2000 caracteres");
        if (body.isEmpty() && !current.body().isEmpty()) throw new ApiValidationException("body", "obrigatório");
        unknownField(kind.email(), "subject", subject);
        unknownField(kind.email(), "body", body);
    }

    private static void unknownField(TextModel model, String name, String text) {
        Matcher m = FIELD.matcher(text);
        while (m.find()) {
            if (!model.fields.contains(m.group(1))) throw new ApiValidationException(name, "campo desconhecido: {" + m.group(1) + "}");
        }
        String rest = FIELD.matcher(text).replaceAll("");
        if (rest.indexOf('{') >= 0 || rest.indexOf('}') >= 0) throw new ApiValidationException(name, "chave sem par");
    }

    private static String strip(String text) {
        return text == null ? "" : text.replace("\r\n", "\n").strip();
    }
}
