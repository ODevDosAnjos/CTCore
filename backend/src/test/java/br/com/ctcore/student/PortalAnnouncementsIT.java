package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-POR-06, RN-POR-01, RN-POR-02, RN-POR-06, RN-POR-08, RN-COM-08, RN-INA-08: aba Avisos do portal (lista, abrir, marcar todos), com banco real. */
@Import(PortalClock.class)
class PortalAnnouncementsIT extends PortalTermBase {

    private UUID author() {
        return adminJdbc().queryForList("select id from account where email = 'autor@portal.example'", UUID.class).stream().findFirst()
                .orElseGet(() -> {
                    UUID id = account("autor@portal.example");
                    adminJdbc().update("update account set name = 'Prof. Autora' where id = ?", id);
                    return id;
                });
    }

    private EnrollmentFixtures.Enrolled enroll(Tenant t, UUID student, String status, int kind) {
        var e = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), status, kind, null);
        adminJdbc().update("insert into term_acceptance (id, organization_id, student_id, kind, event, version, account_id, ip) values (?, ?, ?, 'ENROLLMENT', 'ACCEPTED', 1, ?, '127.0.0.1') on conflict do nothing",
                UUID.randomUUID(), t.orgId(), student, author());
        return e;
    }

    private UUID modalityOf(UUID row) {
        return adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, row);
    }

    private UUID notice(Tenant t, String kind, UUID unit, UUID klass, UUID modality, String sentAt, LocalDate pinnedUntil) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into announcement (id, organization_id, unit_id, target_kind, class_id, modality_id, type, title, body, scheduled_for, sent_at, recipient_count, "
                + "author_account_id, pinned_until) values (?, ?, ?, ?, ?, ?, 'GENERAL', ?, 'Corpo <b>fictício</b>', ?::timestamptz, ?::timestamptz, ?, ?, ?)",
                id, t.orgId(), unit, kind, klass, modality, "Aviso " + id, sentAt == null ? "2099-01-01T12:00:00Z" : null, sentAt, sentAt == null ? null : 3, author(), pinnedUntil);
        return id;
    }

    private UUID notice(Tenant t, String kind, UUID unit, UUID klass, UUID modality, String sentAt) {
        return notice(t, kind, unit, klass, modality, sentAt, null);
    }

    private JsonNode list(Tenant t, UUID account, Role role, String query) throws Exception {
        var r = get(portal(t, account, role), "/announcements" + query);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return body(r);
    }

    private MockHttpServletResponse postTo(AccountPrincipal who, String path) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/portal/announcements" + path), who).getResponse();
    }

    private JsonNode open(Tenant t, UUID account, Role role, UUID id, UUID student) throws Exception {
        var r = postTo(portal(t, account, role), "/" + id + "/open" + (student == null ? "" : "?studentId=" + student));
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return body(r);
    }

    private List<String> ids(JsonNode view) {
        List<String> out = new ArrayList<>();
        view.get("items").forEach(n -> out.add(n.get("id").asText()));
        return out;
    }

    private int count(String table) {
        return adminJdbc().queryForObject("select count(*) from " + table, Integer.class);
    }

    private int audits(String action, Object entity) {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = ? and entity_id = ?", Integer.class, action, entity.toString());
    }

    private int bell(Tenant t, UUID account, Role role) throws Exception {
        return body(get(portal(t, account, role), "/shell")).get("unreadAnnouncements").asInt();
    }

    @Test
    @DisplayName("CA1: só os enviados que alcançam o aluno (organização, unidade, modalidade, turma, turmas), com destino, autor e data; agendado, turma alheia e outra academia ficam de fora")
    void reach() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        var e = enroll(t, s, "ACTIVE", 0);
        UUID modality = modalityOf(e.row());
        UUID foreign = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), modality, e.teacher());

        UUID org = notice(t, "ORGANIZATION", null, null, null, "2026-01-05T12:00:00Z");
        UUID unit = notice(t, "UNIT", t.unitId(), null, null, "2026-01-04T12:00:00Z");
        UUID mod = notice(t, "MODALITY", null, null, modality, "2026-01-03T12:00:00Z");
        UUID klass = notice(t, "CLASS", t.unitId(), e.klass(), null, "2026-01-02T12:00:00Z");
        UUID many = notice(t, "CLASSES", t.unitId(), null, null, "2026-01-01T12:00:00Z");
        adminJdbc().update("insert into announcement_class (organization_id, announcement_id, class_id) values (?, ?, ?), (?, ?, ?)", t.orgId(), many, e.klass(), t.orgId(), many, foreign);
        notice(t, "ORGANIZATION", null, null, null, null);
        notice(t, "CLASS", t.unitId(), foreign, null, "2026-01-06T12:00:00Z");
        Tenant other = tenant();
        notice(other, "UNIT", other.unitId(), null, null, "2026-01-06T12:00:00Z");
        notice(other, "ORGANIZATION", null, null, null, "2026-01-06T12:00:00Z");

        JsonNode view = list(t, acc, Role.STUDENT, "");
        assertThat(ids(view)).containsExactly(org.toString(), unit.toString(), mod.toString(), klass.toString(), many.toString());
        assertThat(view.get("total").asInt()).isEqualTo(5);
        JsonNode first = view.get("items").get(0);
        assertThat(first.get("destination").get("kind").asText()).isEqualTo("ORGANIZATION");
        assertThat(first.get("destination").get("names")).isEmpty();
        assertThat(first.get("author").asText()).isEqualTo("Prof. Autora");
        assertThat(first.get("sentAt").asText()).startsWith("2026-01-05");
        assertThat(first.get("unread").asBoolean()).isTrue();
        assertThat(view.get("items").get(1).get("destination").get("names").get(0).asText()).isEqualTo("Unit");
        assertThat(view.get("items").get(3).get("destination").get("names")).hasSize(1);
        assertThat(view.get("items").get(4).get("destination").get("kind").asText()).isEqualTo("CLASSES");
        assertThat(view.get("items").get(4).get("destination").get("names")).hasSize(2);
        assertThat(view.get("unreadCount").asInt()).isEqualTo(5);
        assertThat(view.get("students")).hasSize(1);
        assertThat(view.toString().toLowerCase()).doesNotContain("attendance", "frequency", "progress", "phone", "email");
    }

    @Test
    @DisplayName("Issue 799 CA4: o aviso aos alunos selecionados aparece só para quem foi marcado")
    void selectedStudents() throws Exception {
        Tenant t = tenant();
        UUID acc = account("marcado@portal.example"), otherAcc = account("fora@portal.example");
        UUID marked = student(t, "Aluno Marcado", "1990-01-01", acc), outside = student(t, "Aluno Fora", "1990-01-01", otherAcc);
        enroll(t, marked, "ACTIVE", 0);
        enroll(t, outside, "ACTIVE", 1);
        UUID id = notice(t, "STUDENTS", t.unitId(), null, null, "2026-01-05T12:00:00Z");
        adminJdbc().update("insert into announcement_student (organization_id, announcement_id, student_id) values (?, ?, ?)", t.orgId(), id, marked);
        assertThat(ids(list(t, acc, Role.STUDENT, ""))).containsExactly(id.toString());
        assertThat(ids(list(t, otherAcc, Role.STUDENT, ""))).isEmpty();
        assertThat(bell(t, acc, Role.STUDENT)).isEqualTo(1);
        assertThat(bell(t, otherAcc, Role.STUDENT)).isZero();
    }

    @Test
    @DisplayName("Issue 657 CA15: o aviso automático do feriado (sem autor) chega ao aluno da turma, com autor nulo na lista e ao abrir")
    void systemAuthor() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        var e = enroll(t, s, "ACTIVE", 0);
        UUID many = notice(t, "CLASSES", t.unitId(), null, null, "2026-01-01T12:00:00Z");
        adminJdbc().update("insert into announcement_class (organization_id, announcement_id, class_id) values (?, ?, ?)", t.orgId(), many, e.klass());
        adminJdbc().update("update announcement set author_account_id = null where id = ?", many);

        JsonNode view = list(t, acc, Role.STUDENT, "");
        assertThat(ids(view)).containsExactly(many.toString());
        assertThat(view.get("items").get(0).get("author").isNull()).isTrue();
        JsonNode opened = open(t, acc, Role.STUDENT, many, null);
        assertThat(opened.get("author").isNull()).isTrue();
        assertThat(opened.get("authorRole").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA2: fixado no topo, fixado vencido (fuso da unidade) volta à ordem por data; size limita a 50 e pagina com o total")
    void orderAndPaging() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        enroll(t, s, "ACTIVE", 0);
        LocalDate today = PortalClock.today("America/Sao_Paulo");
        UUID oldPinned = notice(t, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z", today);
        UUID newer = notice(t, "ORGANIZATION", null, null, null, "2026-02-01T12:00:00Z");
        UUID newest = notice(t, "ORGANIZATION", null, null, null, "2026-03-01T12:00:00Z");
        assertThat(ids(list(t, acc, Role.STUDENT, ""))).containsExactly(oldPinned.toString(), newest.toString(), newer.toString());
        assertThat(list(t, acc, Role.STUDENT, "").get("items").get(0).get("pinned").asBoolean()).isTrue();

        adminJdbc().update("update unit set timezone = 'Pacific/Kiritimati' where id = ?", t.unitId());
        LocalDate kiritimati = PortalClock.today("Pacific/Kiritimati");
        adminJdbc().update("update announcement set pinned_until = ? where id = ?", kiritimati.minusDays(1), oldPinned);
        JsonNode expired = list(t, acc, Role.STUDENT, "");
        assertThat(ids(expired)).containsExactly(newest.toString(), newer.toString(), oldPinned.toString());
        assertThat(expired.get("items").get(2).get("pinned").asBoolean()).isFalse();

        JsonNode second = list(t, acc, Role.STUDENT, "?size=2&page=2");
        assertThat(ids(second)).containsExactly(oldPinned.toString());
        assertThat(second.get("total").asInt()).isEqualTo(3);
        assertThat(list(t, acc, Role.STUDENT, "?size=2").get("items")).hasSize(2);
        assertThat(list(t, acc, Role.STUDENT, "?size=500").get("size").asInt()).isEqualTo(50);
        assertThat(list(t, acc, Role.STUDENT, "").get("size").asInt()).isEqualTo(20);
    }

    @Test
    @DisplayName("CA3: unread por aluno, filtro UNREAD e MODALITY, 400 para filtro e modalidade inválidos, unreadCount fixo")
    void filters() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        var jiu = enroll(t, s, "ACTIVE", 0);
        UUID jm = modalityOf(jiu.row());
        UUID dm = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 1);
        UUID judoClass = EnrollmentFixtures.klass(adminJdbc(), t.orgId(), t.unitId(), dm, jiu.teacher());

        UUID read = notice(t, "ORGANIZATION", null, null, null, "2026-01-03T12:00:00Z");
        UUID unread = notice(t, "CLASS", t.unitId(), jiu.klass(), null, "2026-01-02T12:00:00Z");
        UUID byModality = notice(t, "MODALITY", null, null, jm, "2026-01-01T12:00:00Z");
        adminJdbc().update("insert into announcement_read (organization_id, announcement_id, student_id, account_id) values (?, ?, ?, ?)", t.orgId(), read, s, acc);
        notice(t, "CLASS", t.unitId(), judoClass, null, "2026-01-04T12:00:00Z");

        JsonNode all = list(t, acc, Role.STUDENT, "");
        assertThat(all.get("items").get(0).get("unread").asBoolean()).isFalse();
        assertThat(all.get("items").get(1).get("unread").asBoolean()).isTrue();
        assertThat(ids(list(t, acc, Role.STUDENT, "?filter=UNREAD"))).containsExactly(unread.toString(), byModality.toString());
        JsonNode mod = list(t, acc, Role.STUDENT, "?filter=MODALITY&modalityId=" + jm);
        assertThat(ids(mod)).containsExactly(read.toString(), unread.toString(), byModality.toString());
        assertThat(mod.get("unreadCount").asInt()).isEqualTo(2);
        assertThat(mod.get("modalities")).hasSize(1);
        for (String bad : new String[] {"?filter=XYZ", "?filter=MODALITY", "?filter=MODALITY&modalityId=" + dm, "?filter=MODALITY&modalityId=" + UUID.randomUUID()}) {
            assertThat(get(portal(t, acc, Role.STUDENT), "/announcements" + bad).getStatus()).as(bad).isEqualTo(400);
        }
    }

    @Test
    @DisplayName("CA4, CA5, CA10: abrir traz o texto (sem imagem), grava uma leitura do aluno; repetir não duplica nem audita; dois responsáveis contam uma; sem título no registro")
    void open() throws Exception {
        Tenant t = tenant();
        UUID a1 = account("mae@portal.example"), a2 = account("pai@portal.example");
        UUID oa = account("outro@portal.example");
        UUID minor = student(t, "Menor", "2015-01-01", null), other = student(t, "Outro", "1990-01-01", oa);
        guardian(t, a1, "52998224725", true, minor);
        guardian(t, a2, "11144477735", false, minor);
        enroll(t, minor, "ACTIVE", 0);
        enroll(t, other, "ACTIVE", 0);
        UUID id = notice(t, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z");

        JsonNode detail = open(t, a1, Role.GUARDIAN, id, null);
        assertThat(detail.get("body").asText()).isEqualTo("Corpo <b>fictício</b>");
        assertThat(detail.has("imageUrl")).isFalse();
        assertThat(detail.get("unread").asBoolean()).isFalse();
        var opened = adminJdbc().queryForMap("select student_id, account_id, opened_at from announcement_read where announcement_id = ?", id);
        assertThat(opened.get("student_id")).isEqualTo(minor);
        assertThat(opened.get("account_id")).isEqualTo(a1);

        open(t, a1, Role.GUARDIAN, id, null);
        open(t, a2, Role.GUARDIAN, id, null);
        assertThat(count("announcement_read")).isEqualTo(1);
        assertThat(adminJdbc().queryForMap("select opened_at from announcement_read").get("opened_at")).isEqualTo(opened.get("opened_at"));
        assertThat(audits("portal_announcement.opened", id)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select after_data::text from audit_log where action = 'portal_announcement.opened' and entity_id = ?", String.class, id.toString())).doesNotContain("Aviso", "fictício");
        assertThat(adminJdbc().queryForObject("select count(*) from announcement_read where announcement_id = ?", Integer.class, id)).isEqualTo(1);

        open(t, oa, Role.STUDENT, id, null);
        assertThat(count("announcement_read")).isEqualTo(2);
    }

    @Test
    @DisplayName("CA8, CA6 (servidor): lista traz fixado até, resumo, modalidade, unidade e contagens sem groupLink; abrir traz authorRole (o mais alto) e sem groupLink")
    void canvasFields() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        var jiu = enroll(t, s, "ACTIVE", 0);
        UUID jm = modalityOf(jiu.row());
        UUID dm = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 1);
        var other = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), s, t.unitId(), "ACTIVE", 1, null);
        UUID judoModality = modalityOf(other.row());
        assertThat(judoModality).isNotEqualTo(jm);
        assertThat(dm).isNotNull();
        for (Role role : new Role[] {Role.TEACHER, Role.COORDINATOR}) {
            adminJdbc().update("insert into account_link (account_id, organization_id, role, status) values (?, ?, ?, 'ACTIVE')", author(), t.orgId(), role.name());
        }
        LocalDate until = LocalDate.of(2099, 10, 17);

        UUID klass = notice(t, "CLASS", t.unitId(), jiu.klass(), null, "2026-01-03T12:00:00Z", until);
        UUID mod = notice(t, "MODALITY", null, null, jm, "2026-01-02T12:00:00Z");
        UUID org = notice(t, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z");
        adminJdbc().update("update announcement set body = ? where id = ?", "  Linha um\n\n   linha dois " + "x".repeat(200), klass);

        JsonNode view = list(t, acc, Role.STUDENT, "");
        assertThat(view.get("allCount").asInt()).isEqualTo(3);
        assertThat(view.get("unreadCount").asInt()).isEqualTo(3);
        JsonNode first = view.get("items").get(0);
        assertThat(first.get("pinnedUntil").asText()).isEqualTo("2099-10-17");
        assertThat(first.get("summary").asText()).hasSize(100).startsWith("Linha um linha dois x");
        assertThat(first.get("modality").asText()).isNotBlank();
        assertThat(first.get("unit").asText()).isEqualTo("Unit");
        JsonNode orgItem = view.get("items").get(2);
        assertThat(orgItem.get("pinnedUntil").isNull()).isTrue();
        assertThat(orgItem.get("modality").isNull()).isTrue();
        assertThat(orgItem.get("unit").isNull()).isTrue();
        assertThat(view.get("modalities")).hasSize(2);
        for (JsonNode m : view.get("modalities")) {
            // Aviso da organização alcança as duas; o de modalidade e o de turma, só a do Jiu-Jitsu.
            assertThat(m.get("count").asInt()).isEqualTo(m.get("id").asText().equals(jm.toString()) ? 3 : 1);
        }
        // Contagens e total não dependem do filtro.
        JsonNode filtered = list(t, acc, Role.STUDENT, "?filter=MODALITY&modalityId=" + judoModality);
        assertThat(filtered.get("allCount").asInt()).isEqualTo(3);
        assertThat(filtered.get("total").asInt()).isEqualTo(1);
        assertThat(view.toString()).doesNotContain("groupLink");

        JsonNode detail = open(t, acc, Role.STUDENT, klass, null);
        assertThat(detail.get("authorRole").asText()).isEqualTo("COORDINATOR");
        assertThat(detail.has("groupLink")).isFalse();
        assertThat(detail.get("timeZone").asText()).isNotBlank();
        // R5: fuso da matrícula do aluno quando o aviso não tem unidade.
        adminJdbc().update("update unit set timezone = 'Pacific/Kiritimati' where id = ?", t.unitId());
        assertThat(open(t, acc, Role.STUDENT, org, null).get("timeZone").asText()).isEqualTo("Pacific/Kiritimati");

        adminJdbc().update("delete from account_link where account_id = ?", author());
        assertThat(open(t, acc, Role.STUDENT, klass, null).get("authorRole").isNull()).isTrue();
        UUID many = notice(t, "CLASSES", t.unitId(), null, null, "2026-01-04T12:00:00Z");
        adminJdbc().update("insert into announcement_class (organization_id, announcement_id, class_id) values (?, ?, ?)", t.orgId(), many, jiu.klass());
    }

    @Test
    @DisplayName("CA6: agendado, de outra organização, que não alcança o aluno e aluno de outra conta dão o mesmo 404 e nada é gravado")
    void notFound() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID x = account("x@portal.example"), y = account("y@portal.example");
        UUID sx = student(a, "Aluno X", "1990-01-01", x), sy = student(a, "Aluno Y", "1990-01-01", y), sb = student(b, "Aluno B", "1990-01-01", account("b@portal.example"));
        var ex = enroll(a, sx, "ACTIVE", 0);
        enroll(a, sy, "ACTIVE", 0);
        enroll(b, sb, "ACTIVE", 0);
        UUID foreign = EnrollmentFixtures.klass(adminJdbc(), a.orgId(), a.unitId(), modalityOf(ex.row()), ex.teacher());
        UUID scheduled = notice(a, "ORGANIZATION", null, null, null, null);
        UUID elsewhere = notice(b, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z");
        UUID noReach = notice(a, "CLASS", a.unitId(), foreign, null, "2026-01-01T12:00:00Z");
        UUID mine = notice(a, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z");

        List<String> paths = List.of("/" + scheduled + "/open", "/" + elsewhere + "/open", "/" + noReach + "/open", "/" + UUID.randomUUID() + "/open", "/" + mine + "/open?studentId=" + sy,
                "/" + mine + "/open?studentId=" + sb);
        for (String path : paths) {
            var r = postTo(portal(a, x, Role.STUDENT), path);
            assertThat(r.getStatus()).as(path).isEqualTo(404);
            assertThat(body(r).get("code").asText()).isEqualTo("NOT_FOUND");
        }
        assertThat(get(portal(a, x, Role.STUDENT), "/announcements?studentId=" + sy).getStatus()).isEqualTo(404);
        assertThat(count("announcement_read")).isZero();
        assertThat(ids(list(a, x, Role.STUDENT, ""))).containsExactly(mine.toString());
    }

    @Test
    @DisplayName("CA7, CA8, CA10: marcar todos limpa lista, sino e Início sem gravar leitura, vale para todos os filhos, repetir dá 0 e aviso novo volta a contar")
    void readAll() throws Exception {
        Tenant t = tenant();
        UUID acc = account("responsavel@portal.example");
        UUID first = student(t, "Filho A", "2015-01-01", null), second = student(t, "Filho B", "2016-01-01", null);
        guardian(t, acc, "52998224725", true, first, second);
        var ea = enroll(t, first, "ACTIVE", 0);
        var eb = enroll(t, second, "ACTIVE", 1);
        UUID onlySecond = notice(t, "MODALITY", null, null, modalityOf(eb.row()), "2026-01-01T12:00:00Z");
        UUID both = notice(t, "ORGANIZATION", null, null, null, "2026-01-02T12:00:00Z");
        assertThat(bell(t, acc, Role.GUARDIAN)).isEqualTo(2);

        var done = postTo(portal(t, acc, Role.GUARDIAN), "/read-all");
        assertThat(done.getStatus()).isEqualTo(200);
        assertThat(body(done).get("dismissed").asInt()).isEqualTo(2);
        assertThat(count("announcement_read")).isZero();
        assertThat(count("announcement_dismissal")).isEqualTo(2);
        for (UUID student : new UUID[] {first, second}) {
            JsonNode view = list(t, acc, Role.GUARDIAN, "?studentId=" + student);
            assertThat(view.get("unreadCount").asInt()).isZero();
            view.get("items").forEach(n -> assertThat(n.get("unread").asBoolean()).isFalse());
        }
        assertThat(bell(t, acc, Role.GUARDIAN)).isZero();
        JsonNode home = body(get(portal(t, acc, Role.GUARDIAN), "/home?studentId=" + second));
        assertThat(home.get("announcements").get("unreadCount").asInt()).isZero();
        assertThat(body(postTo(portal(t, acc, Role.GUARDIAN), "/read-all")).get("dismissed").asInt()).isZero();
        assertThat(audits("portal_announcement.read_all", acc)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select after_data::text from audit_log where action = 'portal_announcement.read_all' and entity_id = ?", String.class, acc.toString())).doesNotContain("Aviso");

        notice(t, "ORGANIZATION", null, null, null, "2026-01-03T12:00:00Z");
        assertThat(bell(t, acc, Role.GUARDIAN)).isEqualTo(1);

        // CA8: abrir depois grava a leitura do filho escolhido e a lista segue sem destacá-lo.
        open(t, acc, Role.GUARDIAN, onlySecond, second);
        assertThat(adminJdbc().queryForObject("select student_id from announcement_read where announcement_id = ?", UUID.class, onlySecond)).isEqualTo(second);
        assertThat(count("announcement_read")).isEqualTo(1);
        assertThat(both).isNotNull();
        assertThat(ea).isNotNull();
    }

    @Test
    @DisplayName("CA9: gestão e Professor 403, sem sessão 401, termo pendente 403 TERM_PENDING; outra organização não vê nem limpa nada")
    void access() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID x = account("x@portal.example"), y = account("y@portal.example");
        enroll(a, student(a, "Aluno X", "1990-01-01", x), "ACTIVE", 0);
        enroll(b, student(b, "Aluno Y", "1990-01-01", y), "ACTIVE", 0);
        UUID id = notice(a, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z");

        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.COORDINATOR, Role.TEACHER}) {
            AccountPrincipal who = portal(a, UUID.randomUUID(), role);
            assertThat(get(who, "/announcements").getStatus()).isEqualTo(403);
            assertThat(postTo(who, "/" + id + "/open").getStatus()).isEqualTo(403);
            assertThat(postTo(who, "/read-all").getStatus()).isEqualTo(403);
        }
        assertThat(get(null, "/announcements").getStatus()).isEqualTo(401);
        assertThat(postTo(null, "/read-all").getStatus()).isEqualTo(401);

        assertThat(postTo(portal(b, y, Role.STUDENT), "/" + id + "/open").getStatus()).isEqualTo(404);
        assertThat(body(postTo(portal(b, y, Role.STUDENT), "/read-all")).get("dismissed").asInt()).isZero();
        assertThat(list(b, y, Role.STUDENT, "").get("items")).isEmpty();
        assertThat(count("announcement_dismissal")).isZero();

        // RLS: a organização B não enxerga a marca da A.
        postTo(portal(a, x, Role.STUDENT), "/read-all");
        assertThat(count("announcement_dismissal")).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from announcement_dismissal where organization_id = ?", Integer.class, b.orgId())).isZero();

        publishTerm(a, x);
        var blocked = get(portal(a, x, Role.STUDENT), "/announcements");
        assertThat(blocked.getStatus()).isEqualTo(403);
        assertThat(body(blocked).get("code").asText()).isEqualTo("TERM_PENDING");
        assertThat(postTo(portal(a, x, Role.STUDENT), "/read-all").getStatus()).isEqualTo(403);
    }

    private void publishTerm(Tenant t, UUID account) {
        adminJdbc().update("delete from term_acceptance where student_id in (select id from student where account_id = ?)", account);
        publish(t, "ENROLLMENT", 1, true);
    }

    @Test
    @DisplayName("CA11: portal reduzido responde 200 com reduced e lista vazia; abrir é 404 e marcar todos dá 0 sem gravar")
    void reduced() throws Exception {
        Tenant t = tenant();
        UUID acc = account("ex@portal.example");
        UUID s = student(t, "Ex Aluno", "1990-01-01", acc);
        enroll(t, s, "ENDED", 0);
        UUID id = notice(t, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z");
        JsonNode view = list(t, acc, Role.STUDENT, "");
        assertThat(view.get("reduced").asBoolean()).isTrue();
        assertThat(view.get("items")).isEmpty();
        assertThat(postTo(portal(t, acc, Role.STUDENT), "/" + id + "/open").getStatus()).isEqualTo(404);
        assertThat(body(postTo(portal(t, acc, Role.STUDENT), "/read-all")).get("dismissed").asInt()).isZero();
        assertThat(count("announcement_read") + count("announcement_dismissal")).isZero();
    }

    @Test
    @DisplayName("Issue 1188 (RN-COM-05): o aviso aberto e o resumo da lista saem sem os sinais do formato, com o link como texto e as quebras no texto aberto")
    void plainText() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno-texto@portal.example");
        enroll(t, student(t, "Aluno Texto", "1990-01-01", acc), "ACTIVE", 0);
        UUID id = notice(t, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z");
        adminJdbc().update("update announcement set body = ? where id = ?", "**Atenção** <b>\n\n- item 1\nVeja [o site](https://exemplo.test/x)", id);

        assertThat(list(t, acc, Role.STUDENT, "").get("items").get(0).get("summary").asText()).isEqualTo("Atenção <b> - item 1 Veja o site (https://exemplo.test/x)");
        JsonNode opened = open(t, acc, Role.STUDENT, id, null);
        assertThat(opened.get("body").asText()).isEqualTo("Atenção <b>\n\n- item 1\nVeja o site (https://exemplo.test/x)");
        assertThat(opened.get("summary").asText()).isEqualTo("Atenção <b> - item 1 Veja o site (https://exemplo.test/x)");
        assertThat(opened.get("timeZone").asText()).isNotBlank();
    }

    /** Aviso automático direto no banco, com uma linha por aluno para a conta. */
    private UUID automatic(Tenant t, String type, String category, String createdAt, UUID modality, String refType, UUID refId, UUID account, UUID... students) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into portal_notice (id, organization_id, unit_id, modality_id, type, category, title, body, ref_type, ref_id, ref_date, created_at) "
                + "values (?, ?, ?, ?, ?, ?, ?, 'Texto do aviso', ?, ?, ?, ?::timestamptz)", id, t.orgId(), t.unitId(), modality, type, category, "Título " + type, refType, refId,
                "LESSON_CANCELED".equals(type) ? java.sql.Date.valueOf("2026-12-21") : null, createdAt);
        for (UUID student : students) {
            adminJdbc().update("insert into portal_notice_recipient (organization_id, notice_id, account_id, student_id) values (?, ?, ?, ?)", t.orgId(), id, account, student);
        }
        return id;
    }

    private record Family(Tenant t, UUID account, UUID first, UUID second, UUID modality, UUID pinned, UUID announcement, UUID charge, UUID closed, UUID request) {}

    /** Dois filhos: um comunicado fixado, um comum, três automáticos (um dos dois) e um automático com 12 meses, que já saiu. */
    private Family family() {
        Tenant t = tenant();
        UUID acc = account("responsavel@portal.example");
        UUID first = student(t, "Filho A", "2015-01-01", null), second = student(t, "Filho B", "2016-01-01", null);
        guardian(t, acc, "52998224725", true, first, second);
        UUID modality = modalityOf(enroll(t, first, "ACTIVE", 0).row());
        enroll(t, second, "ACTIVE", 1);
        UUID pinned = notice(t, "ORGANIZATION", null, null, null, "2026-01-01T12:00:00Z", PortalClock.today("America/Sao_Paulo"));
        UUID announcement = notice(t, "ORGANIZATION", null, null, null, "2026-01-02T12:00:00Z");
        UUID charge = automatic(t, "CHARGE_CREATED", "FINANCIAL", "2026-01-03T12:00:00Z", modality, "charge", UUID.randomUUID(), acc, first);
        UUID closed = automatic(t, "CLASS_CLOSED", "CLASS", "2026-01-04T12:00:00Z", null, null, null, acc, first, second);
        UUID request = automatic(t, "REQUEST_APPROVED", "REQUEST", "2025-12-16T15:00:01Z", null, null, null, acc, second);
        automatic(t, "CHARGE_CREATED", "FINANCIAL", "2025-12-16T15:00:00Z", modality, "charge", UUID.randomUUID(), acc, first);
        return new Family(t, acc, first, second, modality, pinned, announcement, charge, closed, request);
    }

    @Test
    @DisplayName("#1275 RN-INA-03: o aviso de bloqueio some do sino, da lista e da abertura com o bloqueio desligado, e volta quando a academia religa")
    void blockWarningFollowsTheFunction() throws Exception {
        Tenant t = tenant();
        UUID acc = account("bloqueio@portal.example");
        UUID student = student(t, "Aluno Aviso", "1990-01-01", acc);
        enroll(t, student, "ACTIVE", 0);
        UUID warning = automatic(t, "BLOCK_WARNING", "FINANCIAL", "2026-12-01T12:00:00Z", null, "charge", UUID.randomUUID(), acc, student);

        br.com.ctcore.db.OverdueBlockFixtures.off(t.orgId());
        assertThat(bell(t, acc, Role.STUDENT)).isZero();
        assertThat(list(t, acc, Role.STUDENT, "").get("items")).isEmpty();
        assertThat(postTo(portal(t, acc, Role.STUDENT), "/" + warning + "/open").getStatus()).isEqualTo(404);
        assertThat(body(postTo(portal(t, acc, Role.STUDENT), "/read-all")).get("dismissed").asInt()).isZero();

        br.com.ctcore.db.OverdueBlockFixtures.on(t.orgId());
        assertThat(bell(t, acc, Role.STUDENT)).isEqualTo(1);
        assertThat(ids(list(t, acc, Role.STUDENT, ""))).containsExactly(warning.toString());
    }

    @Test
    @DisplayName("#1288: comunicados e automáticos numa lista só, na ordem, com filtros, contagens por aluno e o mesmo número no sino e no Início; o de 12 meses não aparece")
    void automaticsInTheList() throws Exception {
        Family f = family();
        Tenant t = f.t();

        JsonNode view = list(t, f.account(), Role.GUARDIAN, "?studentId=" + f.first());
        assertThat(ids(view)).containsExactly(f.pinned().toString(), f.closed().toString(), f.charge().toString(), f.announcement().toString());
        assertThat(view.get("total").asInt()).isEqualTo(4);
        assertThat(view.get("allCount").asInt()).isEqualTo(4);
        assertThat(view.get("unreadCount").asInt()).isEqualTo(4);
        assertThat(view.get("academyCount").asInt()).isEqualTo(2);
        assertThat(view.get("financialCount").asInt()).isEqualTo(1);
        assertThat(view.get("modalities").get(0).get("count").asInt()).isEqualTo(3);
        assertThat(view.get("students").findValues("unreadCount")).extracting(JsonNode::asInt).containsExactly(4, 4);
        JsonNode charge = view.get("items").get(2);
        assertThat(charge.get("origin").asText()).isEqualTo("AUTOMATIC");
        assertThat(charge.get("type").asText()).isEqualTo("CHARGE_CREATED");
        assertThat(charge.get("category").asText()).isEqualTo("FINANCIAL");
        assertThat(charge.get("author").isNull()).isTrue();
        assertThat(charge.get("pinned").asBoolean()).isFalse();
        assertThat(charge.get("unread").asBoolean()).isTrue();
        assertThat(charge.get("destination").get("kind").asText()).isEqualTo("STUDENTS");
        assertThat(charge.get("destination").get("names")).isEmpty();
        assertThat(charge.get("modality").asText()).isNotBlank();
        assertThat(charge.get("unit").asText()).isEqualTo("Unit");
        assertThat(view.get("items").get(0).get("origin").asText()).isEqualTo("ANNOUNCEMENT");
        assertThat(view.get("items").get(0).get("category").isNull()).isTrue();

        String first = "?studentId=" + f.first();
        assertThat(ids(list(t, f.account(), Role.GUARDIAN, first + "&filter=ACADEMY"))).containsExactly(f.pinned().toString(), f.announcement().toString());
        assertThat(ids(list(t, f.account(), Role.GUARDIAN, first + "&filter=FINANCIAL"))).containsExactly(f.charge().toString());
        assertThat(ids(list(t, f.account(), Role.GUARDIAN, first + "&filter=MODALITY&modalityId=" + f.modality())))
                .containsExactly(f.pinned().toString(), f.charge().toString(), f.announcement().toString());
        assertThat(ids(list(t, f.account(), Role.GUARDIAN, first + "&filter=UNREAD"))).hasSize(4);
        JsonNode page = list(t, f.account(), Role.GUARDIAN, first + "&size=2&page=2");
        assertThat(ids(page)).containsExactly(f.charge().toString(), f.announcement().toString());
        assertThat(page.get("total").asInt()).isEqualTo(4);
        assertThat(ids(list(t, f.account(), Role.GUARDIAN, "?studentId=" + f.second())))
                .containsExactly(f.pinned().toString(), f.closed().toString(), f.announcement().toString(), f.request().toString());

        // Sino: dois comunicados e três automáticos, o dos dois filhos uma vez.
        assertThat(bell(t, f.account(), Role.GUARDIAN)).isEqualTo(5);
        JsonNode home = body(get(portal(t, f.account(), Role.GUARDIAN), "/home?studentId=" + f.first())).get("announcements");
        assertThat(home.get("unreadCount").asInt()).isEqualTo(4);
        List<String> shown = new ArrayList<>();
        home.get("items").forEach(n -> shown.add(n.get("id").asText()));
        assertThat(shown).containsExactly(f.pinned().toString(), f.closed().toString(), f.charge().toString(), f.announcement().toString());
    }

    @Test
    @DisplayName("#1288: abrir o automático grava a leitura dos dois filhos e audita uma vez, sem título nem texto; \"Marcar todos\" limpa os dois tipos")
    void opensAndDismissesAutomatics() throws Exception {
        Family f = family();
        Tenant t = f.t();

        JsonNode detail = open(t, f.account(), Role.GUARDIAN, f.closed(), null);
        assertThat(detail.get("body").asText()).isEqualTo("Texto do aviso");
        assertThat(detail.get("unread").asBoolean()).isFalse();
        assertThat(detail.get("origin").asText()).isEqualTo("AUTOMATIC");
        assertThat(detail.get("authorRole").isNull()).isTrue();
        assertThat(detail.get("situation").isNull()).isTrue();
        assertThat(detail.get("action").get("kind").asText()).isEqualTo("CONTACT");
        assertThat(detail.get("timeZone").asText()).isEqualTo("America/Sao_Paulo");
        assertThat(adminJdbc().queryForObject("select count(*) from portal_notice_recipient where notice_id = ? and read_at is not null", Integer.class, f.closed())).isEqualTo(2);
        assertThat(bell(t, f.account(), Role.GUARDIAN)).isEqualTo(4);
        open(t, f.account(), Role.GUARDIAN, f.closed(), f.second());
        assertThat(audits("portal_announcement.opened", f.closed())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select entity_type || ' ' || after_data::text from audit_log where action = 'portal_announcement.opened' and entity_id = ?",
                String.class, f.closed().toString())).startsWith("portal_notice ").doesNotContain("Título", "Texto do aviso");
        assertThat(postTo(portal(t, f.account(), Role.GUARDIAN), "/" + f.charge() + "/open?studentId=" + f.second()).getStatus()).isEqualTo(404);

        var done = postTo(portal(t, f.account(), Role.GUARDIAN), "/read-all");
        assertThat(body(done).get("dismissed").asInt()).isEqualTo(4);
        assertThat(bell(t, f.account(), Role.GUARDIAN)).isZero();
        assertThat(list(t, f.account(), Role.GUARDIAN, "").get("unreadCount").asInt()).isZero();
        assertThat(adminJdbc().queryForObject("select read_at is null and dismissed_at is not null from portal_notice_recipient where notice_id = ?", Boolean.class, f.charge())).isTrue();
        assertThat(body(postTo(portal(t, f.account(), Role.GUARDIAN), "/read-all")).get("dismissed").asInt()).isZero();
        assertThat(audits("portal_announcement.read_all", f.account())).isEqualTo(1);
    }

    private UUID charge(Tenant t, UUID student, String status) {
        return br.com.ctcore.billing.BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 15000, status);
    }

    private JsonNode opened(Tenant t, UUID account, Role role, String type, String refType, UUID ref, UUID student) throws Exception {
        return open(t, account, role, automatic(t, type, "FINANCIAL", "2026-12-01T12:00:00Z", null, refType, ref, account, student), null);
    }

    @Test
    @DisplayName("#1288: o botão vale pela situação de agora: Pagar só para quem paga; em conferência, paga, cancelada ou apagada mudam o botão")
    void actions() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        enroll(t, s, "ACTIVE", 0);
        UUID open = charge(t, s, "OPEN"), review = charge(t, s, "IN_REVIEW"), paid = charge(t, s, "PAID"), canceled = charge(t, s, "CANCELED");

        JsonNode pay = opened(t, acc, Role.STUDENT, "CHARGE_CREATED", "charge", open, s);
        assertThat(pay.get("situation").asText()).isEqualTo("OPEN");
        assertThat(pay.get("action").get("kind").asText()).isEqualTo("PAY");
        assertThat(pay.get("action").get("chargeId").asText()).isEqualTo(open.toString());
        assertThat(pay.get("action").get("studentId").asText()).isEqualTo(s.toString());
        JsonNode inReview = opened(t, acc, Role.STUDENT, "REMINDER_DUE", "charge", review, s);
        assertThat(inReview.get("situation").asText()).isEqualTo("IN_REVIEW");
        assertThat(inReview.get("action").get("kind").asText()).isEqualTo("CHARGE");
        JsonNode receipt = opened(t, acc, Role.STUDENT, "PAYMENT_CONFIRMED", "charge", paid, s);
        assertThat(receipt.get("situation").asText()).isEqualTo("PAID");
        assertThat(receipt.get("action").get("kind").asText()).isEqualTo("RECEIPT");
        assertThat(receipt.get("action").get("chargeId").asText()).isEqualTo(paid.toString());
        for (UUID gone : new UUID[] {canceled, UUID.randomUUID()}) {
            JsonNode closed = opened(t, acc, Role.STUDENT, "CHARGE_CREATED", "charge", gone, s);
            assertThat(closed.get("situation").asText()).isEqualTo("CLOSED");
            assertThat(closed.get("action").isNull()).isTrue();
        }

        UUID attempt = UUID.randomUUID();
        adminJdbc().update("insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, expires_at) values (?, ?, ?, 'PIX', 30000, ?, now())",
                attempt, t.orgId(), t.unitId(), attempt.toString());
        for (UUID c : new UUID[] {open, charge(t, s, "OPEN")}) {
            adminJdbc().update("insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents) values (?, ?, ?, 15000)", t.orgId(), attempt, c);
        }
        JsonNode many = opened(t, acc, Role.STUDENT, "PAYMENT_REFUSED", "payment_attempt", attempt, s);
        assertThat(many.get("action").get("kind").asText()).isEqualTo("PAY");
        assertThat(many.get("action").get("chargeId").isNull()).isTrue();

        JsonNode lesson = opened(t, acc, Role.STUDENT, "LESSON_CANCELED", null, null, s);
        assertThat(lesson.get("action").get("kind").asText()).isEqualTo("LESSON");
        assertThat(lesson.get("action").get("date").asText()).isEqualTo("2026-12-21");
        for (String[] expected : new String[][] {{"PLAN_PRICE_CHANGED", "FINANCE"}, {"CLASS_CHANGED", "AGENDA"}, {"CLASS_CLOSED", "CONTACT"}, {"REQUEST_EXPIRED", "REQUESTS"},
                {"GRADUATION", "GRADUATION"}, {"MODALITY_BLOCKED", "FINANCE"}, {"MODALITY_REACTIVATED", "AGENDA"}, {"MODALITY_ENDED", "CONTACT"}, {"STUDENT_MAJORITY", "CONTACT"}}) {
            JsonNode other = opened(t, acc, Role.STUDENT, expected[0], null, null, s);
            assertThat(other.get("action").get("kind").asText()).as(expected[0]).isEqualTo(expected[1]);
            assertThat(other.get("situation").isNull()).isTrue();
        }

        // Quem não paga (responsável não financeiro do menor) não vê Pagar nem o caminho do Financeiro.
        UUID other = account("outro@portal.example");
        UUID minor = student(t, "Menor", "2015-01-01", null);
        guardian(t, other, "11144477735", false, minor);
        enroll(t, minor, "ACTIVE", 1);
        JsonNode noPay = opened(t, other, Role.GUARDIAN, "CHARGE_CREATED", "charge", charge(t, minor, "OPEN"), minor);
        assertThat(noPay.get("situation").asText()).isEqualTo("OPEN");
        assertThat(noPay.get("action").isNull()).isTrue();
        assertThat(opened(t, other, Role.GUARDIAN, "MODALITY_BLOCKED", null, null, minor).get("action").get("kind").asText()).isEqualTo("CONTACT");
    }

    @Test
    @DisplayName("#1288: o automático é só da conta: outra conta, outra organização, 12 meses ou portal reduzido dão 404 e não contam")
    void automaticIsolation() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID x = account("x@portal.example"), y = account("y@portal.example"), z = account("z@portal.example"), gone = account("saiu@portal.example");
        UUID sx = student(a, "Aluno X", "1990-01-01", x), sy = student(a, "Aluno Y", "1990-01-01", y), sb = student(b, "Aluno B", "1990-01-01", z);
        UUID former = student(a, "Ex Aluno", "1990-01-01", gone);
        enroll(a, sx, "ACTIVE", 0);
        enroll(a, sy, "ACTIVE", 1);
        enroll(b, sb, "ACTIVE", 0);
        enroll(a, former, "ENDED", 2);
        UUID mine = automatic(a, "CLASS_CLOSED", "CLASS", "2026-12-01T12:00:00Z", null, null, null, x, sx);
        UUID old = automatic(a, "CLASS_CLOSED", "CLASS", "2025-12-16T15:00:00Z", null, null, null, x, sx);
        UUID reduced = automatic(a, "MODALITY_ENDED", "SITUATION", "2026-12-01T12:00:00Z", null, null, null, gone, former);

        for (var who : new AccountPrincipal[] {portal(a, y, Role.STUDENT), portal(b, z, Role.STUDENT)}) {
            assertThat(postTo(who, "/" + mine + "/open").getStatus()).isEqualTo(404);
            assertThat(body(postTo(who, "/read-all")).get("dismissed").asInt()).isZero();
        }
        assertThat(postTo(portal(a, x, Role.STUDENT), "/" + old + "/open").getStatus()).isEqualTo(404);
        assertThat(postTo(portal(a, gone, Role.STUDENT), "/" + reduced + "/open").getStatus()).isEqualTo(404);
        assertThat(bell(a, gone, Role.STUDENT)).isZero();
        assertThat(list(a, gone, Role.STUDENT, "").get("items")).isEmpty();
        assertThat(list(a, y, Role.STUDENT, "").get("items")).isEmpty();
        assertThat(bell(a, x, Role.STUDENT)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from portal_notice_recipient where read_at is not null or dismissed_at is not null", Integer.class)).isZero();
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.COORDINATOR, Role.TEACHER}) {
            assertThat(postTo(portal(a, x, role), "/" + mine + "/open").getStatus()).isEqualTo(403);
        }
    }
}
