package br.com.ctcore.audit;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.student.PortalRequestBaseAccess;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-AUD-01, RN-AUD-05 (issue 114): lista, filtros, perfis, unidades e outra organização, com banco real (limpo a cada teste). */
class AuditLogIT extends PortalRequestBaseAccess {
    private static final ObjectMapper JSON = new ObjectMapper();

    Tenant t;
    AccountPrincipal coordinator;
    AccountPrincipal administrator;

    @BeforeEach
    void people() {
        t = tenant();
        coordinator = coordinator(t);
        administrator = manager(t, Role.ADMINISTRATOR, t.unitId());
    }

    AccountPrincipal coordinator(Tenant tenant) {
        AccountPrincipal who = manager(tenant, Role.COORDINATOR);
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", who.accountId());
        return who;
    }

    UUID log(Tenant tenant, String at, String type, UUID actor, String action, String entityType, Object entityId, UUID unit) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into audit_log (id, organization_id, unit_id, actor_type, actor_id, actor_profile, action, entity_type, entity_id, "
                + "after_data, reason, ip, occurred_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, '{\"x\":1}', 'motivo-secreto', '203.0.113.9', cast(? as timestamptz))",
                id, tenant.orgId(), unit, type, actor, "ACCOUNT".equals(type) ? "COORDINATOR" : null, action, entityType, entityId.toString(), at);
        return id;
    }

    UUID log(String at, String action, UUID unit) {
        return log(t, at, "ACCOUNT", coordinator.accountId(), action, "organization", t.orgId(), unit);
    }

    JsonNode get(AccountPrincipal who, String path, int status) throws Exception {
        var response = call(MockMvcRequestBuilders.get("/api/v1/audit" + path), who).getResponse();
        assertThat(response.getStatus()).as(path + " " + response.getContentAsString()).isEqualTo(status);
        return response.getContentAsString().isEmpty() ? JSON.nullNode() : JSON.readTree(response.getContentAsString());
    }

    static List<String> values(JsonNode list, String field) {
        List<String> out = new ArrayList<>();
        list.forEach(i -> out.add(i.path(field).asText()));
        return out;
    }

    List<String> actions(AccountPrincipal who, String query) throws Exception {
        return values(get(who, query, 200).path("items"), "action");
    }

    @Test
    @DisplayName("CA1: do mais recente ao mais antigo, com quem, objeto, unidade e área, sem valores, IP nem motivo")
    void list() throws Exception {
        UUID student = student(t, "Aluna Sintética", "1990-01-01", null);
        log("2026-03-01T12:00:00Z", "organization.update", null);
        log(t, "2026-03-02T12:00:00Z", "ACCOUNT", coordinator.accountId(), "student.updated", "student", student, t.unitId());
        log(t, "2026-03-03T12:00:00Z", "SYSTEM", null, "import_file.retention_purged", "import_file", "arquivo.csv", null);

        JsonNode page = get(coordinator, "", 200);

        assertThat(page.path("size").asInt()).isEqualTo(25);
        assertThat(page.path("total").asLong()).isEqualTo(3);
        assertThat(values(page.path("items"), "action")).containsExactly("import_file.retention_purged", "student.updated", "organization.update");
        JsonNode item = page.path("items").get(1);
        assertThat(item.path("actorName").asText()).isEqualTo("Gestão Sintética");
        assertThat(item.path("actorProfile").asText()).isEqualTo("COORDINATOR");
        assertThat(item.path("subject").asText()).isEqualTo("Aluna Sintética");
        assertThat(item.path("unit").path("id").asText()).isEqualTo(t.unitId().toString());
        assertThat(item.path("area").asText()).isEqualTo("STUDENTS");
        assertThat(page.path("items").get(2).path("unit").isNull()).isTrue();
        assertThat(page.toString()).doesNotContain("motivo-secreto").doesNotContain("203.0.113.9").doesNotContain("before").doesNotContain("\"after\"");
    }

    @Test
    @DisplayName("CA2: Sistema, Site e plataforma vêm com o tipo e sem nome")
    void actorTypes() throws Exception {
        UUID staff = account("equipe@plataforma.example");
        int minute = 0;
        for (String type : new String[] {"SYSTEM", "SITE", "PLATFORM_SUPPORT", "PLATFORM_OWNER"}) {
            log(t, "2026-03-01T12:0" + minute++ + ":00Z", type, staff, "organization.update", "organization", t.orgId(), null);
        }
        JsonNode items = get(coordinator, "", 200).path("items");
        assertThat(values(items, "actorType")).containsExactly("PLATFORM_OWNER", "PLATFORM_SUPPORT", "SITE", "SYSTEM");
        items.forEach(i -> assertThat(i.path("actorName").isNull()).isTrue());
        assertThat(items.toString()).doesNotContain("equipe@plataforma.example");
        assertThat(get(coordinator, "/filters", 200).path("people")).isEmpty();
        assertThat(get(coordinator, "?actorId=" + staff, 200).path("total").asLong()).isZero();
    }

    @Test
    @DisplayName("CA3: período, pessoa e área, juntos, com as pontas no fuso de São Paulo")
    void filters() throws Exception {
        log("2026-03-10T02:59:00Z", "student.created", t.unitId()); // 09/03 23:59 em São Paulo
        log("2026-03-10T03:00:00Z", "charge.created", t.unitId());
        log("2026-03-11T02:59:00Z", "lesson.created", t.unitId());
        log("2026-03-11T03:00:00Z", "teacher.updated", null);
        log(t, "2026-03-11T04:00:00Z", "ACCOUNT", administrator.accountId(), "teacher.access_granted", "teacher", UUID.randomUUID(), null);
        log("2026-03-11T05:00:00Z", "announcement.create", null);
        log("2026-03-11T06:00:00Z", "account.password_changed", null);

        assertThat(actions(coordinator, "?from=2026-03-10&to=2026-03-10")).containsExactly("lesson.created", "charge.created");
        assertThat(actions(coordinator, "?actorId=" + administrator.accountId())).containsExactly("teacher.access_granted");
        assertThat(actions(coordinator, "?area=STUDENTS")).containsExactly("student.created");
        assertThat(actions(coordinator, "?area=FINANCIAL")).containsExactly("charge.created");
        assertThat(actions(coordinator, "?area=AGENDA")).containsExactly("lesson.created");
        assertThat(actions(coordinator, "?area=COMMUNICATION")).containsExactly("announcement.create");
        assertThat(actions(coordinator, "?area=SETTINGS")).containsExactly("teacher.updated");
        assertThat(actions(coordinator, "?area=ACCESS")).containsExactly("account.password_changed", "teacher.access_granted");
        assertThat(actions(coordinator, "?from=2026-03-10&to=2026-03-10&area=FINANCIAL&actorId=" + coordinator.accountId()))
                .containsExactly("charge.created");
        assertThat(get(coordinator, "?area=ACCESS", 200).path("total").asLong()).isEqualTo(2);
        assertThat(values(get(coordinator, "/filters", 200).path("people"), "id"))
                .containsExactlyInAnyOrder(coordinator.accountId().toString(), administrator.accountId().toString());
    }

    @Test
    @DisplayName("CA4: filtro ou página inválidos são 422 com o campo")
    void invalid() throws Exception {
        for (String[] c : new String[][] {{"?area=NADA", "area"}, {"?from=ontem", "from"}, {"?from=2026-03-02&to=2026-03-01", "to"}, {"?page=0", "page"},
                {"?size=10", "size"}}) {
            assertThat(values(get(coordinator, c[0], 422).path("fields"), "field")).as(c[0]).containsExactly(c[1]);
        }
    }

    @Test
    @DisplayName("CA5: o Administrador vê só o que é da unidade dele, na lista e nas opções, e nada sem unidade no vínculo")
    void reach() throws Exception {
        log("2026-03-01T12:00:00Z", "lesson.created", t.unitId());
        log(t, "2026-03-02T12:00:00Z", "ACCOUNT", administrator.accountId(), "lesson.updated", "lesson", UUID.randomUUID(), null);
        log("2026-03-03T12:00:00Z", "organization.update", null);

        assertThat(actions(administrator, "")).containsExactly("lesson.created");
        assertThat(actions(administrator, "?unitId=" + tenant().unitId())).containsExactly("lesson.created"); // a unidade de fora na URL não entra
        assertThat(actions(coordinator, "")).containsExactly("organization.update", "lesson.updated", "lesson.created"); // o Dono vê as da academia inteira
        JsonNode options = get(administrator, "/filters", 200);
        assertThat(values(options.path("people"), "id")).containsExactly(coordinator.accountId().toString());
        assertThat(actions(manager(t, Role.ADMINISTRATOR), "")).isEmpty();
    }

    @Test
    @DisplayName("CA6: Professor, Aluno e Responsável 403; sem sessão 401")
    void forbidden() throws Exception {
        for (String path : new String[] {"", "/filters"}) {
            for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) get(manager(t, role, t.unitId()), path, 403);
            get(null, path, 401);
        }
    }

    long exports() {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = 'audit.exported'", Long.class);
    }

    List<UUID> exportUnits(AccountPrincipal who) {
        return adminJdbc().queryForList("select unit_id from audit_log where action = 'audit.exported' and actor_id = ?", UUID.class, who.accountId());
    }

    @Test
    @DisplayName("116 CA1 e CA3: a exportação traz o filtro inteiro, sem página, e grava filtros e quantidade sem entrar no arquivo")
    void export() throws Exception {
        for (int i = 10; i < 40; i++) log("2026-03-01T12:" + i + ":00Z", "lesson.created", t.unitId());
        log("2026-03-02T12:00:00Z", "charge.created", t.unitId());

        JsonNode items = get(coordinator, "/export?area=AGENDA&from=2026-03-01", 200).path("items");

        assertThat(values(items, "action")).hasSize(30).containsOnly("lesson.created");
        assertThat(values(items, "at")).isSortedAccordingTo(java.util.Comparator.<String>reverseOrder());
        assertThat(items.toString()).doesNotContain("motivo-secreto").doesNotContain("203.0.113.9");
        var row = adminJdbc().queryForMap("select organization_id, unit_id, actor_id, actor_profile, entity_type, ip, after_data ->> 'rows' as n, "
                + "after_data ->> 'area' as area, after_data ->> 'from' as since from audit_log where action = 'audit.exported'");
        assertThat(row).containsEntry("organization_id", t.orgId()).containsEntry("unit_id", null).containsEntry("actor_id", coordinator.accountId())
                .containsEntry("actor_profile", "COORDINATOR").containsEntry("entity_type", "audit").containsEntry("n", "30").containsEntry("area", "AGENDA")
                .containsEntry("since", "2026-03-01");
        assertThat(row.get("ip")).isNotNull();
        assertThat(actions(coordinator, "?area=SETTINGS")).containsExactly("audit.exported");
    }

    @Test
    @DisplayName("116 CA2: o Administrador exporta só a unidade dele; outra organização sai vazia")
    void exportReach() throws Exception {
        log("2026-03-01T12:00:00Z", "lesson.created", t.unitId());
        log("2026-03-02T12:00:00Z", "lesson.updated", null);
        log("2026-03-03T12:00:00Z", "organization.update", null);
        Tenant other = tenant();
        AccountPrincipal stranger = coordinator(other);
        log(other, "2026-03-01T12:00:00Z", "ACCOUNT", stranger.accountId(), "organization.update", "organization", other.orgId(), other.unitId());

        assertThat(values(get(administrator, "/export", 200).path("items"), "action")).containsExactly("lesson.created");
        assertThat(values(get(administrator, "/export?unitId=" + other.unitId(), 200).path("items"), "action")).containsExactly("audit.exported", "lesson.created"); // a exportação anterior também é da unidade
        assertThat(get(coordinator, "/export?actorId=" + stranger.accountId(), 200).path("items")).isEmpty();
        JsonNode all = get(coordinator, "/export?unitId=" + other.unitId(), 200).path("items");
        assertThat(values(all, "action")).containsSubsequence("organization.update", "lesson.updated", "lesson.created");
        assertThat(all.toString()).doesNotContain(other.unitId().toString());
        // D6: vale a única unidade do Administrador; a de outra organização nunca é gravada.
        assertThat(exportUnits(administrator)).containsExactly(t.unitId(), t.unitId());
        assertThat(exportUnits(coordinator)).containsExactly(null, null);
    }

    @Test
    @DisplayName("116 CA2 a CA5: 403, 401 e 422 não gravam; até 50.000 exporta, acima recusa")
    void exportRefused() throws Exception {
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) get(manager(t, role, t.unitId()), "/export", 403);
        get(null, "/export", 401);
        for (String[] c : new String[][] {{"?area=NADA", "area"}, {"?from=ontem", "from"}, {"?from=2026-03-02&to=2026-03-01", "to"}}) {
            assertThat(values(get(coordinator, "/export" + c[0], 422).path("fields"), "field")).as(c[0]).containsExactly(c[1]);
        }
        assertThat(exports()).isZero();

        // audit_log só aceita insert: o filtro por área deixa de fora o próprio registro da exportação.
        String many = "insert into audit_log (organization_id, actor_type, action, entity_type, entity_id, occurred_at) "
                + "select ?, 'SYSTEM', 'lesson.generated', 'lesson', 'x', timestamptz '2026-03-01T12:00:00Z' from generate_series(1, ?)";
        adminJdbc().update(many, t.orgId(), AuditLog.MAX_EXPORT);
        assertThat(get(coordinator, "/export?area=AGENDA", 200).path("items").size()).isEqualTo(AuditLog.MAX_EXPORT);
        adminJdbc().update(many, t.orgId(), 1);
        assertThat(values(get(coordinator, "/export?area=AGENDA", 422).path("fields"), "field")).containsExactly("from");
        assertThat(exports()).isEqualTo(1);
    }

    @Test
    @DisplayName("CA7: nada de outra organização, nem com actorId ou unidade dela na URL")
    void isolation() throws Exception {
        Tenant other = tenant();
        AccountPrincipal stranger = coordinator(other);
        log(other, "2026-03-01T12:00:00Z", "ACCOUNT", stranger.accountId(), "organization.update", "organization", other.orgId(), other.unitId());

        assertThat(actions(coordinator, "")).isEmpty();
        assertThat(actions(coordinator, "?actorId=" + stranger.accountId())).isEmpty();
        assertThat(actions(coordinator, "?unitId=" + other.unitId())).isEmpty();
        JsonNode options = get(coordinator, "/filters", 200);
        assertThat(options.path("people")).isEmpty();
    }

    UUID change(Tenant tenant, String action, String entityType, Object entityId, UUID unit, String before, String after, String reason, String code) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into audit_log (id, organization_id, unit_id, actor_type, actor_id, actor_profile, action, entity_type, entity_id, "
                + "before_data, after_data, reason, reason_code, ip, occurred_at) values (?, ?, ?, 'ACCOUNT', ?, 'COORDINATOR', ?, ?, ?, cast(? as jsonb), "
                + "cast(? as jsonb), ?, ?, '203.0.113.9', now())", id, tenant.orgId(), unit, coordinator.accountId(), action, entityType, entityId.toString(),
                before, after, reason, code);
        return id;
    }

    static JsonNode field(JsonNode detail, String name) {
        for (JsonNode change : detail.path("changes")) if (change.path("field").asText().equals(name)) return change;
        throw new AssertionError(name + " não veio em " + detail);
    }

    @Test
    @DisplayName("RF-AUD-02 CA1, CA4: antes e depois campo a campo, nomes no lugar de identificadores, motivo, atalho e sem IP")
    void detail() throws Exception {
        UUID student = student(t, "Aluna Sintética", "1990-01-01", null);
        UUID unknown = UUID.randomUUID();
        UUID id = change(t, "student.updated", "student", student, t.unitId(), "{\"name\":\"Antiga\",\"unitIds\":[\"" + t.unitId() + "\",\"" + unknown + "\"]}",
                "{\"name\":\"Nova\",\"unitIds\":[\"" + t.unitId() + "\"],\"modalities\":[\"" + unknown + ":" + unknown + ":3\"],\"target\":\"UNIT:" + t.unitId() + "\"}", "Texto do motivo", "OTHER");

        JsonNode detail = get(coordinator, "/" + id, 200);

        assertThat(detail.path("action").asText()).isEqualTo("student.updated");
        assertThat(detail.path("subject").asText()).isEqualTo("Aluna Sintética");
        assertThat(field(detail, "name").path("before").asText()).isEqualTo("Antiga");
        assertThat(field(detail, "name").path("after").asText()).isEqualTo("Nova");
        assertThat(field(detail, "unitIds").path("before").get(0).asText()).isEqualTo("Unit");
        assertThat(field(detail, "unitIds").toString()).doesNotContain(t.unitId().toString());
        assertThat(field(detail, "unitIds").path("before").get(1).isNull()).isTrue();
        assertThat(field(detail, "modalities").path("before").isNull()).isTrue();
        assertThat(field(detail, "modalities").path("after").get(0).asText()).isEqualTo("3");
        assertThat(field(detail, "target").path("after").asText()).startsWith("UNIT:").doesNotContain(t.unitId().toString());
        assertThat(detail.path("reason").asText()).isEqualTo("Texto do motivo");
        assertThat(detail.path("reasonCode").asText()).isEqualTo("OTHER");
        assertThat(detail.path("anonymized").asBoolean()).isFalse();
        assertThat(detail.path("target").path("type").asText()).isEqualTo("student");
        assertThat(detail.path("target").path("id").asText()).isEqualTo(student.toString());
        assertThat(detail.toString()).doesNotContain("203.0.113.9").doesNotContain(unknown.toString());
    }

    @Test
    @DisplayName("RF-AUD-02 CA3, CA5: só criação, sem valores e item excluído sem atalho")
    void detailWithoutSides() throws Exception {
        UUID created = change(t, "lesson.created", "lesson", UUID.randomUUID(), t.unitId(), null, "{\"title\":\"Aula\"}", null, null);
        UUID empty = change(t, "account.password_changed", "account", coordinator.accountId(), null, null, null, null, null);

        JsonNode detail = get(coordinator, "/" + created, 200);
        assertThat(field(detail, "title").path("before").isNull()).isTrue();
        assertThat(field(detail, "title").path("after").asText()).isEqualTo("Aula");
        assertThat(detail.path("target").isNull()).isTrue();
        assertThat(detail.path("reason").isNull()).isTrue();
        assertThat(get(coordinator, "/" + empty, 200).path("changes")).isEmpty();
    }

    @Test
    @DisplayName("RF-AUD-02 CA8 (RN-LGP-06): aluno anonimizado, direto ou pela cobrança, sem valores nem motivo")
    void detailAnonymized() throws Exception {
        UUID student = student(t, "Aluna Sintética", "1990-01-01", null);
        UUID id = change(t, "student.updated", "student", student, t.unitId(), "{\"name\":\"Antiga\"}", "{\"name\":\"Nova\"}", "nome antigo", "OTHER");
        adminJdbc().update("update student set anonymized_at = now() where id = ?", student);

        JsonNode detail = get(coordinator, "/" + id, 200);

        assertThat(detail.path("anonymized").asBoolean()).isTrue();
        assertThat(detail.path("changes")).isEmpty();
        assertThat(detail.path("reason").isNull()).isTrue();
        assertThat(detail.path("reasonCode").isNull()).isTrue();
        assertThat(detail.toString()).doesNotContain("Antiga").doesNotContain("nome antigo");
    }

    @Test
    @DisplayName("RF-AUD-02 CA7: perfis, unidades, outra organização e registro inexistente")
    void detailAccess() throws Exception {
        Tenant other = tenant();
        AccountPrincipal stranger = coordinator(other);
        UUID own = change(t, "lesson.updated", "organization", t.orgId(), t.unitId(), null, "{\"unitId\":\"" + other.unitId() + "\"}", null, null);
        UUID theirs = change(other, "lesson.updated", "organization", other.orgId(), other.unitId(), null, null, null, null);
        UUID noUnit = change(t, "organization.update", "organization", t.orgId(), null, null, null, null, null);

        assertThat(field(get(administrator, "/" + own, 200), "unitId").path("after").isNull()).isTrue();
        get(administrator, "/" + theirs, 404);
        get(coordinator, "/" + theirs, 404);
        get(manager(t, Role.ADMINISTRATOR), "/" + own, 404);
        get(administrator, "/" + noUnit, 404);
        get(coordinator, "/" + noUnit, 200);
        get(stranger, "/" + own, 404);
        get(coordinator, "/" + UUID.randomUUID(), 404);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) get(manager(t, role, t.unitId()), "/" + own, 403);
        get(null, "/" + own, 401);
    }
}
