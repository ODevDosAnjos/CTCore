package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-ASS-21 e 22: vagas de Administrador, o registro por mudança de total (gatilho) e o pico do ciclo. */
class SeatPeaksIT extends SubscriptionBase {
    private UUID unit(Tenant t, String name) {
        return adminJdbc().queryForObject("insert into unit (organization_id, name, short_name) values (?, ?, ?) returning id", UUID.class, t.orgId(), name, name + "-" + t.orgId());
    }

    private UUID admin(Tenant t, String role, String status, UUID... units) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pessoa Sintética', 'ACTIVE')", account, "seat-" + account + "@example.com");
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", link, account, t.orgId(), role, status);
        for (UUID u : units) adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, t.orgId(), u);
        return link;
    }

    private int seatsNow(Tenant t) {
        return Scope.run(tx, t.orgId(), () -> seats.current(t.orgId()));
    }

    private List<Integer> log(Tenant t) {
        return adminJdbc().queryForList("select seats from admin_seat_log where organization_id = ? order by id", Integer.class, t.orgId());
    }

    private void logAt(Tenant t, int total, String at) {
        adminJdbc().update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, ?, ?::timestamptz)", t.orgId(), total, at);
    }

    @Test
    @DisplayName("CA1: Administrador em 2 unidades conta 2; Coordenador que também é Administrador e convite pendente não contam")
    void counting() {
        var t = tenant();
        UUID second = unit(t, "segunda");
        admin(t, "ADMINISTRATOR", "ACTIVE", t.unitId(), second);
        UUID both = admin(t, "ADMINISTRATOR", "ACTIVE", t.unitId());
        adminJdbc().update("update account_link set account_id = (select account_id from account_link where id = ?) where id = ?", both, admin(t, "COORDINATOR", "ACTIVE"));
        admin(t, "ADMINISTRATOR", "PENDING", t.unitId());
        assertThat(seatsNow(t)).isEqualTo(2);
    }

    @Test
    @DisplayName("CA3: o registro tem uma linha por mudança de total (convite aceito, unidade acrescentada, desativação) e nada quando o total não muda")
    void logOnlyChanges() {
        var t = tenant();
        UUID second = unit(t, "segunda");
        UUID link = admin(t, "ADMINISTRATOR", "PENDING", t.unitId());
        assertThat(log(t)).isEmpty();
        adminJdbc().update("update account_link set status = 'ACTIVE' where id = ?", link);
        adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, t.orgId(), second);
        adminJdbc().update("update account_link set status = 'ACTIVE' where id = ?", link);
        adminJdbc().update("update account_link set status = 'ENDED' where id = ?", link);
        assertThat(log(t)).containsExactly(1, 2, 0);
    }

    @Test
    @DisplayName("CA2: a troca da pessoa na mesma unidade na mesma transação não cria pico falso")
    void swapInOneTransaction() {
        var t = tenant();
        UUID a = admin(t, "ADMINISTRATOR", "ACTIVE", t.unitId());
        UUID b = admin(t, "ADMINISTRATOR", "PENDING", t.unitId());
        var jdbc = adminJdbc();
        new org.springframework.transaction.support.TransactionTemplate(new org.springframework.jdbc.datasource.DataSourceTransactionManager(jdbc.getDataSource())).executeWithoutResult(s -> {
            jdbc.update("update account_link set status = 'ENDED' where id = ?", a);
            jdbc.update("update account_link set status = 'ACTIVE' where id = ?", b);
        });
        assertThat(log(t)).containsExactly(1);
    }

    @Test
    @DisplayName("CA2 e CA5: o pico do ciclo é o maior total que valeu em algum momento, incluindo o que já valia no início; a saída só aparece no ciclo seguinte")
    void peak() {
        var t = tenant();
        logAt(t, 1, "2026-05-10T12:00:00Z");
        logAt(t, 2, "2026-06-05T12:00:00Z");
        logAt(t, 1, "2026-06-20T12:00:00Z"); // junho abre com 2 (pico 2 mesmo com a saída no meio); julho abre com 1
        LocalDate may = LocalDate.parse("2026-05-15"), june = LocalDate.parse("2026-06-15"), july = LocalDate.parse("2026-07-15"), august = LocalDate.parse("2026-08-15");
        assertThat(Scope.run(tx, t.orgId(), () -> seats.peak(t.orgId(), may, june))).isEqualTo(2);
        assertThat(Scope.run(tx, t.orgId(), () -> seats.peak(t.orgId(), june, july))).isEqualTo(2);
        assertThat(Scope.run(tx, t.orgId(), () -> seats.peak(t.orgId(), july, august))).isEqualTo(1);
        assertThat(Scope.run(tx, t.orgId(), () -> seats.peak(t.orgId(), LocalDate.parse("2026-01-01"), LocalDate.parse("2026-02-01")))).isZero();
    }

    @Test
    @DisplayName("RN-ASS-22: o Coordenador sozinho não tem vaga e o registro só é lido da própria organização")
    void isolated() {
        var t = tenant();
        var other = tenant();
        coordinator(t);
        member(other, Role.ADMINISTRATOR);
        assertThat(seatsNow(t)).isZero();
        assertThat(seatsNow(other)).isEqualTo(1);
        assertThat(Scope.run(tx, t.orgId(), () -> jdbc.sql("select count(*) from admin_seat_log").query(Integer.class).single())).isZero();
    }

    @Test
    @DisplayName("Issue 1190 CA16 (RN-ASS-21 a 23): desativar a unidade tira a vaga dela na hora e grava o novo total; o pico do ciclo corrente fica e a fatura do ciclo seguinte cobra a menos")
    void deactivatedUnitFreesTheSeat() {
        var t = opened();
        var other = tenant();
        admin(other, "ADMINISTRATOR", "ACTIVE", other.unitId());
        paid(coordinator(t), invoice(t, 0));
        UUID second = unit(t, "segunda");
        admin(t, "ADMINISTRATOR", "ACTIVE", t.unitId(), second);
        assertThat(seatsNow(t)).isEqualTo(2);
        adminJdbc().update("update admin_seat_log set occurred_at = '2026-06-20T12:00:00Z' where organization_id = ?", t.orgId());

        adminJdbc().update("update unit set phone = '1133334444' where id = ?", second); // outra mudança não grava nada
        assertThat(log(t)).containsExactly(1, 2);
        adminJdbc().update("update unit set active = false where id = ?", second);
        assertThat(seatsNow(t)).isEqualTo(1);
        assertThat(log(t)).containsExactly(1, 2, 1);
        assertThat(log(other)).containsExactly(1);
        assertThat(Scope.run(tx, t.orgId(), () -> seats.list(t.orgId()))).extracting(SeatPeaks.Seat::unitId).containsExactly(t.unitId());
        adminJdbc().update("update admin_seat_log set occurred_at = '2026-07-01T12:00:00Z' where organization_id = ? and occurred_at > '2026-06-21'", t.orgId());

        on("2026-07-15");
        assertThat(adminJdbc().queryForObject("select seats from subscription_invoice where id = ?", Integer.class, invoice(t, 1))).isEqualTo(2);
        adminJdbc().update("update subscription_invoice set status = 'PAID', paid_at = now() where id = ?", invoice(t, 1));
        on("2026-08-15");
        assertThat(adminJdbc().queryForObject("select seats from subscription_invoice where id = ?", Integer.class, invoice(t, 2))).isEqualTo(1);

        adminJdbc().update("update unit set active = true where id = ?", second);
        assertThat(log(t)).containsExactly(1, 2, 1, 2);
    }
}
