package br.com.ctcore.billing;

import br.com.ctcore.mail.EmailContent;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.student.PortalFinance;
import java.sql.Types;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-COB-17, RN-COB-18, RF-COB-06, RN-COM-11 (issue 1289): o e-mail de cobrança a quem paga, um só por pessoa com tudo o que vai agora: cobrança nova,
 * lembretes automáticos, aviso de bloqueio e envio manual. O histórico ({@code charge_reminder}) e o aviso do portal continuam por cobrança. O e-mail vai para a
 * fila na transação de quem chama: desfez, não sai. Chamar dentro da transação da organização, com as cobranças já travadas e conferidas como abertas; nada de
 * endereço, telefone ou texto vai a log.
 */
@Component
class ReminderSender {
    enum Result { SENT, NO_ADDRESS, EMAIL_PROBLEM }

    /** Um lembrete de uma cobrança. {@code blockOn}: a data a partir da qual o bloqueio pode acontecer, só no aviso de bloqueio (#1275). */
    record Item(UUID charge, String kind, Integer offset, EmailTemplate template, LocalDate blockOn) {}

    /** O resultado por cobrança (sem as que já tinham saído) e quantos e-mails entraram na fila. */
    record Sent(Map<UUID, Result> results, int emails) {}

    private record Row(UUID id, String to, long cents, LocalDate dueOn, LocalDate createdOn, LocalDate today, boolean mailedToday, String description,
            java.sql.Date referenceMonth, Integer onlyDays, String reference, String student, String modality) {}

    /** A cobrança no e-mail: o modelo mais sério dela e, havendo aviso de bloqueio, a data anunciada. */
    private record Line(Row row, EmailTemplate template, LocalDate blockOn) {}

    private record Queued(UUID message, Result result) {}

    /** Quantas cobranças um e-mail lista; as outras ficam no portal. */
    static final int LINES = 10;
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM");
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MM/yyyy");
    /** Do mais sério ao menos: bloqueio, vencida, vence hoje, antes. */
    private static final List<EmailTemplate> SEVERITY = List.of(EmailTemplate.BLOCK_WARNING, EmailTemplate.REMINDER_OVERDUE, EmailTemplate.REMINDER_DUE,
            EmailTemplate.REMINDER_BEFORE, EmailTemplate.CHARGE_CREATED);

    private final JdbcClient jdbc;
    private final EmailService email;
    private final PortalNotices notices;
    private final Clock clock;
    private final PayLinks payLinks;
    private final MessageSource messages;

    ReminderSender(@Lazy JdbcClient jdbc, EmailService email, PortalNotices notices, Clock clock, PayLinks payLinks, MessageSource messages) {
        this.payLinks = payLinks;
        this.jdbc = jdbc;
        this.email = email;
        this.notices = notices;
        this.clock = clock;
        this.messages = messages;
    }

    /** O modelo pela data: antes, no dia ou depois do vencimento. */
    static EmailTemplate template(LocalDate today, LocalDate dueOn) {
        return today.isBefore(dueOn) ? EmailTemplate.REMINDER_BEFORE : today.isEqual(dueOn) ? EmailTemplate.REMINDER_DUE : EmailTemplate.REMINDER_OVERDUE;
    }

    static String money(Object cents) {
        return NumberFormat.getCurrencyInstance(PT_BR).format(((Number) cents).longValue() / 100.0);
    }

    /** A coluna {@code only_days} das consultas de aviso (alias {@code c}): os dias da mensalidade que só cobra dias (RN-PLA-10). */
    static final String ONLY_DAYS = "case when c.type = 'MONTHLY' and c.full_months = 0 then c.prorated_days end as only_days";

    static String describe(Object description, Object referenceMonth, Object onlyDays) {
        if (description != null) return (String) description;
        if (referenceMonth == null) return "Cobrança";
        String days = onlyDays == null ? "" : " · " + onlyDays + (((Number) onlyDays).intValue() == 1 ? " dia" : " dias");
        return "Mensalidade " + ((java.sql.Date) referenceMonth).toLocalDate().format(MONTH) + days;
    }

