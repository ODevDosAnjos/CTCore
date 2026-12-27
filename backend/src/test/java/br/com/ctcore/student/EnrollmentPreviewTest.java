package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.storage.FileKind;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-MAT-05 e RN-MAT-07 (R2, R3, R7): regras de data, taxa e tipo de comprovante, sem banco. */
class EnrollmentPreviewTest {
    @Test
    @DisplayName("CA4: a segunda cobrança é a primeira data com o dia de vencimento a pelo menos 15 dias da matrícula")
    void secondDueDate() {
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2026, 10, 20), 10)).isEqualTo(LocalDate.of(2026, 11, 10));
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2026, 10, 25), 10)).isEqualTo(LocalDate.of(2026, 11, 10));
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2026, 10, 28), 10)).isEqualTo(LocalDate.of(2026, 12, 10));
        // exatamente 15 dias depois já vale
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2026, 10, 26), 10)).isEqualTo(LocalDate.of(2026, 11, 10));
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2026, 10, 25), 9)).isEqualTo(LocalDate.of(2026, 11, 9));
        // vira o ano
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2026, 12, 20), 5)).isEqualTo(LocalDate.of(2027, 1, 5));
        // dia 28 existe em todo mês
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2027, 1, 20), 28)).isEqualTo(LocalDate.of(2027, 2, 28));
    }

    @ParameterizedTest(name = "{0}, dia {1}: {2}")
    @CsvSource({
        "2027-01-01, 5, 2027-02-05", "2027-01-01, 10, 2027-02-10", "2027-01-01, 16, 2027-02-16", "2027-01-01, 28, 2027-02-28",
        "2027-01-13, 5, 2027-02-05", "2027-01-13, 10, 2027-02-10", "2027-01-13, 16, 2027-02-16", "2027-01-13, 28, 2027-02-28",
        "2027-01-14, 5, 2027-02-05", "2027-01-14, 10, 2027-02-10", "2027-01-14, 16, 2027-02-16", "2027-01-14, 28, 2027-02-28",
        "2027-01-31, 5, 2027-03-05", "2027-01-31, 10, 2027-03-10", "2027-01-31, 16, 2027-02-16", "2027-01-31, 28, 2027-02-28",
        "2027-02-01, 5, 2027-03-05", "2027-02-01, 10, 2027-03-10", "2027-02-01, 16, 2027-03-16", "2027-02-01, 28, 2027-03-28",
        "2027-02-13, 5, 2027-03-05", "2027-02-13, 10, 2027-03-10", "2027-02-13, 16, 2027-03-16", "2027-02-13, 28, 2027-03-28",
        "2027-02-28, 5, 2027-04-05", "2027-02-28, 10, 2027-04-10", "2027-02-28, 16, 2027-03-16", "2027-02-28, 28, 2027-03-28",
        "2027-12-31, 5, 2028-02-05", "2027-12-31, 10, 2028-02-10", "2027-12-31, 16, 2028-01-16", "2027-12-31, 28, 2028-01-28",
    })
    @DisplayName("#1179 CA13 (RN-MAT-22): a segunda cobrança nunca é do mês da matrícula, que já tem a primeira")
    void secondChargeAfterEnrollmentMonth(LocalDate enrolledOn, int dueDay, LocalDate expected) {
        assertThat(EnrollmentConclusion.suggestSecond(enrolledOn, dueDay)).isEqualTo(expected);
    }

    @Test
    @DisplayName("#651 CA12 (RN-MAT-22): unidade com dia 10; matrícula em 20/01/2027 -> 10/02; em 26/01 (15 dias exatos) -> 10/02; em 27/01 -> 10/03")
    void secondChargeMonth() {
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2027, 1, 20), 10)).isEqualTo(LocalDate.of(2027, 2, 10));
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2027, 1, 26), 10)).isEqualTo(LocalDate.of(2027, 2, 10));
        assertThat(EnrollmentConclusion.suggestSecond(LocalDate.of(2027, 1, 27), 10)).isEqualTo(LocalDate.of(2027, 3, 10));
    }

    @Test
    @DisplayName("CA2: a taxa entra se a unidade cobra e o aluno nunca teve modalidade ali, ou no retorno de ex-aluno")
    void fee() {
        assertThat(EnrollmentConclusion.fee(true, 5000, false, false)).isEqualTo(5000);
        assertThat(EnrollmentConclusion.fee(true, 5000, true, false)).isZero();
        assertThat(EnrollmentConclusion.fee(true, 5000, true, true)).isEqualTo(5000);
        assertThat(EnrollmentConclusion.fee(false, 5000, false, false)).isZero();
    }

    @Test
    @DisplayName("CA11: o tipo do comprovante vem do conteúdo (JPG, PNG, WebP, PDF); o resto é recusado")
    void proofKind() {
        assertThat(FileKind.of(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0}).extension()).isEqualTo("jpg");
        assertThat(FileKind.of(new byte[] {(byte) 0x89, 'P', 'N', 'G', 0, 0, 0, 0}).extension()).isEqualTo("png");
        assertThat(FileKind.of("RIFF....WEBPVP8 ".getBytes(StandardCharsets.ISO_8859_1)).extension()).isEqualTo("webp");
        assertThat(FileKind.of("%PDF-1.7".getBytes(StandardCharsets.ISO_8859_1)).extension()).isEqualTo("pdf");
        assertThat(FileKind.of("GIF89a".getBytes(StandardCharsets.ISO_8859_1))).isNull();
        assertThat(FileKind.of(new byte[] {1, 2})).isNull();
    }
}
