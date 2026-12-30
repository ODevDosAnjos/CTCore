package br.com.ctcore.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PlatformOrganizationDetailIT extends PlatformBase {
    private UUID unitOf(UUID org, String name) {
        return admin.queryForObject("select id from unit where organization_id = ? and name = ?", UUID.class, org, name);
    }

    @Test
    @DisplayName("RF-PNL-03: CA2: cabeçalho e assinatura trazem os valores da organização; sem assinatura, vazios e sem erro")
    void headerAndSubscription() {
        UUID o = healthy("Alfa");
        invoice(o, "2026-12-01", 28000, "OPEN", null);
        UUID unit = unitOf(o, "Sede");
        for (int i = 0; i < 3; i++) person(o, "Adm " + i, "ADMINISTRATOR", "ACTIVE", unit);
        admin.update("update subscription set courtesy_until = date '2026-12-31', cancel_requested_at = '2026-12-14T12:00:00Z' where organization_id = ?", o);

        var d = detail(o);
        assertThat(d.organization()).isEqualTo(row("Alfa"));
        assertThat(d.organization().risk().atRisk()).isFalse();
        var s = d.subscription();
        assertThat(s.status()).isEqualTo("ACTIVE");
        assertThat(s.cycleStart()).isEqualTo(LocalDate.parse("2026-12-01"));
        assertThat(s.cycleEnd()).isEqualTo(LocalDate.parse("2027-01-01"));
        assertThat(s.courtesyUntil()).isEqualTo(LocalDate.parse("2026-12-31"));
        assertThat(s.cancelRequestedAt()).isEqualTo(OffsetDateTime.parse("2026-12-14T12:00:00Z"));
        assertThat(d.organization().administrators()).isEqualTo(3);
        assertThat(s.invoiceCents()).isEqualTo(28000);
        var coordinator = d.people().get(0);
        assertThat(coordinator.role()).isEqualTo("COORDINATOR");
        assertThat(coordinator.lastAccessAt()).isEqualTo(OffsetDateTime.parse("2026-12-15T12:00:00Z"));

        UUID bare = org("Sem assinatura", "2026-12-10T12:00:00Z");
        var empty = detail(bare);
        assertThat(empty.subscription()).isNull();
        assertThat(empty.activeDiscount()).isNull();
        assertThat(empty.coupon()).isNull();
        assertThat(empty.units()).isEmpty();
        assertThat(empty.people()).isEmpty();
        assertThat(empty.invoices()).isEmpty();
        assertThat(empty.features()).isEmpty();
        assertThatThrownBy(() -> detail(UUID.randomUUID())).isInstanceOf(ApiStatusException.class);
    }

    @Test
    @DisplayName("RF-PNL-03: CA3: CNPJ inteiro, CPF mascarado, sem documento nulo")
    void document() {
        UUID o = org("Doc", "2026-12-10T12:00:00Z");
        admin.update("update organization set holder_document = '12345678000199' where id = ?", o);
        assertThat(detail(o).document()).isEqualTo(new PlatformOrganizations.Document("CNPJ", "12.345.678/0001-99"));
        admin.update("update organization set holder_document = '12345678912' where id = ?", o);
        assertThat(detail(o).document()).isEqualTo(new PlatformOrganizations.Document("CPF", "***.***.***-12"));
        admin.update("update organization set holder_document = null where id = ?", o);
        assertThat(detail(o).document()).isNull();
    }

    @Test
    @DisplayName("RF-PNL-03: CA4: a unidade com o Mercado Pago dela e os Administradores ativos dela")
    void units() {
        UUID o = org("Unidades", "2026-12-10T12:00:00Z");
        UUID a = unit(o, "Alfa", "Niterói", true, "ref", null, null);
        person(o, "Zilda", "ADMINISTRATOR", "ACTIVE", a);
        person(o, "Bia", "ADMINISTRATOR", "ACTIVE", a);
        person(o, "Pendente", "ADMINISTRATOR", "PENDING", a);
        UUID lost = org("Perdida", "2026-12-10T12:00:00Z");
        unit(lost, "Beta", "Rio", true, null, "DISCONNECTED", "2026-12-07T15:00:00Z");
        UUID old = org("Parada", "2026-12-10T12:00:00Z");
        unit(old, "Antiga", "Velha", false, null, null, null);

        var u = detail(o).units();
        assertThat(u).extracting(PlatformOrganizations.DetailUnit::name).containsExactly("Alfa");
        assertThat(u.get(0).paymentAccount()).isEqualTo(new PlatformOrganizations.PaymentAccount("CONNECTED", null));
        assertThat(u.get(0).administrators()).containsExactly("Bia", "Zilda");
        var disconnected = detail(lost).units().get(0);
        assertThat(disconnected.paymentAccount().state()).isEqualTo("DISCONNECTED");
        assertThat(disconnected.paymentAccount().since()).isEqualTo(OffsetDateTime.parse("2026-12-07T15:00:00Z"));
        assertThat(disconnected.administrators()).isEmpty();
        var inactive = detail(old).units().get(0);
        assertThat(inactive.active()).isFalse();
        assertThat(inactive.paymentAccount().state()).isEqualTo("NOT_CONNECTED");
        assertThat(inactive.administrators()).isEmpty();
    }

    @Test
    @DisplayName("Issue 1006: CA16: unidade sem pagamento online não conta na situação da organização e sai não conectada no detalhe")
    void unitWithoutOnlinePayment() {
        UUID o = org("Desligada", "2026-12-10T12:00:00Z");
        UUID a = unit(o, "Alfa", "Niterói", true, "ref", null, null);
        UUID lost = org("Perdida", "2026-12-10T12:00:00Z");
        UUID b = unit(lost, "Beta", "Rio", true, null, "DISCONNECTED", "2026-12-07T15:00:00Z");
        admin.update("update unit_settings set payment_online_disabled = true, payment_account_id = null where unit_id in (?, ?)", a, b);

        for (String name : new String[] {"Desligada", "Perdida"}) {
            assertThat(row(name).paymentAccount().state()).as(name).isEqualTo("NOT_CONNECTED");
        }
        assertThat(detail(o).units()).extracting(u -> u.paymentAccount().state()).containsExactly("NOT_CONNECTED");
        assertThat(detail(lost).units()).extracting(u -> u.paymentAccount().state()).containsExactly("NOT_CONNECTED");
    }

    @Test
    @DisplayName("RF-PNL-03: CA5: pessoas sem repetir; encerrado fora; a quantidade de Administradores não conta pendente nem quem é Coordenador")
    void people() {
        UUID o = org("Pessoas", "2026-12-10T12:00:00Z");
        UUID a = unit(o, "Alfa", "Niterói", true, "ref", null, null);
        person(o, "Ana", "ADMINISTRATOR", "ACTIVE", a);
        person(o, "Pedro", "ADMINISTRATOR", "PENDING", a);
        person(o, "Ex", "ADMINISTRATOR", "ENDED", a);
        UUID both = person(o, "Cora", "COORDINATOR", "ACTIVE");
        UUID link = UUID.randomUUID();
        admin.update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', 'ACTIVE')", link, both, o);
        admin.update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, o, a);

        var d = detail(o);
        assertThat(d.people()).extracting(PlatformOrganizations.Person::name).containsExactly("Cora", "Ana", "Pedro");
        assertThat(d.people().get(1).units()).containsExactly("Alfa");
        assertThat(d.people().get(0).units()).containsExactly("Alfa");
        assertThat(d.people().get(2).status()).isEqualTo("PENDING");
        assertThat(d.organization().administrators()).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-PNL-03: CA6: desconto ativo só o que vale hoje; cupom usado mesmo esgotado; painel sem cupom")
    void discountAndCoupon() {
        UUID coupon = UUID.randomUUID();
        admin.update("insert into coupon (id, code, kind, value, cycles_total) values (?, 'PROMO10', 'PERCENT', 10, 3)", coupon);
        UUID active = org("Ativo", "2026-12-10T12:00:00Z"), spent = org("Esgotado", "2026-12-10T12:00:00Z"), panel = org("Painel", "2026-12-10T12:00:00Z");
        admin.update("insert into subscription_discount (organization_id, kind, value, cycles_total, cycles_used, source, coupon_id) values (?, 'PERCENT', 10, 3, 1, 'COUPON', ?)", active, coupon);
        admin.update("insert into subscription_discount (organization_id, kind, value, cycles_total, cycles_used, source, coupon_id) values (?, 'PERCENT', 10, 3, 3, 'COUPON', ?)", spent, coupon);
        admin.update("insert into subscription_discount (organization_id, kind, value, source) values (?, 'FIXED', 2500, 'PANEL')", panel);

        var d = detail(active);
        assertThat(d.activeDiscount()).isEqualTo(new PlatformOrganizations.ActiveDiscount(d.activeDiscount().id(), "PERCENT", 10, 1, 3, "COUPON"));
        assertThat(d.activeDiscount().id()).isEqualTo(admin.queryForObject("select id from subscription_discount where organization_id = ?", UUID.class, active));
        assertThat(d.coupon()).isEqualTo(new PlatformOrganizations.CouponUsed("PROMO10", "PERCENT", 10, 3));
        assertThat(detail(spent).activeDiscount()).isNull();
        assertThat(detail(spent).coupon().code()).isEqualTo("PROMO10");
        var p = detail(panel).activeDiscount();
        assertThat(p).isEqualTo(new PlatformOrganizations.ActiveDiscount(p.id(), "FIXED", 2500, 0, null, "PANEL"));
        assertThat(detail(panel).coupon()).isNull();
    }

    @Test
    @DisplayName("RF-PNL-03: CA7: as 12 faturas mais recentes por ciclo, da mais nova para a mais antiga")
    void invoices() {
        UUID o = org("Faturas", "2025-01-10T12:00:00Z");
        for (int m = 1; m <= 14; m++) {
            String start = m <= 12 ? "2025-%02d-01".formatted(m) : "2026-%02d-01".formatted(m - 12);
            invoice(o, start, 10000L + m, m == 14 ? "OPEN" : "PAID", m == 14 ? null : start + "T12:00:00Z");
        }
        admin.update("update subscription_invoice set payment_method = 'PIX' where organization_id = ? and status = 'PAID'", o);
        admin.update("update subscription_invoice set discount_cents = 100, seats = 2 where organization_id = ? and cycle_start = date '2026-02-01'", o); // fatura antiga, com vagas

        var list = detail(o).invoices();
        assertThat(list).hasSize(12);
        assertThat(list.get(0).cycleStart()).isEqualTo(LocalDate.parse("2026-02-01"));
        assertThat(list.get(0).status()).isEqualTo("OPEN");
        assertThat(list.get(0).paidAt()).isNull();
        assertThat(list.get(0).paymentMethod()).isNull();
        assertThat(list.get(0).discountCents()).isEqualTo(100);
        assertThat(list.get(0).baseCents()).isEqualTo(10114); // o total mais o desconto
        assertThat(list.get(0).totalCents()).isEqualTo(10014);
        assertThat(list.get(1).paymentMethod()).isEqualTo("PIX");
        assertThat(list.get(11).cycleStart()).isEqualTo(LocalDate.parse("2025-03-01"));
        assertThat(List.copyOf(list)).isSortedAccordingTo((x, y) -> y.cycleStart().compareTo(x.cycleStart()));
    }

    @Test
    @DisplayName("RF-PNL-03: CA8: só o recurso ligado aparece")
    void features() {
        UUID o = org("Recursos", "2026-12-10T12:00:00Z");
        admin.update("insert into organization_feature (organization_id, feature_key, enabled) values (?, 'zeta', true), (?, 'alfa', true), (?, 'beta', false)", o, o, o);
        assertThat(detail(o).features()).containsExactly("alfa", "zeta");
    }

    @Test
    @DisplayName("RF-PNL-04: CA13: a ficha traz o id da conta de cada pessoa, a marca de suspensão e o catálogo de recursos (vazios quando não há)")
    void actionFields() {
        UUID o = healthy("Acoes");
        UUID adm = person(o, "Adm", "ADMINISTRATOR", "ACTIVE");
        assertThat(detail(o).people()).extracting(PlatformOrganizations.Person::accountId).contains(adm);
        assertThat(detail(o).subscription().suspendedAt()).isNull();
        assertThat(detail(o).featureCatalog()).isEmpty();
        admin.update("update subscription set suspended_at = '2026-12-15T12:00:00Z' where organization_id = ?", o);
        admin.update("insert into platform_feature (feature_key) values ('zeta'), ('alfa')");
        var d = detail(o);
        assertThat(d.subscription().suspendedAt()).isEqualTo(OffsetDateTime.parse("2026-12-15T12:00:00Z"));
        assertThat(d.featureCatalog()).containsExactly("alfa", "zeta");
        admin.update("delete from platform_feature");
    }

    @Test
    @DisplayName("RF-CAD-05: CA8: a ficha traz os primeiros passos só da organização pedida")
    void gettingStarted() {
        UUID o = org("Passos", "2026-12-10T12:00:00Z"), other = org("Outra", "2026-12-10T12:00:00Z");
        unit(o, "Sede", "Rio", true, null, null, null);
        unit(other, "Sede 2", "Rio", true, "ref", null, null);
        admin.update("update organization set logo_url = 'logo-x.png' where id = ?", other);

        var steps = detail(o).gettingStarted();
        assertThat(steps).extracting(PlatformOrganizations.Progress::id).containsExactly(br.com.ctcore.home.GettingStarted.Id.values());
        assertThat(steps).noneMatch(PlatformOrganizations.Progress::done);
        assertThat(detail(other).gettingStarted()).filteredOn(PlatformOrganizations.Progress::done).extracting(PlatformOrganizations.Progress::id)
                .containsExactly(br.com.ctcore.home.GettingStarted.Id.LOGO, br.com.ctcore.home.GettingStarted.Id.PAYMENT_ACCOUNT);
    }
}