    /**
     * Os lembretes pedidos, juntos por endereço. O automático (tipo, dia e, no aviso de bloqueio, a data anunciada) já registrado fica de fora, sem resultado.
     * {@code by}: quem pediu o envio manual.
     */
    Sent send(UUID org, List<Item> items, UUID by) {
        List<Item> pending = items.stream().filter(i -> "MANUAL".equals(i.kind()) || !recorded(i)).toList();
        Map<UUID, Result> results = new LinkedHashMap<>();
        if (pending.isEmpty()) return new Sent(results, 0);
        Map<UUID, List<Item>> byCharge = pending.stream().collect(Collectors.groupingBy(Item::charge, LinkedHashMap::new, Collectors.toList()));
        List<Line> lines = load(org, List.copyOf(byCharge.keySet())).stream().map(row -> line(row, byCharge.get(row.id()))).toList();
        int emails = 0;
        for (List<Line> group : byAddress(lines)) {
            Queued queued = queue(org, group);
            if (queued.message() != null && queued.result() == Result.SENT) emails++;
            for (Line line : group) {
                results.put(line.row().id(), queued.result());
                publish(org, line);
                for (Item i : byCharge.get(line.row().id())) {
                    record(org, i.charge(), i.kind(), i.offset(), i.blockOn(), "EMAIL", queued, by);
                }
            }
        }
        return new Sent(results, emails);
    }

    /**
     * RN-COM-11: o aviso de cobranças novas já reivindicadas. O portal sai sempre; o e-mail só para a que nasce faltando menos de 3 dias (contados da criação,
     * para o atraso da tarefa não mudar o resultado) e que ainda não teve lembrete hoje. A que fica só no portal é registrada com o canal {@code PORTAL}.
     */
    void announce(UUID org, List<UUID> chargeIds) {
        List<Line> mailed = new ArrayList<>();
        for (Row row : load(org, chargeIds)) {
            // RF-POR-06 (#1288): o aviso do portal sai também para quem não tem e-mail.
            publish(org, new Line(row, EmailTemplate.CHARGE_CREATED, null));
            if (row.dueOn().toEpochDay() - row.createdOn().toEpochDay() < 3 && !row.mailedToday()) mailed.add(new Line(row, EmailTemplate.CHARGE_CREATED, null));
            else record(org, row.id(), "CHARGE_CREATED", null, null, "PORTAL", new Queued(null, Result.SENT), null);
        }
        for (List<Line> group : byAddress(mailed)) {
            Queued queued = queue(org, group);
            group.forEach(line -> record(org, line.row().id(), "CHARGE_CREATED", null, null, "EMAIL", queued, null));
        }
    }

    private boolean recorded(Item i) {
        return jdbc.sql("select 1 from charge_reminder where charge_id = :c and kind = :k and channel = 'EMAIL' "
                + "and coalesce(offset_days, 0) = coalesce(cast(:o as int), 0) and block_on is not distinct from cast(:b as date)")
                .param("c", i.charge()).param("k", i.kind()).param("o", i.offset(), Types.INTEGER).param("b", i.blockOn(), Types.DATE)
                .query(Integer.class).optional().isPresent();
    }

