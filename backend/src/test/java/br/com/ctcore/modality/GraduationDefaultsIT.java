package br.com.ctcore.modality;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import br.com.ctcore.graduation.Graduation;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 1318 (RN-GRA-01): um padrão por modalidade no catálogo, copiado para a academia ao ativar, com a graduação desligada. */
class GraduationDefaultsIT extends OrganizationBase {
    /** nome|cor|segunda cor|grau máximo|idade mínima|idade máxima|infantil, em ordem (tabela da especificação 04). */
    private static final Map<String, List<String>> DEFAULTS = Map.ofEntries(
            Map.entry("Jiu-Jitsu", List.of(
                    "Cinza e Branca|#808080|#FFFFFF|4|4|15|true", "Cinza|#808080||4|4|15|true", "Cinza e Preta|#808080|#000000|4|4|15|true",
                    "Amarela e Branca|#FFD700|#FFFFFF|4|7|15|true", "Amarela|#FFD700||4|7|15|true", "Amarela e Preta|#FFD700|#000000|4|7|15|true",
                    "Laranja e Branca|#FF8C00|#FFFFFF|4|10|15|true", "Laranja|#FF8C00||4|10|15|true",
                    "Laranja e Preta|#FF8C00|#000000|4|10|15|true", "Verde e Branca|#228B22|#FFFFFF|4|13|15|true", "Verde|#228B22||4|13|15|true",
                    "Verde e Preta|#228B22|#000000|4|13|15|true", "Branca|#FFFFFF||4|16||false", "Azul|#0000CD||4|16||false",
                    "Roxa|#800080||4|16||false", "Marrom|#8B4513||4|18||false", "Preta|#000000||6|19||false",
                    "Vermelha e preta|#DC143C|#000000|0|49||false", "Vermelha e branca|#DC143C|#FFFFFF|0|56||false",
                    "Vermelha|#DC143C||0|66||false")),
            Map.entry("Judô", List.of(
                    "Branca|#FFFFFF||0|||false", "Branca e cinza|#FFFFFF|#808080|0|4||false", "Cinza|#808080||0|5||false",
                    "Cinza e azul|#808080|#0000CD|0|6||false", "Azul|#0000CD||0|7||false", "Azul e amarela|#0000CD|#FFD700|0|8||false",
                    "Amarela|#FFD700||0|9||false", "Amarela e laranja|#FFD700|#FF8C00|0|10||false", "Laranja|#FF8C00||0|11||false",
                    "Verde|#228B22||0|12||false", "Roxa|#800080||0|13||false", "Marrom|#8B4513||0|14||false", "Preta|#000000||5|16||false",
                    "Vermelha e branca|#DC143C|#FFFFFF|0|44||false", "Vermelha|#DC143C||0|66||false")),
            Map.entry("Karatê", List.of(
                    "Branca|#FFFFFF||0|||false", "Amarela|#FFD700||0|||false", "Vermelha|#DC143C||0|||false", "Laranja|#FF8C00||0|||false",
                    "Verde|#228B22||0|||false", "Roxa|#800080||0|||false", "Marrom|#8B4513||0|||false", "Preta|#000000||10|12||false")),
            Map.entry("Taekwondo", List.of(
                    "Branca|#FFFFFF||0|||false", "Branca ponta amarela|#FFFFFF|#FFD700|0|||false", "Amarela|#FFD700||0|||false",
                    "Amarela ponta verde|#FFD700|#228B22|0|||false", "Verde|#228B22||0|||false", "Verde ponta azul|#228B22|#0000CD|0|||false",
                    "Azul|#0000CD||0|||false", "Azul ponta vermelha|#0000CD|#DC143C|0|||false", "Vermelha|#DC143C||0|||false",
                    "Vermelha ponta preta|#DC143C|#000000|0|||false", "Poom|#DC143C|#000000|4||14|true", "Preta|#000000||9|15||false")),
            Map.entry("Muay Thai", List.of(
                    "Branca|#FFFFFF||0|||false", "Branca ponta vermelha|#FFFFFF|#DC143C|0|||false", "Vermelha|#DC143C||0|||false",
                    "Vermelha ponta azul-clara|#DC143C|#87CEEB|0|||false", "Azul-clara|#87CEEB||0|||false",
                    "Azul-clara ponta azul-escura|#87CEEB|#00008B|0|||false", "Azul-escura|#00008B||0|||false",
                    "Azul-escura ponta preta|#00008B|#000000|0|||false", "Preta|#000000||0|||false",
                    "Preta ponta branca|#000000|#FFFFFF|0|||false", "Preta ponta branca e vermelha|#000000|#DC143C|0|||false")),
            Map.entry("Kickboxing", List.of(
                    "Branca|#FFFFFF||0|||false", "Amarela|#FFD700||0|||false", "Laranja|#FF8C00||0|||false", "Verde|#228B22||0|||false",
                    "Azul|#0000CD||0|||false", "Marrom|#8B4513||0|||false", "Preta|#000000||10|16||false")),
            Map.entry("Capoeira", List.of(
                    "Batizado infantil|#808080|#228B22|0||14|true", "Graduado infantil|#808080|#FFD700|0||14|true",
                    "Adaptado infantil|#808080|#0000CD|0||14|true", "Intermediário infantil|#228B22|#FFD700|0||14|true",
                    "Avançado infantil|#228B22|#0000CD|0||14|true", "Estagiário infantil|#FFD700|#0000CD|0||14|true",
                    "Batizado|#228B22||0|15||false", "Graduado|#FFD700||0|15||false", "Adaptado|#0000CD||0|15||false",
                    "Intermediário|#228B22|#FFD700|0|15||false", "Avançado|#228B22|#0000CD|0|15||false", "Estagiário|#FFD700|#0000CD|0|15||false",
                    "Formado|#228B22|#FFD700|0|18||false", "Monitor|#228B22|#FFFFFF|0|20||false", "Instrutor|#FFD700|#FFFFFF|0|25||false",
                    "Contramestre|#0000CD|#FFFFFF|0|30||false", "Mestre|#FFFFFF||0|35||false")),
            Map.entry("Luta Livre", List.of(
                    "Branca|#FFFFFF||4|||false", "Amarela|#FFD700||4|||false", "Laranja|#FF8C00||4|||false", "Azul|#0000CD||4|||false",
                    "Roxa|#800080||4|||false", "Marrom|#8B4513||4|||false", "Preta|#000000||10|||false")),
            Map.entry("Krav Magá", List.of(
                    "Branca|#FFFFFF||0|||false", "Amarela|#FFD700||0|||false", "Laranja|#FF8C00||0|||false", "Verde|#228B22||0|||false",
                    "Azul|#0000CD||0|||false", "Marrom|#8B4513||0|||false", "Preta|#000000||5|||false",
                    "Vermelha e branca|#DC143C|#FFFFFF|0|||false", "Vermelha|#DC143C||0|||false")));

