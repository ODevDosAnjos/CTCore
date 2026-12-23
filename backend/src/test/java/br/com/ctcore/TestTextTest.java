package br.com.ctcore;

import static br.com.ctcore.TestText.withoutRandom;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class TestTextTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "5e8886da-89a5-4111-9b7a-7b06b2d6e3bc",
            "5E8886DA-89A5-4111-9B7A-7B06B2D6E3BC",
            "2026-03-04T05:06:07.411198Z",
            "2026-03-04 05:06:07.98888+00",
            "2026-03-04T05:06:07-03:00",
            "1772600767.411100000",
            "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
    })
    void removesRandomValues(String value) {
        assertThat(withoutRandom("antes " + value + " depois")).isEqualTo("antes  depois");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "52998224725", "529.982.247-25", "11222333000181", "11.222.333/0001-81",
            "11988887777", "+5511999990000", "01310-100", "01001000",
            "4111111111111111", "4111 1111 1111 1111", "2010-01-01"
    })
    void keepsPersonalData(String value) {
        assertThat(withoutRandom("antes " + value + " depois")).isEqualTo("antes " + value + " depois");
    }
}