    private List<Row> load(UUID org, List<UUID> ids) {
        return jdbc.sql("select c.id, " + Charges.payerEmail("c", "s", "ga") + " as email, c.amount_cents, c.due_on, (c.created_at at time zone u.timezone)::date as created_on, "
                + Charges.today("u") + " as today, exists (select 1 from charge_reminder t where t.organization_id = c.organization_id and t.charge_id = c.id "
                + "and t.channel = 'EMAIL' and t.status = 'SENT' and (t.created_at at time zone u.timezone)::date = " + Charges.today("u") + ") as mailed_today, "
                + "c.description, c.reference_month, " + ONLY_DAYS + ", " + PortalFinance.REFERENCE + " as reference, s.name as student, md.name as modality "
                + "from charge c join student s on s.organization_id = c.organization_id and s.id = c.student_id "
                + "join unit u on u.organization_id = c.organization_id and u.id = c.unit_id" + PortalFinance.JOIN
                + "left join guardian g on g.organization_id = c.organization_id and g.id = " + Charges.payerGuardian("c", "s") + " left join account ga on ga.id = g.account_id "
                + "where c.organization_id = :org and c.id in (:ids) order by c.due_on, s.name, c.id")
                .param("now", OffsetDateTime.now(clock)).param("org", org).param("ids", ids)
                .query((rs, n) -> new Row(rs.getObject("id", UUID.class), rs.getString("email"), rs.getLong("amount_cents"), rs.getObject("due_on", LocalDate.class),
                        rs.getObject("created_on", LocalDate.class), rs.getObject("today", LocalDate.class), rs.getBoolean("mailed_today"), rs.getString("description"),
                        rs.getDate("reference_month"), rs.getObject("only_days", Integer.class), rs.getString("reference"), rs.getString("student"), rs.getString("modality"))).list();
    }

    private static Line line(Row row, List<Item> items) {
        Item top = items.stream().min(Comparator.comparingInt(i -> SEVERITY.indexOf(i.template()))).orElseThrow();
        return new Line(row, top.template(), items.stream().map(Item::blockOn).filter(Objects::nonNull).findFirst().orElse(null));
    }

    private static boolean reachable(Row row) {
        return row.to() != null && row.to().contains("@");
    }

    /** Um grupo por endereço, sem diferenciar maiúsculas; a cobrança sem endereço segue sozinha. O aviso de bloqueio vem primeiro (D1). */
    private static List<List<Line>> byAddress(List<Line> lines) {
        Map<String, List<Line>> groups = new LinkedHashMap<>();
        lines.stream().sorted(Comparator.comparing((Line l) -> l.blockOn() == null))
                .forEach(l -> groups.computeIfAbsent(reachable(l.row()) ? l.row().to().strip().toLowerCase(Locale.ROOT) : l.row().id().toString(),
                        k -> new ArrayList<>()).add(l));
        return List.copyOf(groups.values());
    }

    private Queued queue(UUID org, List<Line> group) {
        Row first = group.get(0).row();
        if (!reachable(first)) return new Queued(null, Result.NO_ADDRESS);
        EmailTemplate template = group.stream().map(Line::template).min(Comparator.comparingInt(SEVERITY::indexOf)).orElseThrow();
        var queued = email.queueContent(org, first.to().strip(), template, subject(template, group), content(org, group));
        return new Queued(queued.id(), queued.skipped() == null ? Result.SENT : Result.EMAIL_PROBLEM);
    }

    private String subject(EmailTemplate template, List<Line> group) {
        String key = "mail." + template.name().toLowerCase(Locale.ROOT).replace('_', '-') + ".subject";
        if (template == EmailTemplate.BLOCK_WARNING) {
            Line warned = group.get(0);
            return message(key + "-modality", warned.row().modality(), firstName(warned.row()), warned.blockOn().format(DAY));
        }
        return group.size() == 1 ? message(key) : message(key + "-many", String.valueOf(group.size()));
    }

