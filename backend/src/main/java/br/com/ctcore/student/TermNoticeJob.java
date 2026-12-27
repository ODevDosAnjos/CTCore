package br.com.ctcore.student;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import br.com.ctcore.subscription.OrganizationsInService;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * RN-COM-11, RN-MAT-11 (issue 1183): avisa uma vez, 3 dias depois da matrícula, quem deve aceitar o termo e nunca aceitou. Versão nova do termo não
 * avisa: o portal pede o aceite na entrada (RN-MAT-14). Sem quem aceite ({@link PortalTerms}: o adulto ou o responsável financeiro do menor, com
 * acesso), não marca: o aviso sai quando a gestão convidar ou corrigir o e-mail. Marca, fila e auditoria saem juntas, no escopo da organização.
 */
@Component
public class TermNoticeJob {
    private static final Logger LOG = LoggerFactory.getLogger(TermNoticeJob.class);
    private static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);
    private static final Locale PT_BR = Locale.of("pt", "BR");
    static final int DAYS = 3;

    private record Due(UUID id, String name, UUID unitId, String email) {}

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final OrganizationsInService organizations;
    private final EmailService email;
    private final ScopedAudit audit;
    private final MessageSource messages;
    private final Clock clock;
    private final String link;

    public TermNoticeJob(@Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, OrganizationsInService organizations, EmailService email, ScopedAudit audit,
            MessageSource messages, Clock clock, @Value("${ctcore.app.base-url}") String baseUrl) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.organizations = organizations;
        this.email = email;
        this.audit = audit;
        this.messages = messages;
        this.clock = clock;
        this.link = baseUrl.replaceAll("/+$", "") + "/portal/termo";
    }

    @Scheduled(cron = "0 0 9 * * *", zone = "UTC")
    @SchedulerLock(name = "student-term-notice", lockAtMostFor = "PT30M")
    public void run() {
        runOnce();
    }

    /** Devolve quantos alunos foram marcados; uma organização com falha não impede as demais. */
    public int runOnce() {
        int total = 0;
        for (UUID org : organizations.ids()) {
            try {
                total += transactions.provision(org, () -> notify(org));
            } catch (RuntimeException e) {
                LOG.error("student term notice failed org={} cause={}", org, e.getClass().getSimpleName());
            }
        }
        return total;
    }

    private int notify(UUID org) {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        String adult = "(s.birth_date + interval '18 years')::date <= (cast(:now as timestamptz) at time zone u.timezone)::date";
        // Quem aceita (p): vínculo com o portal, endereço sem problema e nenhum convite aberto há menos de 3 dias, que ainda está por ser lido.
        List<Due> due = jdbc.sql("select s.id, s.name, s.registered_unit_id, lower(btrim(p.email)) from student s "
                + "join unit u on u.organization_id = s.organization_id and u.id = s.registered_unit_id "
                + "join lateral (select s.account_id as account, s.email, s.email_problem_at as problem where " + adult
                + " union all select g.account_id, a.email, g.email_problem_at from student_guardian sg "
                + "join guardian g on g.organization_id = sg.organization_id and g.id = sg.guardian_id join account a on a.id = g.account_id "
                + "where sg.organization_id = s.organization_id and sg.student_id = s.id and sg.financial and not (" + adult + ")) p on true "
                + "where s.organization_id = :org and s.term_notice_at is null and s.anonymized_at is null and p.problem is null and p.email like '%@%' "
                + "and exists (select 1 from enrollment e where e.organization_id = s.organization_id and e.student_id = s.id "
                + "and greatest(e.enrolled_at, coalesce(e.reopened_at, e.enrolled_at)) <= :since) "
                + "and exists (select 1 from enrollment_modality em where em.organization_id = s.organization_id and em.student_id = s.id and em.status = 'ACTIVE') "
                + "and not exists (select 1 from term_acceptance t where t.organization_id = s.organization_id and t.student_id = s.id "
                + "and t.kind = 'ENROLLMENT' and t.event = 'ACCEPTED') "
                + "and exists (select 1 from account_link l where l.organization_id = s.organization_id and l.account_id = p.account "
                + "and l.role in ('STUDENT', 'GUARDIAN') and l.status in ('PENDING', 'ACTIVE')) "
                + "and not exists (select 1 from account_invite i where i.organization_id = s.organization_id and i.account_id = p.account "
                + "and i.used_at is null and i.canceled_at is null and i.created_at > :since) order by s.name, s.id for update of s skip locked")
                .param("org", org).param("now", now).param("since", now.minusDays(DAYS))
                .query((rs, n) -> new Due(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class), rs.getString(4))).list();
        Map<String, List<String>> names = new LinkedHashMap<>();
        for (Due d : due) {
            names.computeIfAbsent(d.email(), k -> new ArrayList<>()).add(d.name());
            jdbc.sql("update student set term_notice_at = :now where organization_id = :org and id = :id").param("now", now).param("org", org).param("id", d.id()).update();
            audit.record(org, new AuditEntry(SYSTEM, "student.term_notice", "student", d.id().toString(), d.unitId(), null, Map.of("termNotice", true), null, null));
        }
        names.forEach((to, students) -> email.enqueue(org, List.of(to), EmailTemplate.TERM_PENDING, text("subject"),
                text("body", list(students), link) + "\n" + text("invite"), null, true));
        return due.size();
    }

    private static String list(List<String> names) {
        return names.size() == 1 ? names.get(0) : String.join(", ", names.subList(0, names.size() - 1)) + " e " + names.get(names.size() - 1);
    }

    private String text(String key, Object... args) {
        return messages.getMessage("mail.term-pending." + key, args, PT_BR);
    }
}
