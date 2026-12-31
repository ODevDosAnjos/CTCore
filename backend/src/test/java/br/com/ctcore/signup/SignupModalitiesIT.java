package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.ShortName;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-CAD-10 (issue 1316): a academia nasce com as modalidades escolhidas no cadastro, ativas e oferecidas, com a graduação desligada. */
class SignupModalitiesIT extends SignupBase {
    @Autowired SignupActivation activation;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;

    private List<UUID> chosen = List.of();
    private final List<UUID> temporary = new ArrayList<>();

    @Override
    Map<String, Object> body() {
        Map<String, Object> m = super.body();
        if (!chosen.isEmpty()) m.put("modalityIds", chosen);
        return m;
    }

    /** O catálogo é global e a limpeza da base não o alcança. */
    @AfterEach
    void removeTemporaryModalities() {
        clean();
        temporary.forEach(this::remove);
    }

    private void remove(UUID modalityId) {
        admin.update("delete from modality_default_level where modality_id = ?", modalityId);
        admin.update("delete from modality where id = ?", modalityId);
    }

    private UUID temporaryModality(String name) {
        UUID id = admin.queryForObject("insert into modality (name) values (?) returning id", UUID.class, name);
        temporary.add(id);
        return id;
    }

    private UUID id(String name) {
        return admin.queryForObject("select id from modality where name = ?", UUID.class, name);
    }

    private UUID choose(String coupon, UUID... modalities) throws Exception {
        chosen = List.of(modalities);
        return confirmedSignup(coupon);
    }

    private UUID academy(UUID signup) {
        return admin.queryForObject("select organization_id from signup where id = ?", UUID.class, signup);
    }

    private UUID born(UUID... modalities) throws Exception {
        UUID signup = choose(null, modalities);
        paidByCard(signup, "k");
        return academy(signup);
    }

    private List<String> active(UUID org) {
        return admin.queryForList("select m.name from organization_modality o join modality m on m.id = o.modality_id "
                + "where o.organization_id = ? and o.active order by m.name", String.class, org);
    }

    private List<String> offered(UUID org) {
        return admin.queryForList("select m.name from unit_modality um join modality m on m.id = um.modality_id "
                + "join unit u on u.id = um.unit_id and u.organization_id = um.organization_id "
                + "where um.organization_id = ? and um.offered order by m.name", String.class, org);
    }

    private long rows(String table, UUID org) {
        return admin.queryForObject("select count(*) from " + table + " where organization_id = ?", Long.class, org);
    }

    private long rows(String table, UUID org, UUID modalityId) {
        return admin.queryForObject("select count(*) from " + table + " where organization_id = ? and modality_id = ?", Long.class, org, modalityId);
    }

