package br.com.ctcore.suggestion;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RF-AJU-06 (issue 797): perfis sem acesso, isolamento entre contas e entre organizações, e paginação. */
class SuggestionIsolationIT extends SuggestionBase {
    private static String texts(com.fasterxml.jackson.databind.JsonNode page) {
        List<String> out = new ArrayList<>();
        page.get("items").forEach(i -> out.add(i.get("text").asText()));
        return String.join("|", out);
    }

    @Test
    @DisplayName("CA2: Professor, Aluno e Responsável recebem 403 no POST e no GET; sem sessão, 401; nada é gravado")
    void profiles() throws Exception {
        var t = tenant();
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var who = staff(t, role);
            assertThat(post(body("Texto de uma sugestão qualquer"), who).getStatus()).as(role + " POST").isEqualTo(403);
            assertThat(get("", who).getStatus()).as(role + " GET").isEqualTo(403);
        }
        var noLink = new br.com.ctcore.identity.AccountPrincipal(java.util.UUID.randomUUID(), java.util.UUID.randomUUID(), java.util.UUID.randomUUID(), null, Role.COORDINATOR,
                java.util.Set.of());
        assertThat(post(body("Texto de uma sugestão qualquer"), noLink).getStatus()).isEqualTo(403);
        assertThat(get("", noLink).getStatus()).isEqualTo(403);
        assertThat(post(body("Texto de uma sugestão qualquer"), null).getStatus()).isEqualTo(401);
        assertThat(get("", null).getStatus()).isEqualTo(401);
        assertThat(count("select count(*) from suggestion")).isZero();
    }

    @Test
    @DisplayName("CA6: cada conta vê só as suas, da mais nova para a mais antiga; a mesma conta vê em cada organização só as dela; outra organização não vê nenhuma")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        var one = staff(a, Role.COORDINATOR);
        var other = staff(a, Role.ADMINISTRATOR);
        var outsider = staff(b, Role.COORDINATOR);
        ok(post(body("Primeira sugestão da conta um"), one), 201);
        NOW.set(NOON.plusSeconds(60));
        ok(post(body("Segunda sugestão da conta um"), one), 201);
        ok(post(body("Sugestão da conta dois"), other), 201);
        var oneInB = as(one.accountId(), b, Role.ADMINISTRATOR);
        ok(post(body("Sugestão da conta um na B"), oneInB), 201);
        assertThat(texts(ok(get("", one), 200))).isEqualTo("Segunda sugestão da conta um|Primeira sugestão da conta um");
        assertThat(texts(ok(get("", other), 200))).isEqualTo("Sugestão da conta dois");
        assertThat(texts(ok(get("", oneInB), 200))).isEqualTo("Sugestão da conta um na B");
        assertThat(ok(get("", outsider), 200).get("total").asInt()).isZero();
    }

    @Test
    @DisplayName("CA7: a lista é paginada com page, size e total; tamanho fora de 25, 50 e 100 dá 400")
    void paging() throws Exception {
        var who = staff(tenant(), Role.COORDINATOR);
        for (int d = 0; d < 3; d++) {
            NOW.set(NOON.plusSeconds(d * 86400L));
            for (int i = 0; i < 10; i++) ok(post(body("Sugestão número " + (d * 10 + i)), who), 201);
        }
        var first = ok(get("", who), 200);
        assertThat(first.get("items")).hasSize(25);
        assertThat(first.get("total").asInt()).isEqualTo(30);
        assertThat(first.get("size").asInt()).isEqualTo(25);
        assertThat(ok(get("?page=2&size=25", who), 200).get("items")).hasSize(5);
        assertThat(ok(get("?size=100", who), 200).get("items")).hasSize(30);
        assertThat(get("?size=200", who).getStatus()).isEqualTo(400);
    }
}
