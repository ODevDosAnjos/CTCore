package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.SeedDataIT;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Issue 1290 (RN-COB-21): o que fica no banco do link de pagamento, com a RLS e o papel de execução. */
class PayLinksIT extends OrganizationBase {
    private static final OffsetDateTime NOW = OffsetDateTime.parse("2026-12-08T12:00:00Z");

    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;

    @BeforeEach
    @AfterEach
    void cleanLinks() {
        SeedDataIT.cleanAll(adminJdbc());
    }

    private <T> T in(Tenant t, Supplier<T> work) {
        return transactions.provision(t.orgId(), work);
    }

    private String issue(PayLinks links, Tenant t, UUID charge) {
        return in(t, () -> links.issue(t.orgId(), charge, NOW));
    }

    private UUID charge(Tenant t, UUID student) {
        return BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 10000, "OPEN");
    }

    private int rows() {
        return adminJdbc().queryForObject("select count(*) from charge_pay_link", Integer.class);
    }

    @Test
    @DisplayName("T1: o mesmo link em todos os envios, um por cobrança, e no banco só o hash")
    void sameLinkOnlyTheHash() {
        var t = tenant();
        var links = PayLinkFixtures.links(jdbc);
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Sintético");
        UUID first = charge(t, student), second = charge(t, student);

        String link = issue(links, t, first);

        assertThat(link).isEqualTo(PayLinkFixtures.link(first));
        assertThat(issue(links, t, first)).isEqualTo(link);
        assertThat(issue(links, t, second)).isNotEqualTo(link);
        assertThat(rows()).isEqualTo(2);
        String code = link.substring(link.lastIndexOf('/') + 1);
        assertThat(adminJdbc().queryForObject("select code_hash from charge_pay_link where charge_id = ?", String.class, first)).isEqualTo(Codes.hash(code));
        assertThat(adminJdbc().queryForList("select charge_pay_link::text from charge_pay_link", String.class)).noneMatch(row -> row.contains(code));
        assertThat(in(t, () -> links.current(t.orgId(), first))).contains(code);
    }

    @Test
    @DisplayName("T4: o código muda com quem paga; com outro segredo, a volta do simulador não o reconstrói")
    void followsThePayer() {
        var t = tenant();
        var links = PayLinkFixtures.links(jdbc);
        UUID kid = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Criança Sintética", "2016-01-01");
        UUID guardian = BillingFixtures.guardian(adminJdbc(), t.orgId(), kid, true);
        UUID charge = charge(t, kid);
        assertThat(in(t, () -> links.current(t.orgId(), charge))).isEmpty();

        assertThat(issue(links, t, charge)).isEqualTo("https://app.test/pagar/" + Codes.derived(PayLinks.key(PayLinkFixtures.KEY), "pay-link:v1|" + charge + "|" + guardian));

        var rotated = new PayLinks(jdbc, PayLinkFixtures.BASE, "Y2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2M=");
        assertThat(in(t, () -> rotated.current(t.orgId(), charge))).isEmpty();
        assertThat(issue(rotated, t, charge)).isNotEqualTo(PayLinkFixtures.link(charge));
        assertThat(rows()).isEqualTo(1);
    }

    @Test
    @DisplayName("T6, T13: outra organização não lê a linha, a função pública devolve só organização e cobrança, e apagar a cobrança leva o link")
    void isolationAndRemoval() {
        var t = tenant();
        var other = tenant();
        var links = PayLinkFixtures.links(jdbc);
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluno Sintético");
        UUID kept = charge(t, student), deleted = charge(t, student);
        String link = issue(links, t, kept);
        issue(links, t, deleted);
        String hash = Codes.hash(link.substring(link.lastIndexOf('/') + 1));

        assertThat((int) in(other, () -> jdbc.sql("select count(*) from charge_pay_link").query(Integer.class).single())).isZero();
        in(other, () -> {
            links.revokeStudent(other.orgId(), student);
            return null;
        });
        assertThat(rows()).isEqualTo(2);
        List<java.util.Map<String, Object>> found = jdbc.sql("select * from public_charge_link(:hash)").param("hash", hash).query().listOfRows();
        assertThat(found).singleElement().satisfies(row -> assertThat(row).containsOnlyKeys("organization_id", "charge_id")
                .containsEntry("organization_id", t.orgId()).containsEntry("charge_id", kept));

        adminJdbc().update("delete from charge where id = ?", deleted);
        assertThat(rows()).isEqualTo(1);
        in(t, () -> {
            links.revokeStudent(t.orgId(), student);
            return null;
        });
        assertThat(rows()).isZero();
    }
}
