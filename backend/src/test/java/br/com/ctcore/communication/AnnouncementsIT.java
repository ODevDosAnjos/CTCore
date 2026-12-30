package br.com.ctcore.communication;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-COM-01 (#81): lista, filtros, escopo por perfil, leituras e cancelamento. */
class AnnouncementsIT extends AnnouncementBase {
    @Test
    @DisplayName("CA1: ordem da data mais recente para a mais antiga, destino nomeado, autor, situação, recipients e reads; o agendado traz recipients nulo e reads 0")
    void list() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID teacher = teacher(t, null);
        UUID klass = klass(t, "Turma Sintetica", teacher);
        announcement(t, coordinator, "CLASS", t.unitId(), klass, "CANCELED_CLASS", "Antigo", null, "2026-10-01T15:00:00Z");
        UUID recent = sentToUnit(t, coordinator, "Recente", "2026-10-05T15:00:00Z");
        scheduledToUnit(t, coordinator, "Futuro");
        UUID student = student(t, "1990-01-01");
        adminJdbc().update("insert into announcement_read (organization_id, announcement_id, student_id, account_id) values (?, ?, ?, ?)", t.orgId(), recent, student, coordinator.accountId());

        JsonNode body = ok(send(HttpMethod.GET, "/announcements", coordinator), 200);
        assertThat(body.get("total").asInt()).isEqualTo(3);
        JsonNode items = body.get("items");
        assertThat(items.get(0).get("title").asText()).isEqualTo("Futuro");
        assertThat(items.get(0).get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(items.get(0).get("recipients").isNull()).isTrue();
        assertThat(items.get(0).get("reads").asInt()).isZero();
        assertThat(items.get(1).get("status").asText()).isEqualTo("SENT");
        assertThat(items.get(1).get("recipients").asInt()).isEqualTo(7);
        assertThat(items.get(1).get("reads").asInt()).isEqualTo(1);
        assertThat(items.get(1).get("author").asText()).isEqualTo("Autora Sintética");
        assertThat(items.get(1).get("target").get("kind").asText()).isEqualTo("UNIT");
        assertThat(items.get(1).get("target").get("name").asText()).isEqualTo("Unit");
        assertThat(items.get(2).get("target").get("kind").asText()).isEqualTo("CLASS");
        assertThat(items.get(2).get("target").get("name").asText()).isEqualTo("Turma Sintetica");
        assertThat(items.get(2).get("type").asText()).isEqualTo("CANCELED_CLASS");
        assertThat(titles("?sort=title,asc", coordinator)).containsExactly("Antigo", "Futuro", "Recente");
        assertThat(titles("?sort=type,asc&size=25", coordinator).get(0)).isEqualTo("Antigo");
        assertThat(send(HttpMethod.GET, "/announcements?sort=body,asc", coordinator).getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("RNF-51: tipo, turma e unidade em lista (OU, sem repetir), ordem pela criação, período e 50 valores; fora do alcance some")
    void multiFilters() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID second = secondUnit(t);
        UUID teacher = teacher(t, null);
        UUID klass = klass(t, "Turma Sintetica", teacher);
        announcement(t, coordinator, "CLASS", t.unitId(), klass, "CANCELED_CLASS", "Primeiro", null, "2026-10-01T15:00:00Z");
        announcement(t, coordinator, "UNIT", second, null, "GENERAL", "Segundo", null, "2026-10-09T15:00:00Z");
        announcement(t, coordinator, "UNIT", t.unitId(), null, "NO_CLASS_DAY", "Terceiro", null, "2026-10-05T15:00:00Z");
        // D3: sem ordem, o último criado vem primeiro, qualquer que seja a data de envio
        assertThat(titles("", coordinator)).containsExactly("Terceiro", "Segundo", "Primeiro");
        assertThat(titles("?type=CANCELED_CLASS,GENERAL", coordinator)).containsExactly("Segundo", "Primeiro");
        assertThat(titles("?type=CANCELED_CLASS,GENERAL&unitId=" + second + "," + t.unitId() + "&classId=" + klass + "," + UUID.randomUUID(), coordinator)).containsExactly("Primeiro");
        assertThat(titles("?unitId=" + second + "," + t.unitId(), coordinator)).hasSize(3);
        // R4: período pelo envio, até 366 dias
        assertThat(titles("?from=2026-10-02&to=2026-10-06", coordinator)).containsExactly("Terceiro");
        assertThat(send(HttpMethod.GET, "/announcements?from=2026-10-06&to=2026-10-02", coordinator).getStatus()).isEqualTo(400);
        assertThat(send(HttpMethod.GET, "/announcements?from=2025-01-01&to=2026-12-31", coordinator).getStatus()).isEqualTo(400);
        assertThat(send(HttpMethod.GET, "/announcements?type=NOPE,GENERAL", coordinator).getStatus()).isEqualTo(400);
        String many = String.join(",", java.util.stream.Stream.generate(() -> UUID.randomUUID().toString()).limit(51).toList());
        assertThat(send(HttpMethod.GET, "/announcements?classId=" + many, coordinator).getStatus()).isEqualTo(400);
        // R3, R17: unidade fora do alcance do Administrador some do resultado, sem erro; unidade de outra organização é 404
        AccountPrincipal admin = accountIn(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(titles("?unitId=" + second + "," + t.unitId() + "&sort=date,desc", admin)).containsExactly("Terceiro", "Primeiro");
        assertThat(titles("?unitId=" + second, admin)).isEmpty();
        assertThat(send(HttpMethod.GET, "/announcements?unitId=" + tenant().unitId(), coordinator).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA4 e CA6: pinnedUntil em ISO ou nulo; estimatedRecipients só no agendado (pessoas que receberiam hoje) e nulo no enviado")
    void pinnedAndEstimate() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID teacher = teacher(t, null), klass = klass(t, "Turma Estimada", teacher);
        enrolled(t, klass, teacher, "1990-01-01", "a@example.test", "ACTIVE");
        enrolled(t, klass, teacher, "1991-01-01", "b@example.test", "ACTIVE");
        UUID scheduled = announcement(t, coordinator, "CLASS", t.unitId(), klass, "GENERAL", "Agendado", "2099-01-01T12:00:00Z", null);
        UUID sent = sentToUnit(t, coordinator, "Enviado", "2026-10-05T15:00:00Z");
        adminJdbc().update("update announcement set pinned_until = date '2026-10-17' where id = ?", sent);

        JsonNode items = ok(send(HttpMethod.GET, "/announcements?sort=date,desc", coordinator), 200).get("items");
        assertThat(items.get(0).get("title").asText()).isEqualTo("Agendado");
        assertThat(items.get(0).get("estimatedRecipients").asInt()).isEqualTo(2);
        assertThat(items.get(0).get("pinnedUntil").isNull()).isTrue();
        assertThat(items.get(1).get("estimatedRecipients").isNull()).isTrue();
        assertThat(items.get(1).get("pinnedUntil").asText()).isEqualTo("2026-10-17");
        assertThat(scheduled).isNotNull();
    }

    @Test
    @DisplayName("CA2: filtros por tipo, turma e período no fuso da unidade (inclusive nos extremos); to antes de from e tipo inválido dão 400")
    void filters() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID klass = klass(t, "Turma Filtro", teacher(t, null));
        // 2026-10-10T02:00Z é 09/10 23:00 em São Paulo; 2026-10-10T03:00Z é 10/10 00:00.
        announcement(t, coordinator, "CLASS", t.unitId(), klass, "CANCELED_CLASS", "A", null, "2026-10-10T02:00:00Z");
        sentToUnit(t, coordinator, "B", "2026-10-10T03:00:00Z");
        sentToUnit(t, coordinator, "C", "2026-10-11T02:59:00Z");
        sentToUnit(t, coordinator, "D", "2026-10-11T03:00:00Z");

        assertThat(titles("?type=CANCELED_CLASS", coordinator)).containsExactly("A");
        assertThat(titles("?classId=" + klass, coordinator)).containsExactly("A");
        assertThat(titles("?from=2026-10-10&to=2026-10-10", coordinator)).containsExactly("C", "B");
        assertThat(titles("?from=2026-10-09&to=2026-10-09", coordinator)).containsExactly("A");
        assertThat(titles("?from=2026-10-11", coordinator)).containsExactly("D");
        assertThat(titles("?to=2026-10-09", coordinator)).containsExactly("A");
        assertThat(titles("?type=GENERAL&from=2026-10-10&to=2026-10-10", coordinator)).containsExactly("C", "B");
        assertThat(titles("?type=GENERAL&classId=" + klass, coordinator)).isEmpty();
        assertThat(send(HttpMethod.GET, "/announcements?from=2026-10-11&to=2026-10-10", coordinator).getStatus()).isEqualTo(400);
        assertThat(send(HttpMethod.GET, "/announcements?from=ontem", coordinator).getStatus()).isEqualTo(400);
        assertThat(send(HttpMethod.GET, "/announcements?type=INVALID", coordinator).getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("CA3: unitId de outra organização dá 404; Administrador com unidade fora do alcance recebe lista vazia; unitId filtra")
    void unitFilter() throws Exception {
        Tenant t = tenant(), other = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID second = secondUnit(t);
        sentToUnit(t, coordinator, "Na primeira", "2026-10-05T15:00:00Z");
        announcement(t, coordinator, "UNIT", second, null, "GENERAL", "Na segunda", null, "2026-10-05T15:00:00Z");
        assertThat(send(HttpMethod.GET, "/announcements?unitId=" + other.unitId(), coordinator).getStatus()).isEqualTo(404);
        assertThat(titles("?unitId=" + second, coordinator)).containsExactly("Na segunda");
        AccountPrincipal admin = accountIn(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(titles("?unitId=" + second, admin)).isEmpty();
        assertThat(titles("?unitId=" + t.unitId(), admin)).containsExactly("Na primeira");
        assertThat(titles("", accountIn(t, Role.ADMINISTRATOR))).isEmpty();
    }

    @Test
    @DisplayName("CA4: o Coordenador vê tudo; o Administrador os das unidades dele e os da academia inteira; sem unidade no vínculo, nada")
    void administratorReach() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID second = secondUnit(t);
        sentToUnit(t, coordinator, "Unidade 1", "2026-10-05T15:00:00Z");
        announcement(t, coordinator, "UNIT", second, null, "GENERAL", "Unidade 2", null, "2026-10-04T15:00:00Z");
        announcement(t, coordinator, "ORGANIZATION", null, null, "GENERAL", "Todas", null, "2026-10-03T15:00:00Z");
        assertThat(titles("?sort=date,desc", coordinator)).containsExactly("Unidade 1", "Unidade 2", "Todas");
        assertThat(ok(send(HttpMethod.GET, "/announcements?sort=date,desc", coordinator), 200).get("items").get(2).get("target").get("name").isNull()).isTrue();
        assertThat(titles("?sort=date,desc", accountIn(t, Role.ADMINISTRATOR, t.unitId()))).containsExactly("Unidade 1", "Todas");
        assertThat(titles("?sort=date,desc", accountIn(t, Role.ADMINISTRATOR, second))).containsExactly("Unidade 2", "Todas");
        assertThat(titles("", accountIn(t, Role.ADMINISTRATOR))).isEmpty();
    }

    @Test
    @DisplayName("CA5: o Professor lê o da turma dele (titular ou auxiliar) e o que enviou, não o da turma de outro, com a posição 0 ligada ou não (issue 904, RN-COM-01)")
    void teacherScope() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        AccountPrincipal teacher = account(t, Role.TEACHER);
        UUID me = teacher(t, teacher), another = teacher(t, null);
        UUID mine = klass(t, "Minha Turma", me), theirs = klass(t, "Turma Alheia", another), assisted = klass(t, "Turma Auxiliar", another);
        adminJdbc().update("insert into training_class_assistant (organization_id, class_id, teacher_id) values (?, ?, ?)", t.orgId(), assisted, me);
        announcement(t, coordinator, "CLASS", t.unitId(), mine, "GENERAL", "Da minha turma", null, "2026-10-05T15:00:00Z");
        announcement(t, coordinator, "CLASS", t.unitId(), theirs, "GENERAL", "Da turma alheia", null, "2026-10-05T14:00:00Z");
        announcement(t, coordinator, "CLASS", t.unitId(), assisted, "GENERAL", "Da turma auxiliar", null, "2026-10-05T13:00:00Z");
        sentToUnit(t, teacher, "Enviado por mim", "2026-10-05T12:00:00Z");
        sentToUnit(t, coordinator, "Da unidade", "2026-10-05T11:00:00Z");
        assertThat(titles("?sort=date,desc", teacher)).containsExactly("Da minha turma", "Da turma auxiliar", "Enviado por mim");
        assertThat(titles("?classId=" + theirs, teacher)).isEmpty();
        // 1188 (RN-COM-01): o agendado, mesmo criado por ele, só aparece depois de enviado.
        scheduledToUnit(t, teacher, "Agendado por mim");
        assertThat(ok(send(HttpMethod.GET, "/announcements", teacher), 200).get("items")).hasSize(3).noneMatch(i -> i.get("editable").asBoolean());
        adminJdbc().update("delete from announcement where organization_id = ? and title = 'Agendado por mim'", t.orgId());
        adminJdbc().update("update unit_settings set teacher_permissions = '{false,true,true,true,false}' where unit_id = ?", t.unitId());
        assertThat(titles("?sort=date,desc", teacher)).containsExactly("Da minha turma", "Da turma auxiliar", "Enviado por mim");
    }

    @Test
    @DisplayName("CA7: reads conta alunos distintos; dois responsáveis do mesmo menor contam uma vez e a unicidade impede a segunda leitura")
    void reads() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID id = sentToUnit(t, coordinator, "Lido", "2026-10-05T15:00:00Z");
        UUID minor = student(t, "2018-01-01"), adult = student(t, "1990-01-01");
        UUID g1 = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true), g2 = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, false);
        UUID a1 = adminJdbc().queryForObject("select account_id from guardian where id = ?", UUID.class, g1);
        UUID a2 = adminJdbc().queryForObject("select account_id from guardian where id = ?", UUID.class, g2);
        String read = "insert into announcement_read (organization_id, announcement_id, student_id, account_id) values (?, ?, ?, ?)";
        adminJdbc().update(read, t.orgId(), id, minor, a1);
        try {
            adminJdbc().update(read, t.orgId(), id, minor, a2);
        } catch (org.springframework.dao.DuplicateKeyException expected) {
            // a leitura do segundo responsável não cria linha
        }
        adminJdbc().update(read, t.orgId(), id, adult, coordinator.accountId());
        assertThat(ok(send(HttpMethod.GET, "/announcements", coordinator), 200).get("items").get(0).get("reads").asInt()).isEqualTo(2);
    }

    @Test
    @DisplayName("CA8: o Administrador cancela o agendado: 204, some da lista, auditoria com título e destino, nada mais muda; repetir dá 404")
    void cancel() throws Exception {
        Tenant t = tenant();
        AccountPrincipal admin = accountIn(t, Role.ADMINISTRATOR, t.unitId());
        UUID id = scheduledToUnit(t, admin, "Cancelar este");
        UUID kept = scheduledToUnit(t, admin, "Manter este");
        assertThat(send(HttpMethod.DELETE, "/announcements/" + id, admin).getStatus()).isEqualTo(204);
        assertThat(titles("", admin)).containsExactly("Manter este");
        assertThat(count("select count(*) from announcement where id = ?", kept)).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'announcement.cancel'", t.orgId())).isEqualTo(1);
        String before = adminJdbc().queryForObject("select before_data::text from audit_log where organization_id = ? and action = 'announcement.cancel'", String.class, t.orgId());
        assertThat(before).contains("Cancelar este").contains("UNIT:Unit");
        assertThat(send(HttpMethod.DELETE, "/announcements/" + id, admin).getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("CA9: o comunicado enviado não é cancelado: 409 ANNOUNCEMENT_ALREADY_SENT e a linha continua igual")
    void alreadySent() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        UUID id = sentToUnit(t, coordinator, "Enviado", "2026-10-05T15:00:00Z");
        var response = send(HttpMethod.DELETE, "/announcements/" + id, coordinator);
        assertThat(ok(response, 409).get("code").asText()).isEqualTo("ANNOUNCEMENT_ALREADY_SENT");
        assertThat(count("select count(*) from announcement where id = ? and sent_at is not null", id)).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'announcement.cancel'", t.orgId())).isZero();
    }

    @Test
    @DisplayName("CA10: o Professor não cancela nem o agendado dele (403, issue 904); Administrador de outra unidade ou sem unidade: 403; o da academia inteira o Administrador cancela")
    void cancelScope() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        AccountPrincipal teacher = account(t, Role.TEACHER);
        UUID klass = klass(t, "Turma do Prof", teacher(t, teacher));
        UUID others = announcement(t, coordinator, "CLASS", t.unitId(), klass, "GENERAL", "De outro", "2099-01-01T12:00:00Z", null);
        UUID own = announcement(t, teacher, "CLASS", t.unitId(), klass, "GENERAL", "Meu", "2099-01-01T12:00:00Z", null);
        UUID all = announcement(t, coordinator, "ORGANIZATION", null, null, "GENERAL", "Todas", "2099-01-01T12:00:00Z", null);
        assertThat(send(HttpMethod.DELETE, "/announcements/" + others, teacher).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.DELETE, "/announcements/" + all, accountIn(t, Role.ADMINISTRATOR)).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.DELETE, "/announcements/" + others, accountIn(t, Role.ADMINISTRATOR, secondUnit(t))).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.DELETE, "/announcements/" + own, teacher).getStatus()).isEqualTo(403);
        adminJdbc().update("update unit_settings set teacher_permissions = '{false,true,true,true,false}' where unit_id = ?", t.unitId());
        assertThat(send(HttpMethod.DELETE, "/announcements/" + own, teacher).getStatus()).isEqualTo(403);
        assertThat(send(HttpMethod.DELETE, "/announcements/" + own, coordinator).getStatus()).isEqualTo(204);
        assertThat(send(HttpMethod.DELETE, "/announcements/" + all, accountIn(t, Role.ADMINISTRATOR, t.unitId())).getStatus()).isEqualTo(204);
        assertThat(count("select count(*) from announcement")).isEqualTo(1);
    }

    @Test
    @DisplayName("#82 CA21: comunicado CLASSES traz o nome das duas turmas, o filtro por qualquer uma o encontra e o Professor titular de uma delas o vê; o de outra turma não")
    void classes() throws Exception {
        Tenant t = tenant();
        AccountPrincipal coordinator = account(t, Role.COORDINATOR);
        AccountPrincipal first = account(t, Role.TEACHER), stranger = account(t, Role.TEACHER);
        UUID one = klass(t, "Turma Um", teacher(t, first)), two = klass(t, "Turma Dois", teacher(t, null));
        teacher(t, stranger);
        UUID id = announcement(t, coordinator, "CLASSES", t.unitId(), null, "NO_CLASS_DAY", "Sem aula", null, "2026-10-05T15:00:00Z");
        for (UUID k : new UUID[] {one, two}) {
            adminJdbc().update("insert into announcement_class (organization_id, announcement_id, class_id) values (?, ?, ?)", t.orgId(), id, k);
        }
        JsonNode item = ok(send(HttpMethod.GET, "/announcements", coordinator), 200).get("items").get(0);
        assertThat(item.get("target").get("kind").asText()).isEqualTo("CLASSES");
        assertThat(item.get("target").get("name").asText()).isEqualTo("Turma Dois, Turma Um");
        assertThat(item.get("target").get("id").isNull()).isTrue();
        assertThat(titles("?classId=" + one, coordinator)).containsExactly("Sem aula");
        assertThat(titles("?classId=" + two, coordinator)).containsExactly("Sem aula");
        assertThat(titles("?classId=" + UUID.randomUUID(), coordinator)).isEmpty();
        assertThat(titles("", first)).containsExactly("Sem aula");
        assertThat(titles("", stranger)).isEmpty();
    }

    @Test
    @DisplayName("Issue 658 CA5, CA11: authorId (OU) e modalityId (destino na modalidade e turmas da modalidade); tipos EXTRA_CLASS e OTHER; valor inválido ou mais de 50 é 400")
    void authorAndModality() throws Exception {
        Tenant t = tenant();
        AccountPrincipal a = account(t, Role.COORDINATOR), b = account(t, Role.COORDINATOR), c = account(t, Role.COORDINATOR);
        UUID jiu = modality(t);
        UUID judo = adminJdbc().queryForObject("select id from modality where name = 'Judô'", UUID.class);
        UUID teacher = teacher(t, null);
        UUID jiuClass = klass(t, "Turma Jiu", teacher);
        UUID judoClass = UUID.randomUUID();
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, 'Turma Judo', ?, ?, ?, 'ACTIVE')",
                judoClass, t.orgId(), t.unitId(), "turma judo " + judoClass, judo, teacher);
        announcement(t, a, "CLASS", t.unitId(), jiuClass, "EXTRA_CLASS", "Da A na turma Jiu", null, "2026-10-01T15:00:00Z");
        announcement(t, b, "CLASS", t.unitId(), judoClass, "OTHER", "Da B na turma Judo", null, "2026-10-02T15:00:00Z");
        UUID mod = announcement(t, c, "UNIT", t.unitId(), null, "GENERAL", "Da C na modalidade Jiu", null, "2026-10-03T15:00:00Z");
        adminJdbc().update("update announcement set target_kind = 'MODALITY', modality_id = ? where id = ?", jiu, mod);
        UUID classes = announcement(t, a, "UNIT", t.unitId(), null, "NO_CLASS_DAY", "Da A nas turmas Judo", null, "2026-10-04T15:00:00Z");
        adminJdbc().update("update announcement set target_kind = 'CLASSES' where id = ?", classes);
        adminJdbc().update("insert into announcement_class (organization_id, announcement_id, class_id) values (?, ?, ?)", t.orgId(), classes, judoClass);

        assertThat(titles("?authorId=" + a.accountId(), a)).containsExactly("Da A nas turmas Judo", "Da A na turma Jiu");
        assertThat(titles("?authorId=" + a.accountId() + "," + b.accountId(), a)).hasSize(3);
        assertThat(titles("?modalityId=" + jiu, a)).containsExactly("Da C na modalidade Jiu", "Da A na turma Jiu");
        assertThat(titles("?modalityId=" + judo, a)).containsExactly("Da A nas turmas Judo", "Da B na turma Judo");
        assertThat(titles("?modalityId=" + judo + "&authorId=" + b.accountId(), a)).containsExactly("Da B na turma Judo");
        assertThat(titles("?type=EXTRA_CLASS,OTHER", a)).containsExactly("Da B na turma Judo", "Da A na turma Jiu");
        String many = String.join(",", java.util.stream.Stream.generate(() -> UUID.randomUUID().toString()).limit(51).toList());
        for (String bad : new String[] {"authorId=nope", "modalityId=nope", "authorId=" + many, "modalityId=" + many}) {
            assertThat(send(HttpMethod.GET, "/announcements?" + bad, a).getStatus()).as(bad).isEqualTo(400);
        }
    }

    @Test
    @DisplayName("Issue 657 CA15: o aviso automático (sem autor) aparece na lista com autor nulo (a tela mostra \"Sistema\"); o filtro de autores não o lista nem quebra")
    void systemAuthor() throws Exception {
        Tenant t = tenant();
        AccountPrincipal a = account(t, Role.COORDINATOR);
        sentToUnit(t, a, "Da A", "2026-10-01T15:00:00Z");
        UUID system = sentToUnit(t, a, "Do Sistema", "2026-10-02T15:00:00Z");
        adminJdbc().update("update announcement set author_account_id = null where id = ?", system);

        JsonNode items = ok(send(HttpMethod.GET, "/announcements", a), 200).get("items");
        assertThat(items).hasSize(2);
        assertThat(items.get(0).get("title").asText()).isEqualTo("Do Sistema");
        assertThat(items.get(0).get("author").isNull()).isTrue();
        assertThat(titles("?authorId=" + a.accountId(), a)).containsExactly("Da A");
        assertThat(ok(send(HttpMethod.GET, "/announcements/authors", a), 200).get("items").findValuesAsText("id")).containsExactly(a.accountId().toString());
    }
}
