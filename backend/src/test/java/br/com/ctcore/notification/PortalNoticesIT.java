package br.com.ctcore.notification;

import static br.com.ctcore.notification.PortalNoticeFixtures.accounts;
import static br.com.ctcore.notification.PortalNoticeFixtures.count;
import static br.com.ctcore.notification.PortalNoticeFixtures.link;
import static br.com.ctcore.notification.PortalNoticeFixtures.rows;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RF-POR-06, RN-RSP-02, RN-COM-11 (#1288): quem recebe cada aviso automático do portal, com banco real e o papel operacional. */
class PortalNoticesIT extends OrganizationBase {
    @Autowired PortalNotices notices;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;

    private static final PortalNotices.About NOWHERE = PortalNotices.About.at(null, null);

    private UUID account() {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", id, "aviso-" + id + "@example.com");
        return id;
    }

    private UUID student(Tenant t, String birth, UUID account) {
        UUID id = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Fictício", birth);
        adminJdbc().update("update student set account_id = ? where id = ?", account, id);
        return id;
    }

    /** Responsável com conta; {@code status} nulo: sem vínculo de portal. */
    private UUID guardian(Tenant t, boolean financial, String status, UUID... students) {
        UUID account = account(), id = UUID.randomUUID();
        adminJdbc().update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Responsável', ?, '11987654321')", id, t.orgId(), account,
                String.valueOf(10000000000L + Math.abs(id.hashCode()) % 1000000000L));
        for (UUID s : students) {
            adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, ?)", t.orgId(), s, id, financial);
        }
        if (status != null) adminJdbc().update("insert into account_link (account_id, organization_id, role, status) values (?, ?, 'GUARDIAN', ?)", account, t.orgId(), status);
        return account;
    }

    private void run(Tenant t, Consumer<PortalNotices> work) {
        transactions.provision(t.orgId(), () -> {
            work.accept(notices);
            return null;
        });
    }

    private void follow(Tenant t, UUID... students) {
        run(t, n -> n.toFollowers(t.orgId(), List.of(students), PortalNoticeType.CLASS_CLOSED, new PortalNotices.Text("Título", "Texto"), NOWHERE));
    }

    private void clear() {
        adminJdbc().update("delete from portal_notice");
    }

    @Test
    @DisplayName("Quem acompanha: o adulto com conta, só ele; o adulto sem conta e o menor, os responsáveis ligados (os dois, D3); convite pendente grava")
    void followers() {
        var t = tenant();
        UUID own = account();
        link(adminJdbc(), t.orgId(), own, "STUDENT");
        UUID adult = student(t, "1990-01-01", own);
        guardian(t, true, "ACTIVE", adult);
        follow(t, adult);
        assertThat(accounts(adminJdbc(), "CLASS_CLOSED")).containsExactly(own);

        clear();
        UUID grown = student(t, "1990-01-01", null);
        UUID parent = guardian(t, false, "PENDING", grown);
        follow(t, grown);
        assertThat(accounts(adminJdbc(), "CLASS_CLOSED")).containsExactly(parent);

        clear();
        // Adulto com conta sem vínculo de portal é tratado como ainda sem conta.
        UUID unlinked = student(t, "1990-01-01", account());
        UUID other = guardian(t, true, "ACTIVE", unlinked);
        follow(t, unlinked);
        assertThat(accounts(adminJdbc(), "CLASS_CLOSED")).containsExactly(other);

        clear();
        UUID minor = student(t, "2015-01-01", null);
        UUID financial = guardian(t, true, "ACTIVE", minor), second = guardian(t, false, "ACTIVE", minor);
        // Vínculo encerrado ou sem portal não recebe; em outro aluno, porque cada um tem no máximo dois responsáveis.
        UUID unreachable = student(t, "2015-01-01", null);
        guardian(t, true, "ENDED", unreachable);
        guardian(t, false, null, unreachable);
        follow(t, minor, unreachable);
        assertThat(accounts(adminJdbc(), "CLASS_CLOSED")).containsExactlyInAnyOrder(financial, second);
        assertThat(count(adminJdbc())).isEqualTo(1);
    }

    @Test
    @DisplayName("Dois irmãos: um aviso, duas linhas; ninguém com vínculo ou lista vazia não grava nada")
    void siblingsAndNobody() {
        var t = tenant();
        UUID a = student(t, "2015-01-01", null), b = student(t, "2016-01-01", null);
        UUID parent = guardian(t, true, "ACTIVE", a, b);
        follow(t, a, b);
        assertThat(count(adminJdbc())).isEqualTo(1);
        assertThat(rows(adminJdbc(), "CLASS_CLOSED")).extracting(r -> r.get("account_id"), r -> r.get("student_id"))
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(parent, a), org.assertj.core.groups.Tuple.tuple(parent, b));

        clear();
        UUID alone = student(t, "2015-01-01", null);
        guardian(t, true, null, alone);
        follow(t, alone);
        follow(t);
        run(t, n -> {
            var text = new PortalNotices.Text("Título", "Texto");
            n.toStudentPayers(t.orgId(), List.of(), PortalNoticeType.PLAN_PRICE_CHANGED, text, NOWHERE);
            n.toStudentPayers(t.orgId(), List.of(alone), PortalNoticeType.PLAN_PRICE_CHANGED, text, NOWHERE);
            n.toGuardians(t.orgId(), alone, PortalNoticeType.STUDENT_MAJORITY, text, NOWHERE);
            assertThat(n.toAccount(t.orgId(), null, List.of(alone), PortalNoticeType.PROOF_REFUSED, text, NOWHERE)).isFalse();
            assertThat(n.toAccount(t.orgId(), parent, List.of(), PortalNoticeType.PROOF_REFUSED, text, NOWHERE)).isFalse();
            assertThat(n.toAccount(t.orgId(), parent, List.of(alone), PortalNoticeType.PROOF_REFUSED, text, NOWHERE)).isFalse();
        });
        assertThat(count(adminJdbc())).isZero();
    }

    @Test
    @DisplayName("Pagador sem cobrança: no menor, só o financeiro; no adulto, ele mesmo. Todos os responsáveis e o autor, pelos alunos dele")
    void payersGuardiansAndAuthor() {
        var t = tenant();
        var text = new PortalNotices.Text("Título", "Texto");
        UUID own = account();
        link(adminJdbc(), t.orgId(), own, "STUDENT");
        UUID adult = student(t, "1990-01-01", own);
        UUID minor = student(t, "2015-01-01", null);
        UUID financial = guardian(t, true, "ACTIVE", minor), second = guardian(t, false, "ACTIVE", minor);

        run(t, n -> n.toStudentPayers(t.orgId(), List.of(adult, minor), PortalNoticeType.PLAN_PRICE_CHANGED, text, NOWHERE));
        assertThat(accounts(adminJdbc(), "PLAN_PRICE_CHANGED")).containsExactlyInAnyOrder(own, financial);

        run(t, n -> n.toGuardians(t.orgId(), minor, PortalNoticeType.STUDENT_MAJORITY, text, NOWHERE));
        assertThat(accounts(adminJdbc(), "STUDENT_MAJORITY")).containsExactlyInAnyOrder(financial, second);

        run(t, n -> assertThat(n.toAccount(t.orgId(), second, List.of(adult, minor), PortalNoticeType.REQUEST_APPROVED, text, NOWHERE)).isTrue());
        assertThat(rows(adminJdbc(), "REQUEST_APPROVED")).hasSize(1).allSatisfy(r -> {
            assertThat(r.get("account_id")).isEqualTo(second);
            assertThat(r.get("student_id")).isEqualTo(minor);
            assertThat(r.get("category")).isEqualTo("REQUEST");
        });
    }

    @Test
    @DisplayName("Pagador da cobrança: menor, o financeiro; adulto com responsável gravado, ele; adulto sem, o próprio; leva unidade e referência")
    void chargePayer() {
        var t = tenant();
        var text = new PortalNotices.Text("Título", "Texto");
        UUID own = account();
        link(adminJdbc(), t.orgId(), own, "STUDENT");
        UUID adult = student(t, "1990-01-01", own);
        UUID sponsored = student(t, "1990-01-01", null);
        UUID sponsor = guardian(t, true, "ACTIVE", sponsored);
        UUID minor = student(t, "2015-01-01", null);
        UUID financial = guardian(t, true, "ACTIVE", minor);
        guardian(t, false, "ACTIVE", minor);
        UUID mine = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), adult, 15000, "OPEN");
        UUID theirs = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), sponsored, 15000, "OPEN");
        adminJdbc().update("update charge set payer_guardian_id = (select guardian_id from student_guardian where student_id = ?) where id = ?", sponsored, theirs);
        UUID kids = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), minor, 15000, "OPEN");

        for (UUID charge : List.of(mine, theirs, kids)) run(t, n -> n.toPayer(t.orgId(), PortalNoticeType.CHARGE_CREATED, text, charge));
        assertThat(rows(adminJdbc(), "CHARGE_CREATED")).extracting(r -> r.get("ref_id"), r -> r.get("account_id"))
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple(mine, own), org.assertj.core.groups.Tuple.tuple(theirs, sponsor),
                        org.assertj.core.groups.Tuple.tuple(kids, financial));
        assertThat(rows(adminJdbc(), "CHARGE_CREATED")).allSatisfy(r -> {
            assertThat(r.get("ref_type")).isEqualTo("charge");
            assertThat(r.get("unit_id")).isEqualTo(t.unitId());
            assertThat(r.get("category")).isEqualTo("FINANCIAL");
        });
        run(t, n -> {
            assertThat(n.payerOf(t.orgId(), kids)).isEqualTo(financial);
            assertThat(n.payerOf(t.orgId(), UUID.randomUUID())).isNull();
        });
    }

    @Test
    @DisplayName("Isolamento: outra organização não lê (RLS forçada nas duas tabelas); o papel operacional não muda o texto nem o destinatário")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID own = account();
        link(adminJdbc(), a.orgId(), own, "STUDENT");
        follow(a, student(a, "1990-01-01", own));
        for (String table : new String[] {"portal_notice", "portal_notice_recipient"}) {
            assertThat(transactions.provision(a.orgId(), () -> jdbc.sql("select count(*) from " + table).query(Integer.class).single())).isEqualTo(1);
            assertThat(transactions.provision(b.orgId(), () -> jdbc.sql("select count(*) from " + table).query(Integer.class).single())).isZero();
        }
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            for (String forbidden : new String[] {"update portal_notice set title = 'x'", "update portal_notice_recipient set account_id = account_id"}) {
                var savepoint = app.setSavepoint();
                assertThatThrownBy(() -> sql.executeUpdate(forbidden)).hasMessageContaining("permission denied");
                app.rollback(savepoint);
            }
            assertThat(sql.executeUpdate("update portal_notice_recipient set read_at = now(), dismissed_at = now()")).isEqualTo(1);
            app.rollback();
        }
    }
}
