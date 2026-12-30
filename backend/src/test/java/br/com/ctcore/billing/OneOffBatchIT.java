package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-COB-11, RNF-12, RNF-13, RNF-63 (issue 1279): cobrança avulsa para vários alunos ou uma turma, tudo ou nada e sem duplicar. */
class OneOffBatchIT extends OneOffBatchBase {
    private static final String ADULT = "1990-01-01", MINOR = "2018-01-01";

    private long charges(UUID student) {
        return count("select count(*) from charge where student_id = ? and type = 'ONE_OFF' and status = 'OPEN'", student);
    }

    private List<UUID> students(int size) {
        List<UUID> ids = new ArrayList<>();
        for (int i = 0; i < size; i++) ids.add(UUID.randomUUID());
        return ids;
    }

    @Test
    @DisplayName("RN-COB-11 (T2): vários marcados ganham uma cobrança cada, com o pagador certo, uma auditoria por cobrança e sem tocar a mensalidade")
    void marked() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID adult = enrolled(t, "Ana Alves", ADULT), minor = enrolled(t, "Bia Braga", MINOR);
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        adminJdbc().update("update enrollment_modality set next_charge_ref = date '2099-11-01' where student_id = ?", adult);

        var r = ok(post(body(UUID.randomUUID(), t.unitId(), null, List.of(adult, minor), "  Kimono A2  ", 25000, "2100-02-10"), admin), 201);

