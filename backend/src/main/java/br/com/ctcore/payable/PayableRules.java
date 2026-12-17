package br.com.ctcore.payable;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.storage.FileKind;
import br.com.ctcore.storage.FileStorage;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** RN-CPG-02, RN-CPG-03 e RN-CPG-05: validação dos campos da conta a pagar, sem acesso a banco. Erro de campo é 422 com o nome do campo. */
final class PayableRules {
    static final Set<String> CATEGORIES = Set.of("RENT", "ENERGY", "WATER", "INTERNET_PHONE", "PROPERTY_TAX", "TEACHER_PAY", "MATERIAL_EQUIPMENT", "CLEANING_MAINTENANCE", "OTHER");
    static final Set<String> KINDS = Set.of("FIXED", "VARIABLE", "ONE_TIME");
    static final Set<String> METHODS = Set.of("PIX", "TRANSFER", "CASH", "CARD", "BOLETO", "OTHER");
    static final long MAX_CENTS = 100_000_000L;

    /** Campos do lançamento ou da edição; {@code unitId} só vale no lançamento. */
    record Input(UUID unitId, String description, String category, String categoryText, UUID teacherId, Long amountCents, LocalDate dueOn, String kind, String observation) {}

    private PayableRules() {}

    static ApiStatusException rule(String field, String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field(field, message)));
    }

    private static String text(String field, String value, int min, int max) {
        String t = value == null ? "" : value.strip();
        if (t.length() < min || t.length() > max) throw rule(field, "de " + min + " a " + max + " caracteres");
        return t;
    }

    /** O valor em centavos: de 1 a R$ 1.000.000,00; nulo só na variável ainda sem valor. */
    static long cents(String field, Long value) {
        if (value == null || value < 1 || value > MAX_CENTS) throw rule(field, "de 1 centavo a R$ 1.000.000,00");
        return value;
    }

    /** Entrada limpa (textos sem espaços nas pontas, texto da categoria só no "Outro"); 422 no primeiro campo inválido. */
    static Input clean(Input in) {
        String description = text("description", in.description(), 3, 120);
        if (in.category() == null || !CATEGORIES.contains(in.category())) throw rule("category", "categoria inválida");
        String categoryText = "OTHER".equals(in.category()) ? text("categoryText", in.categoryText(), 3, 60) : null;
        boolean teacherPay = "TEACHER_PAY".equals(in.category());
        if (teacherPay != (in.teacherId() != null)) throw rule("teacherId", teacherPay ? "obrigatório" : "só na categoria pagamento de professor");
        if (in.kind() == null || !KINDS.contains(in.kind())) throw rule("kind", "tipo inválido");
        if (in.amountCents() != null || !"VARIABLE".equals(in.kind())) cents("amountCents", in.amountCents());
        if (in.dueOn() == null) throw rule("dueOn", "obrigatório");
        String observation = in.observation() == null || in.observation().isBlank() ? null : text("observation", in.observation(), 1, 500);
        return new Input(in.unitId(), description, in.category(), categoryText, in.teacherId(), in.amountCents(), in.dueOn(), in.kind(), observation);
    }

    /** RN-CPG-05: o meio de pagamento da lista. */
    static String method(String method) {
        if (method == null || !METHODS.contains(method)) throw rule("method", "meio inválido");
        return method;
    }

    /** RN-CPG-05: comprovante opcional (JPG, PNG, WebP ou PDF até 5 MB); nulo se não veio arquivo. */
    static FileKind receipt(byte[] content) {
        if (content == null) return null;
        if (content.length == 0) throw rule("file", "arquivo vazio");
        if (content.length > FileStorage.MAX_BYTES) throw rule("file", "arquivo acima de 5 MB");
        FileKind kind = FileKind.of(content);
        if (kind == null) throw rule("file", "use JPG, PNG, WebP ou PDF");
        return kind;
    }
}
