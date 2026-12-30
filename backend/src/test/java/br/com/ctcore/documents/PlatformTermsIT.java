package br.com.ctcore.documents;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/** RF-PNL-07 (D5): novo aceite do Coordenador. */
class PlatformTermsIT extends DocumentsBase {
    static final String TERMS = "/api/v1/organization/platform-terms";
    static final String ANY = "/api/v1/announcements/templates";

    private int status(AccountPrincipal who) throws Exception {
        return send(HttpMethod.GET, ANY, null, who).getStatus();
    }

    private Map<String, Object> accept(String kind, int version) {
        return Map.of("accepted", Map.of(kind, version));
    }

    @Test
    @DisplayName("RF-PNL-07 CA9 e CA10: versão nova bloqueia só o Coordenador até aceitar; o aceite guarda versão, data e IP; a privacidade não pede")
    void reaccept() throws Exception {
        Tenant t = tenant();
        var coordinator = coordinator(t);
        var admin = staff(t, Role.ADMINISTRATOR);
        var owner = member("OWNER");
        assertThat(status(coordinator)).isEqualTo(200);
        ok(publish(owner, "PRIVACY", null, TEXT, 1), 201);
        assertThat(status(coordinator)).isEqualTo(200);
        assertThat(ok(send(HttpMethod.GET, TERMS, null, coordinator), 200).get("items")).isEmpty();

        ok(publish(owner, "TERMS", null, TEXT, 3), 201);
        assertThat(ok(send(HttpMethod.GET, ANY, null, coordinator), 403).get("code").asText()).isEqualTo("PLATFORM_TERMS_PENDING");
        assertThat(status(admin)).isNotEqualTo(403);
        assertThat(send(HttpMethod.GET, "/api/v1/permissions", null, coordinator).getStatus()).isEqualTo(200);
        JsonNode items = ok(send(HttpMethod.GET, TERMS, null, coordinator), 200).get("items");
        assertThat(items).hasSize(1);
        assertThat(items.get(0).get("kind").asText()).isEqualTo("TERMS");
        assertThat(items.get(0).get("body").asText()).isEqualTo(TEXT);

        ok(send(HttpMethod.POST, TERMS, Map.of("accepted", Map.of()), coordinator), 400);
        assertThat(ok(send(HttpMethod.POST, TERMS, accept("TERMS", 3), coordinator), 409).get("code").asText()).isEqualTo("TERMS_VERSION_CONFLICT");
        assertThat(count("select count(*) from platform_document_acceptance")).isZero();
        assertThat(ok(send(HttpMethod.POST, TERMS, accept("TERMS", 4), coordinator), 200).get("items")).isEmpty();
        assertThat(status(coordinator)).isEqualTo(200);
        var row = adminJdbc().queryForMap("select organization_id, account_id, version, ip, accepted_at from platform_document_acceptance");
        assertThat(row.get("organization_id")).isEqualTo(t.orgId());
        assertThat(row.get("account_id")).isEqualTo(coordinator.accountId());
        assertThat(row.get("version")).isEqualTo(4);
        assertThat(row.get("ip").toString()).isNotBlank();
        assertThat(row.get("accepted_at")).isNotNull();
        assertThat(count("select count(*) from audit_log where action = 'platform-document.accepted' and organization_id = ?", t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-PNL-07 CA10: versão já aceita no cadastro não é pedida de novo")
    void acceptedAtSignup() throws Exception {
        Tenant t = tenant();
        var coordinator = coordinator(t);
        ok(publish(member("OWNER"), "DPA", null, TEXT, 3), 201);
        assertThat(status(coordinator)).isEqualTo(403);
        UUID signup = UUID.randomUUID();
        adminJdbc().update("insert into signup (id, academy_name, holder_document, responsible_name, email, phone, password_hash, city, uf, source, modality_ids, expires_at, organization_id) "
                + "values (?, 'Academia', ?, 'Pessoa', ?, '11912345678', 'x', 'Cidade', 'SP', 'GOOGLE', '{}', now(), ?)", signup, "11222333000181",
                signup + "@example.test", t.orgId());
        adminJdbc().update("insert into signup_acceptance (signup_id, kind, version, accepted_at) values (?, 'DPA', 4, now())", signup);
        assertThat(status(coordinator)).isEqualTo(200);
        adminJdbc().update("delete from signup_acceptance where signup_id = ?", signup);
        adminJdbc().update("delete from signup where id = ?", signup);
    }

    @Test
    @DisplayName("RN-LGP-10, issue 133 CA11: a versão atual do contrato cita o acesso de suporte e não pede novo aceite")
    void supportAccessClause() throws Exception {
        var coordinator = coordinator(tenant());
        String body = ok(send(HttpMethod.GET, PLATFORM + "/DPA", null, member("OWNER")), 200).get("body").asText();
        assertThat(body).contains("modo suporte", "24 horas", "um motivo por alteração", "auditoria", "## 5. Cópia e exclusão");
        assertThat(status(coordinator)).isEqualTo(200);
        assertThat(ok(send(HttpMethod.GET, TERMS, null, coordinator), 200).get("items")).isEmpty();
    }

    @Test
    @DisplayName("RF-PNL-07 CA11: o aceite de uma organização não vale nem aparece para outra; só o Coordenador usa as rotas")
    void isolation() throws Exception {
        Tenant a = tenant();
        Tenant b = tenant();
        var inA = coordinator(a);
        var inB = coordinator(b);
        ok(publish(member("OWNER"), "TERMS", null, TEXT, 3), 201);
        ok(send(HttpMethod.POST, TERMS, accept("TERMS", 4), inA), 200);
        assertThat(status(inB)).isEqualTo(403);
        assertThat(ok(send(HttpMethod.GET, TERMS, null, inB), 200).get("items")).hasSize(1);
        assertThat(runtimeAcceptances(b.orgId())).isZero();
        assertThat(runtimeAcceptances(a.orgId())).isEqualTo(1);
        for (AccountPrincipal who : new AccountPrincipal[] {staff(a, Role.ADMINISTRATOR), staff(a, Role.TEACHER), member("OWNER")}) {
            assertThat(send(HttpMethod.GET, TERMS, null, who).getStatus()).isEqualTo(403);
            assertThat(send(HttpMethod.POST, TERMS, accept("TERMS", 4), who).getStatus()).isEqualTo(403);
        }
        assertThat(send(HttpMethod.GET, TERMS, null, null).getStatus()).isEqualTo(401);
    }

    @org.springframework.beans.factory.annotation.Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    @org.springframework.beans.factory.annotation.Autowired org.springframework.jdbc.core.simple.JdbcClient runtime;

    /** Leitura pelo papel do servidor, sem filtro no SQL: só a RLS separa. */
    private int runtimeAcceptances(UUID org) {
        return transactions.provision(org, () -> runtime.sql("select count(*) from platform_document_acceptance").query(Integer.class).single());
    }
}
