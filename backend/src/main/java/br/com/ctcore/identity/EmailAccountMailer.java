package br.com.ctcore.identity;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailContent;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.mail.TextModel;
import br.com.ctcore.mail.TextModels;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class EmailAccountMailer implements AccountMailer {
    private static final Locale PT_BR = Locale.of("pt", "BR");
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm", PT_BR)
            .withZone(ZoneId.of("America/Sao_Paulo"));
    private final EmailService email;
    private final MessageSource messages;
    private final String baseUrl;
    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final TextModels texts;

    public EmailAccountMailer(EmailService email, MessageSource messages, @Value("${ctcore.app.base-url}") String baseUrl, @Lazy JdbcClient jdbc,
            @Lazy OrganizationTransactions transactions, TextModels texts) {
        this.email = email;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.texts = texts;
        this.messages = messages;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
    }

    @Override
    public void invite(java.util.UUID organizationId, String to, String code, boolean welcome) {
        Portal portal = transactions.provision(organizationId, () -> portal(organizationId, code));
        if (portal == null) { // equipe
            email.sendUnfiltered(organizationId, to, EmailTemplate.INVITE, inviteLink(code));
            return;
        }
        // RN-COM-11 (issue 1289): o primeiro convite do portal é também as boas-vindas, com o texto da plataforma; o reenvio é só o convite, e quem já treina (RN-MAT-26) também.
        String subject = messages.getMessage("mail.invite.portal.subject", null, PT_BR);
        String body = messages.getMessage("mail.invite.portal.body", null, PT_BR);
        if (welcome && portal.first()) {
            var model = texts.platform(TextModel.WELCOME);
            Map<String, String> values = Map.of("nome", portal.name(), "unidade", portal.unit());
            subject = TextModels.fill(model.subject(), values);
            body = TextModels.fill(model.body(), values) + "\n\n" + body;
        }
        email.sendUnfilteredContent(organizationId, to, EmailTemplate.INVITE, subject,
                EmailContent.of(body, new EmailContent.Button(messages.getMessage("mail.invite.portal.button", null, PT_BR), inviteLink(code))));
    }

    /** O convite é do portal (aluno ou responsável)? Nulo para a equipe e para código desconhecido. */
    private record Portal(boolean first, String name, String unit) {}

    private Portal portal(java.util.UUID organizationId, String code) {
        return jdbc.sql("select not i.resend and not exists (select 1 from account_invite o where o.link_id = i.link_id and o.id <> i.id) as first, "
                // O nome do cadastro nesta academia; a conta pode não ter nome.
                + "coalesce((select g.name from guardian g where g.organization_id = l.organization_id and g.account_id = l.account_id and l.role = 'GUARDIAN' limit 1), "
                + "(select s.name from student s where s.organization_id = l.organization_id and s.account_id = l.account_id and l.role = 'STUDENT' limit 1), a.name, a.email) as name, "
                + "coalesce((select u.name from student s join unit u on u.id = s.registered_unit_id where s.organization_id = l.organization_id and "
                + "(s.account_id = l.account_id or exists (select 1 from student_guardian sg join guardian g on g.id = sg.guardian_id where sg.student_id = s.id "
                + "and g.account_id = l.account_id)) order by s.created_at desc limit 1), (select name from organization where id = l.organization_id)) as unit "
                + "from account_invite i join account_link l on l.id = i.link_id join account a on a.id = i.account_id "
                + "where i.code_hash = :h and l.organization_id = :org and l.role in ('STUDENT', 'GUARDIAN')")
                .param("h", Codes.hash(code)).param("org", organizationId)
                .query((rs, n) -> new Portal(rs.getBoolean(1), rs.getString(2), rs.getString(3))).optional().orElse(null);
    }

    @Override
    public String inviteLink(String code) {
        return baseUrl + "/convite/" + code;
    }

    @Override
    public void passwordReset(String to, String code) {
        email.send(to, EmailTemplate.PASSWORD_RESET, baseUrl + "/redefinir-senha/" + code);
    }

    @Override
    public void passwordChanged(String to) {
        email.send(to, EmailTemplate.PASSWORD_CHANGED);
    }

    @Override
    public void loginCode(String to, String code) {
        email.sendUnstored(to, EmailTemplate.LOGIN_CODE, code);
    }

    @Override
    public void loginCodeUsePassword(String to) {
        email.send(to, EmailTemplate.LOGIN_CODE_PASSWORD);
    }

    @Override
    public void emailChange(String to, String code) {
        email.send(to, EmailTemplate.EMAIL_CHANGE, baseUrl + "/confirmar-email/" + code);
    }

    @Override
    public void signupEmail(String to, String code) {
        email.send(to, EmailTemplate.SIGNUP_CONFIRM, baseUrl + "/cadastro/confirmar-email/" + code);
    }

    @Override
    public void signupReminder(String to, java.util.UUID signupId, int daysLeft) {
        email.send(to, EmailTemplate.SIGNUP_REMINDER, baseUrl + "/cadastro/aceite/" + signupId, daysLeft);
    }

    @Override
    public void emailChanged(String to) {
        email.send(to, EmailTemplate.EMAIL_CHANGED);
    }

    @Override
    public void newAccess(String to, String device, String city, Instant at) {
        String where = city != null ? city : messages.getMessage("mail.new-access.unknown-city", null, PT_BR);
        email.send(to, EmailTemplate.NEW_ACCESS, device, where, WHEN.format(at));
    }
}
