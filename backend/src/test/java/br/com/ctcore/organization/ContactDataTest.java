package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiValidationException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ContactDataTest {
    private static ContactData of(String cep, Double lat, Double lon, String phone, String email) {
        return new ContactData(cep, null, null, lat, lon, phone, email);
    }

    private static void rejects(ContactData unit, String field) {
        assertThatThrownBy(unit::validated).isInstanceOf(ApiValidationException.class)
                .satisfies(e -> assertThat(((ApiValidationException) e).fields.get(0).field()).isEqualTo(field));
    }

    @Test
    @DisplayName("CA4: e-mail, CEP e telefone inválidos são recusados; CEP e telefone voltam só com dígitos")
    void formats() {
        rejects(of(null, null, null, null, "sem-formato"), "email");
        rejects(of("1234", null, null, null, null), "postalCode");
        rejects(of(null, null, null, "123", null), "phone");
        var ok = of("01001-000", null, null, "+55 (21) 98765-4321", " a@b.com ").validated();
        assertThat(ok.postalCode()).isEqualTo("01001000");
        assertThat(ok.phone()).isEqualTo("21987654321");
        assertThat(ok.email()).isEqualTo("a@b.com");
    }

    @Test
    @DisplayName("CA4: latitude fora de -90..90, longitude fora de -180..180 ou só uma delas é recusada")
    void coordinates() {
        rejects(of(null, 91.0, 0.0, null, null), "latitude");
        rejects(of(null, 0.0, -181.0, null, null), "longitude");
        rejects(of(null, 1.0, null, null, null), "longitude");
        rejects(of(null, Double.NaN, 0.0, null, null), "latitude");
        assertThat(of(null, -90.0, 180.0, null, null).validated().latitude()).isEqualTo(-90.0);
    }
}
