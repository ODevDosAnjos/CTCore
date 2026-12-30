package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.communication.AnnouncementSendJob;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 909 (RF-AGE-05, RN-AGE-10): o Recesso avisa na criação e na véspera, refaz a véspera ao editar e avisa as aulas de volta ao desfazer, com banco real. */
class RecessIT extends NoClassDayBase {
    @Autowired AnnouncementSendJob job;

    private record Setup(Tenant t, UUID teacher, UUID a, UUID b) {}

    private Setup setup() {
        var t = tenant();
        UUID ana = teacher(t, "Ana", null);
        UUID judo = modality(t, "Judô");
        return new Setup(t, ana, klass(t, "Turma A", judo, ana, "ACTIVE"), klass(t, "Turma B", judo, ana, "ACTIVE"));
    }

    private UUID create(Setup s, int plus, int plusEnd, String reason) throws Exception {
        Map<String, Object> b = body(TODAY.plusDays(plus).toString(), TODAY.plusDays(plusEnd).toString(), reason);
        return UUID.fromString(body(post(b, who(s.t(), Role.COORDINATOR)), 201).get(0).get("id").asText());
    }

    private List<Map<String, Object>> notices(UUID day) {
        return adminJdbc().queryForList("select no_class_day_phase, sent_at, scheduled_for, body from announcement where no_class_day_id = ? order by no_class_day_phase", day);
    }

    private static java.time.Instant eveOf(int plus) {
        return TODAY.plusDays(plus).atStartOfDay(ZoneId.of("America/Sao_Paulo")).toInstant().minus(Duration.ofHours(24));
    }

    private java.time.Instant scheduled(UUID day, String phase) {
        return adminJdbc().queryForObject("select scheduled_for from announcement where no_class_day_id = ? and no_class_day_phase = ?", OffsetDateTime.class, day, phase).toInstant();
    }

