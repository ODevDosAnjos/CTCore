package br.com.ctcore.documents;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.suggestion.SuggestionBase;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PNL-07: equipe da plataforma, publicação pela API e limpeza das versões (a versão 1 semeada pela migração fica). */
abstract class DocumentsBase extends SuggestionBase {
    static final String PLATFORM = "/api/v1/platform/documents";
    static final String TEXT = "Texto novo do documento, com mais de vinte caracteres.";

    @BeforeEach
    @AfterEach
    void onlySeededVersions() {
        adminJdbc().update("delete from platform_document where (version > 1 and requires_acceptance) or kind not in ('TERMS', 'DPA', 'PRIVACY')");
    }

    /** Conta sem vínculo com as duas etapas ativas. */
    AccountPrincipal member(String role) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Equipe Sintética', 'ACTIVE')", id, "doc-" + id + "@example.com");
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, ?, now())", id, new byte[16]);
        adminJdbc().update("insert into platform_staff (account_id, role) values (?, ?)", id, role);
        return new AccountPrincipal(id, UUID.randomUUID(), null, null, null, Set.of());
    }

    AccountPrincipal coordinator(Tenant t) {
        return staff(t, Role.COORDINATOR);
    }

    MockHttpServletResponse send(HttpMethod method, String url, Object body, AccountPrincipal who) throws Exception {
        var request = MockMvcRequestBuilders.request(method, url);
        if (body != null) request.contentType("application/json").content(body instanceof String s ? s : json.writeValueAsString(body));
        return call(request, who).getResponse();
    }

    MockHttpServletResponse publish(AccountPrincipal owner, String kind, String subject, String body, int base) throws Exception {
        var in = new LinkedHashMap<String, Object>(Map.of("body", body, "baseVersion", base));
        if (subject != null) in.put("subject", subject);
        return send(HttpMethod.POST, PLATFORM + "/" + kind + "/versions", in, owner);
    }
}
