package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.subscription.SeatPeaks;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

/** Issue 1184 (RN-PRO-05): inativar o professor encerra os acessos de equipe dele na academia, e só esses. */
class TeacherStaffAccessIT extends TeacherPeopleBase {
    @Autowired SeatPeaks seats;
    @Autowired OrganizationTransactions transactions;

    private int current(Tenant t) {
        return transactions.provision(t.orgId(), () -> seats.current(t.orgId()));
    }

    private int peak(Tenant t) {
        return transactions.provision(t.orgId(), () -> seats.peak(t.orgId(), LocalDate.now().minusDays(2), LocalDate.now().plusDays(2)));
    }

    private static List<String> names(JsonNode refs) {
        return refs.findValuesAsText("name");
    }

    @Test
    @DisplayName("CA1: Professor e Administrador acabam juntos; a sessão aberta como Administrador não alcança mais nada; a vaga cai e o pico do ciclo fica")
    void endsManagementToo() throws Exception {
        var t = tenant();
        UUID b = unit(t, "Zona Sul");
        administrator(t, t.unitId(), b);
        var ana = person(t, "Ana", t.unitId(), b);
        UUID teaching = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId(), b), managing = link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId(), b);
        String session = session(ana.account(), managing);
        assertThat(as(session, "/students").getStatus()).isEqualTo(200);
        int before = current(t), top = peak(t);
        var c = coordinator(t);

        JsonNode p = preview(ana.teacher(), c);
        assertThat(p.get("canDeactivate").asBoolean()).isTrue();
        assertThat(p.path("blockedBy").isNull()).isTrue();
        assertThat(names(p.path("managementUnits"))).containsExactly("Unit", "Zona Sul");
        assertThat(p.path("managementName").isNull()).isTrue();
        assertThat(body(deactivate(ana.teacher(), c), 200).get("access").asText()).isEqualTo("ENDED");

        assertThat(List.of(status(teaching), status(managing))).containsExactly("ENDED", "ENDED");
        assertThat(as(session, "/students").getStatus()).isEqualTo(401);
        assertThat(as(session, "/charges").getStatus()).isEqualTo(401);
        assertThat(current(t)).isEqualTo(before - 2);
        assertThat(peak(t)).isEqualTo(top);
        String log = adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'teacher.deactivated'", String.class, t.orgId());
        assertThat(log).contains("managementEnded", b.toString()).doesNotContain(ana.email());
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'link.ended'", Integer.class, t.orgId())).isEqualTo(2);
    }

    @Test
    @DisplayName("CA2: o convite pendente de Administrador deixa de valer; com o acesso de Professor já removido, o de Administrador ativo também acaba")
    void pendingAndOrphanManagement() throws Exception {
        var t = tenant();
        administrator(t, t.unitId());
        var c = coordinator(t);
        var ana = person(t, "Ana", t.unitId());
        link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId());
        UUID pending = link(t, ana.account(), Role.ADMINISTRATOR, "PENDING", t.unitId());
        String code = invite(t, ana.account(), pending);
        assertThat(inviteStatus(code)).isEqualTo(200);
        body(deactivate(ana.teacher(), c), 200);
        assertThat(status(pending)).isEqualTo("ENDED");
        assertThat(inviteStatus(code)).isEqualTo(410);

        var beto = person(t, "Beto", t.unitId());
        link(t, beto.account(), Role.TEACHER, "ENDED", t.unitId());
        UUID managing = link(t, beto.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        body(deactivate(beto.teacher(), c), 200);
        assertThat(status(managing)).isEqualTo("ENDED");
    }

    @Test
    @DisplayName("CA3: o único Administrador de uma unidade ativa não é inativado: a prévia diz qual, 409, e nada muda, nem o titular já escolhido")
    void lastAdministrator() throws Exception {
        var t = tenant();
        UUID b = unit(t, "Zona Sul");
        administrator(t, t.unitId());
        UUID judo = modality(t, "Judô", t.unitId());
        var ana = person(t, "Ana", t.unitId(), b);
        UUID beto = teacher(t, "Beto", email(), t.unitId());
        teaches(t, ana.teacher(), judo);
        teaches(t, beto, judo);
        UUID klass = klass(t, t.unitId(), "Judô Adulto", judo, ana.teacher(), "ACTIVE");
        UUID managing = link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId(), b);
        var c = coordinator(t);

        JsonNode p = preview(ana.teacher(), c);
        assertThat(p.path("blockedBy").asText()).isEqualTo("LAST_ADMINISTRATOR");
        assertThat(names(p.path("unitsWithoutAdministrator"))).containsExactly("Zona Sul");
        assertThat(p.get("canDeactivate").asBoolean()).isFalse();
        var r = send(HttpMethod.POST, "/teachers/" + ana.teacher() + "/deactivate",
                Map.of("reason", "RESIGNED", "replacements", List.of(Map.of("classId", klass, "teacherId", beto))), c);
        assertThat(body(r, 409).get("code").asText()).isEqualTo("LAST_UNIT_ADMINISTRATOR");
        assertThat(teacherStatus(ana.teacher())).isEqualTo("ACTIVE");
        assertThat(status(managing)).isEqualTo("ACTIVE");
        assertThat(adminJdbc().queryForObject("select head_teacher_id from training_class where id = ?", UUID.class, klass)).isEqualTo(ana.teacher());

        administrator(t, b);
        assertThat(preview(ana.teacher(), c).path("blockedBy").isNull()).isTrue();
        body(deactivate(ana.teacher(), c), 200);
        assertThat(status(managing)).isEqualTo("ENDED");
    }

    @Test
    @DisplayName("CA4: do Coordenador só acaba o vínculo de Professor; Coordenador e a administração que ele se deu ficam")
    void coordinatorKeepsManagement() throws Exception {
        var t = tenant();
        var ana = person(t, "Ana", t.unitId());
        UUID teaching = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId()), coordinating = link(t, ana.account(), Role.COORDINATOR, "ACTIVE");
        UUID managing = link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", ana.account()); // exigida do Coordenador
        String session = session(ana.account(), coordinating);
        var c = new br.com.ctcore.identity.AccountPrincipal(ana.account(), UUID.randomUUID(), coordinating, t.orgId(), Role.COORDINATOR, java.util.Set.of());
        JsonNode p = preview(ana.teacher(), c);
        assertThat(p.path("coordinator").asBoolean()).isTrue();
        assertThat(p.path("managementUnits").size()).isZero();
        assertThat(p.path("blockedBy").isNull()).isTrue();
        body(deactivate(ana.teacher(), c), 200);
        assertThat(List.of(status(teaching), status(coordinating), status(managing))).containsExactly("ENDED", "ACTIVE", "ACTIVE");
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA5: os vínculos de aluno e responsável e os de outra academia continuam")
    void portalAndOtherOrganizationsStay() throws Exception {
        var t = tenant();
        var other = tenant();
        administrator(t, t.unitId());
        var ana = person(t, "Ana", t.unitId());
        link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId());
        link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        List<UUID> kept = List.of(link(t, ana.account(), Role.STUDENT, "ACTIVE"), link(t, ana.account(), Role.GUARDIAN, "ACTIVE"),
                link(other, ana.account(), Role.TEACHER, "ACTIVE", other.unitId()), link(other, ana.account(), Role.ADMINISTRATOR, "ACTIVE", other.unitId()));
        String elsewhere = session(ana.account(), kept.get(3));
        body(deactivate(ana.teacher(), coordinator(t)), 200);
        assertThat(kept).allSatisfy(l -> assertThat(status(l)).isEqualTo("ACTIVE"));
        assertThat(as(elsewhere, "/auth/session").getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("CA6: o Administrador não inativa quem também faz gestão: a prévia diz o motivo sem nome de unidade, 403, nada muda; sem gestão, inativa")
    void administratorCannotEndManagement() throws Exception {
        var t = tenant();
        var admin = administrator(t, t.unitId());
        var ana = person(t, "Ana", t.unitId());
        UUID teaching = link(t, ana.account(), Role.TEACHER, "ACTIVE", t.unitId()), managing = link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        JsonNode p = preview(ana.teacher(), admin);
        assertThat(p.get("canDeactivate").asBoolean()).isFalse();
        assertThat(p.path("blockedBy").asText()).isEqualTo("MANAGEMENT");
        assertThat(p.path("managementUnits").isEmpty() && p.path("unitsWithoutAdministrator").isEmpty()).isTrue();
        assertThat(p.path("managementName").isNull()).isTrue();
        assertThat(deactivate(ana.teacher(), admin).getStatus()).isEqualTo(403);
        assertThat(List.of(status(teaching), status(managing), teacherStatus(ana.teacher()))).containsExactly("ACTIVE", "ACTIVE", "ACTIVE");

        var beto = person(t, "Beto", t.unitId());
        link(t, beto.account(), Role.TEACHER, "ACTIVE", t.unitId());
        body(deactivate(beto.teacher(), admin), 200);
    }

    @Test
    @DisplayName("CA7: sem conta ligada, a pessoa é achada pelo e-mail, e a prévia diz de quem é o acesso; a conta de outro cadastro ativo não é tocada")
    void foundByEmail() throws Exception {
        var t = tenant();
        administrator(t, t.unitId());
        var c = coordinator(t);
        String shared = email();
        UUID ana = teacher(t, "Ana Lima", shared.toUpperCase(), t.unitId());
        UUID managing = link(t, account(shared, "Caio Lima"), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        JsonNode p = preview(ana, c);
        assertThat(p.path("managementName").asText()).isEqualTo("Caio Lima");
        assertThat(names(p.path("managementUnits"))).containsExactly("Unit");
        body(deactivate(ana, c), 200);
        assertThat(status(managing)).isEqualTo("ENDED");

        var beto = person(t, "Beto", t.unitId());
        UUID his = link(t, beto.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        adminJdbc().update("update teacher set email = ? where id = ?", email(), beto.teacher());
        UUID other = teacher(t, "Outra", beto.email(), t.unitId());
        assertThat(preview(other, c).path("managementUnits").isEmpty()).isTrue();
        body(deactivate(other, c), 200);
        assertThat(status(his)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("CA23: prévia e inativação: 401, 403 e 404, sem mudar vínculo nem sessão")
    void permissionsAndIsolation() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID b = unit(t, "Zona Sul");
        var ana = person(t, "Ana", t.unitId());
        UUID managing = link(t, ana.account(), Role.ADMINISTRATOR, "ACTIVE", t.unitId());
        String session = session(ana.account(), managing);
        record Case(br.com.ctcore.identity.AccountPrincipal who, int status) {}
        for (Case k : List.of(new Case(null, 401), new Case(who(t, Role.TEACHER), 403), new Case(who(t, Role.STUDENT), 403), new Case(who(t, Role.GUARDIAN), 403),
                new Case(administrator(t, b), 404), new Case(coordinator(other), 404), new Case(administrator(other, other.unitId()), 404))) {
            assertThat(send(HttpMethod.GET, "/teachers/" + ana.teacher() + "/deactivation", null, k.who()).getStatus()).isEqualTo(k.status());
            assertThat(deactivate(ana.teacher(), k.who()).getStatus()).isEqualTo(k.status());
        }
        assertThat(status(managing)).isEqualTo("ACTIVE");
        assertThat(as(session, "/auth/session").getStatus()).isEqualTo(200);
    }
}
