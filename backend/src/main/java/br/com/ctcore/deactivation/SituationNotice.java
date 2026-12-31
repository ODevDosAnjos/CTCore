package br.com.ctcore.deactivation;

import br.com.ctcore.billing.ReturnCharges;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.notification.PortalNoticeType;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.student.PayerEmail;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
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
        REACTIVATED(EmailTemplate.MODALITY_REACTIVATED, PortalNoticeType.MODALITY_REACTIVATED),
        ENDED(EmailTemplate.MODALITY_ENDED, PortalNoticeType.MODALITY_ENDED),
        /** RN-INA-13 (#1277): mudar a data e voltar ficam só no portal. */
        PAUSED(null, PortalNoticeType.MODALITY_PAUSED),
        PAUSE_CHANGED(null, PortalNoticeType.PAUSE_CHANGED),
        PAUSE_ENDED(null, PortalNoticeType.PAUSE_ENDED);

        private final EmailTemplate template;
        private final PortalNoticeType notice;

        Change(EmailTemplate template, PortalNoticeType notice) {
            this.template = template;
            this.notice = notice;
        }
    }

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PayerEmail payers;
    private final EmailService email;
    private final PortalNotices notices;
    private final MessageSource messages;

    public SituationNotice(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PayerEmail payers, EmailService email, PortalNotices notices,
            MessageSource messages) {
        this.notices = notices;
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
        notify(org, studentId, modalityRowId, change, returnsOn.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")));
    }

    private void notify(UUID org, UUID studentId, UUID modalityRowId, Change change, String detail) {
        record Row(UUID unit, UUID modality, String name) {}
        Row row = jdbc.sql("select m.unit_id, m.modality_id, md.name from enrollment_modality m join modality md on md.id = m.modality_id "
                + "where m.organization_id = :org and m.id = :row and m.student_id = :student").param("org", org).param("row", modalityRowId).param("student", studentId)
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3))).single();
        notices.toFollowers(org, List.of(studentId), change.notice, notices.text(change.notice, row.name(), detail),
                PortalNotices.About.at(row.unit(), row.modality()));
    }

    /** E-mail: chamar depois do commit da mudança. Sem endereço, nada; falha do envio nunca desfaz a operação. */
    public void send(UUID org, UUID studentId, UUID modalityRowId, Change change) {
        deliver(org, studentId, modalityRowId, change, null, false);
    }

    void send(UUID org, UUID studentId, UUID modalityRowId, Change change, ReturnCharges.ReturnLine back) {
        deliver(org, studentId, modalityRowId, change, back, false);
    }

    /** Issue 1279: o mesmo e-mail, deixado na fila, para um lote não esperar o provedor. */
    void queue(UUID org, UUID studentId, UUID modalityRowId, Change change, ReturnCharges.ReturnLine back) {
        deliver(org, studentId, modalityRowId, change, back, true);
    }

    /** RN-PLA-10: a frase dos dias cobrados na volta, ou vazio quando nada nasceu. */
    private String charged(ReturnCharges.ReturnLine back) {
        if (back == null || back.outcome() != ReturnCharges.Outcome.CHARGED) return "";
        Locale locale = Locale.forLanguageTag("pt-BR");
        DateTimeFormatter day = DateTimeFormatter.ofPattern("dd/MM");
        String key = back.fullMonth() ? "month" : back.days() == 1 ? "day" : "days";
        return " " + messages.getMessage("modality-reactivated." + key, new Object[] {back.days(), back.until().format(day),
                NumberFormat.getCurrencyInstance(locale).format(back.amountCents() / 100.0), back.dueOn().format(day)}, locale);
    }

    private void deliver(UUID org, UUID studentId, UUID modalityRowId, Change change, ReturnCharges.ReturnLine back, boolean queued) {
        if (change.template == null) return;
        try {
            payers.forStudent(org, studentId).ifPresent(to -> {
                String[] names = transactions.provision(org, () -> jdbc.sql("select s.name, md.name from enrollment_modality m "
                        + "join student s on s.organization_id = m.organization_id and s.id = m.student_id join modality md on md.id = m.modality_id "
                        + "where m.organization_id = :org and m.id = :row and m.student_id = :student").param("org", org).param("row", modalityRowId)
                        .param("student", studentId).query((rs, n) -> new String[] {rs.getString(1), rs.getString(2)}).single());
                if (queued) email.queue(org, to.strip(), change.template, names[0], names[1], charged(back));
                else email.send(org, to.strip(), change.template, names[0], names[1], charged(back));
            });
        } catch (RuntimeException e) {
            LOG.warn("situation e-mail not sent change={} cause={}", change, e.getClass().getSimpleName());
        }
    }
}
