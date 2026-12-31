package br.com.ctcore.agenda;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.communication.AnnouncementSendJob;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.Outbox;
import br.com.ctcore.mail.EmailRetryJob;
import br.com.ctcore.student.EnrollmentFixtures;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1183 (RN-AGE-02, RN-AGE-05, RN-AGE-10, RN-TUR-03, RN-COM-11, RN-COM-13): quem recebe cada aviso de aula. Turma às 19h; hoje é quarta, 16/06/2027, 12:00. */
class ClassNoticesIT extends FutureLessonsBase {
    @Autowired EmailRetryJob queue;
    @Autowired AnnouncementSendJob announcements;
    @Autowired Outbox outbox;

    @BeforeEach
    void emptyOutbox() {
        outbox.clear();
    }

    private UUID student(Setup s, String birth, String email, String status) {
        return student(s, birth, email, status, s.klass(), null);
    }

    private UUID student(Setup s, String birth, String email, String status, UUID primary, UUID other) {
        UUID id = BillingFixtures.student(adminJdbc(), s.t().orgId(), s.t().unitId(), "Aluno Sintetico", birth);
        if (email != null) adminJdbc().update("update student set email = ? where id = ?", email, id);
        EnrollmentFixtures.enroll(adminJdbc(), s.t().orgId(), id, s.t().unitId(), status, s.judo(), primary, other, s.ana());
        return id;
    }

    private UUID adult(Setup s, String email) {
        return student(s, "1990-01-01", email, "ACTIVE");
    }

    private String guardian(Setup s, UUID student, boolean financial, String email) {
        UUID guardian = BillingFixtures.guardian(adminJdbc(), s.t().orgId(), student, financial);
        adminJdbc().update("update account set email = ? where id = (select account_id from guardian where id = ?)", email, guardian);
        return email;
    }

