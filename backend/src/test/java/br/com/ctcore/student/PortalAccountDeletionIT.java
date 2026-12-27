package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RF-LGP-02 (RN-LGP-05): pedido de exclusão da conta no portal, com banco real. */
class PortalAccountDeletionIT extends PortalAccountDeletionBase {
    @Test
    @DisplayName("CA1, CA8: uma solicitação por organização (ativa e encerrada), auditoria e aviso a cada Coordenador, sem alterar matrícula nem login")
    void oneRequestPerOrganization() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID acc = login("aluno-a@pad.example");
        UUID student = adult(a, acc, "ACTIVE");
        adult(b, acc, "ENDED");
        adminJdbc().update("update account_link set status = 'ENDED' where organization_id = ? and account_id = ?", b.orgId(), acc);
        AccountPrincipal coordA = coordinator(a), coordB = coordinator(b);
        AccountPrincipal adminA = manager(a, Role.ADMINISTRATOR, a.unitId());
        int modalities = adminJdbc().queryForObject("select count(*) from enrollment_modality", Integer.class);

        var r = ask(portal(a, acc, Role.STUDENT), valid());

        assertThat(r.getStatus()).isEqualTo(201);
        JsonNode requests = body(r).path("requests");
        assertThat(requests).hasSize(2);
        Instant at = Instant.parse(requests.get(0).path("requestedAt").asText()), due = Instant.parse(requests.get(0).path("dueAt").asText());
        assertThat(Duration.between(at, due)).isEqualTo(Duration.ofDays(15));
        assertThat(open(a.orgId(), acc)).isEqualTo(1);
        assertThat(open(b.orgId(), acc)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'account.deletion_requested' and organization_id in (?, ?)", Integer.class, a.orgId(), b.orgId())).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'account.deletion_requested' and (after_data::text ilike '%Abcdefg1%' or after_data::text ilike '%Sintético%')", Integer.class)).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality", Integer.class)).isEqualTo(modalities);
        assertThat(adminJdbc().queryForObject("select count(*) from account where id = ? and password_hash is not null and status = 'ACTIVE'", Integer.class, acc)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from student where id = ? and account_id = ?", Integer.class, student, acc)).isEqualTo(1);
        // CA8: um aviso por Coordenador da própria organização, nenhum para Administrador, nenhum e-mail na hora.
        assertThat(adminJdbc().queryForObject("select count(*) from notification where type = 'DATA_DELETION_REQUEST' and organization_id = ? and link_id = ? and ref_type = 'deletion_request'", Integer.class, a.orgId(), coordA.activeLinkId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from notification where type = 'DATA_DELETION_REQUEST' and organization_id = ? and link_id = ?", Integer.class, b.orgId(), coordB.activeLinkId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from notification where type = 'DATA_DELETION_REQUEST' and link_id = ?", Integer.class, adminA.activeLinkId())).isZero();
        assertThat(notifications()).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where template = 'NOTIFICATION_URGENT'", Integer.class)).isZero();
    }

    @Test
    @DisplayName("CA2, CA3: Responsável com dois filhos conta uma vez; vínculo de Professor ou pendente não gera solicitação")
    void organizationsLinked() throws Exception {
        Tenant a = tenant(), b = tenant(), c = tenant();
        UUID acc = login("resp@pad.example");
        UUID s1 = student(a, "Filho Um", "2015-01-01", null), s2 = student(a, "Filho Dois", "2016-01-01", null);
        guardian(a, acc, "11144477735", true, s1, s2);
        link(a, acc, Role.GUARDIAN, "ACTIVE");
        link(b, acc, Role.TEACHER, "ACTIVE");
        link(c, acc, Role.STUDENT, "PENDING");
        student(c, "Aluno C", "1990-01-01", acc);

        var pre = body(preview(portal(a, acc, Role.GUARDIAN)));
        assertThat(pre.path("organizations")).hasSize(1);
        var r = ask(portal(a, acc, Role.GUARDIAN), valid());

        assertThat(r.getStatus()).isEqualTo(201);
        assertThat(body(r).path("requests")).hasSize(1);
        assertThat(total()).isEqualTo(1);
        assertThat(open(b.orgId(), acc) + open(c.orgId(), acc)).isZero();
    }

    @Test
    @DisplayName("CA4: a situação da organização traz modalidade ativa e valor em aberto (OPEN e IN_REVIEW), e só isso quando é o caso")
    void situation() throws Exception {
        Tenant a = tenant(), b = tenant(), c = tenant(), d = tenant();
        UUID acc = login("situacao@pad.example");
        UUID sa = adult(a, acc, "ACTIVE");
        charge(a, sa, "OPEN", 30000);
        charge(a, sa, "IN_REVIEW", 20000);
        charge(a, sa, "PAID", 99900);
        UUID sb = adult(b, acc, "ENDED");
        charge(b, sb, "OPEN", 12345);
        adult(c, acc, "ACTIVE");
        UUID sd = adult(d, acc, "ENDED");
        charge(d, sd, "CANCELED", 5000);

        JsonNode orgs = body(preview(portal(a, acc, Role.STUDENT))).path("organizations");

        assertThat(orgs).hasSize(4);
        for (JsonNode o : orgs) {
            UUID org = UUID.fromString(o.path("organizationId").asText());
            boolean active = o.path("activeModalities").asBoolean();
            long debt = o.path("openDebtCents").asLong();
            if (org.equals(a.orgId())) assertThat(active).isTrue();
            if (org.equals(a.orgId())) assertThat(debt).isEqualTo(50000);
            if (org.equals(b.orgId())) assertThat(active).isFalse();
            if (org.equals(b.orgId())) assertThat(debt).isEqualTo(12345);
            if (org.equals(c.orgId())) assertThat(active).isTrue();
            if (org.equals(c.orgId())) assertThat(debt).isZero();
            if (org.equals(d.orgId())) assertThat(active).isFalse();
            if (org.equals(d.orgId())) assertThat(debt).isZero();
            assertThat(o.path("request").isNull()).isTrue();
            assertThat(o.path("name").asText()).startsWith("Synthetic");
        }
    }

    @Test
    @DisplayName("CA5: confirmação errada ou senha vazia dá 400 apontando o campo, sem gravar")
    void validation() throws Exception {
        Tenant a = tenant();
        UUID acc = login("valida@pad.example");
        adult(a, acc, "ACTIVE");
        AccountPrincipal who = portal(a, acc, Role.STUDENT);

        for (String confirmation : new String[] {"excluir", "", "EXCLUIR!"}) {
            var r = ask(who, body(confirmation, PASSWORD));
            assertThat(r.getStatus()).isEqualTo(400);
            assertThat(r.getContentAsString()).contains("confirmation");
        }
        var empty = ask(who, body("EXCLUIR", ""));
        assertThat(empty.getStatus()).isEqualTo(400);
        assertThat(empty.getContentAsString()).contains("password");
        assertThat(ask(who, body(" EXCLUIR ", PASSWORD)).getStatus()).isEqualTo(201);
        assertThat(total()).isEqualTo(1);
    }

    @Test
    @DisplayName("CA6: senha errada dá 401 e conta na trava (5 erros travam, 429); com as duas etapas, código ausente dá 401 INVALID_TWO_FACTOR_CODE")
    void credentials() throws Exception {
        Tenant a = tenant();
        UUID acc = login("senha@pad.example");
        adult(a, acc, "ACTIVE");
        AccountPrincipal who = portal(a, acc, Role.STUDENT);

        var wrong = ask(who, body("EXCLUIR", "Errada123"));
        assertThat(wrong.getStatus()).isEqualTo(401);
        assertThat(wrong.getContentAsString()).contains("INVALID_CREDENTIALS");
        assertThat(adminJdbc().queryForObject("select count(*) from login_attempt where result = 'WRONG_PASSWORD'", Integer.class)).isEqualTo(1);
        for (int i = 0; i < 4; i++) ask(who, body("EXCLUIR", "Errada123"));
        assertThat(ask(who, valid()).getStatus()).isEqualTo(429);
        assertThat(total()).isZero();

        UUID acc2 = login("duas@pad.example");
        adult(a, acc2, "ACTIVE");
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", acc2);
        var noCode = ask(portal(a, acc2, Role.STUDENT), valid());
        assertThat(noCode.getStatus()).isEqualTo(401);
        assertThat(noCode.getContentAsString()).contains("INVALID_TWO_FACTOR_CODE");
        assertThat(total()).isZero();
    }

    @Test
    @DisplayName("CA7: pedido repetido dá 409 sem linha, auditoria nem aviso novos; com uma organização livre cria só a que falta")
    void repeated() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID acc = login("repete@pad.example");
        adult(a, acc, "ACTIVE");
        coordinator(a);
        coordinator(b);
        AccountPrincipal who = portal(a, acc, Role.STUDENT);
        assertThat(ask(who, valid()).getStatus()).isEqualTo(201);
        int audits = adminJdbc().queryForObject("select count(*) from audit_log where action = 'account.deletion_requested'", Integer.class);

        var again = ask(who, valid());

        assertThat(again.getStatus()).isEqualTo(409);
        assertThat(again.getContentAsString()).contains("REQUEST_ALREADY_OPEN");
        assertThat(total()).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'account.deletion_requested'", Integer.class)).isEqualTo(audits);
        assertThat(notifications()).isEqualTo(1);

        adult(b, acc, "ACTIVE");
        var more = ask(who, valid());
        assertThat(more.getStatus()).isEqualTo(201);
        assertThat(body(more).path("requests")).hasSize(1);
        assertThat(body(more).path("requests").get(0).path("organizationId").asText()).isEqualTo(b.orgId().toString());
        assertThat(total()).isEqualTo(2);
        var pre = body(preview(who)).path("organizations");
        assertThat(pre).allSatisfy(o -> assertThat(o.path("request").isNull()).isFalse());
    }

    @Test
    @DisplayName("CA8: conta sem nenhuma organização com ficha ligada recebe 409 e nada é gravado")
    void nothingLinked() throws Exception {
        Tenant a = tenant();
        UUID acc = login("vazio@pad.example");
        link(a, acc, Role.GUARDIAN, "ACTIVE");

        assertThat(body(preview(portal(a, acc, Role.GUARDIAN))).path("organizations")).isEmpty();
        assertThat(ask(portal(a, acc, Role.GUARDIAN), valid()).getStatus()).isEqualTo(409);
        assertThat(total()).isZero();
    }
}