    @Test
    @DisplayName("CA6: recesso de 5 dias daqui a 10 com 3 aulas: a prévia lista as 3, as 3 ficam canceladas, um aviso sai na hora e outro fica agendado para a véspera")
    void createsAndNotifies() throws Exception {
        var s = setup();
        var coord = who(s.t(), Role.COORDINATOR);
        UUID l1 = future(s.t(), s.a(), s.teacher(), 10);
        UUID l2 = future(s.t(), s.b(), s.teacher(), 11);
        UUID l3 = future(s.t(), s.a(), s.teacher(), 12);
        JsonNode preview = body(get(PATH + "/preview?startsOn=" + TODAY.plusDays(10) + "&endsOn=" + TODAY.plusDays(14), coord), 200);
        assertThat(ids(preview.get("units").get(0).get("lessons"))).containsExactlyInAnyOrder(l1.toString(), l2.toString(), l3.toString());

        UUID id = create(s, 10, 14, "VACATION");
        for (UUID l : List.of(l1, l2, l3)) assertThat(status(l)).isEqualTo("CANCELLED");
        var rows = notices(id);
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0).get("no_class_day_phase")).isEqualTo("EVE");
        assertThat(rows.get(0).get("sent_at")).isNull();
        assertThat(scheduled(id, "EVE")).isEqualTo(eveOf(10));
        assertThat(rows.get(1).get("no_class_day_phase")).isEqualTo("MAIN");
        assertThat(rows.get(1).get("sent_at")).isNotNull();
        assertThat(adminJdbc().queryForObject("select notice_status from no_class_day where id = ?", String.class, id)).isEqualTo("Enviado");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'no_class_day.created' and entity_id = ?", Integer.class, id.toString())).isEqualTo(1);

        adminJdbc().update("update announcement set scheduled_for = ? where no_class_day_id = ? and no_class_day_phase = 'EVE'", OffsetDateTime.ofInstant(NOW.minusSeconds(60), ZoneOffset.UTC), id);
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(notices(id)).allSatisfy(r -> assertThat(r.get("sent_at")).isNotNull());
    }

    @Test
    @DisplayName("CA7: recesso que começa amanhã ou hoje é aceito e só o aviso da hora sai; hoje cancela só a aula que não terminou")
    void tomorrowAndToday() throws Exception {
        var s = setup();
        UUID tomorrow = create(s, 1, 1, "VACATION");
        assertThat(notices(tomorrow)).hasSize(1);
        assertThat(notices(tomorrow).get(0).get("no_class_day_phase")).isEqualTo("MAIN");
        assertThat(notices(tomorrow).get(0).get("sent_at")).isNotNull();

        UUID done = lesson(s.t(), s.a(), s.teacher(), TODAY, "00:00", "00:01", false, false);
        UUID later = lesson(s.t(), s.b(), s.teacher(), TODAY, "23:58", "23:59", false, false);
        UUID today = create(s, 0, 0, "Hoje");
        assertThat(status(done)).isEqualTo("SCHEDULED");
        assertThat(status(later)).isEqualTo("CANCELLED");
        assertThat(notices(today)).hasSize(1);
        assertThat(notices(today).get(0).get("sent_at")).isNotNull();
    }

    @Test
    @DisplayName("CA8: editar refaz as aulas e o aviso da véspera (o da hora fica); desfazer devolve as aulas, apaga a véspera e avisa que as aulas voltaram; iniciado 409")
    void editAndUndo() throws Exception {
        var s = setup();
        var coord = who(s.t(), Role.COORDINATOR);
        UUID old = future(s.t(), s.a(), s.teacher(), 10);
        UUID neu = future(s.t(), s.a(), s.teacher(), 20);
        UUID id = create(s, 10, 10, "Original");
        assertThat(status(old)).isEqualTo("CANCELLED");
        assertThat(scheduled(id, "EVE")).isEqualTo(eveOf(10));
        String eve = adminJdbc().queryForObject("select id::text from announcement where no_class_day_id = ? and no_class_day_phase = 'EVE'", String.class, id);

        Map<String, Object> b = body(TODAY.plusDays(20).toString(), TODAY.plusDays(20).toString(), "Editado");
        assertThat(put(id, b, coord).getStatus()).isEqualTo(200);
        assertThat(status(old)).isEqualTo("SCHEDULED");
        assertThat(status(neu)).isEqualTo("CANCELLED");
        assertThat(scheduled(id, "EVE")).isEqualTo(eveOf(20));
        assertThat(adminJdbc().queryForObject("select id::text from announcement where no_class_day_id = ? and no_class_day_phase = 'EVE'", String.class, id)).isNotEqualTo(eve);
        assertThat(notices(id)).hasSize(2);

        assertThat(delete(id, "", coord).getStatus()).isEqualTo(204);
        assertThat(status(neu)).isEqualTo("SCHEDULED");
        assertThat(adminJdbc().queryForObject("select count(*) from announcement where no_class_day_id = ?", Integer.class, id)).isZero();
        var back = adminJdbc().queryForList("select type, sent_at from announcement where title = 'Aulas de Volta'");
        assertThat(back).hasSize(1);
        assertThat(back.get(0).get("type")).isEqualTo("GENERAL");
        assertThat(back.get(0).get("sent_at")).isNotNull();
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'no_class_day.deleted' and entity_id = ?", Integer.class, id.toString())).isEqualTo(1);

        UUID started = UUID.randomUUID();
        adminJdbc().update("insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason) values (?, ?, ?, ?, ?, 'Hoje')", started, s.t().orgId(), s.t().unitId(), TODAY, TODAY);
        assertThat(put(started, body(TODAY.plusDays(30).toString(), TODAY.plusDays(30).toString(), "Outro"), coord).getStatus()).isEqualTo(409);
        assertThat(delete(started, "", coord).getStatus()).isEqualTo(409);
    }

    @Test
    @DisplayName("CA12: Aluno, Responsável e Professor 403, outra organização 404, e nada é gravado")
    void access() throws Exception {
        var s = setup();
        var other = tenant();
        UUID id = create(s, 10, 10, "Recesso");
        int announcements = adminJdbc().queryForObject("select count(*) from announcement where organization_id = ?", Integer.class, s.t().orgId());
        for (Role r : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            AccountPrincipal who = who(s.t(), r);
            assertThat(post(body(TODAY.plusDays(30).toString(), TODAY.plusDays(30).toString(), "VACATION"), who).getStatus()).as(r.name()).isEqualTo(403);
            assertThat(put(id, body(TODAY.plusDays(31).toString(), TODAY.plusDays(31).toString(), "VACATION"), who).getStatus()).as(r.name()).isEqualTo(403);
            assertThat(delete(id, "", who).getStatus()).as(r.name()).isEqualTo(403);
        }
        var foreign = who(other, Role.COORDINATOR);
        assertThat(put(id, body(TODAY.plusDays(31).toString(), TODAY.plusDays(31).toString(), "VACATION"), foreign).getStatus()).isEqualTo(404);
        assertThat(delete(id, "", foreign).getStatus()).isEqualTo(404);
        // issue 1268: a unidade mandada por outra organização é ignorada; o recesso dela fica nela, nunca aqui.
        Map<String, Object> aimed = body(TODAY.plusDays(30).toString(), TODAY.plusDays(30).toString(), "VACATION");
        aimed.put("unitIds", List.of(s.t().unitId().toString()));
        assertThat(body(post(aimed, foreign), 201).get(0).get("unit").get("id").asText()).isEqualTo(other.unitId().toString());
        assertThat(days(s.t())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from announcement where organization_id = ?", Integer.class, s.t().orgId())).isEqualTo(announcements);
        assertThat(send(MockMvcRequestBuilders.post("/api/v1/announcements"), Map.of("targetKind", "UNIT", "unitId", s.t().unitId(), "type", "NO_CLASS_DAY", "title", "x",
                "body", "y", "channels", List.of(), "noClassDayId", id), who(s.t(), Role.COORDINATOR)).getStatus()).isEqualTo(409);
    }
}
