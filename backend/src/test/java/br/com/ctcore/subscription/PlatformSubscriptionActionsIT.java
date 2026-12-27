package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-PNL-04: suspender, reativar, cancelar e descontos do painel sobre a assinatura (CA4 a CA8). */
class PlatformSubscriptionActionsIT extends SubscriptionBase {
    static final AuditActor OWNER = new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, "OWNER");

    PlatformSubscriptionActions actions() {
        return new PlatformSubscriptionActions(jdbc, tx, subs, discounts, new SubscriptionNotices(notifications), audit, clock);
    }

    private Tenant active() {
        var t = opened();
        AccountPrincipal who = coordinator(t);
        paid(who, invoice(t, 0));
        assertThat(status(t)).isEqualTo("ACTIVE");
        return t;
    }

    private int notices(Tenant t) {
        return count("select count(*) from notification where organization_id = ? and type = 'SUBSCRIPTION_STATUS_CHANGE'", t.orgId());
    }

    private int audits(Tenant t, String action) {
        return count("select count(*) from audit_log where organization_id = ? and action = ? and actor_type = 'PLATFORM_OWNER'", t.orgId(), action);
    }

    private static ErrorCode code(Runnable call) {
        try {
            call.run();
        } catch (ApiStatusException e) {
            return e.code;
        }
        return null;
    }

    @Test
    @DisplayName("CA6, CA8: suspender grava a situação na hora, barra a API da gestão e avisa; reativar volta ao calculado; repetir, 409")
    void suspendAndReactivate() throws Exception {
        var t = active();
        actions().suspend(t.orgId(), "inadimplência confirmada", OWNER);
        assertThat(status(t)).isEqualTo("SUSPENDED");
        assertThat(audits(t, "subscription.suspended")).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select after_data ->> 'reason' from audit_log where organization_id = ? and action = 'subscription.suspended'", String.class, t.orgId()))
                .isEqualTo("inadimplência confirmada");
        assertThat(audits(t, "subscription.status_changed")).isEqualTo(1);
        assertThat(notices(t)).isEqualTo(1);
        var read = MockMvcRequestBuilders.get("/api/v1/organization").contentType("application/json");
        assertThat(call(read, who(t, Role.COORDINATOR)).getResponse().getContentAsString()).contains("SUBSCRIPTION_SUSPENDED");
        var write = MockMvcRequestBuilders.patch("/api/v1/organization").contentType("application/json").content("{}");
        assertThat(call(write, who(t, Role.COORDINATOR)).getResponse().getContentAsString()).contains("SUBSCRIPTION_SUSPENDED");

        assertThat(code(() -> actions().suspend(t.orgId(), "de novo", OWNER))).isEqualTo(ErrorCode.CONFLICT);
        clock.day("2026-06-16");
        job.runOnce();
        assertThat(status(t)).isEqualTo("SUSPENDED");

        actions().reactivate(t.orgId(), OWNER);
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(audits(t, "subscription.reactivated")).isEqualTo(1);
        assertThat(notices(t)).isEqualTo(2);
        assertThat(code(() -> actions().reactivate(t.orgId(), OWNER))).isEqualTo(ErrorCode.CONFLICT);
        assertThat(code(() -> actions().suspend(UUID.randomUUID(), "sem assinatura", OWNER))).isEqualTo(ErrorCode.NOT_FOUND);
    }

    @Test
    @DisplayName("CA7, CA8: cancelar é imediato (hoje, Brasília), avisa o Coordenador, e vale mais que a suspensão; repetir, 409")
    void cancel() {
        var t = active();
        actions().suspend(t.orgId(), "primeiro suspensa", OWNER);
        actions().cancel(t.orgId(), "pedido do titular", OWNER);
        assertThat(status(t)).isEqualTo("CANCELED");
        assertThat(adminJdbc().queryForObject("select (canceled_at at time zone 'America/Sao_Paulo')::date::text from subscription where organization_id = ?", String.class, t.orgId()))
                .isEqualTo("2026-06-15");
        assertThat(audits(t, "subscription.canceled_by_platform")).isEqualTo(1);
        assertThat(notices(t)).isEqualTo(2);
        assertThat(code(() -> actions().cancel(t.orgId(), "de novo", OWNER))).isEqualTo(ErrorCode.CONFLICT);
        assertThat(code(() -> actions().suspend(t.orgId(), "cancelada", OWNER))).isEqualTo(ErrorCode.CONFLICT);
    }

    @Test
    @DisplayName("CA4, CA5: conceder só sem desconto ativo; trocar e encerrar só o ativo; o próximo fatura sai com o abatimento")
    void discounts() {
        var t = active();
        var twenty = new Discounts.Spec(Discounts.Kind.PERCENT, 20, 3, "PANEL", null);
        UUID first = actions().grantDiscount(t.orgId(), twenty, OWNER);
        assertThat(audits(t, "subscription.discount_granted")).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select after_data ->> 'source' from audit_log where organization_id = ? and action = 'subscription.discount_granted'", String.class, t.orgId()))
                .isEqualTo("PANEL");
        assertThat(code(() -> actions().grantDiscount(t.orgId(), twenty, OWNER))).isEqualTo(ErrorCode.CONFLICT);
        assertThat(code(() -> actions().replaceDiscount(t.orgId(), UUID.randomUUID(), twenty, OWNER))).isEqualTo(ErrorCode.CONFLICT);

        UUID second = actions().replaceDiscount(t.orgId(), first, new Discounts.Spec(Discounts.Kind.PERCENT, 10, null, "PANEL", null), OWNER);
        assertThat(audits(t, "subscription.discount_replaced")).isEqualTo(1);
        assertThat(count("select count(*) from subscription_discount where organization_id = ? and id = ? and ended_at is not null", t.orgId(), first)).isEqualTo(1);
        assertThat(code(() -> actions().endDiscount(t.orgId(), first, OWNER))).isEqualTo(ErrorCode.CONFLICT);

        actions().endDiscount(t.orgId(), second, OWNER);
        assertThat(audits(t, "subscription.discount_ended")).isGreaterThanOrEqualTo(1);
        assertThat(code(() -> actions().endDiscount(t.orgId(), second, OWNER))).isEqualTo(ErrorCode.CONFLICT);
        assertThat(code(() -> actions().grantDiscount(UUID.randomUUID(), twenty, OWNER))).isEqualTo(ErrorCode.NOT_FOUND);

        actions().grantDiscount(t.orgId(), new Discounts.Spec(Discounts.Kind.FIXED, 5000, 1, "PANEL", null), OWNER);
        assertThatThrownBy(() -> actions().grantDiscount(t.orgId(), twenty, OWNER)).isInstanceOf(ApiStatusException.class);
    }

    @Test
    @DisplayName("Issue 1190 CA10 (RN-ASS-26): suspensa pelo painel, sem dívida, não acumula fatura e recomeça no dia da reativação")
    void reactivationRestartsTheCycle() {
        var t = active();
        clock.day("2026-07-01");
        actions().suspend(t.orgId(), "análise", OWNER);
        for (String day : new String[] {"2026-07-15", "2026-08-15", "2026-10-09"}) on(day);
        assertThat(invoices(t)).isEqualTo(1);
        assertThat(cycle(t)).isEqualTo("2026-06-15 2026-07-15 15");
        clock.day("2026-10-10");
        actions().reactivate(t.orgId(), OWNER);
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(cycle(t)).isEqualTo("2026-10-10 2026-11-10 10");
        assertThat(invoices(t)).isEqualTo(2);
        on("2026-10-11");
        assertThat(invoices(t)).isEqualTo(2);
    }

    @Test
    @DisplayName("Issue 1190 CA10 (RN-ASS-26): reativada antes do fim do ciclo nada muda; reativada com fatura em aberto não nasce a segunda")
    void reactivationWithoutRestart() {
        var short_ = active();
        clock.day("2026-07-01");
        actions().suspend(short_.orgId(), "análise", OWNER);
        clock.day("2026-07-14");
        actions().reactivate(short_.orgId(), OWNER);
        assertThat(cycle(short_)).isEqualTo("2026-06-15 2026-07-15 15");
        assertThat(invoices(short_)).isEqualTo(1);

        clock.day("2026-06-15");
        var owing = active();
        on("2026-07-15"); // nasce a fatura que vence em 25/07
        actions().suspend(owing.orgId(), "análise", OWNER);
        clock.day("2026-08-20");
        actions().reactivate(owing.orgId(), OWNER);
        assertThat(status(owing)).isEqualTo("READ_ONLY");
        assertThat(cycle(owing)).isEqualTo("2026-07-15 2026-08-15 15");
        assertThat(invoices(owing)).isEqualTo(2);
    }
}
