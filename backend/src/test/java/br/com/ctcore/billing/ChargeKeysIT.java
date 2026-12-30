package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.AdminKeys;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;

/** RN-ACE-32 (issue 1287): sem a chave de cancelar cobrança o Administrador recebe 403 em todas as rotas que cancelam e nada é gravado; com ela, cancela. */
@Import(ChargeKeysIT.FixedClock.class)
class ChargeKeysIT extends ChargeActionsBase {
    private static final Instant NOW = Instant.parse("2027-03-20T12:00:00Z");
    private static final LocalDate NEXT = LocalDate.parse("2027-04-01");
    /** Tudo liberado menos cancelar cobrança: uma chave não vale pela outra. */
    private static final AdminKeys WITHOUT = new AdminKeys(true, false, true);
    private static final AdminKeys ONLY_CANCEL = new AdminKeys(false, true, false);
    private static final String WHY = "{\"reason\":\"DUPLICATE\"}";

    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock chargeKeysClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }
    }

    @Override
    protected LocalDate today() {
        return LocalDate.ofInstant(NOW, ZoneId.of("America/Sao_Paulo"));
    }

    private AccountPrincipal admin(Tenant t, AdminKeys keys) {
        return account(t, Role.ADMINISTRATOR).withKeys(keys);
    }

    private UUID otherUnit(Tenant t) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", id, t.orgId(), "o" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    /** Modalidade do aluno com a mensalidade do mês já gerada: o ponteiro está no mês seguinte. */
    private UUID modality(Tenant t, UUID student) {
        UUID row = BillingFixtures.modality(adminJdbc(), t.orgId(), t.unitId(), student, 15, 20000);
        adminJdbc().update("update enrollment_modality set next_charge_ref = ? where id = ?", NEXT, row);
        return row;
    }

    private UUID monthly(Tenant t, UUID student, UUID row, String month) {
        return BillingFixtures.charge(adminJdbc(), t.orgId(), t.unitId(), student, row, LocalDate.parse(month), null, 20000, "OPEN");
    }

    private JsonNode actions(UUID charge, AccountPrincipal who) throws Exception {
        return ok(send(HttpMethod.GET, "/charges/" + charge, null, who), 200).get("actions");
    }

    @Test
    @DisplayName("Cancelar uma cobrança: sem a chave 403, nada muda e o painel não oferece; com ela, cancela")
    void single() throws Exception {
        Tenant t = tenant();
        UUID id = open(t, student(t), 10000);
        AccountPrincipal blocked = admin(t, WITHOUT);

        assertThat(send(HttpMethod.POST, "/charges/" + id + "/cancel", WHY, blocked).getStatus()).isEqualTo(403);
        assertThat(status(id)).isEqualTo("OPEN");
        assertThat(audits(t, "charge.canceled")).isZero();
        assertThat(actions(id, blocked).get("cancel").asBoolean()).isFalse();
        assertThat(actions(id, blocked).get("renegotiate").asBoolean()).isTrue();
        assertThat(actions(id, blocked).get("registerPayment").asBoolean()).isTrue();

        AccountPrincipal allowed = admin(t, ONLY_CANCEL);
        assertThat(actions(id, allowed).get("cancel").asBoolean()).isTrue();
        ok(send(HttpMethod.POST, "/charges/" + id + "/cancel", WHY, allowed), 200);
        assertThat(status(id)).isEqualTo("CANCELED");
        assertThat(audits(t, "charge.canceled")).isEqualTo(1);
    }

    @Test
    @DisplayName("Fora do alcance continua 404, com ou sem a chave: a chave não revela a cobrança de outra unidade nem de outra organização")
    void reachComesFirst() throws Exception {
        Tenant t = tenant(), other = tenant();
        UUID elsewhere = charge(t, otherUnit(t), student(t), today().plusDays(5), 10000, "OPEN");
        UUID foreign = open(other, student(other), 10000);
        for (AccountPrincipal who : new AccountPrincipal[] {admin(t, AdminKeys.NONE), admin(t, AdminKeys.ALL)}) {
            for (UUID id : new UUID[] {elsewhere, foreign}) {
                assertThat(send(HttpMethod.POST, "/charges/" + id + "/cancel", WHY, who).getStatus()).isEqualTo(404);
                assertThat(send(HttpMethod.POST, "/charges/cancel", "{\"chargeIds\":" + ids(id) + ",\"reason\":\"DUPLICATE\"}", who).getStatus()).isEqualTo(404);
            }
        }
        assertThat(status(elsewhere)).isEqualTo("OPEN");
        assertThat(status(foreign)).isEqualTo("OPEN");
    }

    @Test
    @DisplayName("Cancelar em lote: sem a chave 403 e nenhuma é cancelada; com ela, todas")
    void batch() throws Exception {
        Tenant t = tenant();
        UUID s = student(t);
        UUID a = open(t, s, 10000), b = open(t, s, 20000);
        String body = "{\"chargeIds\":" + ids(a, b) + ",\"reason\":\"DUPLICATE\"}";

        assertThat(send(HttpMethod.POST, "/charges/cancel", body, admin(t, WITHOUT)).getStatus()).isEqualTo(403);
        assertThat(status(a)).isEqualTo("OPEN");
        assertThat(status(b)).isEqualTo("OPEN");
        assertThat(audits(t, "charge.canceled")).isZero();

        assertThat(ok(send(HttpMethod.POST, "/charges/cancel", body, admin(t, ONLY_CANCEL)), 200).get("canceled").asInt()).isEqualTo(2);
        assertThat(audits(t, "charge.canceled")).isEqualTo(2);
    }

    @Test
    @DisplayName("Próxima mensalidade: sem a chave 403, sem cobrança criada e com o ponteiro no lugar; com ela, nasce cancelada")
    void nextCharge() throws Exception {
        Tenant t = tenant();
        UUID s = student(t);
        UUID row = modality(t, s);
        String path = "/students/" + s + "/modalities/" + row + "/next-charge/cancel";

        assertThat(send(HttpMethod.POST, path, WHY, admin(t, WITHOUT)).getStatus()).isEqualTo(403);
        assertThat(count("select count(*) from charge where enrollment_modality_id = ?", row)).isZero();
        assertThat(adminJdbc().queryForObject("select next_charge_ref from enrollment_modality where id = ?", LocalDate.class, row)).isEqualTo(NEXT);
        assertThat(audits(t, "charge.canceled")).isZero();
        assertThat(audits(t, "charge.generation_adjusted")).isZero();

        ok(send(HttpMethod.POST, path, WHY, admin(t, ONLY_CANCEL)), 200);
        assertThat(count("select count(*) from charge where enrollment_modality_id = ? and status = 'CANCELED'", row)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select next_charge_ref from enrollment_modality where id = ?", LocalDate.class, row)).isEqualTo(NEXT.plusMonths(1));
    }

    @Test
    @DisplayName("Encerrar modalidade com CANCEL: sem a chave 403, a modalidade segue ativa e as cobranças abertas; com ela, encerra e cancela")
    void endingWithCancel() throws Exception {
        Tenant t = tenant();
        UUID s = student(t);
        UUID row = modality(t, s);
        UUID one = monthly(t, s, row, "2027-02-01"), two = monthly(t, s, row, "2027-03-01");
        String path = "/students/" + s + "/modalities/" + row + "/end";
        String body = "{\"reason\":\"FINANCIAL\",\"charges\":[{\"chargeId\":\"" + one + "\",\"action\":\"CANCEL\",\"reason\":\"DUPLICATE\"},{\"chargeId\":\"" + two
                + "\",\"action\":\"KEEP\"}]}";

        assertThat(send(HttpMethod.POST, path, body, admin(t, WITHOUT)).getStatus()).isEqualTo(403);
        assertThat(count("select count(*) from enrollment_modality where id = ? and status = 'ACTIVE'", row)).isEqualTo(1);
        assertThat(status(one)).isEqualTo("OPEN");
        assertThat(audits(t, "student.modality_ended")).isZero();
        assertThat(audits(t, "charge.canceled")).isZero();

        ok(send(HttpMethod.POST, path, body, admin(t, ONLY_CANCEL)), 200);
        assertThat(count("select count(*) from enrollment_modality where id = ? and status = 'ENDED'", row)).isEqualTo(1);
        assertThat(status(one)).isEqualTo("CANCELED");
        assertThat(status(two)).isEqualTo("OPEN");
    }

    @Test
    @DisplayName("Sem nenhuma chave continuam livres: encerrar mantendo as cobranças, registrar pagamento e renegociar")
    void whatStaysFree() throws Exception {
        Tenant t = tenant();
        AccountPrincipal admin = admin(t, AdminKeys.NONE);
        UUID s = student(t);
        UUID row = modality(t, s);
        UUID kept = monthly(t, s, row, "2027-03-01");
        ok(send(HttpMethod.POST, "/students/" + s + "/modalities/" + row + "/end",
                "{\"reason\":\"FINANCIAL\",\"charges\":[{\"chargeId\":\"" + kept + "\",\"action\":\"KEEP\"}]}", admin), 200);
        assertThat(status(kept)).isEqualTo("OPEN");

        UUID paid = open(t, student(t), 10000);
        ok(send(HttpMethod.POST, "/charges/" + paid + "/payments", "{\"method\":\"CASH\"}", admin), 201);
        assertThat(status(paid)).isEqualTo("PAID");

        UUID renegotiated = open(t, student(t), 10000);
        ok(send(HttpMethod.POST, "/charges/renegotiate", renegotiation(ids(renegotiated), null, "2027-04-10", 2, "OTHER|Acordo"), admin), 201);
        assertThat(status(renegotiated)).isEqualTo("RENEGOTIATED");
    }
}