        assertThat(r.get("created").asInt()).isEqualTo(2);
        assertThat(r.get("totalCents").asLong()).isEqualTo(50000);
        assertThat(charges(adult)).isEqualTo(1);
        assertThat(charges(minor)).isEqualTo(1);
        var stored = adminJdbc().queryForList("select unit_id, origin, description, amount_cents, due_on, payer_guardian_id, reference_month, enrollment_modality_id, "
                + "created_by_account_id from charge where student_id = ?", minor).get(0);
        assertThat(stored).containsEntry("unit_id", t.unitId()).containsEntry("origin", "MANUAL").containsEntry("description", "Kimono A2")
                .containsEntry("amount_cents", 25000L).containsEntry("payer_guardian_id", guardian).containsEntry("reference_month", null)
                .containsEntry("enrollment_modality_id", null).containsEntry("created_by_account_id", admin.accountId());
        assertThat(stored.get("due_on").toString()).isEqualTo("2100-02-10");
        assertThat(adminJdbc().queryForObject("select payer_guardian_id from charge where student_id = ?", UUID.class, adult)).isNull();
        assertThat(adminJdbc().queryForObject("select next_charge_ref from enrollment_modality where student_id = ?", LocalDate.class, adult)).isEqualTo(LocalDate.parse("2099-11-01"));
        var audits = adminJdbc().queryForList("select actor_id, actor_profile, unit_id, entity_type, after_data::text as after from audit_log "
                + "where organization_id = ? and action = 'charge.created'", t.orgId());
        assertThat(audits).hasSize(2).allSatisfy(a -> {
            assertThat(a).containsEntry("actor_id", admin.accountId()).containsEntry("actor_profile", "ADMINISTRATOR").containsEntry("unit_id", t.unitId())
                    .containsEntry("entity_type", "charge");
            assertThat((String) a.get("after")).contains("ONE_OFF", "MANUAL", "25000", "2100-02-10", "Kimono A2");
        });
    }

    @Test
    @DisplayName("RN-COB-11 (T2): da turma entram quem a tem como principal ou como outro horário; o Coordenador cria")
    void wholeClass() throws Exception {
        Tenant t = tenant();
        Klass klass = klass(t, t.unitId());
        UUID main = member(t, klass, "Ana Alves", ADULT, "ACTIVE", true), other = member(t, klass, "Caio Costa", ADULT, "ACTIVE", false);

        var r = ok(post(body(UUID.randomUUID(), t.unitId(), klass.id(), main, other), account(t, Role.COORDINATOR)), 201);

        assertThat(r.get("created").asInt()).isEqualTo(2);
        assertThat(charges(main) + charges(other)).isEqualTo(2);
    }

    @Test
    @DisplayName("RNF-63 (T2): 100 marcados passam e 101 não; 200 de uma turma passam e 201 não")
    void limits() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Klass klass = klass(t, t.unitId());
        List<UUID> members = new ArrayList<>();
        for (int i = 0; i < 200; i++) members.add(member(t, klass, "Aluno " + i, ADULT, "ACTIVE", true));

        var tooMany = ok(post(body(UUID.randomUUID(), t.unitId(), null, students(101), "Exame", 100, BillingFixtures.FAR_DUE), admin), 400);
        assertThat(tooMany.get("fields").get(0).get("field").asText()).isEqualTo("studentIds");
        assertThat(tooMany.get("fields").get(0).get("message").asText()).isEqualTo("de 1 a 100, sem repetir");
        assertThat(ok(post(body(UUID.randomUUID(), t.unitId(), klass.id(), students(201), "Exame", 100, BillingFixtures.FAR_DUE), admin), 400)
                .get("fields").get(0).get("message").asText()).isEqualTo("de 1 a 200, sem repetir");
        nothingStored();

        assertThat(ok(post(body(UUID.randomUUID(), t.unitId(), null, members.subList(0, 100), "Exame", 100, BillingFixtures.FAR_DUE), admin), 201)
                .get("created").asInt()).isEqualTo(100);
        assertThat(ok(post(body(UUID.randomUUID(), t.unitId(), klass.id(), members, "Exame", 10_000_000, BillingFixtures.FAR_DUE), admin), 201)
                .get("totalCents").asLong()).isEqualTo(2_000_000_000L);
        assertThat(count("select count(*) from charge")).isEqualTo(300);
    }

    @Test
    @DisplayName("RN-COB-11 (T2): requestId, unidade, descrição, valor, vencimento e lista inválidos são 400 sem gravar")
    void validation() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = enrolled(t, "Ana Alves", ADULT), request = UUID.randomUUID();
        List<UUID> one = List.of(s);
        String[][] bad = {
                {"requestId", body(null, t.unitId(), null, one, "Ok", 100, "2100-01-10")},
                {"unitId", body(request, null, null, one, "Ok", 100, "2100-01-10")},
                {"description", body(request, t.unitId(), null, one, "   ", 100, "2100-01-10")},
                {"description", body(request, t.unitId(), null, one, "x".repeat(81), 100, "2100-01-10")},
                {"amountCents", body(request, t.unitId(), null, one, "Ok", 0, "2100-01-10")},
                {"amountCents", body(request, t.unitId(), null, one, "Ok", 10_000_001, "2100-01-10")},
                {"amountCents", body(request, t.unitId(), null, one, "Ok", null, "2100-01-10")},
                {"dueOn", body(request, t.unitId(), null, one, "Ok", 100, null)},
                {"dueOn", body(request, t.unitId(), null, one, "Ok", 100, "31/12")},
                {"dueOn", body(request, t.unitId(), null, one, "Ok", 100, "2000-01-01")},
                {"studentIds", body(request, t.unitId(), null, null, "Ok", 100, "2100-01-10")},
                {"studentIds", body(request, t.unitId(), null, List.of(), "Ok", 100, "2100-01-10")},
                {"studentIds", body(request, t.unitId(), null, List.of(s, s), "Ok", 100, "2100-01-10")},
                {"studentIds", body(request, t.unitId(), null, Collections.singletonList(null), "Ok", 100, "2100-01-10")}};
        for (String[] b : bad) {
            var r = ok(post(b[1], admin), 400);
            assertThat(r.get("fields").get(0).get("field").asText()).as(b[1]).isEqualTo(b[0]);
        }
        nothingStored();
    }

    @Test
    @DisplayName("RNF-13 (T3): um problema no meio da lista não grava nada; vêm todas as falhas, e quem não tem matrícula na unidade vai sem nome")
    void allOrNothing() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID fine = enrolled(t, "Ana Alves", ADULT), alone = enrolled(t, "Bia Braga", MINOR);
        BillingFixtures.guardian(adminJdbc(), t.orgId(), alone, false);
        UUID stranger = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Nome Que Nao Sai", ADULT);
        UUID request = UUID.randomUUID();

        var unprocessable = post(body(request, t.unitId(), null, fine, alone, stranger), admin);
        var r = ok(unprocessable, 422);
        assertThat(r.get("code").asText()).isEqualTo("UNPROCESSABLE");
        assertThat(r.get("fields")).hasSize(2);
        assertThat(r.get("fields").get(0).get("field").asText()).isEqualTo("studentIds[1]");
        assertThat(r.get("fields").get(0).get("message").asText()).isEqualTo("Bia Braga: menor sem responsável financeiro");
        assertThat(r.get("fields").get(1).get("field").asText()).isEqualTo("studentIds[2]");
        assertThat(r.get("fields").get(1).get("message").asText()).isEqualTo("aluno sem matrícula nesta academia");
        assertThat(unprocessable.getContentAsString()).doesNotContain("Nome Que Nao Sai");
        nothingStored();

        UUID gone = enrolled(t, "Cadastro Apagado", ADULT);
        adminJdbc().update("update student set anonymized_at = now() where id = ?", gone);
        var conflict = post(body(request, t.unitId(), null, fine, gone, alone), admin);
        var c = ok(conflict, 409);
        assertThat(c.get("code").asText()).isEqualTo("CONFLICT");
        assertThat(c.get("fields")).hasSize(2);
        assertThat(c.get("fields").get(0).get("message").asText()).isEqualTo("cadastro anonimizado");
        assertThat(conflict.getContentAsString()).doesNotContain("Cadastro Apagado");
        nothingStored();
    }

    @Test
    @DisplayName("RNF-12 (T4): o mesmo pedido, até com a lista em outra ordem, é repetição; corpo diferente é 409; corrigido depois da recusa funciona")
    void idempotent() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID a = enrolled(t, "Ana Alves", ADULT), b = enrolled(t, "Caio Costa", ADULT), alone = enrolled(t, "Bia Braga", MINOR);
        UUID request = UUID.randomUUID();
        ok(post(body(request, t.unitId(), null, a, b, alone), admin), 422);

        var first = ok(post(body(request, t.unitId(), null, a, b), admin), 201);
        var again = ok(post(body(request, t.unitId(), null, a, b), admin), 200);
        var reordered = ok(post(body(request, t.unitId(), null, b, a), admin), 200);
        assertThat(again).isEqualTo(first);
        assertThat(reordered).isEqualTo(first);
        var changed = ok(post(body(request, t.unitId(), null, a), admin), 409);
        assertThat(changed.get("fields")).isEmpty();
        ok(post(body(request, t.unitId(), null, List.of(a, b), "Exame de faixa", 12001, BillingFixtures.FAR_DUE), admin), 409);
        ok(post(body(request, t.unitId(), null, List.of(a, b), "Outro", 12000, BillingFixtures.FAR_DUE), admin), 409);
        ok(post(body(request, t.unitId(), null, a, b), account(t, Role.ADMINISTRATOR)), 409);
        assertThat(count("select count(*) from charge")).isEqualTo(2);
        assertThat(audits(t, "charge.created")).isEqualTo(2);

        String parallel = body(UUID.randomUUID(), t.unitId(), null, a, b);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> call = () -> post(parallel, admin).getStatus();
            var x = pool.submit(call);
            var y = pool.submit(call);
            assertThat(List.of(x.get(), y.get())).containsExactlyInAnyOrder(200, 201);
        } finally {
            pool.shutdownNow();
        }
        assertThat(count("select count(*) from charge")).isEqualTo(4);
        assertThat(audits(t, "charge.created")).isEqualTo(4);
    }

    @Test
    @DisplayName("RN-COB-11 (T5): quem saiu da turma ou foi bloqueado derruba o lote, com o nome; quem entrou depois não é cobrado")
    void classChanged() throws Exception {
        Tenant t = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        Klass klass = klass(t, t.unitId());
        UUID stays = member(t, klass, "Ana Alves", ADULT, "ACTIVE", true);
        UUID blocked = member(t, klass, "Bia Braga", ADULT, "BLOCKED_OVERDUE", true);
        UUID left = member(t, klass, "Caio Costa", ADULT, "ENDED", true);
        UUID later = member(t, klass, "Davi Dias", ADULT, "ACTIVE", true);

        var r = ok(post(body(UUID.randomUUID(), t.unitId(), klass.id(), stays, blocked, left), admin), 409);
        assertThat(r.get("fields")).hasSize(2);
        assertThat(r.get("fields").get(0).get("message").asText()).isEqualTo("Bia Braga: não está mais nesta turma");
        assertThat(r.get("fields").get(1).get("field").asText()).isEqualTo("studentIds[2]");
        assertThat(r.get("fields").get(1).get("message").asText()).isEqualTo("Caio Costa: não está mais nesta turma");
        nothingStored();

        assertThat(ok(post(body(UUID.randomUUID(), t.unitId(), klass.id(), stays), admin), 201).get("created").asInt()).isEqualTo(1);
        assertThat(charges(later)).isZero();
    }

    @Test
    @DisplayName("RN-COB-11 (T5): turma inexistente, de outra organização ou de outra unidade é 404")
    void unknownClass() throws Exception {
        Tenant t = tenant(), other = tenant();
        var admin = account(t, Role.ADMINISTRATOR);
        UUID s = enrolled(t, "Ana Alves", ADULT), unit = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, 'Outra', ?, true)", unit, t.orgId(), "u" + unit.toString().substring(0, 12));
        UUID elsewhere = klass(t, unit).id(), theirs = klass(other, other.unitId()).id();

        for (UUID classId : new UUID[] {UUID.randomUUID(), elsewhere, theirs}) ok(post(body(UUID.randomUUID(), t.unitId(), classId, s), admin), 404);
        nothingStored();
    }
}
