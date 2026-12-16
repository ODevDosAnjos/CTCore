package br.com.ctcore.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiValidationException;
import java.time.OffsetDateTime;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PlatformOrganizationsIT extends PlatformBase {
    @Test
    @DisplayName("RF-PNL-02: CA2: a linha traz os valores da organização; desconto encerrado ou esgotado não aparece")
    void fullRow() {
        UUID o = healthy("Alfa");
        unit(o, "Zeta", "Outra", true, "ref", null, null);
        unit(o, "Inativa", "Antiga", false, null, null, null);
        admin.update("update organization set joined_at = '2026-03-01T12:00:00Z' where id = ?", o);
        invoice(o, "2026-12-01", 28000, "OPEN", null);
        admin.update("update subscription_invoice set cycle_start = date '2026-12-01' where organization_id = ?", o);
        admin.update("insert into subscription_discount (organization_id, kind, value, source, created_at, ended_at) values (?, 'PERCENT', 50, 'PANEL', '2026-01-01T12:00:00Z', '2026-02-01T12:00:00Z')", o);
        admin.update("insert into subscription_discount (organization_id, kind, value, cycles_total, cycles_used, source, created_at) values (?, 'FIXED', 100, 2, 2, 'PANEL', '2026-01-02T12:00:00Z')", o);
        admin.update("insert into subscription_discount (organization_id, kind, value, cycles_total, cycles_used, source, created_at) values (?, 'FIXED', 3000, 5, 1, 'PANEL', '2026-01-03T12:00:00Z')", o);
        // 3 vagas hoje (Administradores ativos em uma unidade) e pico de 5 no ciclo.
        UUID unit = admin.queryForObject("select id from unit where organization_id = ? and name = 'Sede'", UUID.class, o);
        for (int i = 0; i < 3; i++) {
            UUID account = UUID.randomUUID(), link = UUID.randomUUID();
            admin.update("insert into account (id, email, name, status) values (?, ?, 'Adm', 'ACTIVE')", account, account + "@example.test");
            admin.update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', 'ACTIVE')", link, account, o);
            admin.update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, o, unit);
        }
        admin.update("delete from admin_seat_log");
        admin.update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, 1, '2026-11-20T12:00:00Z'), (?, 5, '2026-12-05T12:00:00Z'), (?, 3, '2026-12-10T12:00:00Z')", o, o, o);

        var r = row("Alfa");
        assertThat(r.coordinatorName()).isEqualTo("Coordenador de Alfa");
        assertThat(r.city()).isEqualTo("Niterói");
        assertThat(r.units()).isEqualTo(2);
        assertThat(r.seatsNow()).isEqualTo(3);
        assertThat(r.seatsPeak()).isEqualTo(5);
        assertThat(r.discount()).isEqualTo(new PlatformOrganizations.Discount("FIXED", 3000));
        assertThat(r.invoiceCents()).isEqualTo(28000);
        assertThat(r.subscriptionStatus()).isEqualTo("ACTIVE");
        assertThat(r.paymentAccount().state()).isEqualTo("CONNECTED");
        assertThat(r.lastAccessAt()).isEqualTo(OffsetDateTime.parse("2026-12-15T12:00:00Z"));
        assertThat(r.joinedAt()).isEqualTo(OffsetDateTime.parse("2026-03-01T12:00:00Z"));
        assertThat(r.risk().atRisk()).isFalse();
    }

    @Test
    @DisplayName("RF-PNL-02: CA3: sem assinatura, fatura, unidade ou acesso, os campos vêm vazios, sem erro")
    void emptyFields() {
        org("Vazia", "2026-12-10T12:00:00Z");
        var r = row("Vazia");
        assertThat(r.coordinatorName()).isNull();
        assertThat(r.city()).isNull();
        assertThat(r.units()).isZero();
        assertThat(r.seatsPeak()).isNull();
        assertThat(r.discount()).isNull();
        assertThat(r.invoiceCents()).isNull();
        assertThat(r.subscriptionStatus()).isNull();
        assertThat(r.lastAccessAt()).isNull();
        assertThat(r.paymentAccount().state()).isEqualTo("NOT_CONNECTED");
        assertThat(r.risk().atRisk()).isFalse();
    }

    @Test
    @DisplayName("RF-PNL-02: CA4: Mercado Pago conectado, desconectado (com a perda mais antiga) e nunca conectado")
    void paymentAccount() {
        UUID ok = org("Conectada", "2026-01-01T12:00:00Z");
        unit(ok, "A", "X", true, "ref", null, null);
        unit(ok, "B", "X", true, "ref", null, null);
        UUID lost = org("Perdida", "2026-01-01T12:00:00Z");
        unit(lost, "A", "X", true, "ref", null, null);
        unit(lost, "B", "X", true, null, "DISCONNECTED", "2026-12-12T12:00:00Z");
        unit(lost, "C", "X", true, null, "TOKEN_EXPIRED", "2026-12-10T12:00:00Z");
        UUID never = org("Nunca", "2026-01-01T12:00:00Z");
        unit(never, "A", "X", true, null, null, null);
        UUID mixed = org("Mista", "2026-01-01T12:00:00Z");
        unit(mixed, "A", "X", true, "ref", null, null);
        unit(mixed, "B", "X", true, null, null, null);

        assertThat(row("Conectada").paymentAccount().state()).isEqualTo("CONNECTED");
        assertThat(row("Perdida").paymentAccount()).isEqualTo(new PlatformOrganizations.PaymentAccount("DISCONNECTED", OffsetDateTime.parse("2026-12-10T12:00:00Z")));
        assertThat(row("Nunca").paymentAccount().state()).isEqualTo("NOT_CONNECTED");
        assertThat(row("Mista").paymentAccount().state()).isEqualTo("NOT_CONNECTED");
    }

    @Test
    @DisplayName("RF-PNL-02: CA7: cada filtro devolve só o que cabe nele e counts traz as seis contagens, independentes do filtro")
    void quickFilters() {
        healthy("Normal");
        UUID late = healthy("Atrasada");
        admin.update("update subscription set status = 'OVERDUE' where organization_id = ?", late);
        UUID ro = healthy("SoLeitura");
        admin.update("update subscription set status = 'READ_ONLY' where organization_id = ?", ro);
        UUID courtesy = healthy("Cortesia");
        admin.update("update subscription set status = 'COURTESY', courtesy_until = date '2027-01-10' where organization_id = ?", courtesy);
        UUID idle = healthy("Parada");
        admin.update("update account_link set last_access_at = '2026-11-01T12:00:00Z' where organization_id = ?", idle);
        org("SemNada", "2026-12-15T12:00:00Z");

        assertThat(names(list("OVERDUE"))).containsExactlyInAnyOrder("Atrasada", "SoLeitura");
        assertThat(names(list("COURTESY"))).containsExactly("Cortesia");
        assertThat(names(list("NO_ACCESS"))).containsExactly("Parada");
        assertThat(names(list("INCOMPLETE"))).containsExactly("SemNada");
        assertThat(names(list("AT_RISK"))).containsExactlyInAnyOrder("Atrasada", "SoLeitura", "Parada");
        for (String f : new String[] {null, "OVERDUE", "AT_RISK"}) {
            assertThat(list(f).counts()).isEqualTo(new PlatformOrganizations.Counts(6, 2, 1, 1, 1, 3));
        }
    }

    @Test
    @DisplayName("RF-PNL-02: CA8: página, total e busca sem caixa nem acento batem; sort só aceita os campos declarados")
    void pagingSearchSort() {
        IntStream.rangeClosed(1, 30).forEach(i -> org(String.format("Academia %02d", i), "2026-01-01T12:00:00Z"));
        org("Ação Marcial", "2026-01-01T12:00:00Z");

        var p2 = list(NOW, null, null, "name,asc", 2, 25);
        assertThat(p2.total()).isEqualTo(31);
        assertThat(p2.items()).hasSize(6);
        assertThat(p2.items().get(0).name()).isEqualTo("Academia 26");
        assertThat(list(NOW, "ACAO", null, null, null, null).items()).extracting(PlatformOrganizations.Row::name).containsExactly("Ação Marcial");
        assertThat(list(NOW, "academia 3", null, null, null, null).total()).isEqualTo(1);
        assertThat(list(NOW, null, null, "name,desc", 1, 25).items().get(0).name()).isEqualTo("Ação Marcial");
        assertThat(list(NOW, "academia", null, null, null, null).counts().all()).isEqualTo(30);
        for (String bad : new String[] {"password,asc", "name", "name,up"}) {
            assertThatThrownBy(() -> list(NOW, null, null, bad, null, null)).isInstanceOf(ApiValidationException.class);
        }
        assertThatThrownBy(() -> list(NOW, null, "OTHER", null, null, null)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> list(NOW, null, null, null, null, 10)).isInstanceOf(ApiValidationException.class);
    }

    private static java.util.List<String> names(PlatformOrganizations.OrganizationList l) {
        return l.items().stream().map(PlatformOrganizations.Row::name).toList();
    }
}
