package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RF-POR-01, RN-POR-08, RN-INA-08, RN-INA-09, RN-POR-01: moldura do portal (marca, contador do sino, portal reduzido), com banco real. */
class PortalShellIT extends PortalTermBase {
    @AfterEach
    void cleanShell() {
        adminJdbc().update("delete from notification");
        adminJdbc().update("delete from announcement_read");
        adminJdbc().update("delete from announcement_class");
        adminJdbc().update("delete from announcement");
    }

    /** Matrícula na modalidade 0 da unidade, com o aceite do termo já dado (o portão do termo deixa passar). */
    private EnrollmentFixtures.Enrolled enroll(Tenant t, UUID student, String status) {
        var e = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), status, 0, null);
        UUID by = adminJdbc().queryForList("select id from account where email = 'autor@portal.example'", UUID.class).stream().findFirst().orElseGet(() -> account("autor@portal.example"));
        adminJdbc().update("insert into term_acceptance (id, organization_id, student_id, kind, event, version, account_id, ip) values (?, ?, ?, 'ENROLLMENT', 'ACCEPTED', 1, ?, '127.0.0.1') on conflict do nothing",
                UUID.randomUUID(), t.orgId(), student, by);
        return e;
    }

    private void enroll(Tenant t, UUID unit, UUID student, String status) {
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, unit, status, 0, null);
        UUID by = adminJdbc().queryForList("select id from account where email = 'autor@portal.example'", UUID.class).stream().findFirst().orElseGet(() -> account("autor@portal.example"));
        adminJdbc().update("insert into term_acceptance (id, organization_id, student_id, kind, event, version, account_id, ip) values (?, ?, ?, 'ENROLLMENT', 'ACCEPTED', 1, ?, '127.0.0.1') on conflict do nothing",
                UUID.randomUUID(), t.orgId(), student, by);
    }

    private UUID announcement(Tenant t, String kind, UUID unit, UUID klass, UUID modality, boolean sent) {
        UUID id = UUID.randomUUID();
        UUID author = adminJdbc().queryForList("select id from account where email = 'autor@portal.example'", UUID.class).stream().findFirst().orElseGet(() -> account("autor@portal.example"));
        adminJdbc().update("insert into announcement (id, organization_id, unit_id, target_kind, class_id, modality_id, type, title, body, scheduled_for, sent_at, recipient_count, author_account_id) "
                + "values (?, ?, ?, ?, ?, ?, 'GENERAL', 'Aviso', 'Corpo fictício', ?::timestamptz, ?::timestamptz, ?, ?)", id, t.orgId(), unit, kind, klass, modality,
                sent ? null : "2099-01-01T12:00:00Z", sent ? "2026-01-01T12:00:00Z" : null, sent ? 3 : null, author);
        return id;
    }

    private void read(Tenant t, UUID announcement, UUID student, UUID account) {
        adminJdbc().update("insert into announcement_read (organization_id, announcement_id, student_id, account_id) values (?, ?, ?, ?)", t.orgId(), announcement, student, account);
    }

    private int unread(Tenant t, UUID account, Role role) throws Exception {
        var r = get(portal(t, account, role), "/shell");
        assertThat(r.getStatus()).isEqualTo(200);
        return body(r).get("unreadAnnouncements").asInt();
    }

    @Test
    @DisplayName("CA4: conta só os comunicados enviados que alcançam o aluno e que ele não leu; o da organização inteira conta, o agendado e o de outra turma não")
    void unreadCount() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        var e = enroll(t, s, "ACTIVE");
        UUID otherClass = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0), e.teacher());

        UUID mine = announcement(t, "CLASS", t.unitId(), e.klass(), null, true);
        UUID alsoRead = announcement(t, "CLASS", t.unitId(), e.klass(), null, true);
        announcement(t, "CLASS", t.unitId(), e.klass(), null, false);
        announcement(t, "CLASS", t.unitId(), otherClass, null, true);
        read(t, alsoRead, s, acc);
        assertThat(unread(t, acc, Role.STUDENT)).isEqualTo(1);

        announcement(t, "ORGANIZATION", null, null, null, true);
        announcement(t, "UNIT", t.unitId(), null, null, true);
        assertThat(unread(t, acc, Role.STUDENT)).isEqualTo(3);
        read(t, mine, s, acc);
        assertThat(unread(t, acc, Role.STUDENT)).isEqualTo(2);
    }

    @Test
    @DisplayName("CA4: comunicado de modalidade e de várias turmas alcança o aluno ativo")
    void modalityAndClasses() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        var e = enroll(t, s, "ACTIVE");
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, e.row());
        announcement(t, "MODALITY", t.unitId(), null, modality, true);
        UUID many = announcement(t, "CLASSES", t.unitId(), null, null, true);
        adminJdbc().update("insert into announcement_class (organization_id, announcement_id, class_id) values (?, ?, ?)", t.orgId(), many, e.klass());
        assertThat(unread(t, acc, Role.STUDENT)).isEqualTo(2);
    }

    @Test
    @DisplayName("CA5: responsável com dois filhos: o aviso conta uma vez; lido por um só ainda conta, lido pelos dois não")
    void twoChildren() throws Exception {
        Tenant t = tenant();
        UUID acc = account("responsavel@portal.example");
        UUID a = student(t, "Filho A", "2015-01-01", null), b = student(t, "Filho B", "2016-01-01", null);
        guardian(t, acc, "52998224725", true, a, b);
        enroll(t, a, "ACTIVE");
        enroll(t, b, "ACTIVE");
        UUID ann = announcement(t, "ORGANIZATION", null, null, null, true);

        assertThat(unread(t, acc, Role.GUARDIAN)).isEqualTo(1);
        read(t, ann, a, acc);
        assertThat(unread(t, acc, Role.GUARDIAN)).isEqualTo(1);
        read(t, ann, b, acc);
        assertThat(unread(t, acc, Role.GUARDIAN)).isZero();
    }

    @Test
    @DisplayName("CA7, CA8: reduzido quando todas as modalidades acabaram (contador 0); responsável com um filho ativo e conta sem matrícula não são reduzidos")
    void reduced() throws Exception {
        Tenant t = tenant();
        UUID former = account("ex@portal.example");
        UUID s = student(t, "Ex Aluno", "1990-01-01", former);
        enroll(t, s, "ENDED");
        announcement(t, "ORGANIZATION", null, null, null, true);
        var r = body(get(portal(t, former, Role.STUDENT), "/shell"));
        assertThat(r.get("reduced").asBoolean()).isTrue();
        assertThat(r.get("unreadAnnouncements").asInt()).isZero();
        assertThat(r.get("organization").get("name").asText()).startsWith("Synthetic");
        assertThat(r.get("organization").get("logoUrl").isNull()).isTrue();
        assertThat(r.get("organization").has("color")).isFalse();

        UUID parent = account("pai@portal.example");
        UUID active = student(t, "Filho Ativo", "2015-01-01", null), ended = student(t, "Filho Inativo", "2016-01-01", null);
        guardian(t, parent, "52998224725", true, active, ended);
        enroll(t, active, "ACTIVE");
        enroll(t, ended, "ENDED");
        assertThat(body(get(portal(t, parent, Role.GUARDIAN), "/shell")).get("reduced").asBoolean()).isFalse();

        UUID fresh = account("novo@portal.example");
        student(t, "Sem Matrícula", "1990-01-01", fresh);
        assertThat(body(get(portal(t, fresh, Role.STUDENT), "/shell")).get("reduced").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("CA13: unit traz nome, endereço e e-mail da unidade da modalidade ativa; campos nulos ficam nulos; reduzido, a unidade de cadastro com e-mail; sem matrícula, unit nulo; nada de outra organização")
    void unit() throws Exception {
        Tenant t = tenant(), other = tenant();
        adminJdbc().update("update unit set address = 'Rua Fictícia, 10', phone = '1133334444' where id = ?", t.unitId());
        adminJdbc().update("update unit set address = 'Rua Outra, 99' where id = ?", other.unitId());
        UUID acc = account("aluno@portal.example");
        enroll(t, student(t, "Aluno Um", "1990-01-01", acc), "ACTIVE");
        var u = body(get(portal(t, acc, Role.STUDENT), "/shell")).get("unit");
        assertThat(u.get("name").asText()).isEqualTo(adminJdbc().queryForObject("select name from unit where id = ?", String.class, t.unitId()));
        assertThat(u.get("address").asText()).isEqualTo("Rua Fictícia, 10");
        assertThat(u.get("phone").asText()).isEqualTo("1133334444");
        assertThat(u.has("whatsapp")).isFalse();

        adminJdbc().update("update unit set address = null, phone = null where id = ?", t.unitId());
        var empty = body(get(portal(t, acc, Role.STUDENT), "/shell")).get("unit");
        assertThat(empty.get("address").isNull()).isTrue();
        assertThat(empty.get("phone").isNull()).isTrue();

        UUID former = account("ex@portal.example");
        enroll(t, student(t, "Ex Aluno", "1990-01-01", former), "ENDED");
        var reducedUnit = body(get(portal(t, former, Role.STUDENT), "/shell")).get("unit");
        assertThat(reducedUnit.get("name").asText()).isEqualTo(adminJdbc().queryForObject("select name from unit where id = ?", String.class, t.unitId()));
        assertThat(reducedUnit.get("email").isNull()).isTrue();
        adminJdbc().update("update unit set email = 'contato@unidade.example' where id = ?", t.unitId());
        reducedUnit = body(get(portal(t, former, Role.STUDENT), "/shell")).get("unit");
        assertThat(reducedUnit.get("email").asText()).isEqualTo("contato@unidade.example");
        assertThat(body(get(portal(t, acc, Role.STUDENT), "/shell")).get("unit").get("email").asText()).isEqualTo("contato@unidade.example");
        UUID fresh = account("novo@portal.example");
        student(t, "Sem Matrícula", "1990-01-01", fresh);
        assertThat(body(get(portal(t, fresh, Role.STUDENT), "/shell")).get("unit").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA10: nada de outra organização nem de outra conta entra na resposta")
    void isolation() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID x = account("x@portal.example"), y = account("y@portal.example");
        UUID sx = student(a, "Aluno X", "1990-01-01", x);
        enroll(a, sx, "ACTIVE");
        UUID sy = student(a, "Aluno Y", "1990-01-01", y);
        enroll(a, sy, "ACTIVE");
        UUID sb = student(b, "Aluno B", "1990-01-01", account("b@portal.example"));
        enroll(b, sb, "ACTIVE");
        announcement(b, "ORGANIZATION", null, null, null, true);
        announcement(b, "ORGANIZATION", null, null, null, true);
        UUID ownAnn = announcement(a, "ORGANIZATION", null, null, null, true);
        read(a, ownAnn, sy, y);

        var forX = body(get(portal(a, x, Role.STUDENT), "/shell"));
        assertThat(forX.get("unreadAnnouncements").asInt()).isEqualTo(1);
        assertThat(forX.get("organization").get("name").asText()).isEqualTo(adminJdbc().queryForObject("select name from organization where id = ?", String.class, a.orgId()));
        assertThat(unread(a, y, Role.STUDENT)).isZero();
        assertThat(unread(b, x, Role.STUDENT)).isZero();
    }

    /** Professor com conta e vínculo reais (a notificação aponta para o vínculo). */
    private AccountPrincipal teacher(Tenant t, String email) {
        UUID acc = account(email), link = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, organization_id, account_id, role, status) values (?, ?, ?, 'TEACHER', 'ACTIVE')", link, t.orgId(), acc);
        return new AccountPrincipal(acc, UUID.randomUUID(), link, t.orgId(), Role.TEACHER, Set.of());
    }

    private void notify(Tenant t, AccountPrincipal who, String age, boolean read) {
        adminJdbc().update("insert into notification (id, organization_id, link_id, type, ref_type, ref_id, params, created_at, read_at) values (?, ?, ?, 'PAYMENT_RECEIVED', 'charge', ?, "
                + "cast('{}' as jsonb), now() - cast(? as interval), " + (read ? "now()" : "null") + ")", UUID.randomUUID(), t.orgId(), who.activeLinkId(), UUID.randomUUID(), age);
    }

    @Test
    @DisplayName("#789 CA11, CA12, CA13: Professor recebe 200 com a marca da própria organização, reduced falso, unit nulo e o contador de notificações do vínculo (30 dias); sem termo de portal; sem valor financeiro")
    void teacherShell() throws Exception {
        Tenant t = tenant(), other = tenant();
        publish(t, "ENROLLMENT", 1, true);
        AccountPrincipal prof = teacher(t, "prof@portal.example"), otherProf = teacher(other, "prof2@portal.example");
        notify(t, prof, "1 day", false);
        notify(t, prof, "2 days", false);
        notify(t, prof, "3 days", true);
        notify(t, prof, "31 days", false);
        notify(other, otherProf, "1 day", false);
        announcement(t, "ORGANIZATION", null, null, null, true);

        var r = get(prof, "/shell");
        assertThat(r.getStatus()).isEqualTo(200);
        var b = body(r);
        assertThat(b.get("organization").get("name").asText()).isEqualTo(adminJdbc().queryForObject("select name from organization where id = ?", String.class, t.orgId()));
        assertThat(b.get("reduced").asBoolean()).isFalse();
        assertThat(b.get("unreadAnnouncements").asInt()).isEqualTo(2);
        assertThat(b.get("unit").isNull()).isTrue();
        assertThat(b.toString()).doesNotContainIgnoringCase("amount").doesNotContainIgnoringCase("cents").doesNotContainIgnoringCase("cpf");
        assertThat(body(get(otherProf, "/shell")).get("organization").get("name").asText())
                .isEqualTo(adminJdbc().queryForObject("select name from organization where id = ?", String.class, other.orgId()));
        assertThat(body(get(otherProf, "/shell")).get("unreadAnnouncements").asInt()).isEqualTo(1);

        for (String path : new String[] {"/home", "/announcements", "/card", "/students"}) {
            var denied = get(prof, path);
            assertThat(denied.getStatus()).as(path).isEqualTo(403);
            assertThat(body(denied).get("code").asText()).isEqualTo("FORBIDDEN");
        }
    }

    @Test
    @DisplayName("CA11: gestão e Professor 403 FORBIDDEN, sem sessão 401, termo pendente 403 TERM_PENDING")
    void permissions() throws Exception {
        Tenant t = tenant();
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.COORDINATOR}) {
            var r = get(portal(t, UUID.randomUUID(), role), "/shell");
            assertThat(r.getStatus()).isEqualTo(403);
            assertThat(body(r).get("code").asText()).isEqualTo("FORBIDDEN");
        }
        assertThat(get(null, "/shell").getStatus()).isEqualTo(401);

        publish(t, "ENROLLMENT", 1, true);
        UUID acc = account("aluno@portal.example");
        enrolledAdult(t, "Aluno Um", acc);
        var blocked = get(portal(t, acc, Role.STUDENT), "/shell");
        assertThat(blocked.getStatus()).isEqualTo(403);
        assertThat(body(blocked).get("code").asText()).isEqualTo("TERM_PENDING");
    }

    @Test
    @DisplayName("issue 954 CA17: units traz as unidades da pessoa (id, nome e capa); unitId escolhe a do rodapé, id alheio é ignorado; Professor recebe as unidades em que dá aula")
    void units() throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID acc = account("aluno@portal.example");
        enroll(t, student(t, "Aluno Um", "1990-01-01", acc), "ACTIVE");
        var shell = body(get(portal(t, acc, Role.STUDENT), "/shell"));
        assertThat(shell.get("units")).hasSize(1);
        assertThat(shell.get("units").get(0).get("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(shell.get("units").get(0).get("name").asText()).isEqualTo(shell.get("unit").get("name").asText());
        assertThat(shell.get("units").get(0).get("coverUrl").isNull()).isTrue();

        // unitId de outra organização não vira a unidade do rodapé nem entra na lista.
        var foreign = body(get(portal(t, acc, Role.STUDENT), "/shell?unitId=" + other.unitId()));
        assertThat(foreign.get("units")).hasSize(1);
        assertThat(foreign.get("unit").get("name").asText()).isEqualTo(shell.get("unit").get("name").asText());
        assertThat(body(get(portal(t, acc, Role.STUDENT), "/shell?unitId=" + t.unitId())).get("units")).hasSize(1);

        // Outra pessoa da mesma organização, numa terceira unidade: nem aparece nem é escolhida.
        UUID third = unit(t, "Unidade de Outra Pessoa");
        enroll(t, third, student(t, "Outra Pessoa", "1990-01-01", account("outra@portal.example")), "ACTIVE");
        var stranger = body(get(portal(t, acc, Role.STUDENT), "/shell?unitId=" + third));
        assertThat(stranger.get("units")).hasSize(1);
        assertThat(stranger.get("unit").get("name").asText()).isEqualTo(shell.get("unit").get("name").asText());

        // Responsável com um filho em cada unidade: ordem pelo nome da unidade (não pelo do aluno) e unitId escolhe entre as duas.
        UUID annex = unit(t, "AAA Anexo");
        UUID parent = account("pai-unidades@portal.example");
        UUID first = student(t, "Filho A", "2015-01-01", null), last = student(t, "Filho B", "2016-01-01", null);
        guardian(t, parent, "52998224725", true, first, last);
        enroll(t, first, "ACTIVE");
        enroll(t, annex, last, "ACTIVE");
        var both = body(get(portal(t, parent, Role.GUARDIAN), "/shell"));
        assertThat(both.get("units")).hasSize(2);
        assertThat(both.get("units").get(0).get("id").asText()).isEqualTo(annex.toString());
        assertThat(both.get("units").get(1).get("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(both.get("unit").get("name").asText()).isEqualTo("AAA Anexo");
        var picked = body(get(portal(t, parent, Role.GUARDIAN), "/shell?unitId=" + t.unitId()));
        assertThat(picked.get("unit").get("name").asText()).isEqualTo(shell.get("unit").get("name").asText());

        // Portal reduzido: a unidade de cadastro, mesmo com a modalidade encerrada em outra.
        UUID former = account("ex-unidades@portal.example");
        enroll(t, annex, student(t, "Ex Aluno", "1990-01-01", former), "ENDED");
        var reduced = body(get(portal(t, former, Role.STUDENT), "/shell?unitId=" + annex));
        assertThat(reduced.get("reduced").asBoolean()).isTrue();
        assertThat(reduced.get("units")).hasSize(1);
        assertThat(reduced.get("units").get(0).get("id").asText()).isEqualTo(t.unitId().toString());

        AccountPrincipal prof = teacher(t, "prof-unidades@portal.example");
        UUID teacherId = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, account_id) values (?, ?, 'Professor Fictício', 'professor ficticio', ?)", teacherId, t.orgId(), prof.accountId());
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), teacherId, t.unitId());
        var teacherShell = body(get(prof, "/shell"));
        assertThat(teacherShell.get("unit").isNull()).isTrue();
        assertThat(teacherShell.get("units")).hasSize(1);
        assertThat(teacherShell.get("units").get(0).get("id").asText()).isEqualTo(t.unitId().toString());
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), teacherId, annex);
        var twoUnits = body(get(prof, "/shell")).get("units");
        assertThat(twoUnits).hasSize(2);
        assertThat(twoUnits.get(0).get("id").asText()).isEqualTo(annex.toString());
    }

    private UUID unit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, t.orgId(), name, "u" + id.toString().substring(0, 12));
        return id;
    }
}
