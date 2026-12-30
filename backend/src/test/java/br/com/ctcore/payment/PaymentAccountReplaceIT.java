package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Issue 1268 (RN-PAG-01, 01a): trocar, desligar ou desconectar a conta não mexe no que já foi pago nem no que está em andamento. */
class PaymentAccountReplaceIT extends PaymentAccountBase {
    @Autowired PaymentReconciliation reconciliation;

    /** Tentativas, pagamentos e cobranças da academia, linha por linha. */
    private List<String> money(Tenant t) {
        return adminJdbc().queryForList("select 'a' || row_to_json(a)::text from payment_attempt a where a.organization_id = ? "
                + "union all select 'p' || row_to_json(p)::text from payment p where p.organization_id = ? "
                + "union all select 'c' || row_to_json(c)::text from charge c where c.organization_id = ? order by 1", String.class, t.orgId(), t.orgId(), t.orgId());
    }

    private UUID accountOfAttempt(UUID attempt) {
        return adminJdbc().queryForObject("select payment_account_id from payment_attempt where id = ?", UUID.class, attempt);
    }

    /** Um boleto em andamento e uma cobrança já paga. */
    private Paying history(Tenant t) {
        payAtCounter(charge(t, "João Lima", 5000, "OPEN"));
        return start(t, "BOLETO", charge(t, "Maria Souza", 10000, "OPEN"));
    }

    @Test
    @DisplayName("Trocar de conta não muda pagamento algum; o boleto pendente é conciliado na conta em que nasceu")
    void replacingKeepsPending() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID first = connectedAccount(coordinator);
        var boleto = history(t);
        var before = money(t);

        connectedAccount(coordinator);

        assertThat(money(t)).isEqualTo(before);
        assertThat(accountOfAttempt(boleto.id())).isEqualTo(first);
        sim().approve(boleto.providerId());
        reconciliation.runHourly();
        assertThat(attemptStatus(boleto.id())).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("A troca grava tudo ou nada: se falhar no meio, a conta em uso continua a mesma")
    void replacingIsAllOrNothing() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID first = connectedAccount(coordinator);
        adminJdbc().execute("alter table audit_log add constraint audit_broken check (action <> 'payment_account.default_changed') not valid");
        try {
            assertThat(send(connect(), coordinator.principal()).getStatus()).isGreaterThanOrEqualTo(400);
        } finally {
            adminJdbc().execute("alter table audit_log drop constraint audit_broken");
        }
        assertThat(accountOfUnit(t.unitId())).isEqualTo(first);
        assertThat(count("select count(*) from payment_account")).isEqualTo(1);
        assertThat(audits(t, "payment_account.connected")).isEqualTo(1);
    }

    @Test
    @DisplayName("Desligar a chave não muda pagamento algum, não cria link novo e o bloqueio por atraso continua; o pendente ainda é conciliado")
    void keyOffKeepsPayments() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        connectedAccount(coordinator);
        var boleto = history(t);
        UUID open = charge(t, "Ana Lima", 7000, "OPEN");
        var before = money(t);

        assertThat(send(setOnlinePayment(false), coordinator.principal()).getStatus()).isEqualTo(204);

        assertThat(money(t)).isEqualTo(before);
        assertThat(stateOf(t.unitId())).as("sem contingência: o bloqueio por atraso continua").isEqualTo("NOT_USED");
        assertThatThrownBy(() -> attempts.start(t.orgId(), t.unitId(), List.of(open), UUID.randomUUID(), SYSTEM, null))
                .isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(ErrorCode.PAYMENT_ACCOUNT_NOT_CONNECTED));
        sim().approve(boleto.providerId());
        reconciliation.runHourly();
        assertThat(attemptStatus(boleto.id())).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("Desconectar não muda tentativa, pagamento nem cobrança")
    void disconnectingKeepsRows() throws Exception {
        var t = tenant();
        var coordinator = new Member(t, Role.COORDINATOR, "Coord", t.unitId());
        UUID account = connectedAccount(coordinator);
        history(t);
        var before = money(t);

        assertThat(send(disconnect(account, coordinator.reauth), coordinator.principal()).getStatus()).isEqualTo(204);

        assertThat(money(t)).isEqualTo(before);
    }
}