    private long audits(UUID org, String action) {
        return admin.queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Long.class, org, action);
    }

    private long auditsOf(UUID org, UUID modalityId) {
        return admin.queryForObject("select count(*) from audit_log where organization_id = ? and entity_id = ?", Long.class, org, modalityId.toString());
    }

    private AccountPrincipal coordinator(UUID org) {
        admin.update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) select id, 'x', now() from account on conflict do nothing");
        UUID account = admin.queryForObject("select account_id from account_link where organization_id = ?", UUID.class, org);
        return new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), org, Role.COORDINATOR, Set.of());
    }

    private JsonNode call(AccountPrincipal p, MockHttpServletRequestBuilder request) throws Exception {
        var r = mvc.perform(request.secure(true).with(authentication(
                new UsernamePasswordAuthenticationToken(p, null, AuthorityUtils.createAuthorityList("ROLE_" + p.role()))))).andReturn();
        assertThat(r.getResponse().getStatus()).as(r.getResponse().getContentAsString()).isEqualTo(200);
        return read(r);
    }

    @Test
    @DisplayName("RN-CAD-10: cadastro com Judô e Karatê gera a academia com as duas ativas e oferecidas, nenhuma outra, graduação desligada")
    void chosenModalitiesAreBornActive() throws Exception {
        UUID org = born(id("Judô"), id("Karatê"));
        assertThat(active(org)).containsExactly("Judô", "Karatê");
        assertThat(offered(org)).containsExactly("Judô", "Karatê");
        assertThat(rows("organization_modality", org)).isEqualTo(2);
        assertThat(rows("unit_modality", org)).isEqualTo(2);
        assertThat(admin.queryForObject("select count(*) from organization_modality where graduation_enabled", Long.class)).isZero();
    }

    @Test
    @DisplayName("RN-CAD-10, RN-GRA-01: a graduação padrão é copiada ao nascer e fica desligada")
    void defaultGraduationIsCopiedTurnedOff() throws Exception {
        UUID jiuJitsu = id("Jiu-Jitsu");
        UUID org = born(jiuJitsu, id("Boxe"));
        for (UUID modalityId : chosen) {
            long defaults = admin.queryForObject("select count(*) from modality_default_level where modality_id = ?", Long.class, modalityId);
            assertThat(rows("graduation_level", org, modalityId)).isEqualTo(defaults);
        }
        assertThat(rows("graduation_level", org, jiuJitsu)).isPositive();
        assertThat(admin.queryForObject("select count(*) from organization_modality where graduation_enabled", Long.class)).isZero();
    }

    @Test
    @DisplayName("RN-CAD-09, RN-CAD-10: a fatura zerada cria a academia com as modalidades escolhidas")
    void freeInvoice() throws Exception {
        coupon("TUDO", "PERCENT", 100, null, null, true);
        UUID signup = choose("TUDO", id("Judô"), id("Karatê"));
        assertThat(read(pay(signup, "k", payBody())).path("status").asText()).isEqualTo("PAID");
        assertThat(count("signup_charge")).isZero();
        assertThat(active(academy(signup))).containsExactly("Judô", "Karatê");
        assertThat(offered(academy(signup))).containsExactly("Judô", "Karatê");
    }

    @Test
    @DisplayName("RN-CAD-10: duas ativações ao mesmo tempo e uma repetida não gravam linha nem auditoria a mais")
    void repeatedAndConcurrent() throws Exception {
        UUID signup = choose(null, id("Judô"), id("Karatê"));
        var pool = Executors.newFixedThreadPool(2);
        UUID org;
        try {
            Callable<UUID> task = () -> activation.activate(signup, null, "127.0.0.1");
            var a = pool.submit(task);
            var b = pool.submit(task);
            org = a.get();
            assertThat(b.get()).isEqualTo(org);
        } finally {
            pool.shutdownNow();
        }
        assertThat(activation.activate(signup, null, "127.0.0.1")).isEqualTo(org);
        assertThat(rows("organization_modality", org)).isEqualTo(2);
        assertThat(rows("unit_modality", org)).isEqualTo(2);
        assertThat(audits(org, "modality.activated")).isEqualTo(2);
        assertThat(audits(org, "unit.modality.offered")).isEqualTo(2);
    }

    @Test
    @DisplayName("RN-CAD-10: a modalidade que o Dono desativa continua desativada quando a ativação roda de novo")
    void deactivatedByOwnerStaysOff() throws Exception {
        UUID judo = id("Judô");
        UUID signup = choose(null, judo, id("Karatê"));
        paidByCard(signup, "k");
        UUID org = academy(signup);
        call(coordinator(org), MockMvcRequestBuilders.put("/api/v1/modalities/" + judo + "/activation").with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}"));
        assertThat(activation.activate(signup, null, "127.0.0.1")).isEqualTo(org);
        assertThat(active(org)).containsExactly("Karatê");
        assertThat(offered(org)).containsExactly("Karatê");
        assertThat(audits(org, "modality.activated")).isEqualTo(2);
    }

    @Test
    @DisplayName("RN-CAD-10: modalidade retirada do catálogo antes do pagamento é ignorada e a academia nasce com as outras")
    void removedFromCatalogIsIgnored() throws Exception {
        UUID gone = temporaryModality("Modalidade Temporária");
        UUID signup = choose(null, gone, id("Judô"));
        remove(gone);
        paidByCard(signup, "k");
        UUID org = academy(signup);
        assertThat(active(org)).containsExactly("Judô");
        assertThat(rows("organization_modality", org)).isEqualTo(1);
        assertThat(auditsOf(org, gone)).isZero();
    }

    @Test
    @DisplayName("RN-CAD-10: com todas as escolhidas retiradas do catálogo, a academia nasce sem nenhuma")
    void allRemoved() throws Exception {
        UUID gone = temporaryModality("Modalidade Temporária");
        UUID signup = choose(null, gone);
        remove(gone);
        paidByCard(signup, "k");
        UUID org = academy(signup);
        assertThat(org).isNotNull();
        assertThat(rows("organization_modality", org) + rows("unit_modality", org)).isZero();
        assertThat(count("subscription_invoice")).isEqualTo(1);
    }

    @Test
    @DisplayName("RN-CAD-10: padrão com dois níveis de mesmo nome deixa só aquela modalidade de fora e o endereço público não muda")
    void brokenDefaultLeavesOnlyThatModalityOut() throws Exception {
        UUID broken = temporaryModality("Modalidade Temporária");
        admin.update("insert into modality_default_level (modality_id, position, name, color, max_degree, kids) "
                + "values (?, 0, 'Faixa', '#112233', 0, false), (?, 1, 'faixa', '#112233', 0, false)", broken, broken);
        UUID org = born(broken, id("Judô"));
        assertThat(active(org)).containsExactly("Judô");
        assertThat(offered(org)).containsExactly("Judô");
        assertThat(rows("organization_modality", org, broken) + rows("unit_modality", org, broken) + rows("graduation_level", org, broken)).isZero();
        assertThat(auditsOf(org, broken)).isZero();
        assertThat(admin.queryForObject("select short_name from unit where organization_id = ?", String.class, org))
                .isEqualTo(ShortName.generate("Academia Fictícia", taken -> false));
    }

    @Test
    @DisplayName("RN-CAD-10: erro depois de a auditoria ser gravada desfaz também a auditoria daquela modalidade, e a academia nasce")
    void failureAfterTheAuditUndoesTheAudit() throws Exception {
        UUID jiuJitsu = id("Jiu-Jitsu");
        UUID karate = id("Karatê");
        // Só falha se a auditoria "modality.activated" da modalidade já estiver gravada: a prova de que ela existia e foi desfeita.
        admin.execute("create function signup_modality_fail() returns trigger language plpgsql as $$ begin "
                + "if exists (select 1 from audit_log where action = 'modality.activated' and entity_id = new.entity_id) then raise exception 'falha do teste'; end if; "
                + "return new; end $$");
        UUID org;
        try {
            admin.execute("create trigger signup_modality_fail before insert on audit_log for each row "
                    + "when (new.action = 'unit.modality.offered' and new.entity_id = '" + jiuJitsu + "') execute function signup_modality_fail()");
            org = born(jiuJitsu, karate);
        } finally {
            admin.execute("drop trigger if exists signup_modality_fail on audit_log");
            admin.execute("drop function signup_modality_fail()");
        }
        assertThat(rows("organization_modality", org, jiuJitsu) + rows("unit_modality", org, jiuJitsu) + rows("graduation_level", org, jiuJitsu)).isZero();
        assertThat(auditsOf(org, jiuJitsu)).isZero();
        assertThat(active(org)).containsExactly("Karatê");
        assertThat(offered(org)).containsExactly("Karatê");
        assertThat(auditsOf(org, karate)).isEqualTo(2);
        assertThat(audits(org, "organization.created")).isEqualTo(1);
        assertThat(admin.queryForObject("select activated_at is not null from signup", Boolean.class)).isTrue();
        assertThat(admin.queryForObject("select status from subscription_invoice", String.class)).isEqualTo("PAID");
    }

    @Test
    @DisplayName("RN-CAD-10, RN-AUD-02: a ativação e a oferta aparecem na auditoria, com a conta do cadastro como autora")
    void audit() throws Exception {
        UUID judo = id("Judô");
        UUID org = born(judo);
        UUID account = admin.queryForObject("select id from account", UUID.class);
        var entries = admin.queryForList("select action, actor_type, actor_id, actor_profile, unit_id from audit_log "
                + "where organization_id = ? and entity_id = ? order by action", org, judo.toString());
        assertThat(entries).extracting(e -> e.get("action")).containsExactly("modality.activated", "unit.modality.offered");
        assertThat(entries).allSatisfy(e -> assertThat(e).containsEntry("actor_type", "ACCOUNT").containsEntry("actor_id", account)
                .containsEntry("actor_profile", "COORDINATOR"));
        assertThat(entries.get(1).get("unit_id")).isEqualTo(admin.queryForObject("select id from unit where organization_id = ?", UUID.class, org));
    }

    @Test
    @DisplayName("RN-CAD-10: cada academia ganha só as suas modalidades, e a outra não as lê, nem pela RLS")
    void isolation() throws Exception {
        UUID first = born(id("Judô"));
        chosen = List.of(id("Jiu-Jitsu"), id("Karatê"));
        UUID signup = confirmedSignup("52998224725", "joana@exemplo.test", "Segunda Academia", null);
        paidByCard(signup, "k");
        UUID second = academy(signup);
        assertThat(active(first)).containsExactly("Judô");
        assertThat(active(second)).containsExactly("Jiu-Jitsu", "Karatê");
        for (String table : new String[] {"organization_modality", "unit_modality", "graduation_level"}) {
            int seen = transactions.provision(first, () -> jdbc.sql("select count(*) from " + table + " where organization_id = :o").param("o", second)
                    .query(Integer.class).single());
            assertThat(seen).as(table).isZero();
        }
        assertThat(rows("graduation_level", second)).isPositive();
    }

    @Test
    @DisplayName("RN-CAD-10, RF-CAD-05: a tela de Modalidades e os Primeiros passos do Coordenador mostram a escolha do cadastro")
    void coordinatorSeesTheChoice() throws Exception {
        AccountPrincipal p = coordinator(born(id("Judô"), id("Karatê")));
        List<String> names = new ArrayList<>();
        for (JsonNode m : call(p, MockMvcRequestBuilders.get("/api/v1/modalities"))) {
            if (m.path("active").asBoolean()) names.add(m.path("name").asText());
        }
        assertThat(names).containsExactly("Judô", "Karatê");
        List<String> done = new ArrayList<>();
        for (JsonNode s : call(p, MockMvcRequestBuilders.get("/api/v1/home/getting-started")).path("steps")) {
            if (s.path("done").asBoolean()) done.add(s.path("id").asText());
        }
        assertThat(done).contains("MODALITIES");
    }

    @Test
    @DisplayName("RN-MOD-08: o cadastro lista o catálogo em ordem alfabética, sem diferença de acento nem de maiúsculas")
    void signupOptionsAreAlphabetical() throws Exception {
        temporaryModality("Ângulo");
        temporaryModality("sambo");
        var r = mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/signup/options").secure(true)).andReturn();
        List<String> names = read(r).path("modalities").findValuesAsText("name");
        assertThat(names).startsWith("Ângulo").containsSubsequence("Muay Thai", "sambo", "Taekwondo");
    }
}