    /** Uma cobrança: o texto do modelo e um botão. Várias: a lista, cada uma com o próprio link. */
    private EmailContent content(UUID org, List<Line> group) {
        String pay = message("mail.charges.pay");
        String paid = message("mail.charges.paid");
        OffsetDateTime now = OffsetDateTime.now(clock);
        if (group.size() == 1) {
            Line l = group.get(0);
            String key = "mail." + l.template().name().toLowerCase(Locale.ROOT).replace('_', '-');
            String link = payLinks.issue(org, l.row().id(), now);
            String text = message(key + ".body", link, reference(l.row()), money(l.row().cents()), l.row().dueOn().format(DATE),
                    l.blockOn() == null ? "" : l.blockOn().format(DATE), l.row().modality());
            return new EmailContent(text, List.of(), paid, new EmailContent.Button(message(key + ".button"), link));
        }
        List<EmailContent.Item> lines = group.stream().limit(LINES).map(l -> {
            String text = message("mail.charges.item", reference(l.row()), money(l.row().cents()), when(l.row()));
            if (l.blockOn() != null) text += "\n" + message("mail.charges.blocking", l.blockOn().format(DATE), l.row().modality());
            return new EmailContent.Item(text, new EmailContent.Button(pay, payLinks.issue(org, l.row().id(), now)));
        }).toList();
        List<String> closing = new ArrayList<>();
        if (group.size() > LINES) closing.add(message("mail.charges.more", String.valueOf(group.size() - LINES)));
        closing.add(message("mail.charges.pay-all", payLinks.portal()));
        closing.add(paid);
        return new EmailContent(message("mail.charges.intro", String.valueOf(group.size())), lines, String.join("\n", closing), null);
    }

    private String when(Row row) {
        if (row.dueOn().isEqual(row.today())) return message("mail.charges.when.today");
        return message(row.dueOn().isAfter(row.today()) ? "mail.charges.when.before" : "mail.charges.when.late", row.dueOn().format(DATE));
    }

    private static String firstName(Row row) {
        return row.student().strip().split("\\s+")[0];
    }

    /** "Ana · Jiu-Jitsu · mai/2026": o primeiro nome do aluno e o nome da cobrança, o mesmo do recibo. */
    private static String reference(Row row) {
        String what = describe(row.description(), row.referenceMonth(), row.onlyDays());
        String name;
        // RN-PLA-10 (#1276): a cobrança só dos dias segue dizendo "Mensalidade MM/aaaa · N dias".
        if (row.onlyDays() != null) name = row.modality() == null ? what : row.modality() + " · " + what;
        else name = row.reference() == null || row.reference().isBlank() ? what : row.reference();
        return firstName(row) + " · " + name;
    }

    private String message(String key, Object... args) {
        return messages.getMessage(key, args.length == 0 ? null : args, PT_BR);
    }

    /** RF-POR-06 (#1288): o aviso do portal é do fato, não do envio; um por cobrança, o mais sério. */
    private void publish(UUID org, Line line) {
        Row row = line.row();
        var type = PortalNoticeType.valueOf(line.template().name());
        String what = describe(row.description(), row.referenceMonth(), row.onlyDays());
        String due = row.dueOn().format(DATE);
        var text = type == PortalNoticeType.CHARGE_CREATED ? notices.text(type, what, money(row.cents()), due)
                : notices.text(type, what, money(row.cents()), due, line.blockOn() == null ? null : line.blockOn().format(DATE));
        notices.toPayer(org, type, text, row.id());
    }

    /** RF-COB-02: o que a gaveta lista em "Avisos enviados"; {@code reason} nulo quando saiu. Sem endereço nem texto. */
    private void record(UUID org, UUID chargeId, String kind, Integer offset, LocalDate blockOn, String channel, Queued queued, UUID by) {
        jdbc.sql("insert into charge_reminder (id, organization_id, charge_id, kind, offset_days, block_on, channel, status, reason, email_message_id, "
                + "sent_by_account_id, created_at) values (:id, :org, :c, :k, :o, :b, :ch, :st, :reason, :m, :by, :now)")
                .param("id", UUID.randomUUID()).param("org", org).param("c", chargeId).param("b", blockOn, Types.DATE).param("k", kind)
                .param("o", offset, Types.INTEGER).param("ch", channel).param("st", queued.result() == Result.SENT ? "SENT" : "SKIPPED")
                .param("reason", queued.result() == Result.SENT ? null : queued.result().name(), Types.VARCHAR).param("m", queued.message(), Types.OTHER)
                .param("by", by, Types.OTHER).param("now", OffsetDateTime.now(clock)).update();
    }
}
