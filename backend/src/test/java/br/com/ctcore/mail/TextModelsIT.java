package br.com.ctcore.mail;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-COM-12 (issue 920): a organização não lê nem grava textos; os de e-mail e comunicado são os da plataforma. */
class TextModelsIT extends OrganizationBase {
    private static final String BASE = "/api/v1/organization/texts";

    @Test
    @DisplayName("CA2: não há rotas de textos da organização nem da visão geral")
    void noRoutes() throws Exception {
        var c = who(tenant(), Role.COORDINATOR);
        for (var request : new org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder[] {
                MockMvcRequestBuilders.get(BASE), MockMvcRequestBuilders.put(BASE + "/WELCOME").contentType("application/json").content("{}"),
                MockMvcRequestBuilders.delete(BASE + "/WELCOME"), MockMvcRequestBuilders.get("/api/v1/organization/overview")}) {
            assertThat(call(request, c).getResponse().getStatus()).isEqualTo(404);
        }
    }
}