    private void optOut(Setup s, String email) {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, email);
        adminJdbc().update("insert into account_link (account_id, organization_id, role, status, announcement_email) values (?, ?, 'STUDENT', 'ACTIVE', false)", account, s.t().orgId());
    }

    private MockHttpServletResponse cancel(UUID lesson, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.post("/api/v1/agenda/lessons/" + lesson + "/cancel"), Map.of("reason", "OTHER", "reasonText", "Chuva forte"), who);
    }

    private MockHttpServletResponse deactivateClass(UUID klass, AccountPrincipal who) throws Exception {
        return send(MockMvcRequestBuilders.post("/api/v1/classes/" + klass + "/deactivate"), null, who);
    }

    private List<String> to(String template) {
        return adminJdbc().queryForList("select to_email || case when status = 'PENDING' then '' else '|' || coalesce(last_error, status) end from email_message where template = ? order by 1",
                String.class, template);
    }

    private String text(String template) {
        return adminJdbc().queryForObject("select distinct subject || ' # ' || body from email_message where template = ? and body is not null", String.class, template);
    }

    private int emails() {
        return adminJdbc().queryForObject("select count(*) from email_message", Integer.class);
    }

    private Map<String, Object> notifying(Map<String, Object> body) {
        body.put("notifyClass", true);
        return body;
    }

    @Test
    @DisplayName("CA1, CA2, CA3, CA4, CA14, CA21: cancelar avisa principal, outro horário e responsáveis, um e-mail por endereço, só pela fila e só na academia")
    void lessonCanceled() throws Exception {
        Setup s = generated(MONDAY), foreign = generated(MONDAY);
        adult(foreign, "adulto@example.test");
        UUID second = klass(s.t(), "Outra", s.judo(), s.ana(), "ACTIVE");
        adult(s, "adulto@example.test");
        adult(s, "desligou@example.test");
        optOut(s, "desligou@example.test");
        student(s, "1990-01-01", "outro-horario@example.test", "ACTIVE", second, s.klass());
        student(s, "1990-01-01", "so-na-outra@example.test", "ACTIVE", second, null);
        student(s, "1990-01-01", "bloqueado@example.test", "BLOCKED_OVERDUE");
        student(s, "1990-01-01", "encerrado@example.test", "ENDED");
        UUID problem = adult(s, "problema@example.test");
        adminJdbc().update("update student set email_problem_at = now() where id = ?", problem);
        UUID kid = student(s, "2018-01-01", "menor@example.test", "ACTIVE"), sibling = student(s, "2016-01-01", null, "ACTIVE");
        guardian(s, kid, true, "mae@example.test");
        guardian(s, kid, false, "pai@example.test");
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) select organization_id, ?, guardian_id, financial from student_guardian "
                + "where student_id = ? and financial", sibling, kid);

        assertThat(cancel(at(s.klass(), next(MONDAY, 0)), who(s.t(), Role.COORDINATOR)).getStatus()).isEqualTo(200);
        assertThat(to("LESSON_CANCELED")).containsExactly("adulto@example.test", "desligou@example.test", "mae@example.test", "outro-horario@example.test", "pai@example.test",
                "problema@example.test|EMAIL_PROBLEM");
        assertThat(text("LESSON_CANCELED")).contains("Aula cancelada: Judô, 21/06/2027", "21/06/2027, das 19:00 às 20:00", "Motivo: Chuva forte");
        assertThat(outbox.list()).as("o pedido não chama o envio").isEmpty();
        assertThat(adminJdbc().queryForList("select distinct organization_id from email_message", UUID.class)).containsExactly(s.t().orgId());
        queue.run();
        queue.run();
        assertThat(outbox.list()).extracting(m -> m.recipient()).hasSize(5).doesNotHaveDuplicates();
        assertThat(adminJdbc().queryForObject("select count(*) from announcement", Integer.class)).as("RN-AGE-05: não gera comunicado").isZero();
    }

    @Test
    @DisplayName("CA3: com encerramento solicitado a modalidade segue Ativa e o aluno recebe")
    void closureRequested() throws Exception {
        Setup s = generated(MONDAY);
        UUID id = adult(s, "saindo@example.test");
        var me = who(s.t(), Role.COORDINATOR);
        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, reason, requested_by_account_id, ip) "
                + "select gen_random_uuid(), organization_id, student_id, unit_id, 'CLOSURE', id, 'FINANCIAL', ?, '127.0.0.1' from enrollment_modality where student_id = ?", me.accountId(), id);
        assertThat(cancel(at(s.klass(), next(MONDAY, 0)), me).getStatus()).isEqualTo(200);
        assertThat(to("LESSON_CANCELED")).containsExactly("saindo@example.test");
    }

    @Test
    @DisplayName("CA1, CA6: o Professor cancela e a turma é avisada; repetir ou cancelar a que terminou é 409 sem aviso novo")
    void teacherCancels() throws Exception {
        Setup s = generated(MONDAY);
        adult(s, "adulto@example.test");
        UUID account = account("ana");
        adminJdbc().update("update teacher set account_id = ? where id = ?", account, s.ana());
        var ana = new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), s.t().orgId(), Role.TEACHER, Set.of(s.t().unitId()));
        UUID lesson = at(s.klass(), next(MONDAY, 0)), done = lesson(s.t(), s.klass(), s.ana(), TODAY.minusDays(2), "19:00", "20:00", false, false);
        assertThat(cancel(lesson, ana).getStatus()).isEqualTo(200);
        assertThat(to("LESSON_CANCELED")).containsExactly("adulto@example.test");
        assertThat(cancel(lesson, ana).getStatus()).isEqualTo(409);
        assertThat(cancel(done, ana).getStatus()).isEqualTo(409);
        assertThat(emails()).isEqualTo(1);
    }

    @Test
    @DisplayName("CA7: Evento do tipo Aula avisa a turma de visibilidade; sem ela, os alunos ativos da unidade")
    void eventCanceled() throws Exception {
        Setup s = generated(MONDAY);
        UUID other = klass(s.t(), "Outra", s.judo(), s.ana(), "ACTIVE");
        adult(s, "da-turma@example.test");
        student(s, "1990-01-01", "da-outra@example.test", "ACTIVE", other, null);
        UUID narrow = event(s.t(), s.ana(), s.judo(), TODAY.plusDays(2)), open = event(s.t(), s.ana(), s.judo(), TODAY.plusDays(3));
        byHand(narrow, "visibility_class_id = ?", s.klass());
        var me = who(s.t(), Role.COORDINATOR);
        assertThat(cancel(narrow, me).getStatus()).isEqualTo(200);
        assertThat(to("LESSON_CANCELED")).containsExactly("da-turma@example.test");
        adminJdbc().update("delete from email_message");
        adminJdbc().queryForList("select id from student where email = 'da-outra@example.test'", UUID.class).forEach(id -> PortalNoticeFixtures.studentAccount(adminJdbc(), id));
        assertThat(cancel(open, me).getStatus()).isEqualTo(200);
        // #1288: o Evento sem turma fica só com a unidade.
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "LESSON_CANCELED")).singleElement()
                .satisfies(n -> assertThat(n).containsEntry("unit_id", s.t().unitId()).containsEntry("modality_id", null));
        assertThat(to("LESSON_CANCELED")).containsExactly("da-outra@example.test", "da-turma@example.test");
    }

    @Test
    @DisplayName("CA4, CA5: Recesso, véspera, feriado e Aulas de Volta chegam a quem desligou; o comunicado da gestão não")
    void recessAlwaysArrives() throws Exception {
        Setup s = generated(MONDAY);
        adult(s, "desligou@example.test");
        optOut(s, "desligou@example.test");
        var me = who(s.t(), Role.COORDINATOR);
        UUID recess = recess(s.t(), next(MONDAY, 1), me);
        assertThat(to("ANNOUNCEMENT")).as("Recesso na hora").containsExactly("desligou@example.test");

        adminJdbc().update("update announcement set scheduled_for = ? where no_class_day_id = ? and no_class_day_phase = 'EVE'", OffsetDateTime.ofInstant(NOW.minusSeconds(60), ZoneOffset.UTC), recess);
        assertThat(announcements.runOnce()).isEqualTo(1);
        assertThat(to("ANNOUNCEMENT")).as("véspera").hasSize(2).containsOnly("desligou@example.test");
        assertThat(delete(recess, "", me).getStatus()).isEqualTo(204);
        assertThat(to("ANNOUNCEMENT")).as("Aulas de Volta").hasSize(3).containsOnly("desligou@example.test");
        assertThat(outbox.list()).isEmpty();

        holiday(s.t(), next(MONDAY, 2));
        adminJdbc().update("delete from lesson where class_id = ? and lesson_date = ?", s.klass(), next(MONDAY, 2));
        generate(s.t());
        adminJdbc().update("update announcement set scheduled_for = ? where author_account_id is null and sent_at is null", OffsetDateTime.ofInstant(NOW.minusSeconds(60), ZoneOffset.UTC));
        announcements.runOnce();
        assertThat(to("ANNOUNCEMENT")).as("feriado").hasSizeGreaterThan(3).containsOnly("desligou@example.test");

        adminJdbc().update("delete from email_message");
        var manual = send(MockMvcRequestBuilders.post("/api/v1/announcements"), Map.of("targetKind", "CLASS", "classId", s.klass(), "type", "CANCELED_CLASS", "title", "Aviso",
                "body", "Texto", "channels", List.of("EMAIL")), me);
        assertThat(manual.getStatus()).as(manual.getContentAsString()).isEqualTo(201);
        assertThat(to("ANNOUNCEMENT")).as("comunicado").containsExactly("desligou@example.test|OPT_OUT");
    }

    @Test
    @DisplayName("CA9: mudou o horário com o aviso marcado: um e-mail com o horário novo e a data da próxima aula")
    void scheduleChanged() throws Exception {
        Setup s = generated(MONDAY);
        adult(s, "adulto@example.test");
        body(putClass(s.klass(), notifying(classBody(s, s.ana(), "20:00", "21:30", TUESDAY, FRIDAY)), who(s.t(), Role.COORDINATOR)), 200);
        assertThat(to("CLASS_CHANGED")).containsExactly("adulto@example.test");
        assertThat(text("CLASS_CHANGED")).contains("Mudança na turma Judô", "Novo horário: Ter e Sex, das 20:00 às 21:30, a partir de 18/06/2027").doesNotContain("Novo professor");
    }

    @Test
    @DisplayName("RN-AGE-02 (issue 1282): o e-mail mostra o horário novo inteiro, agrupado, e \"a partir de\" é a primeira aula de um dia mudado; com o titular, um e-mail só")
    void scheduleChangedPerDay() throws Exception {
        Setup s = generated(MONDAY, WEDNESDAY, FRIDAY);
        adult(s, "adulto@example.test");
        var me = who(s.t(), Role.COORDINATOR);
        body(putClass(s.klass(), notifying(weekBody(s, s.beto(), "1 19:00-20:00", "3 19:00-20:00", "5 20:00-21:00")), me), 200);
        assertThat(to("CLASS_CHANGED")).containsExactly("adulto@example.test");
        assertThat(text("CLASS_CHANGED")).contains("Novo horário: Seg e Qua, das 19:00 às 20:00; Sex, das 20:00 às 21:00, a partir de 18/06/2027.", "Novo professor: Beto");
    }

    @Test
    @DisplayName("RN-AGE-02 (issue 1282): retirar um dia mostra o horário que ficou, a partir da próxima aula; dia mudado sem aula à frente não leva a linha")
    void removedDay() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        adult(s, "adulto@example.test");
        var me = who(s.t(), Role.COORDINATOR);
        body(putClass(s.klass(), notifying(weekBody(s, s.ana(), "5 19:00-20:00")), me), 200);
        assertThat(text("CLASS_CHANGED")).contains("Novo horário: Sex, das 19:00 às 20:00, a partir de 18/06/2027.");

        adminJdbc().update("delete from email_message");
        adminJdbc().update("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason) values (gen_random_uuid(), ?, ?, ?, ?, 'Recesso')",
                s.t().orgId(), s.t().unitId(), TODAY, TODAY.plusDays(70));
        body(putClass(s.klass(), notifying(weekBody(s, s.ana(), "1 07:00-08:00", "5 19:00-20:00")), me), 200);
        assertThat(emails()).isZero();
    }

    @Test
    @DisplayName("CA10, issue 1289: horário e titular juntos são um e-mail só; só o titular é aviso no portal, sem e-mail")
    void headAndSchedule() throws Exception {
        Setup s = generated(MONDAY);
        PortalNoticeFixtures.studentAccount(adminJdbc(), adult(s, "adulto@example.test"));
        var me = who(s.t(), Role.COORDINATOR);
        body(putClass(s.klass(), notifying(classBody(s, s.beto(), "20:00", "21:00", MONDAY)), me), 200);
        assertThat(to("CLASS_CHANGED")).containsExactly("adulto@example.test");
        assertThat(text("CLASS_CHANGED")).contains("Novo horário: Seg, das 20:00 às 21:00", "Novo professor: Beto");
        adminJdbc().update("delete from email_message");
        body(putClass(s.klass(), notifying(classBody(s, s.ana(), "20:00", "21:00", MONDAY)), me), 200);
        assertThat(emails()).isZero();
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CLASS_CHANGED")).extracting(n -> (String) n.get("body"))
                .filteredOn(b -> b.contains("Novo professor: Ana")).singleElement().satisfies(b -> assertThat(b).doesNotContain("Novo horário"));
        assertThat(audit(s.t(), "class.updated")).contains("\"notifyClass\": true");
    }

    @Test
    @DisplayName("CA11: desmarcado, repetido sem mudança ou turma sem aula à frente não avisa")
    void nothingToTell() throws Exception {
        Setup s = generated(MONDAY);
        adult(s, "adulto@example.test");
        var me = who(s.t(), Role.COORDINATOR);
        newTime(s, "20:00", "21:00", me, MONDAY);
        newHead(s, s.beto(), me);
        assertThat(emails()).isZero();
        body(putClass(s.klass(), notifying(classBody(s, s.beto(), "19:00", "20:00", MONDAY)), me), 200);
        assertThat(emails()).isZero();
        adminJdbc().update("delete from lesson where class_id = ?", s.klass());
        body(putClass(s.klass(), notifying(classBody(s, s.ana(), "19:00", "20:00", MONDAY)), me), 200);
        assertThat(emails()).isZero();
    }

    @Test
    @DisplayName("CA12: inativar o professor avisa a turma que ganhou titular; a outra só quando o dela é escolhido")
    void teacherDeactivated() throws Exception {
        Setup s = setup(MONDAY);
        UUID later = klass(s.t(), "Outra", s.judo(), s.ana(), "ACTIVE");
        slot(s.t(), later, TUESDAY, "19:00", "20:00");
        generate(s.t());
        PortalNoticeFixtures.studentAccount(adminJdbc(), adult(s, "trocou@example.test"));
        PortalNoticeFixtures.studentAccount(adminJdbc(), student(s, "1990-01-01", "espera@example.test", "ACTIVE", later, null));
        var me = who(s.t(), Role.COORDINATOR);
        var r = deactivateTeacher(s.ana(), Map.of("classId", s.klass(), "teacherId", s.beto()), me);
        assertThat(r.getStatus()).as(r.getContentAsString()).isBetween(200, 204);
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CLASS_CHANGED")).hasSize(1);
        body(putClass(later, notifying(classBody(s, s.beto(), "19:00", "20:00", TUESDAY)), me), 200);
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CLASS_CHANGED")).hasSize(2);
        assertThat(to("CLASS_CHANGED")).as("issue 1289: troca só de professor não manda e-mail").isEmpty();
    }

    @Test
    @DisplayName("CA13: desativar a turma avisa uma vez quem a tinha como outro horário; sem aula retirada, ninguém")
    void classClosed() throws Exception {
        Setup s = generated(MONDAY);
        UUID main = klass(s.t(), "Principal", s.judo(), s.ana(), "ACTIVE"), idle = klass(s.t(), "Parada", s.judo(), s.ana(), "ACTIVE");
        student(s, "1990-01-01", "outro-horario@example.test", "ACTIVE", main, s.klass());
        student(s, "1990-01-01", "da-parada@example.test", "ACTIVE", main, idle);
        adminJdbc().queryForList("select id from student where email = 'outro-horario@example.test'", UUID.class).forEach(id -> PortalNoticeFixtures.studentAccount(adminJdbc(), id));
        var me = who(s.t(), Role.COORDINATOR);
        assertThat(deactivateClass(s.klass(), me).getStatus()).isEqualTo(200);
        assertThat(to("CLASS_CLOSED")).containsExactly("outro-horario@example.test");
        assertThat(text("CLASS_CLOSED")).contains("A turma Judô foi encerrada");
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CLASS_CLOSED")).singleElement()
                .satisfies(n -> assertThat((String) n.get("body")).contains("A turma Judô foi encerrada"));
        assertThat(deactivateClass(idle, me).getStatus()).isEqualTo(200);
        assertThat(emails()).isEqualTo(1);
    }

    @Test
    @DisplayName("#1288: cancelar e mudar entram no portal de quem acompanha (os dois responsáveis do menor), com o título e o texto do e-mail; sem \"Avisar a turma\", nada")
    void portalNotices() throws Exception {
        Setup s = generated(MONDAY);
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), adult(s, "adulto@example.test"));
        UUID kid = student(s, "2018-01-01", null, "ACTIVE");
        guardian(s, kid, true, "mae@example.test");
        guardian(s, kid, false, "pai@example.test");
        PortalNoticeFixtures.guardianLinks(adminJdbc(), kid);
        List<UUID> parents = adminJdbc().queryForList("select g.account_id from student_guardian sg join guardian g on g.id = sg.guardian_id where sg.student_id = ?", UUID.class, kid);
        var me = who(s.t(), Role.COORDINATOR);

        assertThat(cancel(at(s.klass(), next(MONDAY, 0)), me).getStatus()).isEqualTo(200);

        var canceled = PortalNoticeFixtures.rows(adminJdbc(), "LESSON_CANCELED");
        assertThat(canceled).extracting(n -> n.get("account_id")).containsExactlyInAnyOrder(account, parents.get(0), parents.get(1));
        assertThat(canceled).extracting(n -> n.get("notice_id")).containsOnly(canceled.get(0).get("notice_id"));
        assertThat(canceled.get(0)).containsEntry("title", "Aula cancelada: Judô, 21/06/2027").containsEntry("ref_date", "2027-06-21")
                .containsEntry("modality_id", s.judo()).containsEntry("unit_id", s.t().unitId()).containsEntry("category", "CLASS");
        assertThat((String) canceled.get(0).get("body")).contains("21/06/2027, das 19:00 às 20:00", "Motivo: Chuva forte").doesNotContain("Sintetico");
        assertThat(text("LESSON_CANCELED")).startsWith("Aula cancelada: Judô, 21/06/2027 # ");

        newTime(s, "20:00", "21:00", me, MONDAY);
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CLASS_CHANGED")).isEmpty();
        body(putClass(s.klass(), notifying(classBody(s, s.ana(), "19:00", "20:00", MONDAY)), me), 200);
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CLASS_CHANGED")).hasSize(3).allSatisfy(n -> {
            assertThat(n.get("title")).isEqualTo("Mudança na turma Judô");
            assertThat((String) n.get("body")).contains("das 19:00 às 20:00");
        });
    }
}
