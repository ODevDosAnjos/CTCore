package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RF-MAT-04: lista da gestão, Aprovar e Recusar, alcance da academia, perfis, isolamento, e-mail ao aluno e portão do termo, com banco real. */
class PortalRequestControllerIT extends PortalRequestBase {
    private record World(Tenant t, UUID acc, UUID student, Setup m, AccountPrincipal who, String openId) {}

    private World world() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno-" + UUID.randomUUID() + "@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        Setup m = setup(t, s, 0);
        accepted(t, s, acc);
        var who = portal(t, acc, Role.STUDENT);
        String id = body(request(who, s, classChange(m))).get("id").asText();
        return new World(t, acc, s, m, who, id);
    }

    @Test
    @DisplayName("CA6: Administrador e Coordenador veem os pedidos da academia; vínculo sem academia, nada; filtros status e kind; Professor e portal 403; outra academia nunca aparece (404)")
    void listing() throws Exception {
        World w = world();
        UUID accB = account("aluno-b@portal.example");
        UUID sb = student(w.t(), "Aluno B", "1990-01-01", accB);
        Setup mb = setup(w.t(), sb, 1);
        accepted(w.t(), sb, accB);
        var whoB = portal(w.t(), accB, Role.STUDENT);
        assertThat(request(whoB, sb, planChange(mb)).getStatus()).isEqualTo(201);
        assertThat(request(whoB, sb, closure(mb, "OTHER")).getStatus()).isEqualTo(201);

        Tenant neighbor = tenant();
        UUID accC = account("aluno-c@portal.example");
        UUID sc = student(neighbor, "Aluno C", "1990-01-01", accC);
        Setup mc = setup(neighbor, sc, 2);
        accepted(neighbor, sc, accC);
        assertThat(request(portal(neighbor, accC, Role.STUDENT), sc, classChange(mc)).getStatus()).isEqualTo(201);

        var adminA = who(w.t(), Role.ADMINISTRATOR);
        var adminB = who(neighbor, Role.ADMINISTRATOR);
        var coordinator = who(w.t(), Role.COORDINATOR);

        var forA = body(manage("GET", "", adminA, null));
        assertThat(forA.get("items")).hasSize(3);
        assertThat(forA.get("items").get(0).get("kind").asText()).isEqualTo("CLASS_CHANGE");
        assertThat(forA.get("items").get(0).get("studentName").asText()).isEqualTo("Aluno Um");
        assertThat(forA.get("total").asInt()).isEqualTo(3);
        assertThat(body(manage("GET", "", adminB, null)).get("items")).hasSize(1)
                .allSatisfy(i -> assertThat(i.get("studentName").asText()).isEqualTo("Aluno C"));
        var all = body(manage("GET", "", coordinator, null));
        assertThat(all.get("items")).hasSize(3);
        assertThat(all.get("items").findValuesAsText("id").get(0)).isEqualTo(w.openId());
        assertThat(body(manage("GET", "?kind=CLOSURE", coordinator, null)).get("items")).hasSize(1);
        var counts = body(manage("GET", "?kind=CLOSURE", coordinator, null)).get("counts");
        assertThat(counts.get("total").asInt()).isEqualTo(3);
        assertThat(counts.get("CLASS_CHANGE").asInt()).isEqualTo(1);
        assertThat(counts.get("PLAN_CHANGE").asInt()).isEqualTo(1);
        assertThat(counts.get("CLOSURE").asInt()).isEqualTo(1);
        assertThat(counts.get("NEW_MODALITY").asInt()).isZero();
        assertThat(forA.get("counts").get("total").asInt()).isEqualTo(3);
        assertThat(body(manage("GET", "", adminB, null)).get("counts").get("total").asInt()).isEqualTo(1);
        assertThat(body(manage("GET", "?unitId=" + neighbor.unitId(), adminA, null)).get("counts").get("total").asInt()).isEqualTo(3); // a unidade de outra academia na URL não entra
        assertThat(body(manage("GET", "?status=ALL", coordinator, null)).get("counts").get("total").asInt()).isEqualTo(3);
        assertThat(body(manage("GET", "", who(tenant(), Role.COORDINATOR), null)).get("counts").get("total").asInt()).isZero();
        assertThat(body(manage("GET", "?unitId=" + neighbor.unitId(), adminA, null)).get("items")).hasSize(3)
                .noneSatisfy(i -> assertThat(i.get("studentName").asText()).isEqualTo("Aluno C"));
        var nobody = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        var none = body(manage("GET", "", nobody, null));
        assertThat(none.get("items")).isEmpty();
        assertThat(none.get("counts").get("total").asInt()).isZero();
        assertThat(manage("GET", "/" + w.openId(), nobody, null).getStatus()).isEqualTo(404);
        assertThat(body(manage("GET", "?status=REFUSED", coordinator, null)).get("items")).isEmpty();
        assertThat(manage("GET", "?status=XX", coordinator, null).getStatus()).isEqualTo(400);
        assertThat(manage("GET", "?kind=XX", coordinator, null).getStatus()).isEqualTo(400);
        // RNF-51: tipo em lista (OU), período pela criação, fila do mais antigo e 50 valores
        assertThat(body(manage("GET", "?kind=CLOSURE,PLAN_CHANGE", coordinator, null)).get("items")).hasSize(2);
        assertThat(body(manage("GET", "?kind=CLOSURE,PLAN_CHANGE,CLASS_CHANGE", coordinator, null)).get("items")).hasSize(3);
        String today = adminJdbc().queryForObject("select (now() at time zone 'America/Sao_Paulo')::date", String.class);
        assertThat(body(manage("GET", "?from=" + today + "&to=" + today, coordinator, null)).get("items")).hasSize(3);
        assertThat(body(manage("GET", "?from=" + java.time.LocalDate.parse(today).plusDays(1), coordinator, null)).get("items")).isEmpty();
        assertThat(manage("GET", "?from=2026-10-10&to=2026-10-01", coordinator, null).getStatus()).isEqualTo(400);
        assertThat(manage("GET", "?kind=" + String.join(",", java.util.stream.Stream.generate(() -> UUID.randomUUID().toString()).limit(51).toList()), coordinator, null).getStatus())
                .isEqualTo(400);

        assertThat(manage("GET", "", who(w.t(), Role.TEACHER), null).getStatus()).isEqualTo(403);
        assertThat(manage("GET", "/" + w.openId(), who(w.t(), Role.TEACHER), null).getStatus()).isEqualTo(403);
        assertThat(manage("GET", "/" + w.openId(), adminA, null).getStatus()).isEqualTo(200);
        assertThat(manage("GET", "/" + w.openId(), adminB, null).getStatus()).isEqualTo(404);
        assertThat(manage("GET", "/" + w.openId(), who(tenant(), Role.COORDINATOR), null).getStatus()).isEqualTo(404);
        assertThat(body(manage("GET", "", who(tenant(), Role.COORDINATOR), null)).get("items")).isEmpty();
    }

    @Test
    @DisplayName("CA4, CA9: o pedido traz expiresAt na data da unidade (30 dias; 8 no encerramento), a turma e o plano atuais, e nada disso no pedido de nova modalidade")
    void expiryAndCurrent() throws Exception {
        World w = world();
        String closure = body(request(w.who(), w.student(), closure(w.m(), "OTHER"))).get("id").asText();
        // 01:30 UTC de 10/03 ainda é 09/03 em America/Sao_Paulo
        adminJdbc().update("update portal_request set created_at = '2026-03-10T01:30:00Z'");
        var items = body(manage("GET", "", who(w.t(), Role.COORDINATOR), null)).get("items");
        for (var r : items) {
            boolean isClosure = r.get("id").asText().equals(closure);
            assertThat(r.get("expiresAt").asText()).isEqualTo(isClosure ? "2026-03-17" : "2026-04-08");
            assertThat(r.get("currentClass").asText()).isEqualTo(adminJdbc().queryForObject("select name from training_class where id = ?", String.class, w.m().klass()));
            assertThat(r.get("currentPlan").asText()).isEqualTo(adminJdbc().queryForObject("select name from plan where id = ?", String.class, w.m().plan()));
        }
        assertThat(items).hasSize(2);
    }

    @Test
    @DisplayName("#903: a rota de aprovar nÃ£o existe mais; o pedido sÃ³ Ã© aprovado ao aplicar a troca ou a matrÃ­cula (PortalRequestApplyIT)")
    void approveRouteIsGone() throws Exception {
        World w = world();
        var admin = manager(w.t(), Role.ADMINISTRATOR, w.t().unitId());
        assertThat(manage("POST", "/" + w.openId() + "/approve", admin, null).getStatus()).isGreaterThanOrEqualTo(400);
        assertThat(requests("id = ? and status = 'OPEN'", UUID.fromString(w.openId()))).isEqualTo(1);
    }

    @Test
    @DisplayName("CA8: Recusar exige o motivo da lista (Outro com texto de 3 a 200); com motivo, Recusado e e-mail com o rótulo; recusar o encerramento libera novo pedido")
    void refuse() throws Exception {
        World w = world();
        var admin = manager(w.t(), Role.ADMINISTRATOR, w.t().unitId());
        assertThat(manage("POST", "/" + w.openId() + "/refuse", admin, null).getStatus()).isEqualTo(400);
        assertThat(manage("POST", "/" + w.openId() + "/refuse", admin, "{\"reason\":\"OTHER\",\"reasonText\":\"ab\"}").getStatus()).isEqualTo(400);
        assertThat(manage("POST", "/" + w.openId() + "/refuse", admin, "{\"reason\":\"NOPE\"}").getStatus()).isEqualTo(400);
        assertThat(requests("id = ? and status = 'OPEN'", UUID.fromString(w.openId()))).isEqualTo(1);
        assertThat(manage("POST", "/" + w.openId() + "/refuse", admin, "{\"reason\":\"NO_VACANCY\"}").getStatus()).isEqualTo(200);
        assertThat(requests("id = ? and status = 'REFUSED'", UUID.fromString(w.openId()))).isEqualTo(1);
        assertThat(auditsOf("portal_request.refused", w.openId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'portal_request.refused' and reason_code = 'NO_VACANCY' and entity_id = ?", Integer.class, w.openId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where template = 'PORTAL_REQUEST' and to_email = (select email from account where id = ?)",
                Integer.class, w.acc())).isZero(); // issue 1289: a recusa é só no portal

        String closure = body(request(w.who(), w.student(), closure(w.m(), "OTHER"))).get("id").asText();
        var options = body(get(w.who(), "/students/" + w.student() + "/request-options"));
        assertThat(options.get("modalities").get(0).get("closureRequestedAt").isNull()).isFalse();
        assertThat(manage("POST", "/" + closure + "/refuse", admin, "{\"reason\":\"OTHER\",\"reasonText\":\"Vamos conversar\"}").getStatus()).isEqualTo(200);
        options = body(get(w.who(), "/students/" + w.student() + "/request-options"));
        assertThat(options.get("modalities").get(0).get("closureRequestedAt").isNull()).isTrue();
        assertThat(request(w.who(), w.student(), closure(w.m(), "FINANCIAL")).getStatus()).isEqualTo(201);
    }

    @Test
    @DisplayName("CA6, CA17: Administrador fora do alcance não decide (404); gestão nas rotas do portal e portal nas da gestão, 403; sem sessão, 401; termo pendente, 403 TERM_PENDING")
    void profiles() throws Exception {
        World w = world();
        var outsider = new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), w.t().orgId(), Role.ADMINISTRATOR, java.util.Set.of());
        assertThat(manage("POST", "/" + w.openId() + "/refuse", outsider, "{\"reason\":\"NO_VACANCY\"}").getStatus()).isEqualTo(404);
        assertThat(manage("POST", "/" + w.openId() + "/refuse", who(w.t(), Role.TEACHER), "{\"reason\":\"NO_VACANCY\"}").getStatus()).isEqualTo(403);
        assertThat(manage("POST", "/" + w.openId() + "/refuse", w.who(), "{\"reason\":\"NO_VACANCY\"}").getStatus()).isEqualTo(403);
        assertThat(manage("GET", "", w.who(), null).getStatus()).isEqualTo(403);
        assertThat(manage("GET", "", null, null).getStatus()).isEqualTo(401);
        assertThat(requests("id = ? and status = 'OPEN'", UUID.fromString(w.openId()))).isEqualTo(1);

        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.COORDINATOR, Role.TEACHER}) {
            var staff = who(w.t(), role);
            assertThat(request(staff, w.student(), classChange(w.m())).getStatus()).isEqualTo(403);
            assertThat(get(staff, "/students/" + w.student() + "/requests").getStatus()).isEqualTo(403);
            assertThat(get(staff, "/students/" + w.student() + "/request-options").getStatus()).isEqualTo(403);
        }
        assertThat(request(null, w.student(), classChange(w.m())).getStatus()).isEqualTo(401);

        publish(w.t(), "ENROLLMENT", 2, true);
        var pending = request(w.who(), w.student(), planChange(w.m()));
        assertThat(pending.getStatus()).isEqualTo(403);
        assertThat(body(pending).get("code").asText()).isEqualTo("TERM_PENDING");
        assertThat(get(w.who(), "/students/" + w.student() + "/requests").getStatus()).isEqualTo(403);
        assertThat(get(w.who(), "/students/" + w.student() + "/request-options").getStatus()).isEqualTo(403);
    }
}