    @Autowired ObjectMapper json;

    static Stream<String> withDefault() {
        return DEFAULTS.keySet().stream().sorted();
    }

    private AccountPrincipal member(Tenant t, Role role) {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Synthetic', 'ACTIVE')", account, account + "@synthetic.example");
        return new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, Set.of(t.unitId()));
    }

    private MockHttpServletResponse send(MockHttpServletRequestBuilder request, AccountPrincipal who) throws Exception {
        return call(request, who).getResponse();
    }

    private JsonNode body(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString());
    }

    private UUID id(String name) {
        return adminJdbc().queryForObject("select id from modality where name = ?", UUID.class, name);
    }

    private int activation(AccountPrincipal who, String name) throws Exception {
        return send(MockMvcRequestBuilders.put("/api/v1/modalities/" + id(name) + "/activation").contentType("application/json").content("{\"active\":true}"), who)
                .getStatus();
    }

    private MockHttpServletResponse graduation(AccountPrincipal who, String name) throws Exception {
        return send(MockMvcRequestBuilders.get("/api/v1/modalities/" + id(name) + "/graduation"), who);
    }

    private int save(AccountPrincipal who, String name, String levels) throws Exception {
        return send(MockMvcRequestBuilders.put("/api/v1/modalities/" + id(name) + "/graduation").contentType("application/json")
                .content("{\"enabled\":true,\"levels\":[" + levels + "]}"), who).getStatus();
    }

    private int storedLevels(Tenant t, String name) {
        return adminJdbc().queryForObject("select count(*) from graduation_level where organization_id = ? and modality_id = ?", Integer.class, t.orgId(), id(name));
    }

    private static List<String> rows(JsonNode levels) {
        var rows = new ArrayList<String>();
        levels.forEach(l -> rows.add(Stream.of("name", "color", "secondaryColor", "maxDegree", "minAge", "maxAge", "kids")
                .map(field -> l.path(field).isNull() ? "" : l.path(field).asText()).collect(Collectors.joining("|"))));
        return rows;
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("withDefault")
    @DisplayName("RN-GRA-01: ativar pela API copia nome, cores, graus, idades e ordem do padrão, com a graduação desligada, e audita a ativação")
    void activationCopiesTheDefault(String name) throws Exception {
        var t = tenant();
        var coordinator = member(t, Role.COORDINATOR);
        assertThat(activation(coordinator, name)).isEqualTo(200);
        var view = body(graduation(coordinator, name));
        assertThat(view.get("enabled").asBoolean()).isFalse();
        assertThat(rows(view.get("levels"))).containsExactlyElementsOf(DEFAULTS.get(name));
        assertThat(rows(view.get("catalogLevels"))).containsExactlyElementsOf(DEFAULTS.get(name));
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'modality.activated' and entity_id = ?",
                Integer.class, t.orgId(), id(name).toString())).isEqualTo(1);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"Boxe", "Defesa pessoal", "Kung Fu", "MMA", "Wrestling"})
    @DisplayName("RN-GRA-01, RF-MOD-01: modalidade sem padrão nasce sem níveis")
    void withoutDefaultStartsEmpty(String name) throws Exception {
        var coordinator = member(tenant(), Role.COORDINATOR);
        assertThat(activation(coordinator, name)).isEqualTo(200);
        var view = body(graduation(coordinator, name));
        assertThat(view.get("levels")).isEmpty();
        assertThat(view.get("catalogLevels")).isEmpty();
        for (JsonNode m : body(send(MockMvcRequestBuilders.get("/api/v1/modalities"), coordinator))) {
            if (m.get("name").asText().equals(name)) assertThat(m.get("levelCount").asInt()).isZero();
        }
    }

    @Test
    @DisplayName("RN-GRA-01: todo o catálogo respeita os limites da edição; posições sem buraco; infantil é quem tem idade máxima")
    void catalogRespectsTheLimits() {
        var byModality = new LinkedHashMap<String, List<Graduation.LevelInput>>();
        var positions = new LinkedHashMap<String, List<Integer>>();
        adminJdbc().query("select m.name, d.position, d.name, d.color, d.secondary_color, d.max_degree, d.min_age, d.max_age, d.kids "
                + "from modality_default_level d join modality m on m.id = d.modality_id order by m.name, d.position", rs -> {
            positions.computeIfAbsent(rs.getString(1), k -> new ArrayList<>()).add(rs.getInt(2));
            byModality.computeIfAbsent(rs.getString(1), k -> new ArrayList<>()).add(new Graduation.LevelInput(null, rs.getString(3), rs.getString(4),
                    rs.getString(5), rs.getInt(6), (Integer) rs.getObject(7), (Integer) rs.getObject(8), rs.getBoolean(9)));
        });
        assertThat(byModality.keySet()).containsExactlyInAnyOrderElementsOf(DEFAULTS.keySet());
        byModality.forEach((name, levels) -> {
            assertThatCode(() -> Graduation.checkLevels(levels)).as(name).doesNotThrowAnyException();
            assertThat(positions.get(name)).as(name).containsExactlyElementsOf(java.util.stream.IntStream.range(0, levels.size()).boxed().toList());
            assertThat(levels).as(name).allSatisfy(l -> {
                assertThat(l.kids()).isEqualTo(l.maxAge() != null);
                assertThat(l.name()).isEqualTo(l.name().strip());
            });
        });
    }

    @Test
    @DisplayName("RN-GRA-01: outra academia não recebe nem lê os níveis; só o Coordenador ativa e grava")
    void isolationAndProfiles() throws Exception {
        var a = tenant();
        var b = tenant();
        var coordinator = member(a, Role.COORDINATOR);
        var other = member(b, Role.COORDINATOR);
        assertThat(activation(coordinator, "Judô")).isEqualTo(200);
        assertThat(graduation(other, "Judô").getStatus()).isEqualTo(409);
        assertThat(storedLevels(b, "Judô")).isZero();
        assertThat(activation(other, "Judô")).isEqualTo(200);
        String level = "{\"name\":\"Só da B\",\"color\":\"#112233\",\"maxDegree\":0,\"kids\":false}";
        assertThat(save(other, "Judô", level)).isEqualTo(200);
        assertThat(rows(body(graduation(coordinator, "Judô")).get("levels"))).containsExactlyElementsOf(DEFAULTS.get("Judô"));

        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var who = member(a, role);
            assertThat(activation(who, "Karatê")).as(role.name()).isEqualTo(403);
            assertThat(save(who, "Judô", level)).as(role.name()).isEqualTo(403);
        }
        assertThat(storedLevels(a, "Karatê")).isZero();
        assertThat(storedLevels(a, "Judô")).isEqualTo(DEFAULTS.get("Judô").size());
    }
}
