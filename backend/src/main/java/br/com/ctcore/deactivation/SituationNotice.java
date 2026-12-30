package br.com.ctcore.deactivation;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.student.PayerEmail;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** RN-INA-10: e-mail da mudança de situação da modalidade, ao aluno adulto ou ao responsável financeiro do menor. */
@Component
public class SituationNotice {
    private static final Logger LOG = LoggerFactory.getLogger(SituationNotice.class);

    public enum Change {
        BLOCKED(EmailTemplate.MODALITY_BLOCKED), REACTIVATED(EmailTemplate.MODALITY_REACTIVATED), ENDED(EmailTemplate.MODALITY_ENDED);

        private final EmailTemplate template;

        Change(EmailTemplate template) {
            this.template = template;
        }
    }

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PayerEmail payers;
    private final EmailService email;

    public SituationNotice(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PayerEmail payers, EmailService email) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.payers = payers;
        this.email = email;
    }

    /** Chamar depois do commit da mudança. Sem endereço, nada; falha do envio nunca desfaz a operação. */
    public void send(UUID org, UUID studentId, UUID modalityRowId, Change change) {
        deliver(org, studentId, modalityRowId, change, false);
    }

    /** Issue 1279: o mesmo e-mail, deixado na fila, para um lote não esperar o provedor. */
    void queue(UUID org, UUID studentId, UUID modalityRowId, Change change) {
        deliver(org, studentId, modalityRowId, change, true);
    }

    private void deliver(UUID org, UUID studentId, UUID modalityRowId, Change change, boolean queued) {
        try {
            payers.forStudent(org, studentId).ifPresent(to -> {
                String[] names = transactions.provision(org, () -> jdbc.sql("select s.name, md.name from enrollment_modality m "
                        + "join student s on s.organization_id = m.organization_id and s.id = m.student_id join modality md on md.id = m.modality_id "
                        + "where m.organization_id = :org and m.id = :row and m.student_id = :student").param("org", org).param("row", modalityRowId)
                        .param("student", studentId).query((rs, n) -> new String[] {rs.getString(1), rs.getString(2)}).single());
                if (queued) email.queue(org, to.strip(), change.template, names[0], names[1]);
                else email.send(org, to.strip(), change.template, names[0], names[1]);
            });
        } catch (RuntimeException e) {
            LOG.warn("situation e-mail not sent change={} cause={}", change, e.getClass().getSimpleName());
        }
    }
}
