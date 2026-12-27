package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.payable.PayableRules.Input;
import java.time.LocalDate;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-CPG-02, RN-CPG-03 e RN-CPG-05 (CA5, CA6, CA7, CA14): validação dos campos, sem banco; cada erro é 422 no campo certo. */
class PayableRulesTest {
    private static final UUID TEACHER = UUID.randomUUID();

    private static Input base() {
        return new Input(UUID.randomUUID(), "Aluguel da sala", "RENT", null, null, 150000L, LocalDate.of(2026, 12, 10), "FIXED", null);
    }

    private static void rejects(UnaryOperator<Input> change, String field) {
        assertThatThrownBy(() -> PayableRules.clean(change.apply(base()))).isInstanceOfSatisfying(ApiStatusException.class, e -> {
            assertThat(e.code.status.value()).isEqualTo(422);
            assertThat(e.fields).extracting(f -> f.field()).containsExactly(field);
        });
    }

    private static Input with(Input i, String description, String category, String categoryText, UUID teacher, Long amount, String kind, String observation) {
        return new Input(i.unitId(), description, category, categoryText, teacher, amount, i.dueOn(), kind, observation);
    }

    @Test
    @DisplayName("CA5: descrição, categoria, texto do Outro, valor, vencimento e observação fora do limite dão 422 no campo")
    void fields() {
        rejects(i -> with(i, "ab", "RENT", null, null, 1L, "FIXED", null), "description");
        rejects(i -> with(i, "x".repeat(121), "RENT", null, null, 1L, "FIXED", null), "description");
        rejects(i -> with(i, null, "RENT", null, null, 1L, "FIXED", null), "description");
        rejects(i -> with(i, "Aluguel", "RENTAL", null, null, 1L, "FIXED", null), "category");
        rejects(i -> with(i, "Aluguel", null, null, null, 1L, "FIXED", null), "category");
        rejects(i -> with(i, "Aluguel", "OTHER", "ab", null, 1L, "FIXED", null), "categoryText");
        rejects(i -> with(i, "Aluguel", "OTHER", "x".repeat(61), null, 1L, "FIXED", null), "categoryText");
        rejects(i -> with(i, "Aluguel", "OTHER", null, null, 1L, "FIXED", null), "categoryText");
        rejects(i -> with(i, "Aluguel", "RENT", null, null, 0L, "FIXED", null), "amountCents");
        rejects(i -> with(i, "Aluguel", "RENT", null, null, 100_000_001L, "FIXED", null), "amountCents");
        rejects(i -> with(i, "Aluguel", "RENT", null, null, 1L, "FIXED", "x".repeat(501)), "observation");
        rejects(i -> new Input(i.unitId(), "Aluguel", "RENT", null, null, 1L, null, "FIXED", null), "dueOn");
    }

    @Test
    @DisplayName("CA5: com o texto de 3 a 60 caracteres, valor de 1 centavo a R$ 1.000.000,00 e observação de até 500, grava; espaços das pontas saem")
    void accepted() {
        Input other = PayableRules.clean(with(base(), "  Aluguel  ", "OTHER", "  Seguro  ", null, 1L, "ONE_TIME", "x".repeat(500)));
        assertThat(other.description()).isEqualTo("Aluguel");
        assertThat(other.categoryText()).isEqualTo("Seguro");
        assertThat(other.observation()).hasSize(500);
        assertThat(PayableRules.clean(with(base(), "Aluguel", "RENT", "ignorado", null, 100_000_000L, "FIXED", "   ")).categoryText()).isNull();
        assertThat(PayableRules.clean(with(base(), "Aluguel", "RENT", null, null, 1L, "FIXED", "   ")).observation()).isNull();
    }

    @Test
    @DisplayName("CA6: pagamento de professor exige o professor; nas outras categorias o professor é recusado")
    void teacher() {
        rejects(i -> with(i, "Salário", "TEACHER_PAY", null, null, 1L, "FIXED", null), "teacherId");
        rejects(i -> with(i, "Aluguel", "RENT", null, TEACHER, 1L, "FIXED", null), "teacherId");
        assertThat(PayableRules.clean(with(base(), "Salário", "TEACHER_PAY", null, TEACHER, 1L, "FIXED", null)).teacherId()).isEqualTo(TEACHER);
    }

    @Test
    @DisplayName("CA7: fixa e única exigem valor; a variável pode ficar sem valor; tipo desconhecido é recusado")
    void kinds() {
        rejects(i -> with(i, "Aluguel", "RENT", null, null, null, "FIXED", null), "amountCents");
        rejects(i -> with(i, "Aluguel", "RENT", null, null, null, "ONE_TIME", null), "amountCents");
        rejects(i -> with(i, "Aluguel", "RENT", null, null, 0L, "VARIABLE", null), "amountCents");
        rejects(i -> with(i, "Aluguel", "RENT", null, null, 1L, "WEEKLY", null), "kind");
        rejects(i -> with(i, "Aluguel", "RENT", null, null, 1L, null, null), "kind");
        assertThat(PayableRules.clean(with(base(), "Luz", "ENERGY", null, null, null, "VARIABLE", null)).amountCents()).isNull();
    }

    @Test
    @DisplayName("CA14: o meio é da lista; o comprovante é opcional, de JPG, PNG, WebP ou PDF, não vazio e até 5 MB")
    void paymentFields() {
        assertThat(PayableRules.method("PIX")).isEqualTo("PIX");
        for (String bad : new String[] {null, "", "pix", "CHEQUE"}) assertThatThrownBy(() -> PayableRules.method(bad)).isInstanceOf(ApiStatusException.class);
        assertThat(PayableRules.receipt(null)).isNull();
        assertThat(PayableRules.receipt("%PDF-1.4".getBytes()).extension()).isEqualTo("pdf");
        assertThatThrownBy(() -> PayableRules.receipt(new byte[0])).isInstanceOf(ApiStatusException.class);
        assertThatThrownBy(() -> PayableRules.receipt(new byte[5 * 1024 * 1024 + 1])).isInstanceOf(ApiStatusException.class);
        assertThatThrownBy(() -> PayableRules.receipt("texto qualquer".getBytes())).isInstanceOf(ApiStatusException.class);
    }
}
