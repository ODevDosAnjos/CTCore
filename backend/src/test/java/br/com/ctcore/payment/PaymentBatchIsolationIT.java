package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Issue 1279 (T13): isolamento entre organizações, alcance e perfis do pagamento em grupo. */
class PaymentBatchIsolationIT extends PaymentBatchBase {
    private void untouched(Item... items) {
        for (Item i : items) assertThat(status(i.charge())).isEqualTo("OPEN");
        assertThat(count("select count(*) from payment")).isZero();
        assertThat(count("select count(*) from batch_request")).isZero();
        assertThat(count("select count(*) from audit_log where action = 'payment.registered'")).isZero();
    }

    @Test
    @DisplayName("Professor, Aluno e Responsável recebem 403 e quem não tem sessão, 401")
    void profiles() throws Exception {
        var t = tenant();
        Item a = open(t, "Ana Alves", 100);
        String body = body(UUID.randomUUID(), "", a);
        ok(post(body, null), 401);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) assertThat(post(body, account(t, role)).getStatus()).as(role.name()).isEqualTo(403);
        untouched(a);
    }

    @Test
    @DisplayName("Outra academia e Administrador sem a academia no vínculo recebem 404 do lote inteiro, sem nome, inclusive com uma única cobrança alheia no meio")
    void outOfReach() throws Exception {
        var a = tenant();
        var b = tenant();
        Item mine = open(a, "Ana Alves", 100);
        Item theirs = open(b, "Nome Que Nao Sai", 200);
        // De unidade fora do alcance e com o valor errado: o 404 vem antes de qualquer recusa que leve nome.
        Item elsewhere = new Item(open(a, "Outro Nome", 300).charge(), 999);
        var admin = account(a, Role.ADMINISTRATOR);

        var alien = post(body(UUID.randomUUID(), "", mine, theirs), admin);
        ok(alien, 404);
        assertThat(alien.getContentAsString()).doesNotContain("Nome Que Nao Sai", theirs.charge().toString());
        var hidden = post(body(UUID.randomUUID(), "", mine, elsewhere), withoutUnit(a));
        ok(hidden, 404);
        assertThat(hidden.getContentAsString()).doesNotContain("Outro Nome", "Ana Alves", elsewhere.charge().toString());
        ok(post(body(UUID.randomUUID(), "", mine), account(b, Role.ADMINISTRATOR)), 404);
        ok(post(body(UUID.randomUUID(), "", mine), account(b, Role.COORDINATOR)), 404);
        untouched(mine, theirs, elsewhere);
    }
}
