package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Rotas de /units que não existem mais: nem o Coordenador as alcança, e nada muda. */
class UnitRouteIT extends UnitBase {
    @Test
    @DisplayName("Issue 1268: listar, criar e desativar unidade não existem mais (404), sem efeito")
    void listCreateAndDeactivationGone() throws Exception {
        var a = tenant();
        var coordinator = who(a, Role.COORDINATOR);
        String base = "/api/v1/units";
        var gone = new MockHttpServletRequestBuilder[] {
                MockMvcRequestBuilders.get(base),
                MockMvcRequestBuilders.post(base).contentType("application/json").content("{\"name\":\"Nova\"}"),
                MockMvcRequestBuilders.get(base + "/" + a.unitId() + "/deactivation-check"),
                MockMvcRequestBuilders.post(base + "/" + a.unitId() + "/deactivation").contentType("application/json").content("{\"confirmation\":\"DESATIVAR\"}")};
        for (var request : gone) assertThat(call(request, coordinator).getResponse().getStatus()).isEqualTo(404);
        assertThat(unitCount(a)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select active from unit where id = ?", Boolean.class, a.unitId())).isTrue();
    }

    @Test
    @DisplayName("#921 CA1: a rota de ajuste do nome curto não existe mais")
    void shortNameRouteGone() throws Exception {
        var a = tenant();
        var before = unitRow(a.unitId());
        var request = MockMvcRequestBuilders.patch("/api/v1/units/" + a.unitId() + "/short-name").contentType("application/json").content("{\"shortName\":\"x\"}");
        assertThat(call(request, who(a, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(404);
        assertThat(unitRow(a.unitId())).isEqualTo(before);
    }
}
