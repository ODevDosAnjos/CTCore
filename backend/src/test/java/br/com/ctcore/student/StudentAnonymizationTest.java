package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-LGP-06: a palavra de confirmação da anonimização. */
class StudentAnonymizationTest {
    @Test
    @DisplayName("ANONIMIZAR vale em qualquer caixa e com espaços nas pontas; outra coisa não")
    void word() {
        assertThat(StudentAnonymization.matches("ANONIMIZAR")).isTrue();
        assertThat(StudentAnonymization.matches("  anonimizar ")).isTrue();
        assertThat(StudentAnonymization.matches("ANONIMIZAR AGORA")).isFalse();
        assertThat(StudentAnonymization.matches("")).isFalse();
        assertThat(StudentAnonymization.matches(null)).isFalse();
    }
}
