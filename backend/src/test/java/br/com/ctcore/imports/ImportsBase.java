package br.com.ctcore.imports;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import java.util.Set;
import java.util.UUID;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

abstract class ImportsBase extends OrganizationBase {
    /** Vínculo com conta real: desfazer grava quem desfez. */
    AccountPrincipal member(Tenant t, Role role) {
        AccountPrincipal p = who(t, role);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pessoa Sintética', 'ACTIVE')", p.accountId(), p.accountId() + "@example.com");
        return p;
    }

    /** Administrador de outra unidade da mesma organização. */
    AccountPrincipal otherUnitAdmin(Tenant t) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
    }

    MockHttpServletResponse send(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        return raw(request, who).getResponse();
    }

    static MockHttpServletRequestBuilder template(Object type, String format, UUID unit) {
        return MockMvcRequestBuilders.get("/api/v1/imports/templates/{type}", type).param("format", format).param("unitId", unit.toString());
    }

    static MockHttpServletRequestBuilder upload(byte[] content, String type, UUID unit) {
        return MockMvcRequestBuilders.multipart("/api/v1/imports/files").file(new MockMultipartFile("file", "planilha.csv", "text/csv", content))
                .param("type", type).param("unitId", unit.toString());
    }

    static MockHttpServletRequestBuilder batches(UUID unit) {
        return MockMvcRequestBuilders.get("/api/v1/imports/batches").param("unitId", unit.toString());
    }

    static MockHttpServletRequestBuilder undo(UUID batch) {
        return MockMvcRequestBuilders.post("/api/v1/imports/batches/{id}/undo", batch);
    }
}
