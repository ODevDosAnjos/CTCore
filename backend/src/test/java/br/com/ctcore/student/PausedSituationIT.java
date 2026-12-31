package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.billing.Repricing;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** RN-INA-13, RN-MAT-04, RN-CHK-05 (issue 1277): a situação Pausada nas consultas. A pausa é gravada direto no banco (quem pausa vem na etapa seguinte). */
@Import(PortalClock.class)
class PausedSituationIT extends BlockBase {
    @Autowired Repricing repricing;
    @Autowired MonthlyGeneration generation;

    private UUID pause(Tenant t, UUID student, UUID row, LocalDate returnsOn) {
        status(row, "PAUSED");
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into enrollment_pause (id, organization_id, enrollment_modality_id, student_id, reason, reason_text, starts_on, returns_on, mode, created_at) "
                + "values (?, ?, ?, ?, 'INJURY', 'Joelho', ?, ?, 'NO_CHARGE', ?)", id, t.orgId(), row, student, TODAY, returnsOn, PortalClock.stamp());
        return id;
    }

    private static JsonNode byId(JsonNode items, UUID id) {
        for (JsonNode r : items) if (r.get("id").asText().equals(id.toString())) return r;
        throw new AssertionError(items.toString());
    }

    @Test
    @DisplayName("ativo, senão bloqueado (Inativo), senão pausado: lista, contagens, ficha e verificação da anonimização; outra organização não vê")
    void situations() throws Exception {
        Tenant t = connected(), other = connected();
        UUID paused = adult(t, "pausa@aluno.example"), blocked = adult(t, "bloqueio@aluno.example"), training = adult(t, "ativo@aluno.example");
        Setup only = setup(t, paused, 0);
        pause(t, paused, only.row(), TODAY.plusDays(30));
        pause(t, blocked, setup(t, blocked, 0).row(), TODAY.plusDays(30));
        status(setup(t, blocked, 1).row(), "BLOCKED_MANAGEMENT");
        pause(t, training, setup(t, training, 0).row(), TODAY.plusDays(30));
        setup(t, training, 1);
        AccountPrincipal coordinator = coordinator(t);

        JsonNode list = fetch(coordinator, "/students");
        assertThat(byId(list.get("items"), paused).get("status").asText()).isEqualTo("PAUSED");
        assertThat(byId(list.get("items"), blocked).get("status").asText()).isEqualTo("INACTIVE");
        assertThat(byId(list.get("items"), training).get("status").asText()).isEqualTo("ACTIVE");
        assertThat(byId(list.get("items"), paused).get("modalities")).singleElement().satisfies(m -> {
            assertThat(m.get("paused").asBoolean()).isTrue();
            assertThat(m.get("blocked").asBoolean()).isFalse();
        });
        assertThat(list.get("counts").get("blocked").asInt()).isEqualTo(1);
        assertThat(list.get("counts").get("active").asInt()).isEqualTo(1);
        assertThat(list.get("counts").get("former").asInt()).isZero();
        assertThat(fetch(coordinator, "/students?status=BLOCKED").get("items")).extracting(r -> r.get("id").asText()).containsExactly(blocked.toString());

        JsonNode enrollment = fetch(coordinator, "/students/" + paused + "/enrollment");
        assertThat(enrollment.get("status").asText()).isEqualTo("PAUSED");
        JsonNode row = byId(enrollment.get("modalities"), only.row());
        assertThat(row.get("status").asText()).isEqualTo("PAUSED");
        assertThat(row.get("returnsOn").asText()).isEqualTo(TODAY.plusDays(30).toString());
        assertThat(row.get("pause").get("mode").asText()).isEqualTo("NO_CHARGE");
        assertThat(row.get("pause").get("reason").asText()).isEqualTo("INJURY");
        assertThat(row.get("pause").get("amountCents").isNull()).isTrue();

        assertThat(fetch(coordinator, "/students/" + paused + "/anonymization-check").get("status").asText()).isEqualTo("PAUSED");
        assertThat(fetch(coordinator(other), "/students").get("total").asInt()).isZero();
    }

    @Test
    @DisplayName("RN-CHK-05: na lista da turma a gestão vê a pausa; o Professor recebe o mesmo aviso de quem está bloqueado")
    void simpleList() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "turma@aluno.example");
        Setup setup = setup(t, s, 0);
        pause(t, s, setup.row(), TODAY.plusDays(10));
        AccountPrincipal teacher = who(t, Role.TEACHER);
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", teacher.accountId(), teacher.accountId() + "@prof.example");
        adminJdbc().update("update teacher set account_id = ? where id = (select head_teacher_id from training_class where id = ?)", teacher.accountId(), setup.klass());

        JsonNode management = fetch(coordinator(t), "/students/simple?classId=" + setup.klass()).get(0);
        assertThat(management.get("paused").asBoolean()).isTrue();
        assertThat(management.get("blocked").asBoolean()).isFalse();
        JsonNode neutral = fetch(teacher, "/students/simple?classId=" + setup.klass()).get(0);
        assertThat(neutral.get("paused").asBoolean()).isFalse();
        assertThat(neutral.get("blocked").asBoolean()).isTrue();
        assertThat(neutral.toString()).doesNotContain("INJURY", "Joelho");
    }

    @Test
    @DisplayName("RN-INA-08: carteirinha e moldura do portal dizem Pausado e quando volta, sem o motivo; com outra bloqueada é Inativo")
    void portalShows() throws Exception {
        Tenant t = connected();
        UUID account = account("pausado@portal.example");
        UUID s = student(t, "Aluno Pausado", "1990-01-01", account);
        Setup first = setup(t, s, 0);
        accepted(t, s, account);
        pause(t, s, first.row(), TODAY.plusDays(20));
        AccountPrincipal me = portal(t, account, Role.STUDENT);

        JsonNode card = fetch(me, "/portal/card");
        assertThat(card.get("status").asText()).isEqualTo("PAUSED");
        assertThat(card.get("returnsOn").asText()).isEqualTo(TODAY.plusDays(20).toString());
        assertThat(card.get("modalities")).isEmpty();
        JsonNode shell = fetch(me, "/portal/shell");
        assertThat(shell.get("reduced").asBoolean()).isTrue();
        assertThat(shell.get("pausedUntil").asText()).isEqualTo(TODAY.plusDays(20).toString());
        assertThat(card.toString() + shell).doesNotContain("INJURY", "Joelho");

        status(setup(t, s, 1).row(), "BLOCKED_OVERDUE");
        assertThat(fetch(me, "/portal/card").get("status").asText()).isEqualTo("INACTIVE");
        assertThat(fetch(me, "/portal/card").get("returnsOn").isNull()).isTrue();
        assertThat(fetch(me, "/portal/shell").get("pausedUntil").isNull()).isTrue();
    }

    @Test
    @DisplayName("pausada não gera mensalidade, não é bloqueada por atraso, e o reajuste não toca na mensalidade menor")
    void billing() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "cobranca@aluno.example");
        Setup setup = setup(t, s, 0);
        UUID overdue = charge(t, s, setup.row(), DUE_TO_BLOCK);
        br.com.ctcore.billing.BillingFixtures.monthly(adminJdbc(), overdue, setup.row());
        UUID pause = pause(t, s, setup.row(), TODAY.plusDays(60));
        UUID reduced = charge(t, s, setup.row(), TODAY.plusDays(5));
        br.com.ctcore.billing.BillingFixtures.monthly(adminJdbc(), reduced, setup.row());
        adminJdbc().update("update charge set plan_id = ?, plan_cents = 5000, amount_cents = 5000, pause_id = ? where id = ?", setup.plan(), pause, reduced);
        adminJdbc().update("update enrollment_modality set next_period_start = ?, next_due_on = ? where id = ?", TODAY.plusDays(5), TODAY.plusDays(5), setup.row());

        block(NOW);
        assertThat(situation(setup.row())).isEqualTo("PAUSED");

        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            assertThat(transactions.execute(() -> generation.pendingStudents(t.orgId(), t.unitId()))).isEmpty();
            var result = transactions.execute(() -> repricing.apply(t.orgId(), t.unitId(), setup.plan(), 30000, true, new AuditActor(AuditActor.Type.SYSTEM, null, null), null));
            assertThat(result.adjusted()).isEmpty();
        }
        assertThat(adminJdbc().queryForObject("select amount_cents from charge where id = ?", Long.class, reduced)).isEqualTo(5000L);
    }

    @Test
    @DisplayName("a exportação leva as pausas; o banco só aceita uma pausa aberta, o valor só no menor e não apaga a linha")
    void history() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "historico@aluno.example");
        Setup setup = setup(t, s, 0);
        UUID pause = pause(t, s, setup.row(), TODAY.plusDays(15));
        AccountPrincipal coordinator = coordinator(t);

        JsonNode exported = fetch(coordinator, "/students/" + s + "/data-export").get("students").get(0).get("enrollments").get(0).get("modalities").get(0);
        assertThat(exported.get("status").asText()).isEqualTo("PAUSED");
        assertThat(exported.get("pauses")).singleElement().satisfies(p -> {
            assertThat(p.get("returnsOn").asText()).isEqualTo(TODAY.plusDays(15).toString());
            assertThat(p.get("reasonText").asText()).isEqualTo("Joelho");
        });

        assertThatThrownBy(() -> pause(t, s, setup.row(), TODAY.plusDays(40))).hasMessageContaining("enrollment_pause_open");
        assertThatThrownBy(() -> adminJdbc().update("update enrollment_pause set amount_cents = 100 where id = ?", pause)).hasMessageContaining("violates check constraint");
        assertThat(adminJdbc().queryForList("select grantee from information_schema.role_table_grants where table_name = 'enrollment_pause' "
                + "and privilege_type = 'DELETE' and grantee <> current_user and grantee <> 'PUBLIC'", String.class)).isEmpty();
    }
}
