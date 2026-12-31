package br.com.ctcore.deactivation;

import br.com.ctcore.billing.PayLinks;
import br.com.ctcore.billing.ReturnCharges;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailContent;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.student.PayerEmail;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-10: e-mail da mudança de situação da modalidade, ao aluno adulto ou ao responsável financeiro do menor. No portal (RF-POR-06, RN-RSP-02,
 * #1288) o aviso é de quem acompanha o aluno: no menor, os dois responsáveis.
 */
@Component
public class SituationNotice {
    private static final Logger LOG = LoggerFactory.getLogger(SituationNotice.class);

    public enum Change {
        BLOCKED(EmailTemplate.MODALITY_BLOCKED, PortalNoticeType.MODALITY_BLOCKED),
        REACTIVATED(null, PortalNoticeType.MODALITY_REACTIVATED),
        ENDED(EmailTemplate.MODALITY_ENDED, PortalNoticeType.MODALITY_ENDED),
        /** RN-INA-13 (#1277): a pausa e a véspera vão também por e-mail ({@link #queuePause}); mudar a data e voltar ficam só no portal. */
        PAUSED(EmailTemplate.MODALITY_PAUSED, PortalNoticeType.MODALITY_PAUSED),
        PAUSE_CHANGED(null, PortalNoticeType.PAUSE_CHANGED),
        PAUSE_EVE(EmailTemplate.PAUSE_EVE, PortalNoticeType.PAUSE_EVE),
        PAUSE_ENDED(null, PortalNoticeType.PAUSE_ENDED);

        private final EmailTemplate template;
        private final PortalNoticeType notice;

        Change(EmailTemplate template, PortalNoticeType notice) {
            this.template = template;
            this.notice = notice;
        }
    }

    private static final Locale PT_BR = Locale.forLanguageTag("pt-BR");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private final PayLinks payLinks;
    private final MessageSource messages;
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PayerEmail payers;
    private final EmailService email;
    private final PortalNotices notices;

    public SituationNotice(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PayerEmail payers, EmailService email, PortalNotices notices, PayLinks payLinks,
            MessageSource messages) {
        this.notices = notices;
        this.payLinks = payLinks;
        this.messages = messages;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.payers = payers;
        this.email = email;
    }

    /** O aviso do portal; chamar dentro da transação da mudança. */
    public void record(UUID org, UUID studentId, UUID modalityRowId, Change change) {
        record(org, studentId, modalityRowId, change, null);
    }

    /** {@code back}: só na volta, para o texto levar os dias cobrados. */
    void record(UUID org, UUID studentId, UUID modalityRowId, Change change, ReturnCharges.ReturnLine back) {
        notify(org, studentId, modalityRowId, change, charged(back));
    }

    /** RN-INA-13: o aviso com a data da volta. */
    void recordPause(UUID org, UUID studentId, UUID modalityRowId, Change change, LocalDate returnsOn) {
        notify(org, studentId, modalityRowId, change, returnsOn.format(DAY));
    }

    private void notify(UUID org, UUID studentId, UUID modalityRowId, Change change, String detail) {
        record Row(UUID unit, UUID modality, String name) {}
        Row row = jdbc.sql("select m.unit_id, m.modality_id, md.name from enrollment_modality m join modality md on md.id = m.modality_id "
                + "where m.organization_id = :org and m.id = :row and m.student_id = :student").param("org", org).param("row", modalityRowId).param("student", studentId)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3))).single();
        notices.toFollowers(org, List.of(studentId), change.notice, notices.text(change.notice, row.name(), detail),
                PortalNotices.About.at(row.unit(), row.modality()));
    }

    /** RN-PLA-10: a frase dos dias cobrados na volta, ou vazio quando nada nasceu. */
    private String charged(ReturnCharges.ReturnLine back) {
        if (back == null || back.outcome() != ReturnCharges.Outcome.CHARGED) return "";
        DateTimeFormatter day = DateTimeFormatter.ofPattern("dd/MM");
        String key = back.fullMonth() ? "month" : back.days() == 1 ? "day" : "days";
        return " " + text("modality-reactivated." + key, back.days(), back.until().format(day),
                money(back.amountCents()), back.dueOn().format(day));
    }

    /** Uma modalidade de um aluno, para o envio em conjunto. */
    public record Line(UUID student, UUID row) {}

    /** RN-INA-13: uma modalidade pausada no e-mail da pausa ou da véspera; {@code reducedCents} nulo é pausa sem cobrança. */
    public record Pause(UUID student, UUID row, LocalDate returnsOn, Long reducedCents) {}

    /** RN-INA-13: o e-mail da pausa, um por pessoa que paga, pela fila e depois de gravar. */
    public void paused(UUID org, List<Pause> pauses) {
        byPayer(org, pauses, Pause::student, Change.PAUSED).forEach((to, own) -> quietly(Change.PAUSED, () -> transactions.provision(org, () -> {
            queuePause(org, to, own, Change.PAUSED);
            return null;
        })));
    }

    /** {@code change}: {@link Change#PAUSED} ou {@link Change#PAUSE_EVE}. Só grava, e a fila envia: chamar numa transação da organização. */
    void queuePause(UUID org, String to, List<Pause> pauses, Change change) {
        List<String[]> names = names(org, pauses.stream().map(p -> new Line(p.student(), p.row())).toList());
        String key = change.template == EmailTemplate.PAUSE_EVE ? "mail.pause-eve." : "mail.modality-paused.";
        List<String> sentences = new ArrayList<>();
        for (int i = 0; i < pauses.size(); i++) {
            Pause p = pauses.get(i);
            boolean reduced = change == Change.PAUSED && p.reducedCents() != null;
            sentences.add(text(key + (reduced ? "body-reduced" : "body"), names.get(i)[0], names.get(i)[1], p.returnsOn().format(DAY),
                    reduced ? money(p.reducedCents()) : ""));
        }
        var button = new EmailContent.Button(text("mail.button.financial"), payLinks.portal());
        EmailContent content = sentences.size() == 1 ? EmailContent.of(sentences.get(0), button)
                : new EmailContent(text(key + "intro"), sentences.stream().map(s -> new EmailContent.Item(s, null)).toList(), null, button);
        email.queueContent(org, to, change.template, text(key + (sentences.size() == 1 ? "subject" : "subject-many")), content);
    }

    /** E-mail: chamar depois do commit da mudança. Sem endereço, nada; falha do envio nunca desfaz a operação. */
    public void send(UUID org, UUID studentId, UUID modalityRowId, Change change) {
        deliver(org, List.of(new Line(studentId, modalityRowId)), change);
    }

    /** Issue 1289: os bloqueios da mesma rodada vão num e-mail por pessoa que paga. */
    public void blocked(UUID org, List<Line> lines) {
        Change change = Change.BLOCKED;
        byPayer(org, lines, Line::student, change).forEach((to, own) -> quietly(change, () -> mail(org, to, own, change)));
    }

    /** As linhas juntas por quem paga; sem endereço, ficam de fora. */
    private <T> Map<String, List<T>> byPayer(UUID org, List<T> lines, Function<T, UUID> student, Change change) {
        Map<String, List<T>> groups = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for (T line : lines) {
            quietly(change, () -> payers.forStudent(org, student.apply(line)).ifPresent(to -> groups.computeIfAbsent(to.strip(), k -> new ArrayList<>()).add(line)));
        }
        return groups;
    }

    /** O nome do aluno e o da modalidade de cada linha, na ordem. */
    private List<String[]> names(UUID org, List<Line> lines) {
        return transactions.provision(org, () -> lines.stream().map(l -> jdbc.sql("select s.name, md.name from enrollment_modality m "
                + "join student s on s.organization_id = m.organization_id and s.id = m.student_id join modality md on md.id = m.modality_id "
                + "where m.organization_id = :org and m.id = :row and m.student_id = :student").param("org", org).param("row", l.row())
                .param("student", l.student()).query((rs, n) -> new String[] {rs.getString(1), rs.getString(2)}).single()).toList());
    }

    private void deliver(UUID org, List<Line> lines, Change change) {
        if (change.template == null) return; // RN-COM-11 (issue 1289): a reativação fica no portal
        quietly(change, () -> payers.forStudent(org, lines.get(0).student()).ifPresent(to -> mail(org, to.strip(), lines, change)));
    }

    private void mail(UUID org, String to, List<Line> lines, Change change) {
        List<String[]> names = names(org, lines);
        if (change != Change.BLOCKED) {
            email.send(org, to, change.template, names.get(0)[0], names.get(0)[1]);
            return;
        }
        var button = new EmailContent.Button(text("mail.button.financial"), payLinks.portal());
        String subject = text("mail.modality-blocked." + (names.size() == 1 ? "subject" : "subject-many"));
        EmailContent content = names.size() == 1
                ? EmailContent.of(text("mail.modality-blocked.body", names.get(0)[0], names.get(0)[1]), button)
                : new EmailContent(text("mail.modality-blocked.intro"),
                        names.stream().map(n -> new EmailContent.Item(text("mail.modality-blocked.item", n[0], n[1]), null)).toList(),
                        text("mail.modality-blocked.closing"), button);
        email.sendContent(org, to, change.template, subject, content);
    }

    private static String money(long cents) {
        return NumberFormat.getCurrencyInstance(PT_BR).format(cents / 100.0);
    }

    private String text(String key, Object... args) {
        return messages.getMessage(key, args.length == 0 ? null : args, PT_BR);
    }

    /** A falha do envio vai ao log sem dado pessoal e nunca chega a quem mudou a situação. */
    private static void quietly(Change change, Runnable send) {
        try {
            send.run();
        } catch (RuntimeException e) {
            LOG.warn("situation e-mail not sent change={} cause={}", change, e.getClass().getSimpleName());
        }
    }
}
