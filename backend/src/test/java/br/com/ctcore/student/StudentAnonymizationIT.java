package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.storage.FileStorage;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-LGP-04 (RN-LGP-05, RN-LGP-06): anonimizar aluno pela ficha, com banco real. */
class StudentAnonymizationIT extends StudentAnonymizationBase {
    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.billing.PayLinks payLinks;
    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    @org.springframework.beans.factory.annotation.Autowired java.time.Clock clock;
    @Autowired FileStorage storage;
    @Autowired MajorityNoticeJob majority;

    @Test
    @DisplayName("CA1, CA2, CA10, CA11: anonimiza o ex-aluno, guarda o financeiro, apaga foto e rascunho, conclui o pedido do portal e audita sem dado pessoal")
    void anonymizes() throws Exception {
        Tenant t = tenant();
        UUID account = account("aluno@pad.example");
        UUID student = former(t, account);
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            storage.put("student-anon.png", new byte[] {(byte) 0x89, 'P', 'N', 'G', 1}, "image/png");
        }
        adminJdbc().update("update student set photo = 'student-anon.png', cpf = '52998224725', email = 'aluno@pad.example', phone = '11999990000', gender = 'MALE', "
                + "emergency_name = 'Mae', emergency_relationship = 'Mãe', emergency_phone = '11911112222', complement = 'Ap 1' where id = ?", student);
        adminJdbc().update("insert into enrollment_draft (organization_id, cpf, step, data, updated_at, updated_by) values (?, '52998224725', 'STUDENT', '{}'::jsonb, now(), ?)", t.orgId(), account);
        UUID row = adminJdbc().queryForObject("select id from enrollment_modality where student_id = ?", UUID.class, student);
        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, reason, note, requested_by_account_id, ip, response) "
                + "values (?, ?, ?, ?, 'CLOSURE', ?, 'OTHER', 'Detalhe pessoal', ?, '127.0.0.1', 'Resposta com nome')", UUID.randomUUID(), t.orgId(), student, t.unitId(), row, account);
        adminJdbc().update("insert into account_deletion_request (id, organization_id, account_id, due_at) values (?, ?, ?, now() + interval '15 days')", UUID.randomUUID(), t.orgId(), account);
        // RN-INA-13 (issue 1277): o motivo de uma pausa antiga pode ser dado de saúde.
        adminJdbc().update("insert into enrollment_pause (id, organization_id, enrollment_modality_id, student_id, reason, reason_text, starts_on, returns_on, mode, created_at, ended_on, ended_how) "
                + "values (?, ?, ?, ?, 'INJURY', 'Joelho', '2026-01-01', '2026-02-01', 'NO_CHARGE', now(), '2026-02-01', 'DATE')", UUID.randomUUID(), t.orgId(), row, student);
        Staff admin = new Staff(t, Role.ADMINISTRATOR, t.unitId());
        long paidBefore = adminJdbc().queryForObject("select sum(amount_cents) from charge where student_id = ?", Long.class, student);

        var response = anonymize(admin, student);

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        assertThat(column(student, "name")).isEqualTo("Aluno anonimizado");
        assertThat(column(student, "birth_date")).isEqualTo("1990-01-01");
        for (String gone : new String[] {"cpf", "email", "phone", "photo", "emergency_name", "emergency_relationship", "emergency_phone", "account_id", "gender", "complement"}) {
            assertThat(column(student, gone)).as(gone).isNull();
        }
        assertThat(column(student, "street") + column(student, "city") + column(student, "postal_code")).doesNotContain("Rua", "Cidade", "01001000");
        assertThat(anonymized(student)).isTrue();
        assertThatThrownBy(() -> {
            try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
                storage.readUrl("student-anon.png");
            }
        }).isInstanceOf(FileStorage.NotFound.class);
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_draft where organization_id = ?", Integer.class, t.orgId())).isZero();
        assertThat(adminJdbc().queryForObject("select note is null and response is null from portal_request where student_id = ?", Boolean.class, student)).isTrue();
        assertThat(adminJdbc().queryForObject("select reason is null and reason_text is null from enrollment_pause where student_id = ?", Boolean.class, student)).isTrue();
        // CA2: o financeiro e a matrícula continuam ligados ao mesmo aluno.
        assertThat(adminJdbc().queryForObject("select sum(amount_cents) from charge where student_id = ?", Long.class, student)).isEqualTo(paidBefore);
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality where student_id = ?", Integer.class, student)).isEqualTo(1);
        // CA10: uma linha de auditoria, sem dado pessoal.
        assertThat(audits("student.anonymized", t.orgId())).isEqualTo(1);
        String logged = adminJdbc().queryForObject("select actor_id::text || actor_profile || coalesce(ip, '') || coalesce(before_data::text, '') || coalesce(after_data::text, '') "
                + "from audit_log where action = 'student.anonymized' and organization_id = ?", String.class, t.orgId());
        assertThat(logged).contains(admin.who.accountId().toString(), "ADMINISTRATOR").doesNotContain("Sintético", "52998224725", "aluno@pad");
        // CA11: o pedido do portal foi concluído.
        assertThat(adminJdbc().queryForObject("select status = 'DONE' and done_at is not null from account_deletion_request where account_id = ?", Boolean.class, account)).isTrue();
        assertThat(audits("deletion_request.completed", t.orgId())).isEqualTo(1);
        // CA3 e o resumo: a busca pelo nome antigo não acha, a por "Aluno anonimizado" acha.
        var old = call(MockMvcRequestBuilders.get("/api/v1/students?q=Sint%C3%A9tico"), admin.who).getResponse().getContentAsString();
        assertThat(old).doesNotContain(student.toString());
        var now = call(MockMvcRequestBuilders.get("/api/v1/students?q=anonimizado"), admin.who).getResponse().getContentAsString();
        assertThat(now).contains(student.toString(), "Aluno anonimizado").doesNotContain("52998224725");
        var record = body(call(MockMvcRequestBuilders.get("/api/v1/students/" + student + "/record"), admin.who).getResponse());
        assertThat(record.path("anonymizedAt").asText()).isNotEmpty();
        var checked = body(check(admin.who, student));
        assertThat(checked.path("anonymized").asBoolean()).isTrue();
        assertThat(checked.path("canAnonymize").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("Issue 1290 (RN-LGP-06): os links de pagamento do aluno anonimizado deixam de abrir; o de outro aluno continua")
    void payLinkStops() throws Exception {
        Tenant t = tenant();
        Staff admin = new Staff(t, Role.ADMINISTRATOR, t.unitId());
        UUID student = former(t, null), other = former(t, null);
        String mine = payCode(t, student), theirs = payCode(t, other);
        assertThat(publicCharge(mine)).isEqualTo(200);

        assertThat(anonymize(admin, student).getStatus()).isEqualTo(200);

        assertThat(publicCharge(mine)).isEqualTo(404);
        assertThat(publicCharge(theirs)).isEqualTo(200);
    }

    private String payCode(Tenant t, UUID student) {
        UUID charge = adminJdbc().queryForObject("select id from charge where student_id = ?", UUID.class, student);
        String link = transactions.provision(t.orgId(), () -> payLinks.issue(t.orgId(), charge, java.time.OffsetDateTime.now(clock)));
        return link.substring(link.lastIndexOf('/') + 1);
    }

    private int publicCharge(String code) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/charges/" + code).secure(true)).andReturn().getResponse().getStatus();
    }

    @Test
    @DisplayName("Issue 1138 (RN-LGP-06): apaga o comprovante das graduações do aluno, com a correção e mesmo sem o arquivo; o de outro aluno fica")
    void originProofs() throws Exception {
        Tenant t = tenant();
        Staff admin = new Staff(t, Role.ADMINISTRATOR, t.unitId());
        UUID student = former(t, null), other = former(t, null);
        String mine = "origin-proof-" + student + "-a.pdf", missing = "origin-proof-" + student + "-gone.pdf";
        String theirs = "origin-proof-" + other + "-a.pdf", shared = "origin-proof-new-shared.pdf";
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            for (String file : new String[] {mine, theirs, shared}) storage.put(file, new byte[] {1, 2, 3}, "application/pdf");
        }
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where student_id = ?", UUID.class, student);
        UUID level = UUID.randomUUID(), author = account("autor@pad.example");
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, min_age, max_age, kids) "
                + "values (?, ?, ?, 0, 'Branca', '#112233', 4, 16, null, false)", level, t.orgId(), modality);
        UUID origin = graduation(t, student, modality, level, mine, author, null);
        graduation(t, student, modality, level, mine, author, origin);
        graduation(t, student, modality, level, missing, author, null);
        graduation(t, student, modality, level, shared, author, null);
        graduation(t, other, modality, level, theirs, author, null);
        graduation(t, other, modality, level, shared, author, null);

        var response = anonymize(admin, student);

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from student_graduation where student_id = ? and proof_file is null and not has_proof", Integer.class, student)).isEqualTo(4);
        assertThat(adminJdbc().queryForObject("select count(*) from student_graduation where student_id = ? and proof_file is not null and has_proof", Integer.class, other)).isEqualTo(2);
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            assertThatThrownBy(() -> storage.readUrl(mine)).isInstanceOf(FileStorage.NotFound.class);
            assertThat(storage.readUrl(theirs)).isNotNull();
            assertThat(storage.readUrl(shared)).isNotNull();
        }
    }

    @Test
    @DisplayName("RN-LGP-06 (#1288): os avisos do portal do aluno saem; o do irmão fica, também quando o aviso era dos dois")
    void removesPortalNotices() throws Exception {
        Tenant t = tenant();
        Staff admin = new Staff(t, Role.ADMINISTRATOR, t.unitId());
        UUID student = former(t, null), sibling = former(t, null), account = account("pai@pad.example");
        UUID own = portalNotice(t, account, student);
        UUID shared = portalNotice(t, account, student, sibling);
        UUID other = portalNotice(t, account, sibling);

        var response = anonymize(admin, student);

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        assertThat(adminJdbc().queryForList("select id from portal_notice where organization_id = ?", UUID.class, t.orgId())).containsExactlyInAnyOrder(shared, other)
                .doesNotContain(own);
        assertThat(adminJdbc().queryForList("select student_id from portal_notice_recipient where organization_id = ?", UUID.class, t.orgId())).containsOnly(sibling);
    }

    private UUID portalNotice(Tenant t, UUID account, UUID... students) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into portal_notice (id, organization_id, type, category, title, body, created_at) values (?, ?, 'REQUEST_REFUSED', 'REQUEST', 'T', 'Texto livre', now())",
                id, t.orgId());
        for (UUID student : students) {
            adminJdbc().update("insert into portal_notice_recipient (organization_id, notice_id, account_id, student_id) values (?, ?, ?, ?)", t.orgId(), id, account, student);
        }
        return id;
    }

    private UUID graduation(Tenant t, UUID student, UUID modality, UUID level, String proof, UUID author, UUID corrects) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, origin, proof_file, has_proof, registered_by_account_id, corrects_id) "
                + "values (?, ?, ?, ?, ?, 0, true, ?, true, ?, ?)", id, t.orgId(), student, modality, level, proof, author, corrects);
        return id;
    }

    @Test
    @DisplayName("CA4, CA5, CA13: modalidade ativa ou cobrança em aberto bloqueiam, sem consumir o token; paga ou cancelada passa; o resumo traz o prazo do pedido")
    void blocked() throws Exception {
        Tenant t = tenant();
        Staff coord = new Staff(t, Role.COORDINATOR, t.unitId());
        UUID active = student(t, "Aluno Ativo", "1990-01-01", null);
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), active, t.unitId(), "ACTIVE", 0, null);

        var r = anonymize(coord, active);
        assertThat(r.getStatus()).isEqualTo(409);
        assertThat(r.getContentAsString()).contains("ANONYMIZATION_BLOCKED").contains("activeModalities");
        assertThat(anonymized(active)).isFalse();
        assertThat(adminJdbc().queryForObject("select count(*) from reauth_token where used_at is null", Integer.class)).isEqualTo(1);
        var c = body(check(coord.who, active));
        assertThat(c.path("canAnonymize").asBoolean()).isFalse();
        assertThat(c.path("activeModalities").asInt()).isEqualTo(1);
        assertThat(c.path("status").asText()).isEqualTo("ACTIVE");

        UUID account = account("devedor@pad.example");
        UUID debtor = former(t, account);
        charge(t, debtor, "OPEN", 5000);
        charge(t, debtor, "IN_REVIEW", 2500);
        charge(t, debtor, "CANCELED", 9999);
        adminJdbc().update("insert into account_deletion_request (id, organization_id, account_id, due_at) values (?, ?, ?, now() + interval '15 days')", UUID.randomUUID(), t.orgId(), account);
        adminJdbc().update("update student set account_id = ? where id = ?", account, debtor);
        var d = anonymize(coord, debtor);
        assertThat(d.getStatus()).isEqualTo(409);
        assertThat(d.getContentAsString()).contains("7500");
        var dc = body(check(coord.who, debtor));
        assertThat(dc.path("openDebtCents").asLong()).isEqualTo(7500);
        assertThat(dc.path("status").asText()).isEqualTo("FORMER");
        assertThat(dc.path("deletionRequest").path("dueAt").asText()).isNotEmpty();
        assertThat(dc.path("deletionRequest").path("requestedAt").asText()).isNotEmpty();

        adminJdbc().update("update charge set status = 'PAID' where student_id = ? and status in ('OPEN', 'IN_REVIEW')", debtor);
        assertThat(anonymize(coord, debtor).getStatus()).isEqualTo(200);

        UUID never = student(t, "Nunca Matriculado", "2001-02-03", null);
        var n = body(check(coord.who, never));
        assertThat(n.path("status").asText()).isEqualTo("NONE");
        assertThat(n.path("canAnonymize").asBoolean()).isTrue();
        assertThat(n.path("deletionRequest").isNull()).isTrue();
    }

    @Test
    @DisplayName("CA6, CA7: a palavra vale sem caixa e espaços; palavra errada é 400; token ausente, de outra ação, usado ou vencido é 403; nada muda")
    void wordAndToken() throws Exception {
        Tenant t = tenant();
        Staff admin = new Staff(t, Role.ADMINISTRATOR, t.unitId());
        UUID student = former(t, null);

        for (String bad : new String[] {"{\"confirmation\":\"ANONIMIZAR AGORA\"}", "{\"confirmation\":\"\"}", "{}"}) {
            var r = anonymize(admin, student, bad, admin.reauth);
            assertThat(r.getStatus()).as(bad).isEqualTo(400);
            assertThat(r.getContentAsString()).contains("confirmation");
        }
        admin.token("FULL_EXPORT", "other-action");
        adminJdbc().update("insert into reauth_token (account_id, session_id, action, token_hash, expires_at) values (?, ?, 'ANONYMIZE_STUDENT', ?, now() - interval '1 minute')",
                admin.who.accountId(), admin.session, br.com.ctcore.identity.Codes.hash("expired"));
        for (String token : new String[] {null, "other-action", "expired", "unknown"}) {
            assertThat(anonymize(admin, student, WORD, token).getStatus()).as(String.valueOf(token)).isEqualTo(403);
        }
        assertThat(anonymized(student)).isFalse();

        assertThat(anonymize(admin, student, "{\"confirmation\":\" anonimizar \"}", admin.reauth).getStatus()).isEqualTo(200);
        UUID second = former(t, null);
        assertThat(anonymize(admin, second, WORD, admin.reauth).getStatus()).as("token já usado").isEqualTo(403);
        assertThat(anonymized(second)).isFalse();
    }

    @Test
    @DisplayName("CA8: aluno anonimizado devolve 409 STUDENT_ANONYMIZED na nova anonimização, na edição, na foto, no responsável, na matrícula e na cobrança avulsa")
    void writesRefused() throws Exception {
        Tenant t = tenant();
        Staff admin = new Staff(t, Role.ADMINISTRATOR, t.unitId());
        UUID student = former(t, null);
        assertThat(anonymize(admin, student).getStatus()).isEqualTo(200);
        admin.token("ANONYMIZE_STUDENT", "again");

        String id = "/api/v1/students/" + student;
        assertThat(anonymize(admin, student, WORD, "again").getStatus()).isEqualTo(409);
        String update = "{\"name\":\"Novo Nome\",\"birthDate\":\"1990-01-01\",\"postalCode\":\"01001000\",\"street\":\"Rua\",\"number\":\"1\",\"district\":\"B\",\"city\":\"C\",\"state\":\"SP\",\"cpf\":\"52998224725\",\"email\":\"novo@pad.example\",\"phone\":\"11999990000\"}";
        var calls = new org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder[] {
                MockMvcRequestBuilders.put(id).contentType("application/json").content(update),
                MockMvcRequestBuilders.delete(id + "/photo"),
                MockMvcRequestBuilders.post(id + "/guardians").contentType("application/json").content("{\"name\":\"Resp Teste\",\"cpf\":\"11144477735\",\"email\":\"r@x.example\",\"phone\":\"11987654321\",\"reason\":\"OTHER\",\"reasonText\":\"Motivo teste\"}"),
                MockMvcRequestBuilders.post(id + "/modalities").contentType("application/json").content("{\"modalities\":[{\"unitId\":\"" + t.unitId() + "\",\"modalityId\":\"" + UUID.randomUUID()
                        + "\",\"primaryClassId\":\"" + UUID.randomUUID() + "\",\"planId\":\"" + UUID.randomUUID() + "\"}]}"),
                MockMvcRequestBuilders.post(id + "/charges").contentType("application/json").content("{\"unitId\":\"" + t.unitId() + "\",\"description\":\"Camiseta\",\"amountCents\":1000,\"dueOn\":\"2099-01-01\"}")};
        for (var request : calls) {
            var r = call(request, admin.who).getResponse();
            assertThat(r.getStatus()).as(request.toString() + r.getContentAsString()).isEqualTo(409);
            assertThat(r.getContentAsString()).contains("STUDENT_ANONYMIZED");
        }
        assertThat(column(student, "name")).isEqualTo("Aluno anonimizado");
    }

    @Test
    @DisplayName("CA9, CA11: menor com dois responsáveis perde os vínculos, o Responsável continua e não gera aviso de maioridade; pedido da conta com dois filhos só conclui no segundo")
    void guardiansAndRequest() throws Exception {
        Tenant t = tenant();
        Staff coord = new Staff(t, Role.COORDINATOR, t.unitId());
        UUID parent = account("pai@pad.example"), other = account("mae@pad.example");
        UUID kidA = former(t, null), kidB = former(t, null);
        adminJdbc().update("update student set birth_date = date '2010-06-01', created_at = timestamptz '2015-01-01 00:00:00+00' where id in (?, ?)", kidA, kidB);
        guardian(t, parent, "52998224725", true, kidA, kidB);
        guardian(t, other, "11144477735", false, kidA);
        adminJdbc().update("insert into account_deletion_request (id, organization_id, account_id, due_at) values (?, ?, ?, now() + interval '15 days')", UUID.randomUUID(), t.orgId(), parent);

        assertThat(anonymize(coord, kidA).getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from student_guardian where student_id = ?", Integer.class, kidA)).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from student_guardian where student_id = ?", Integer.class, kidB)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from guardian where organization_id = ?", Integer.class, t.orgId())).isEqualTo(2);
        assertThat(column(kidA, "majority_notice_at")).isNull();
        majority.runOnce();
        assertThat(column(kidA, "majority_notice_at")).as("anonimizado não gera aviso de maioridade").isNull();
        assertThat(adminJdbc().queryForObject("select count(*) from account_deletion_request where account_id = ? and status = 'OPEN'", Integer.class, parent)).isEqualTo(1);

        coord.token("ANONYMIZE_STUDENT", "second");
        assertThat(anonymize(coord, kidB, WORD, "second").getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from account_deletion_request where account_id = ? and status = 'DONE'", Integer.class, parent)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA12: Professor, Aluno e Responsável recebem 403; Administrador sem alcance e aluno de outra organização, 404; nada da outra organização é lido nem alterado")
    void access() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID mine = former(a, null), foreign = former(b, null);
        Staff coord = new Staff(a, Role.COORDINATOR, a.unitId());
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            Staff s = new Staff(a, role, a.unitId());
            assertThat(check(s.who, mine).getStatus()).as(role.name()).isEqualTo(403);
            assertThat(anonymize(s, mine).getStatus()).as(role.name()).isEqualTo(403);
        }
        Staff outside = new Staff(a, Role.ADMINISTRATOR); // vínculo sem academia
        assertThat(check(outside.who, mine).getStatus()).isEqualTo(404);
        assertThat(anonymize(outside, mine).getStatus()).isEqualTo(404);
        assertThat(check(coord.who, foreign).getStatus()).isEqualTo(404);
        assertThat(anonymize(coord, foreign).getStatus()).isEqualTo(404);
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/students/" + mine + "/anonymization-check"), null).getResponse().getStatus()).isEqualTo(401);
        assertThat(anonymized(mine)).isFalse();
        assertThat(anonymized(foreign)).isFalse();

        assertThat(anonymize(coord, mine).getStatus()).isEqualTo(200);
        assertThat(anonymized(foreign)).isFalse();
        assertThat(column(foreign, "name")).isEqualTo("Aluno Sintético");
        assertThat(audits("student.anonymized", b.orgId())).isZero();
        // A RLS recusa a escrita fora do escopo da organização da sessão.
        assertThat(adminJdbc().queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.student'::regclass", Boolean.class)).isTrue();
        assertThat(adminJdbc().queryForObject("select has_table_privilege('ctcore_app', 'student', 'DELETE')", Boolean.class)).isFalse();
    }
}
