package br.com.ctcore.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PlatformOrganizationsRiskIT extends PlatformBase {
    @Test
    @DisplayName("RF-PNL-02: CA5: cada motivo sozinho dá o selo certo; no limite (13 dias, 6 dias, queda de 19%) e sem motivo não há selo")
    void oneReasonEach() {
        healthy("Saudavel");
        // 15 dias sem acesso; 13 dias não é risco.
        UUID noAccess = healthy("SemAcesso");
        admin.update("update account_link set last_access_at = '2026-12-01T12:00:00Z' where organization_id = ?", noAccess);
        UUID thirteen = healthy("TrezeDias");
        admin.update("update account_link set last_access_at = '2026-12-03T12:00:00Z' where organization_id = ?", thirteen);
        // fatura em atraso
        UUID overdue = healthy("Atrasada");
        admin.update("update subscription set status = 'OVERDUE' where organization_id = ?", overdue);
        // Mercado Pago desconectado há 8 dias; há 6 dias não é risco.
        UUID mp = healthy("MpPerdido");
        raw("update unit_settings set payment_account_reference = null, payment_lost_reason = 'DISCONNECTED', payment_status_at = '2026-12-08T12:00:00Z' where organization_id = ?", mp);
        UUID mpSix = healthy("MpSeisDias");
        raw("update unit_settings set payment_account_reference = null, payment_lost_reason = 'TOKEN_EXPIRED', payment_status_at = '2026-12-10T12:00:00Z' where organization_id = ?", mpSix);
        // Alunos: base de 10 há dois ciclos (ciclo de 01/12: base em 01/10); agora 8 (queda de 20%) ou 9 (19% não existe com 10; usa 100 alunos)
        UUID drop = org("Queda", "2026-01-01T12:00:00Z");
        UUID dropUnit = studentsOrg(drop, 10, 2);
        UUID near = org("QuaseQueda", "2026-01-01T12:00:00Z");
        studentsOrg(near, 100, 19);

        assertThat(row("Saudavel").risk().reasons()).isEmpty();
        assertThat(row("Saudavel").risk().atRisk()).isFalse();
        assertThat(row("SemAcesso").risk().reasons()).containsExactly("NO_ACCESS");
        assertThat(row("TrezeDias").risk().atRisk()).isFalse();
        assertThat(row("Atrasada").risk().reasons()).containsExactly("OVERDUE");
        assertThat(row("MpPerdido").risk().reasons()).containsExactly("MERCADO_PAGO");
        assertThat(row("MpPerdido").paymentAccount().state()).isEqualTo("DISCONNECTED");
        assertThat(row("MpSeisDias").risk().atRisk()).isFalse();
        assertThat(row("Queda").risk().reasons()).containsExactly("STUDENTS_DROP");
        assertThat(row("QuaseQueda").risk().atRisk()).isFalse();
        assertThat(dropUnit).isNotNull();
        assertThat(list("AT_RISK").items()).extracting(PlatformOrganizations.Row::name).containsExactlyInAnyOrder("SemAcesso", "Atrasada", "MpPerdido", "Queda");
    }

    @Test
    @DisplayName("RF-PNL-02: CA6: organização com dois motivos traz os dois")
    void twoReasons() {
        UUID o = healthy("Dupla");
        admin.update("update subscription set status = 'READ_ONLY' where organization_id = ?", o);
        admin.update("update account_link set last_access_at = '2026-11-01T12:00:00Z' where organization_id = ?", o);
        assertThat(row("Dupla").risk().reasons()).containsExactly("NO_ACCESS", "OVERDUE");
    }

    @Test
    @DisplayName("RF-PNL-02: CA9: a resposta, lida como texto, não traz aluno, CPF, CNPJ, telefone nem e-mail; só o nome do Coordenador")
    void noPersonalData() throws Exception {
        UUID o = healthy("Privada");
        raw("update student set cpf = '52998224725', email = 'aluno.unico@example.test', phone = '21999990000', name = 'Fulano Reservado' where organization_id = ?", o);
        raw("update unit set cnpj = '11222333000181', email = 'unidade.unica@example.test', phone = '2133334444' where organization_id = ?", o);
        raw("update account set phone = '21988887777' where id in (select account_id from account_link where organization_id = ?)", o);
        admin.update("update organization set holder_document = '52998224725' where id = ?", o);

        String json = new ObjectMapper().registerModule(new JavaTimeModule()).writeValueAsString(list(null));
        assertThat(json).contains("Coordenador de Privada")
                .doesNotContain("52998224725", "11222333000181", "21999990000", "2133334444", "21988887777", "@example.test", "Fulano Reservado", "Aluno Ficticio");
    }

    /** Organização com alunos ativos hoje e uma base de {@code base} alunos ativos em 01/10; {@code gone} deles saíram depois. */
    private UUID studentsOrg(UUID org, int base, int gone) {
        subscription(org, "ACTIVE", null);
        UUID unit = unit(org, "Sede", "Rio", true, "ref", null, null);
        member(org, "COORDINATOR", "C", "2026-12-15T12:00:00Z");
        for (int i = 0; i < base; i++) student(org, unit, "2026-05-01T12:00:00Z", i < gone ? "2026-11-20T12:00:00Z" : null);
        return unit;
    }
}
